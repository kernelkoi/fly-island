// Action ids the host sends back, and what each one does.

use chrono::{NaiveDate, NaiveTime};
use fly_island_plugin_sdk::{json, Value};
use std::sync::Mutex;
use crate::api::{complete_task, create_project, create_task, delete_project, delete_task, fetch_projects, fetch_task, move_task, rename_project, rename_task, reopen_task, update_due_date, update_repeat, update_schedule, update_task_body, update_task_time, Api};
use crate::folders::{self, FolderOutcome};
use crate::model::{detail_due_time, detail_is_current, entry_from_task, local_due_millis, now_millis, pretty_task_title, DoneEntry, PluginState, ProjectList, TaskEntry};
use crate::sessions::{snapshot_from_memory, DONE_CAP};

/// `create.<YYYY-MM-DD>.<title>`: the title may contain dots, so split only after the date.
/// `create.<date>.<title>` uses the plugin's default inbox; `create.<date>.list:<id>.<title>`
/// names a list from the published session's `listId`; an optional `p:<1|3|5>` segment between
/// them carries the priority. The priority segment is optional and validated strictly: a `0`
/// is the "none" the form sends by default, anything beyond 1/3/5 rejects the action like any
/// other malformed create. The date segment may instead be `none`, which creates the task with
/// no due date; that form is only published after the host advertised the v3 handshake.
pub(crate) fn parse_create_action(action_id: &str) -> Option<(Option<NaiveDate>, Option<&str>, i64, &str)> {
    let payload = action_id.strip_prefix("create.")?;
    let (date, rest) = payload.split_once('.')?;
    let date = match date {
        "none" => None,
        _ => Some(NaiveDate::parse_from_str(date, "%Y-%m-%d").ok()?),
    };
    let (priority, rest) = match rest.strip_prefix("p:") {
        Some(level) => {
            let (level, rest) = level.split_once('.')?;
            let value = match level.trim() {
                "0" => 0,
                "1" => 1,
                "3" => 3,
                "5" => 5,
                _ => return None,
            };
            (value, rest)
        }
        None => (0, rest),
    };
    let (project_id, title) = match rest.strip_prefix("list:") {
        Some(target) => {
            let (project_id, title) = target.split_once('.')?;
            let id = project_id.trim();
            ((id != "inbox").then_some(id), title)
        }
        None => (None, rest),
    };
    if project_id.is_some_and(|id| id.is_empty() || id.len() > 4096 || id.contains('\0')) {
        return None;
    }
    let title = title.trim();
    // The cap counts characters, matching the frontend's `[...title].length`; bytes would
    // reject a 100-character Chinese title three times too early.
    if title.is_empty() || title.chars().count() > 200 || title.contains('\0') {
        return None;
    }
    Some((date, project_id, priority, title))
}

/// The list-name cap, counting characters like the page's input; the provider starts rejecting
/// longer names well before this, but the id must never carry an unbounded string.
pub(crate) const LIST_NAME_MAX_CHARS: usize = 100;

pub(crate) fn valid_project_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 4096 && !id.contains('\0') && !id.contains('.') && id != "inbox"
}

fn valid_list_name(payload: &str) -> Option<&str> {
    let name = payload.trim();
    (!name.is_empty() && name.chars().count() <= LIST_NAME_MAX_CHARS && !name.contains('\0')).then_some(name)
}

/// `list.create.<name>`: everything after the prefix is the new list's name; dots are kept.
pub(crate) fn parse_list_create_action(action_id: &str) -> Option<&str> {
    valid_list_name(action_id.strip_prefix("list.create.")?)
}

/// `list.rename.<projectId>.<name>`: the id carries no dots, so the first dot separates it from
/// a name that may contain them.
pub(crate) fn parse_list_rename_action(action_id: &str) -> Option<(&str, &str)> {
    let (project_id, name) = action_id.strip_prefix("list.rename.")?.split_once('.')?;
    let name = valid_list_name(name)?;
    valid_project_id(project_id).then_some((project_id, name))
}

/// `list.delete.<projectId>`: the prefix ends at a dot, so the id needs no verb of its own.
pub(crate) fn parse_list_delete_action(action_id: &str) -> Option<&str> {
    let project_id = action_id.strip_prefix("list.delete.")?;
    valid_project_id(project_id).then_some(project_id)
}

