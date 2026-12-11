// Turning remembered tasks into the session rows the host draws.

use chrono::{Local, NaiveDate};
use fly_island_plugin_sdk::{json, task as task_row, Value};
use std::collections::HashSet;
use crate::model::{list_name, now_millis, task_bucket_at, DoneEntry, PluginState, TaskEntry};

/// The host rejects a publish above 200 rows; the done group only uses what the open rows leave.
pub(crate) const ROW_CAP: usize = 200;
/// Today's done group is a convenience, not an archive — but "today" is the whole day: the
/// provider's completed-tasks answer is itself capped at 200 rows, so that is the honest limit.
pub(crate) const DONE_CAP: usize = 200;

pub(crate) fn build_sessions(tasks: &[TaskEntry], cap: usize, allow_move: bool, allow_rename: bool) -> Vec<Value> {
    let mut ordered = tasks.to_vec();
    // One reading of the clock for the whole snapshot: rows and their order cannot disagree
    // because a minute ticked between two comparisons.
    let today = Local::now().date_naive();
    let now = now_millis();
    let bucket_of = |task: &TaskEntry| task_bucket_at(task.due_date, task.due_at, now, today);
    ordered.sort_by(|left, right| {
        let left_bucket = bucket_of(left);
        let right_bucket = bucket_of(right);
        let rank = |bucket: &str| match bucket {
            "overdue" => 0,
            "today" => 1,
            "future" => 2,
            _ => 3,
        };
        let bucket_order = rank(left_bucket).cmp(&rank(right_bucket));
        if bucket_order != std::cmp::Ordering::Equal {
            return bucket_order;
        }
        let left_date = left.due_date.unwrap_or(NaiveDate::MAX);
        let right_date = right.due_date.unwrap_or(NaiveDate::MAX);
        left_date.cmp(&right_date).then_with(|| left.modified_at.cmp(&right.modified_at).reverse())
    });

    let mut sessions = Vec::new();
    for task in ordered.into_iter().take(cap) {
        let action_id = format!("complete.{}.{}", task.project_id, task.id);
        // The calendar group is its own field; `status` stays the open/completed lifecycle word
        // instead of borrowing the agent's "waiting" to mean overdue.
        let bucket = bucket_of(&task);
        // An overdue task keeps its own day in the calendar, repeating or not: the day shows how
        // late the uncompleted occurrence is, while the bucket alone decides the list group.
        let calendar_due = task.due_date;
        // The row's editor appends a day (or `clear`) to this prefix; declaring the namespace
        // instead of every day keeps the snapshot small and stable between polls.
        let due_prefix = format!("due.{}.{}.", task.project_id, task.id);
        // The detail popup fetches and saves the body through these namespaces; a fetch appends
        // `fetch`, a save appends the new body itself. `search.` is the page's filter namespace:
        // the query itself is the suffix. `repeat.` and `time.` are the recurrence and time
        // editors; the rule and the moment itself are the suffixes. `delete.` removes the task
        // outright; the ids are the suffix. A done row keeps the read, search and delete ones.
        let detail_prefix = format!("detail.{}.{}.", task.project_id, task.id);
        let save_prefix = format!("save.{}.{}.", task.project_id, task.id);
        let search_prefix = "search.".to_owned();
        let repeat_prefix = format!("repeat.{}.{}.", task.project_id, task.id);
        let time_prefix = format!("time.{}.{}.", task.project_id, task.id);
        let delete_prefix = format!("delete.{}.{}.", task.project_id, task.id);
        let schedule_prefix = format!("schedule.{}.{}.", task.project_id, task.id);
        let mut prefixes = vec![due_prefix, detail_prefix, save_prefix, search_prefix, repeat_prefix, time_prefix, delete_prefix, schedule_prefix];
        // Moving to another list is the row's ninth namespace: only a host that advertised the
        // extra slot accepts it, an older host rejects the whole snapshot over the count.
        if allow_move {
            prefixes.push(format!("move.{}.{}.", task.project_id, task.id));
        }
        // Renaming the row is the tenth: the new title is the suffix, so the host can call
        // `name.<清单>.<任务>.<新标题>` without declaring one namespace per day here.
        if allow_rename {
            prefixes.push(format!("name.{}.{}.", task.project_id, task.id));
        }
        sessions.push(task_row(
            &format!("{}:{}", task.project_id, task.id),
            &task.title,
            list_name(&task.project_id, &task.project_name).as_deref(),
            "running",
            task.modified_at,
            Some(action_id.as_str()),
            None,
            calendar_due.map(|due| due.to_string()).as_deref(),
            Some(task.project_id.as_str()),
            task.repeat_flag,
            task.repeat_rule.as_deref(),
            // The anchor only means something with a rule; without one a leftover repeatFrom
            // would show the editor a stale toggle (实测: a cleared rule keeps its old anchor).
            task.repeat_rule.as_deref().and(task.repeat_from.as_deref()),
            Some(task.priority),
            Some(bucket),
            &prefixes,
        ));
    }
    sessions
}

