// A poll: fetch every list, reconcile what vanished, and publish a fresh snapshot.

use chrono::{Local, NaiveDate};
use fly_island_plugin_sdk::{json, Value};
use std::collections::{HashMap, HashSet};
use std::time::{Duration, Instant};
use crate::api::{fetch_completed, fetch_project_groups, fetch_project_tasks, fetch_projects, fetch_task, Api};
use crate::model::{entry_from_task, local_date_of, now_millis, parse_epoch_millis, DoneEntry, PluginState, ProjectGroup, ProjectList};
use crate::sessions::{snapshot_from_memory, DONE_CAP};

/// How many vanished rows one poll may verify: each check is one request, so a bulk delete of a
/// whole list does not burst past the API's rate limit.
const CHECK_LIMIT: usize = 20;
/// How many polls a vanished row may fail its single-task lookup before the plugin stops asking.
/// A provider that keeps failing would otherwise hold a slot in the check budget forever.
const VERIFY_RETRIES: u8 = 3;

/// A vanished row is worth one request, but a bulk completion must not keep the single SDK
/// action loop busy past the host's reply window. Each lookup still has its own 10s HTTP timeout;
/// the shared deadline is what bounds the whole verification phase.
const VERIFY_WINDOW: Duration = Duration::from_secs(12);

/// What a single-task lookup says about a vanished row.
pub(crate) enum Verified {
    /// Finished today: the done group takes it, with the provider's completion time.
    Completed(i64),
    /// The provider still calls it open. The open list and the single-task endpoint can briefly
    /// disagree, so the caller retries a few rounds instead of losing the completion.
    StillOpen,
    /// Finished on another day: not news for today's group.
    NotToday,
}

/// Only `status` says whether the task is done; `completedTime` survives an undo and cannot stand
/// in for it.
pub(crate) fn verified_task(task: &Value, today: NaiveDate) -> Verified {
    let completed_at = parse_epoch_millis(&task["completedTime"])
        .or_else(|| parse_epoch_millis(&task["modifiedTime"]))
        .unwrap_or_else(now_millis);
    if task["status"].as_i64().unwrap_or(0) == 0 {
        return Verified::StillOpen;
    }
    if local_date_of(completed_at) != Some(today) {
        return Verified::NotToday;
    }
    Verified::Completed(completed_at)
}

/// A list's folder id, or none. The provider writes `"NONE"` for a list outside every folder;
/// when the folder list was read this cycle, an id it does not name is stale the same way. Only a
/// failed folder read keeps an unknown id, so a transient failure does not ungroup every list.
pub(crate) fn folder_id<'a>(raw: &'a str, group_names: &HashMap<&str, &str>, groups_read: bool) -> Option<&'a str> {
    let id = raw.trim();
    if id.is_empty() || id.eq_ignore_ascii_case("none") {
        return None;
    }
    if groups_read && !group_names.contains_key(id) {
        return None;
    }
    Some(id)
}