/// `reopen.<projectId>.<taskId>`: ids carry no dots, so the first dot separates them.
pub(crate) fn parse_id_action<'a>(action_id: &'a str, prefix: &str) -> Option<(&'a str, &'a str)> {
    let payload = action_id.strip_prefix(prefix)?;
    let (project_id, task_id) = payload.split_once('.')?;
    if project_id.is_empty() || task_id.is_empty() || project_id.len() > 4096 || task_id.len() > 4096 {
        return None;
    }
    Some((project_id, task_id))
}

/// `delete.<projectId>.<taskId>.remove`: the host only authorizes an action that starts with a
/// declared prefix, and a prefix must end at a dot, so the delete carries its own verb instead
/// of stopping at the task id.
pub(crate) fn parse_delete_action(action_id: &str) -> Option<(&str, &str)> {
    let (project_id, task_id) = parse_id_action(action_id, "delete.")?;
    let (task_id, suffix) = task_id.split_once('.')?;
    (suffix == "remove").then_some((project_id, task_id))
}

/// `move.<projectId>.<taskId>.<targetProjectId>`: the last segment names the destination list.
/// The source ids carry no dots, so the first dot separates them; a target with a dot could
/// authorize a neighbouring id and is rejected, while the inbox's special id is a real target.
pub(crate) fn parse_move_action(action_id: &str) -> Option<(&str, &str, &str)> {
    let (project_id, task_id) = parse_id_action(action_id, "move.")?;
    let (task_id, target) = task_id.split_once('.')?;
    let target = target.trim();
    (target == "inbox" || valid_project_id(target)).then_some((project_id, task_id, target))
}

/// `name.<projectId>.<taskId>.<new title>`: everything after the third dot is the new title, dots
/// and newlines included — split directly rather than through `parse_id_action`, whose length
/// caps would measure the title along with the task id. The cap counts characters like the
/// frontend's rename input; the provider starts rejecting longer names well before this.
pub(crate) fn parse_rename_action(action_id: &str) -> Option<(&str, &str, &str)> {
    let payload = action_id.strip_prefix("name.")?;
    let (project_id, rest) = payload.split_once('.')?;
    let (task_id, title) = rest.split_once('.')?;
    if project_id.is_empty() || task_id.is_empty() || project_id.len() > 4096 || task_id.len() > 4096 {
        return None;
    }
    let title = title.trim();
    if title.is_empty() || title.chars().count() > 200 || title.contains('\0') {
        return None;
    }
    Some((project_id, task_id, title))
}

/// `due.<projectId>.<taskId>.<YYYY-MM-DD>` sets a new day; `clear` removes it.
pub(crate) fn parse_due_action(action_id: &str) -> Option<(&str, &str, Option<NaiveDate>)> {
    let (project_id, task_id) = parse_id_action(action_id, "due.")?;
    let (task_id, day) = task_id.split_once('.')?;
    if task_id.is_empty() {
        return None;
    }
    let date = if day == "clear" { None } else { NaiveDate::parse_from_str(day, "%Y-%m-%d").ok().map(Some)? };
    Some((project_id, task_id, date))
}

/// `detail.<projectId>.<taskId>.fetch`: read one task's full detail back to the row's popup.
/// The ids carry no dots, so the last segment must be exactly `fetch`.
pub(crate) fn parse_detail_action(action_id: &str) -> Option<(&str, &str)> {
    let (project_id, task_id) = parse_id_action(action_id, "detail.")?;
    let (task_id, suffix) = task_id.split_once('.')?;
    (suffix == "fetch").then_some((project_id, task_id))
}

/// `time.<projectId>.<taskId>.<YYYY-MM-DD>.<HH:mm|allday>`: set the due day, with a wall-clock
/// time or as all-day. Removing the day stays with the `due.` action, so the day here is always
/// a real date.
pub(crate) fn parse_time_action(action_id: &str) -> Option<(&str, &str, NaiveDate, Option<NaiveTime>)> {
    let (project_id, task_id) = parse_id_action(action_id, "time.")?;
    let (task_id, rest) = task_id.split_once('.')?;
    let (day, tail) = rest.split_once('.')?;
    let date = NaiveDate::parse_from_str(day, "%Y-%m-%d").ok()?;
    Some((project_id, task_id, date, parse_time_field(tail)?))
}