/// A done row: same shape as an open one, but its check undoes the completion instead. Its detail
/// popup reads like an open row's; editing stays with the open rows.
pub(crate) fn done_row(entry: &DoneEntry) -> Value {
    let action_id = format!("reopen.{}.{}", entry.project_id, entry.task_id);
    let detail_prefix = format!("detail.{}.{}.", entry.project_id, entry.task_id);
    let search_prefix = "search.".to_owned();
    let delete_prefix = format!("delete.{}.{}.", entry.project_id, entry.task_id);
    task_row(
        &entry.key,
        &entry.title,
        list_name(&entry.project_id, &entry.project_name).as_deref(),
        "completed",
        entry.completed_at,
        Some(action_id.as_str()),
        None,
        entry.due_date.map(|due| due.to_string()).as_deref(),
        Some(entry.project_id.as_str()),
        entry.repeat_flag,
        entry.repeat_rule.as_deref(),
        entry.repeat_rule.as_deref().and(entry.repeat_from.as_deref()),
        Some(entry.priority),
        None,
        &[detail_prefix, search_prefix, delete_prefix],
    )
}

/// The done group only uses the space the open rows leave: seeing what is still to do matters
/// more than reviewing what is finished.
pub(crate) fn append_done(sessions: &mut Vec<Value>, done: &[DoneEntry]) {
    for entry in done {
        if sessions.len() >= ROW_CAP {
            break;
        }
        sessions.push(done_row(entry));
    }
}

/// The snapshot the current memory describes: the open rows that were on the page, plus today's
/// done group. Actions republish through this instead of a full poll, so a click never waits on
/// the provider's whole project list, and a completed row is drawn once, as done.
pub(crate) fn snapshot_from_memory(state: &PluginState) -> Value {
    let done_keys: HashSet<&str> = state.done.iter().map(|entry| entry.key.as_str()).collect();
    let open: Vec<TaskEntry> = state
        .last_open
        .iter()
        .filter(|(key, _)| state.published.contains(*key) && !done_keys.contains(key.as_str()))
        .map(|(_, entry)| entry.clone())
        .collect();
    let mut sessions = build_sessions(&open, ROW_CAP, state.host_task_move, state.host_task_rename);
    append_done(&mut sessions, &state.done);
    let mut snapshot = if sessions.is_empty() {
        json!({ "composer": true })
    } else {
        json!({ "sessions": sessions, "composer": true })
    };
    if state.host_task_actions_v2 {
        snapshot["composerPriority"] = json!(true);
    }
    // Only a host that advertised the v3 handshake accepts this: its composer may then submit
    // `create.none.` for a task the user left undated.
    if state.host_task_actions_v3 {
        snapshot["composerUndated"] = json!(true);
    }
    // Only a host that advertised support accepts this field; it keeps those lists' last shown
    // rows when this process has none (after a restart). Sorted, so the payload is stable.
    if state.host_failed_lists && !state.failed_lists.is_empty() {
        let mut lists: Vec<&String> = state.failed_lists.iter().collect();
        lists.sort();
        snapshot["failedTaskLists"] = json!(lists);
    }
    // Only a host that advertised support accepts these; it draws lists with no rows too and
    // authorizes the manager's action namespaces.
    if state.host_task_lists {
        let lists: Vec<Value> = state.lists.iter()
            .map(|list| json!({"id": list.id, "name": list.name}))
            .collect();
        snapshot["taskLists"] = json!(lists);
        let mut actions = vec!["list.create.", "list.rename.", "list.delete."];
        // Folder management rides a newer capability: an older host caps the published list at
        // three namespaces and would reject the whole snapshot over the extra ones.
        if state.host_folder_actions {
            actions.extend(["folder.create.", "folder.rename.", "folder.delete.", "list.group."]);
        }
        snapshot["taskListActions"] = json!(actions);
    }
    // Folders ride the same gated publish: a host that did not advertise the grouping wire field
    // rejects the extra key, so the previous snapshot stands without it.
    if state.host_task_groups {
        let groups: Vec<Value> = state.groups.iter()
            .map(|group| json!({"id": group.id, "name": group.name}))
            .collect();
        let lists: Vec<Value> = state.lists.iter()
            .filter_map(|list| list.group_id.as_ref().map(|gid| {
                json!({"id": list.id, "name": list.name, "groupId": gid, "groupName": list.group_name.clone().unwrap_or_default()})
            }))
            .collect();
        snapshot["taskGroups"] = json!(groups);
        snapshot["groupedTaskLists"] = json!(lists);
    }
    snapshot
}