pub(crate) fn poll_ticktick(api: &Api<'_>, state: &mut PluginState) -> Result<Value, String> {
    let mut projects = fetch_projects(api)?;
    // The project list usually omits the inbox, but its special id still exposes its data.
    // The name stays empty: the UI labels the inbox itself, in the user's language.
    if !projects.iter().any(|project| project["id"] == "inbox") {
        projects.push(json!({"id": "inbox", "name": "", "kind": "TASK", "groupId": null}));
    }
    let today = Local::now().date_naive();
    // One request per list, each up to 10s: fetched in small parallel windows instead of one long
    // serial line, so a poll with many lists cannot stall the plugin on a slow list.
    const FETCH_CONCURRENCY: usize = 8;
    let lists: Vec<(String, String)> = projects
        .iter()
        .filter(|project| {
            let id = project["id"].as_str().unwrap_or_default();
            !id.is_empty() && !project["kind"].as_str().is_some_and(|kind| !kind.eq_ignore_ascii_case("task"))
        })
        .map(|project| {
            let id = project["id"].as_str().unwrap_or_default().to_owned();
            let name = project["name"].as_str().unwrap_or("TickTick").to_owned();
            (id, name)
        })
        .collect();
    let mut open = Vec::new();
    let mut reported_done = Vec::new();
    let mut failed_lists: HashSet<String> = HashSet::new();
    let mut any_list_succeeded = false;
    for chunk in lists.chunks(FETCH_CONCURRENCY) {
        std::thread::scope(|scope| {
            let handles: Vec<_> = chunk.iter().map(|(id, name)| {
                (id.as_str(), scope.spawn(move || fetch_project_tasks(api, id, name)))
            }).collect();
            for (id, handle) in handles {
                let Ok(Ok(entries)) = handle.join() else {
                    failed_lists.insert(id.to_owned());
                    continue;
                };
                any_list_succeeded = true;
                for entry in entries {
                    match entry.completed_at {
                        Some(at) => reported_done.push((entry, at)),
                        None => open.push(entry),
                    }
                }
            }
        });
    }
    if !any_list_succeeded {
        return Err("TickTick task lists unavailable".to_owned());
    }
    // Folders change rarely (a user creates one by hand in the provider app), so a failed read
    // reuses the last known set: the lists still refresh and keep the grouping this island
    // last saw. Lists the group map cannot place stay ungrouped, never wrong-filed.
    let mut groups_read = false;
    if let Ok(groups) = fetch_project_groups(api) {
        state.groups = groups.iter()
            .map(|(id, name)| ProjectGroup { id: id.clone(), name: name.clone() })
            .collect();
        state.groups.sort_by(|left, right| left.id.cmp(&right.id));
        groups_read = true;
    }
    let group_name: HashMap<&str, &str> = state.groups.iter()
        .map(|group| (group.id.as_str(), group.name.as_str()))
        .collect();
    let project_group: HashMap<&str, &str> = projects.iter()
        .filter_map(|project| Some((project["id"].as_str()?, project["groupId"].as_str()?)))
        .collect();
    state.lists = lists.iter()
        .filter(|(_, name)| !name.trim().is_empty())
        .map(|(id, name)| {
            let group_id = project_group.get(id.as_str()).and_then(|raw| folder_id(raw, &group_name, groups_read));
            let (group_id, group_name) = match group_id {
                Some(gid) => (Some(gid.to_owned()), Some(group_name.get(gid).copied().unwrap_or("").to_owned())),
                None => (None, None),
            };
            ProjectList { id: id.clone(), name: name.clone(), group_id, group_name }
        })
        .collect();
    state.lists.sort_by(|left, right| left.id.cmp(&right.id));

    let open_keys: HashSet<String> = open.iter().map(|entry| format!("{}:{}", entry.project_id, entry.id)).collect();
    // A failed list gives no evidence that its rows vanished. Keep its published rows and
    // pending lookups, including edits that were just confirmed by a POST.
    state.published.retain(|key| state.last_open.get(key)
        .is_some_and(|entry| failed_lists.contains(entry.project_id.as_str())));
    state.published.extend(open_keys.iter().cloned());
    // Discard already stale copies before promoting any open rows to the frozen done group.
    state.detail.retain_current(&state.last_open, &state.done);
    // The provider's own list of today's completions is what makes the done group outlive this
    // process: memory only knows the rows this run watched vanish. It also settles a vanished row
    // without a per-row lookup, so when it answers the single-task checks below are skipped.
    let provider_completed = fetch_completed(api, today);
    let completed_keys: Option<HashSet<String>> = provider_completed.as_ref().ok().map(|tasks| {
        tasks.iter()
            .filter_map(|task| Some(format!("{}:{}", task["projectId"].as_str()?, task["id"].as_str()?)))
            .collect()
    });
    // A row the user reopened or deleted here can stay in the provider's completed list for a
    // moment. Keep the guard while the provider still names it, or while the reopened row is
    // still open in memory: the provider may drop it from the completed list a round before its
    // open list (and the single-task answer) catch up. Without an answer nothing can re-add the
    // row, so the whole set goes.
    let still_open = &state.last_open;
    match &completed_keys {
        Some(keys) => state.ignored_done.retain(|key| keys.contains(key) || still_open.contains_key(key)),
        None => state.ignored_done.clear(),
    }
    // A row that vanished from the open list either completed or was deleted, and only the
    // provider can say which. Verifying a few of them per poll keeps a bulk delete from turning
    // into a burst of requests. The ones not checked yet stay in `last_open`, so a bulk
    // completion is confirmed over the next rounds instead of being lost. A 404/410 settles the
    // row as gone and a transport error retries a few times, so no row holds a check slot forever.
    let vanished: Vec<String> = state.last_open.iter()
        .filter(|(key, entry)| !open_keys.contains(*key) && !failed_lists.contains(entry.project_id.as_str()))
        .map(|(key, _)| key.clone())
        .collect();
    let verify_deadline = Instant::now() + VERIFY_WINDOW;
    let mut unchecked: Vec<String> = Vec::new();
    // The rows this round had no time to check: they keep their place until a later round says
    // whether they completed.
    let mut pending: HashSet<String> = vanished.iter().skip(CHECK_LIMIT).cloned().collect();
    for (index, key) in vanished.iter().take(CHECK_LIMIT).enumerate() {
        // The completed list already names this row with the provider's own time, so the merge
        // below takes it; no single-task lookup is needed. A row it does not name may still be a
        // completion the provider has not listed yet, so the lookup stays the authority there.
        if completed_keys.as_ref().is_some_and(|keys| keys.contains(key)) {
            continue;
        }
        if Instant::now() >= verify_deadline {
            // The rest of this batch waits for a later round instead of stretching this one.
            pending.extend(vanished.iter().skip(index).cloned());
            break;
        }
        if state.done.iter().any(|entry| &entry.key == key) {
            continue;
        }
        let Some(known) = state.last_open.get(key) else {
            continue;
        };
        let task = match fetch_task(api, &known.project_id, &known.id) {
            // Deleted or moved elsewhere: nothing left to verify. Leaving the key out of the
            // rebuilt `last_open` forgets the row for good instead of asking every round.
            Ok(None) => continue,
            Ok(Some(task)) => task,
            Err(_) => {
                // A transport error says nothing about the task itself: retry, but not forever.
                let misses = state.verify_misses.entry(key.clone()).or_insert(0);
                *misses = misses.saturating_add(1);
                if *misses < VERIFY_RETRIES {
                    unchecked.push(key.clone());
                }
                continue;
            }
        };
        match verified_task(&task, today) {
            // A row the user reopened or deleted here must not come back through an answer the
            // provider has not caught up with; wait it out like a row it still calls open.
            Verified::Completed(completed_at) if !state.ignored_done.contains(key) => {
                state.done.push(DoneEntry::from_task(known, completed_at))
            }
            // The list hid the row but the provider still calls it open: the two may simply be
            // catching up. Retry a few rounds before forgetting it, so a completion is not lost.
            Verified::Completed(_) | Verified::StillOpen => {
                if parse_epoch_millis(&task["modifiedTime"]).is_some_and(|at| at != known.modified_at) {
                    state.detail.remove(key);
                }
                let misses = state.verify_misses.entry(key.clone()).or_insert(0);
                *misses = misses.saturating_add(1);
                if *misses < VERIFY_RETRIES {
                    unchecked.push(key.clone());
                }
            }
            Verified::NotToday => {}
        }
    }
    // The lookup failures join the rows waiting for a verdict.
    pending.extend(unchecked);
    for (entry, at) in reported_done {
        if local_date_of(at) != Some(today) {
            continue;
        }
        let key = format!("{}:{}", entry.project_id, entry.id);
        if !state.done.iter().any(|known| known.key == key) && !state.ignored_done.contains(&key) {
            state.done.push(DoneEntry::from_task(&entry, at));
        }
    }
    // Open again means it was reopened elsewhere; another day's completion is no longer news.
    state.done.retain(|entry| !open_keys.contains(&entry.key) && local_date_of(entry.completed_at) == Some(today));
    if let Ok(tasks) = provider_completed {
        let names: std::collections::HashMap<&str, &str> = lists.iter()
            .map(|(id, name)| (id.as_str(), name.as_str()))
            .collect();
        // A completion this process made moments ago is not in the provider's answer yet; it
        // stays for two minutes so a click never flickers out of the group. Everything older
        // the provider does not name is gone: reopened, deleted, or completed on another day.
        let fresh_cutoff = now_millis() - 2 * 60 * 1000;
        state.done.retain(|entry| entry.completed_at >= fresh_cutoff
            || completed_keys.as_ref().is_some_and(|keys| keys.contains(&entry.key)));
        for task in tasks {
            let Some(project_id) = task["projectId"].as_str() else { continue };
            // A list missing from the project answer still shows its completed row; the name then
            // falls back like any unnamed list.
            let project_name = names.get(project_id).copied().unwrap_or_default();
            let Some(entry) = entry_from_task(&task, project_id, project_name) else { continue };
            let Some(at) = parse_epoch_millis(&task["completedTime"]).or(entry.completed_at) else { continue };
            let key = format!("{project_id}:{}", entry.id);
            if local_date_of(at) != Some(today)
                || open_keys.contains(&key)
                || state.ignored_done.contains(&key)
                || state.done.iter().any(|known| known.key == key) {
                continue;
            }
            state.done.push(DoneEntry::from_task(&entry, at));
        }
    }
    state.done.sort_by_key(|entry| std::cmp::Reverse(entry.completed_at));
    state.done.truncate(DONE_CAP);
    // The open rows, plus the vanished ones still waiting for their check, so a bulk completion is
    // confirmed over the next rounds instead of being forgotten.
    state.last_open.retain(|key, entry| {
        failed_lists.contains(entry.project_id.as_str())
            || (pending.contains(key) && !state.done.iter().any(|done| &done.key == key))
    });
    state.last_open.extend(open.into_iter().map(|entry| (format!("{}:{}", entry.project_id, entry.id), entry)));
    // Retry counts belong only to rows still waiting for a verdict; a settled or forgotten row
    // takes its count with it.
    let waiting: HashSet<String> = state.last_open.keys().cloned().collect();
    state.verify_misses.retain(|key, _| waiting.contains(key));
    // A successful list can invalidate its changed or vanished tasks. Failed lists kept their rows.
    state.detail.retain_current(&state.last_open, &state.done);
    // The host keeps the rows it last showed for these lists: a process restarted after a crash
    // has no memory of them, and only the host still has them.
    state.failed_lists = failed_lists;

    Ok(snapshot_from_memory(state))
}