fn parse_time_field(tail: &str) -> Option<Option<NaiveTime>> {
    Some(match tail {
        "allday" => None,
        // Exactly two digits around a colon: `%H` alone would take "9:30", a shape the
        // editors never send.
        _ if tail.len() == 5 && tail.as_bytes()[2] == b':' => {
            Some(NaiveTime::parse_from_str(tail, "%H:%M").ok()?)
        }
        _ => return None,
    })
}

/// The rule string's cap, counting characters like the other text fields: provider rules are far
/// shorter, so a longer id is a bug, not a legitimate custom rule.
pub(crate) const RULE_MAX_CHARS: usize = 256;

/// A parsed repeat action: the ids, and `Some((anchor, rule))` when a rule is being set —
/// `None` as the third part means the rule is being removed.
pub(crate) type RepeatAction<'a> = (&'a str, &'a str, Option<(&'a str, &'a str)>);

/// `repeat.<projectId>.<taskId>.<rule>`: set the recurrence, or `…clear` to remove it. The rule
/// is `<0|1|2>:<RRULE|ERULE …>` — the leading digit is the anchor (due date / completion time /
/// default) and the rest is the provider's own string, its colons and semicolons kept as-is.
/// `None` as the third part means the rule is being removed.
pub(crate) fn parse_repeat_action(action_id: &str) -> Option<RepeatAction<'_>> {
    let (project_id, task_id) = parse_id_action(action_id, "repeat.")?;
    let (task_id, rest) = task_id.split_once('.')?;
    if rest == "clear" {
        return Some((project_id, task_id, None));
    }
    Some((project_id, task_id, Some(parse_repeat_fields(rest)?)))
}

fn parse_repeat_fields(rest: &str) -> Option<(&str, &str)> {
    let (from, rule) = rest.split_once(':')?;
    if !matches!(from, "0" | "1" | "2") {
        return None;
    }
    let rule = rule.trim();
    let body = rule.strip_prefix("RRULE:").or_else(|| rule.strip_prefix("ERULE:"))?;
    if body.is_empty() || rule.contains('\0') || rule.chars().count() > RULE_MAX_CHARS {
        return None;
    }
    Some((from, rule))
}

struct ScheduleEdit<'a> {
    project_id: &'a str,
    task_id: &'a str,
    date: NaiveDate,
    time: Option<NaiveTime>,
    repeat: (&'a str, &'a str),
}

fn parse_schedule_action(action_id: &str) -> Option<ScheduleEdit<'_>> {
    let (project_id, payload) = parse_id_action(action_id, "schedule.")?;
    let (task_id, rest) = payload.split_once('.')?;
    let (day, rest) = rest.split_once('.')?;
    let (time, rule) = rest.split_once('.')?;
    if task_id.is_empty() { return None; }
    Some(ScheduleEdit {
        project_id,
        task_id,
        date: NaiveDate::parse_from_str(day, "%Y-%m-%d").ok()?,
        time: parse_time_field(time)?,
        repeat: parse_repeat_fields(rule)?,
    })
}

/// How many characters the popup's body may hold, matching the frontend's textarea cap. Bytes
/// would reject a long Chinese note several times too early.
pub(crate) const BODY_MAX_CHARS: usize = 20_000;

/// `save.<projectId>.<taskId>.<body>`: everything after the ids is the new body, dots and
/// newlines included. An empty body clears it. Split directly instead of through
/// `parse_id_action`, whose length caps would measure the body along with the task id.
pub(crate) fn parse_save_action(action_id: &str) -> Option<(&str, &str, Option<&str>)> {
    let payload = action_id.strip_prefix("save.")?;
    let (project_id, rest) = payload.split_once('.')?;
    let (task_id, body) = rest.split_once('.')?;
    if project_id.is_empty() || task_id.is_empty() || project_id.len() > 4096 || task_id.len() > 4096 {
        return None;
    }
    let trimmed = body.trim();
    if body.chars().count() > BODY_MAX_CHARS {
        return None;
    }
    // Only emptiness is decided on the trimmed text: the provider stores the body verbatim, so
    // leading blank lines and trailing spaces survive a save like any other character.
    let body = (!trimmed.is_empty()).then_some(body);
    Some((project_id, task_id, body))
}

/// `search.<query>`: everything after the prefix is the query, dots included. The page filters
/// its rows on the answer, so a long query only costs memory here. An empty query matches nothing
/// and is rejected: the page never sends one.
pub(crate) const SEARCH_MAX_CHARS: usize = 200;

pub(crate) fn parse_search_action(action_id: &str) -> Option<&str> {
    let query = action_id.strip_prefix("search.")?;
    let query = query.trim();
    (!query.is_empty() && query.chars().count() <= SEARCH_MAX_CHARS).then_some(query)
}

/// Lowercased substring match, so mixed-case keywords find their rows; CJK text is unaffected.
fn contains_ignore_case(text: &str, needle: &str) -> bool {
    text.to_lowercase().contains(needle)
}

/// A cached detail matches when any text it shows does: the body (whichever field the task's kind
/// uses) or a step's title. Only current details still in the cache participate.
fn detail_matches(payload: &Value, needle: &str) -> bool {
    ["content", "desc"].iter().any(|field| {
        payload[field].as_str().is_some_and(|text| contains_ignore_case(text, needle))
    }) || payload["items"].as_array().is_some_and(|items| {
        items.iter().any(|item| item["title"].as_str().is_some_and(|text| contains_ignore_case(text, needle)))
    })
}

/// The ids ("project:task") whose title or cached detail matches the query. Memory only: no
/// request is made, so a keystroke's worth of filtering never waits on the provider.
fn search_memory(state: &PluginState, query: &str) -> Value {
    let needle = query.to_lowercase();
    let mut keys: Vec<String> = Vec::new();
    for (key, entry) in &state.last_open {
        if contains_ignore_case(&entry.title, &needle) {
            keys.push(key.clone());
        }
    }
    for entry in &state.done {
        if contains_ignore_case(&entry.title, &needle) && !keys.contains(&entry.key) {
            keys.push(entry.key.clone());
        }
    }
    for (key, payload, read_at) in state.detail.iter() {
        if detail_is_current(key, read_at, &state.last_open, &state.done)
            && !keys.iter().any(|matched| matched == key)
            && detail_matches(payload, &needle)
        {
            keys.push(key.to_owned());
        }
    }
    keys.sort();
    json!(keys)
}

/// The payload a row's popup shows, straight from the provider's one-task GET. Which field is the
/// body depends on the task's kind: a CHECKLIST task describes itself in `desc` and lists its
/// steps in `items`, while TEXT and NOTE tasks keep their body in `content`.
pub(crate) fn detail_payload(task: &Value) -> Value {
    let items: Vec<Value> = task["items"].as_array().map(|items| {
        items.iter().filter_map(|item| {
            let title = item["title"].as_str().filter(|title| !title.trim().is_empty())?;
            Some(json!({
                "id": item["id"].as_str().unwrap_or_default(),
                "title": title,
                "status": item["status"].as_i64().unwrap_or(0),
            }))
        }).collect()
    }).unwrap_or_default();
    let mut payload = json!({
        "title": pretty_task_title(task),
        "kind": task["kind"].as_str().unwrap_or("TEXT"),
        "content": task["content"].as_str().unwrap_or(""),
        "desc": task["desc"].as_str().unwrap_or(""),
        "items": items,
    });
    if let Some(time) = detail_due_time(task) {
        payload["dueTime"] = json!(time);
    }
    payload
}

/// Runs one action. After a confirmed write, publish what memory can show and leave refresh
/// reads to the SDK's poll after the reply.
pub(crate) fn handle(
    action_id: &str,
    api: &Api<'_>,
    state: &Mutex<PluginState>,
    publish: impl FnOnce(Value),
) -> Result<Value, String> {
    if action_id == "test" {
        // The settings "test connection" button: one real request tells the user whether the
        // token still works, without waiting for a poll or a failed checkbox.
        fetch_projects(api)?;
        return Ok(json!(true));
    }
    let mut state = state.lock().unwrap_or_else(|error| error.into_inner());
    if let Some(query) = parse_search_action(action_id) {
        return Ok(search_memory(&state, query));
    }
    if let Some((project_id, task_id)) = parse_detail_action(action_id) {
        let key = format!("{project_id}:{task_id}");
        let state = &mut *state;
        if let Some(payload) = state.detail.open(&key, |read_at| {
            detail_is_current(&key, read_at, &state.last_open, &state.done)
        }) {
            return Ok(payload);
        }
        // A read, not a write: the popup gets the provider's own answer and nothing republishes.
        let task = fetch_task(api, project_id, task_id)?.ok_or("TickTick task not found")?;
        let payload = detail_payload(&task);
        let read_at = state.last_open.get(&key).map_or_else(now_millis, |entry| entry.modified_at);
        state.detail.insert(key, &payload, read_at)?;
        return Ok(payload);
    }
    if action_id.starts_with("detail.") {
        return Err("Invalid TickTick detail action".to_owned());
    }
    if let Some((project_id, task_id, body)) = parse_save_action(action_id) {
        // Which field is the body depends on the task's own kind, so read it once: a CHECKLIST
        // task describes itself in `desc`, the rest keeps its body in `content`.
        let mut task = fetch_task(api, project_id, task_id)?.ok_or("TickTick task not found")?;
        let field = if task["kind"].as_str().is_some_and(|kind| kind.eq_ignore_ascii_case("CHECKLIST")) { "desc" } else { "content" };
        // An empty body sends "" — a `null` would read as "no change" and the provider keeps
        // the old text, so a clear has to be a value the endpoint actually stores.
        let body = body.unwrap_or("");
        update_task_body(api, project_id, task_id, field, body)?;
        // The write changes the task's modification time, which the page sorts by; publish what
        // memory can show so the row moves without waiting for the next poll.
        let key = format!("{project_id}:{task_id}");
        let modified_at = now_millis();
        let was_cached = state.detail.remove(&key);
        if let (true, Some(fields)) = (was_cached, task.as_object_mut()) {
            // Rebuild from the task we just read so a save does not revive stale checklist steps.
            // A payload that no longer fits the cache never turns a confirmed write into an error.
            fields.insert(field.to_owned(), json!(body));
            let _ = state.detail.insert(key.clone(), &detail_payload(&task), modified_at);
        }
        if let Some(entry) = state.last_open.get_mut(&key) {
            entry.modified_at = modified_at;
            state.verify_misses.remove(&key);
            publish(snapshot_from_memory(&state));
        }
        return Ok(json!(true));
    }
    if action_id.starts_with("save.") {
        return Err("Invalid TickTick detail save action".to_owned());
    }
    if let Some((project_id, task_id, date)) = parse_due_action(action_id) {
        update_due_date(api, project_id, task_id, date)?;
        let key = format!("{project_id}:{task_id}");
        state.detail.remove(&key);
        if let Some(entry) = state.last_open.get_mut(&key) {
            entry.due_date = date;
            // The due-day editor always writes an all-day task, so no clock decides its group.
            entry.due_at = None;
            entry.modified_at = now_millis();
            state.verify_misses.remove(&key);
            publish(snapshot_from_memory(&state));
        } else if let Some(entry) = state.done.iter_mut().find(|entry| entry.key == key) {
            entry.due_date = date;
            entry.due_at = None;
            publish(snapshot_from_memory(&state));
        }
        return Ok(json!(true));
    }
    if action_id.starts_with("due.") {
        return Err("Invalid TickTick due date action".to_owned());
    }
    if let Some((project_id, task_id, date, time)) = parse_time_action(action_id) {
        update_task_time(api, project_id, task_id, date, time)?;
        let key = format!("{project_id}:{task_id}");
        state.detail.remove(&key);
        if let Some(entry) = state.last_open.get_mut(&key) {
            entry.due_date = Some(date);
            entry.due_at = time.and_then(|time| local_due_millis(date, time));
            entry.modified_at = now_millis();
            state.verify_misses.remove(&key);
            publish(snapshot_from_memory(&state));
        }
        return Ok(json!(true));
    }
    if action_id.starts_with("time.") {
        return Err("Invalid TickTick time action".to_owned());
    }
    if let Some(edit) = parse_schedule_action(action_id) {
        update_schedule(api, edit.project_id, edit.task_id, edit.date, edit.time, edit.repeat)?;
        let key = format!("{}:{}", edit.project_id, edit.task_id);
        state.detail.remove(&key);
        if let Some(entry) = state.last_open.get_mut(&key) {
            let (from, rule) = edit.repeat;
            entry.due_date = Some(edit.date);
            entry.due_at = edit.time.and_then(|time| local_due_millis(edit.date, time));
            entry.repeat_flag = true;
            entry.repeat_rule = Some(rule.to_owned());
            entry.repeat_from = Some(from.to_owned());
            entry.modified_at = now_millis();
            state.verify_misses.remove(&key);
            publish(snapshot_from_memory(&state));
        }
        return Ok(json!(true));
    }
    if action_id.starts_with("schedule.") {
        return Err("Invalid TickTick schedule action".to_owned());
    }
    if let Some((project_id, task_id, rule)) = parse_repeat_action(action_id) {
        let (flag, from) = match rule {
            Some((from, flag)) => (Some(flag), Some(from)),
            None => (None, None),
        };
        update_repeat(api, project_id, task_id, flag, from)?;
        let key = format!("{project_id}:{task_id}");
        if let Some(entry) = state.last_open.get_mut(&key) {
            entry.repeat_flag = rule.is_some();
            entry.repeat_rule = rule.map(|(_, flag)| flag.to_owned());
            entry.repeat_from = rule.map(|(from, _)| from.to_owned());
            entry.modified_at = now_millis();
            state.verify_misses.remove(&key);
            publish(snapshot_from_memory(&state));
        }
        return Ok(json!(true));
    }
    if action_id.starts_with("repeat.") {
        return Err("Invalid TickTick repeat action".to_owned());
    }
    if let Some((date, project_id, priority, title)) = parse_create_action(action_id) {
        if let Some(response) = create_task(api, date, title, project_id, priority)? {
            let task = response.get("data").unwrap_or(&response);
            // Use the same inbox id as the poll, even if the POST response uses an internal id.
            let project_id = project_id.unwrap_or("inbox");
            let project_name = state.last_open.values()
                .find(|entry| entry.project_id == project_id)
                .map_or("", |entry| entry.project_name.as_str());
            let title = task["title"].as_str().or_else(|| task["content"].as_str());
            if let Some(entry) = entry_from_task(task, project_id, project_name).filter(|entry| {
                entry.completed_at.is_none() && !entry.id.trim().is_empty() && title.is_some()
            }) {
                // A provider that echoes no priority back still gets the level the user picked:
                // the row's badge shows at once, and the next poll corrects it if that was wrong.
                let entry = TaskEntry { priority: entry.priority.max(priority), ..entry };
                let key = format!("{}:{}", entry.project_id, entry.id);
                state.published.insert(key.clone());
                state.last_open.insert(key, entry);
                publish(snapshot_from_memory(&state));
            }
        }
        return Ok(json!(true));
    }
    // A `create.` action that fails to parse must come back as an error, not a plain
    // false: the frontend only keeps the user's text when the action rejects.
    if action_id.starts_with("create.") {
        return Err("Invalid TickTick quick add action".to_owned());
    }
    if let Some(name) = parse_list_create_action(action_id) {
        let created = create_project(api, name)?;
        let payload = created.as_ref().map(|value| value.get("data").unwrap_or(value));
        let mut found = payload.and_then(|project| {
            let id = project["id"].as_str()?.trim();
            (!id.is_empty()).then(|| (id.to_owned(), project["name"].as_str().unwrap_or(name).to_owned()))
        });
        if found.is_none() {
            // The reply carried no project body; ask the provider's list once for the new id.
            let known: Vec<&str> = state.lists.iter().map(|list| list.id.as_str()).collect();
            found = fetch_projects(api)?.iter().find_map(|project| {
                let id = project["id"].as_str()?.trim();
                let project_name = project["name"].as_str()?;
                (!id.is_empty() && !known.contains(&id) && project_name.trim() == name)
                    .then(|| (id.to_owned(), project_name.to_owned()))
            });
        }
        let Some((id, provider_name)) = found else {
            // Created, but neither reply nor project list names it yet: the next poll will.
            return Ok(json!(true));
        };
        state.lists.retain(|list| list.id != id);
        state.lists.push(ProjectList { id: id.clone(), name: provider_name.clone(), group_id: None, group_name: None });
        state.lists.sort_by(|left, right| left.id.cmp(&right.id));
        publish(snapshot_from_memory(&state));
        // The page selects the new list right away, before the refresh lands.
        return Ok(json!({"id": id, "name": provider_name}));
    }
    if action_id.starts_with("list.create.") {
        return Err("Invalid TickTick list name".to_owned());
    }
    if let Some((project_id, name)) = parse_list_rename_action(action_id) {
        rename_project(api, project_id, name)?;
        if let Some(list) = state.lists.iter_mut().find(|list| list.id == project_id) {
            list.name = name.to_owned();
        }
        // Rows carry the list name they were fetched with; the filter and the rows must agree
        // before the next poll replaces them.
        for entry in state.last_open.values_mut().filter(|entry| entry.project_id == project_id) {
            entry.project_name = name.to_owned();
        }
        for entry in state.done.iter_mut().filter(|entry| entry.project_id == project_id) {
            entry.project_name = name.to_owned();
        }
        publish(snapshot_from_memory(&state));
        return Ok(json!(true));
    }
    if action_id.starts_with("list.rename.") {
        return Err("Invalid TickTick list rename action".to_owned());
    }
    if let Some(project_id) = parse_list_delete_action(action_id) {
        delete_project(api, project_id)?;
        state.lists.retain(|list| list.id != project_id);
        state.failed_lists.remove(project_id);
        // Deleting a list deletes its tasks with it, so their rows leave every place memory
        // keeps them instead of waiting for a poll to notice each one.
        let mut removed: Vec<String> = Vec::new();
        state.last_open.retain(|key, entry| {
            let gone = entry.project_id == project_id;
            if gone { removed.push(key.clone()); }
            !gone
        });
        let done_gone: Vec<String> = state.done.iter()
            .filter(|entry| entry.project_id == project_id)
            .map(|entry| entry.key.clone())
            .collect();
        state.done.retain(|entry| entry.project_id != project_id);
        for key in removed.iter().chain(done_gone.iter()) {
            state.published.remove(key);
            state.detail.remove(key);
            state.verify_misses.remove(key);
        }
        removed.extend(done_gone);
        let mut snapshot = snapshot_from_memory(&state);
        if state.host_task_actions_v2 && !removed.is_empty() {
            snapshot["removedTaskIds"] = json!(removed);
        }
        publish(snapshot);
        return Ok(json!(true));
    }
    if action_id.starts_with("list.delete.") {
        return Err("Invalid TickTick list delete action".to_owned());
    }
    // Folder management lives in its own module; the caller owns the republish.
    if let Some(result) = folders::handle(action_id, api, &mut state) {
        return match result {
            Ok(FolderOutcome::Created(value)) => { publish(snapshot_from_memory(&state)); Ok(value) }
            Ok(FolderOutcome::Changed) => { publish(snapshot_from_memory(&state)); Ok(json!(true)) }
            Ok(FolderOutcome::Unchanged) => Ok(json!(true)),
            Err(error) => Err(error),
        };
    }
    if let Some((project_id, task_id)) = parse_id_action(action_id, "reopen.") {
        reopen_task(api, project_id, task_id)?;
        let key = format!("{project_id}:{task_id}");
        state.detail.remove(&key);
        // The provider's completed list can still name this row for a moment; remember the undo
        // so the next poll does not put it back.
        state.ignored_done.insert(key.clone());
        let modified_at = now_millis();
        if let Some(index) = state.done.iter().position(|entry| entry.key == key) {
            let entry = state.done.remove(index);
            state.last_open.insert(key.clone(), TaskEntry {
                id: entry.task_id,
                project_id: entry.project_id,
                project_name: entry.project_name,
                title: entry.title,
                due_date: entry.due_date,
                due_at: entry.due_at,
                modified_at,
                repeat_flag: entry.repeat_flag,
                repeat_rule: entry.repeat_rule,
                repeat_from: entry.repeat_from,
                priority: entry.priority,
                completed_at: None,
            });
        }
        if let Some(entry) = state.last_open.get_mut(&key) {
            entry.modified_at = modified_at;
            state.verify_misses.remove(&key);
            state.published.insert(key);
            publish(snapshot_from_memory(&state));
        }
        return Ok(json!(true));
    }
    if action_id.starts_with("reopen.") {
        return Err("Invalid TickTick reopen action".to_owned());
    }
    if let Some((project_id, task_id)) = parse_delete_action(action_id) {
        delete_task(api, project_id, task_id)?;
        // Forget the row from every place memory keeps it, so the republished snapshot drops it
        // at once; the next poll no longer knows the id, so nothing reappears or re-verifies.
        let key = format!("{project_id}:{task_id}");
        state.last_open.remove(&key);
        state.published.remove(&key);
        state.done.retain(|entry| entry.key != key);
        // The provider may still list the task as completed until the delete settles; the next
        // poll must not draw it again from that answer.
        state.ignored_done.insert(key.clone());
        state.detail.remove(&key);
        state.verify_misses.remove(&key);
        let mut snapshot = snapshot_from_memory(&state);
        if state.host_task_actions_v2 {
            snapshot["removedTaskIds"] = json!([key]);
        }
        publish(snapshot);
        return Ok(json!(true));
    }
    if action_id.starts_with("delete.") {
        return Err("Invalid TickTick delete action".to_owned());
    }
    if let Some((project_id, task_id, target)) = parse_move_action(action_id) {
        // The page only offers sensible targets; a stale or forged action still has to fail
        // instead of moving the task to an unknown list or onto itself.
        if target == project_id {
            return Err("TickTick task is already in that list".to_owned());
        }
        if target != "inbox" && !state.lists.iter().any(|list| list.id == target) {
            return Err("TickTick target list not found".to_owned());
        }
        move_task(api, project_id, task_id, target)?;
        // The row moves in memory too: its key and list change now, so the page shows the
        // destination without waiting for the next poll of both lists.
        let old_key = format!("{project_id}:{task_id}");
        let new_key = format!("{target}:{task_id}");
        if let Some(mut entry) = state.last_open.remove(&old_key) {
            let was_published = state.published.remove(&old_key);
            entry.project_id = target.to_owned();
            entry.project_name = state.lists.iter()
                .find(|list| list.id == target)
                .map_or_else(String::new, |list| list.name.clone());
            entry.modified_at = now_millis();
            if was_published { state.published.insert(new_key.clone()); }
            state.last_open.insert(new_key, entry);
            state.detail.remove(&old_key);
            state.verify_misses.remove(&old_key);
            let mut snapshot = snapshot_from_memory(&state);
            // A failed source list is carried from the host's last snapshot; the old key must
            // not come back through that door after a confirmed move.
            if state.host_task_actions_v2 {
                snapshot["removedTaskIds"] = json!([old_key]);
            }
            publish(snapshot);
        }
        return Ok(json!(true));
    }
    if action_id.starts_with("move.") {
        return Err("Invalid TickTick move action".to_owned());
    }
    if let Some((project_id, task_id, title)) = parse_rename_action(action_id) {
        rename_task(api, project_id, task_id, title)?;
        // The row's title is what the page shows in its row and detail popup; update it in
        // memory so the republished snapshot renames the row without waiting for the next poll.
        let key = format!("{project_id}:{task_id}");
        if let Some(entry) = state.last_open.get_mut(&key) {
            entry.title = title.to_owned();
            entry.modified_at = now_millis();
            state.verify_misses.remove(&key);
            publish(snapshot_from_memory(&state));
        } else if let Some(entry) = state.done.iter_mut().find(|entry| entry.key == key) {
            entry.title = title.to_owned();
            publish(snapshot_from_memory(&state));
        }
        return Ok(json!(true));
    }
    if action_id.starts_with("name.") {
        return Err("Invalid TickTick rename action".to_owned());
    }
    let Some((project_id, task_id)) = parse_id_action(action_id, "complete.") else {
        return Err("Unknown TickTick action".to_owned());
    };
    complete_task(api, project_id, task_id)?;
    let state = &mut *state;
    let key = format!("{project_id}:{task_id}");
    state.detail.retain_current(&state.last_open, &state.done);
    if let Some(entry) = state.last_open.remove(&key) {
        state.published.remove(&key);
        state.verify_misses.remove(&key);
        state.done.retain(|entry| entry.key != key);
        state.done.push(DoneEntry::from_task(&entry, now_millis()));
        state.done.sort_by_key(|entry| std::cmp::Reverse(entry.completed_at));
        state.done.truncate(DONE_CAP);
        state.detail.retain_current(&state.last_open, &state.done);
        publish(snapshot_from_memory(state));
    }
    Ok(json!(true))
}
