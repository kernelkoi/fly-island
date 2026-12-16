// The TickTick Open API calls: project and task lists, one task, and the write paths.

use chrono::{Local, NaiveDate, NaiveTime, Offset, TimeZone};
use fly_island_plugin_sdk::{json, Value};
use std::io::Read;
use std::time::Duration;
use crate::model::{entry_from_task, TaskEntry};

const API_BASE: &str = "https://api.dida365.com/open/v1";
const LIST_RESPONSE_MAX: u64 = 8 * 1024 * 1024;
const TASK_RESPONSE_MAX: u64 = 1024 * 1024;

fn read_response(response: ureq::Response, max_bytes: u64) -> Result<Value, String> {
    let mut body = String::new();
    response.into_reader().take(max_bytes + 1).read_to_string(&mut body)
        .map_err(|_| "response could not be read".to_owned())?;
    if body.len() as u64 > max_bytes {
        return Err("response is too large".into());
    }
    body.parse().map_err(|_| "invalid JSON".to_owned())
}

pub(crate) struct Api<'a> {
    pub(crate) base: &'a str,
    pub(crate) token: &'a str,
}

impl<'a> Api<'a> {
    pub(crate) fn new(token: &'a str) -> Self {
        Self { base: API_BASE, token }
    }

    fn token_header(&self) -> String {
        format!("Bearer {}", self.token)
    }
}

pub(crate) fn fetch_projects(api: &Api<'_>) -> Result<Vec<Value>, String> {
    let response = ureq::get(&format!("{}/project", api.base))
        .set("Authorization", &api.token_header())
        .set("Accept", "application/json")
        .timeout(Duration::from_secs(10))
        .call()
        .map_err(|error| format!("TickTick project list failed: {error}"))?;

    let payload: Value = read_response(response, LIST_RESPONSE_MAX).map_err(|error| format!("TickTick project payload invalid: {error}"))?;
    let projects = payload.as_array().or_else(|| payload["data"].as_array())
        .ok_or("TickTick project payload is missing the projects array")?;
    Ok(projects.to_vec())
}

/// The account's folders (project groups). A folder is a grouping container: it holds lists, not
/// tasks. The project objects themselves carry `groupId` to say which folder they sit under.
/// An empty response means no folders exist; the API does not error on that.
pub(crate) fn fetch_project_groups(api: &Api<'_>) -> Result<Vec<(String, String)>, String> {
    let response = ureq::get(&format!("{}/project/group", api.base))
        .set("Authorization", &api.token_header())
        .set("Accept", "application/json")
        .timeout(Duration::from_secs(10))
        .call()
        .map_err(|error| format!("TickTick project group list failed: {error}"))?;

    let payload: Value = read_response(response, LIST_RESPONSE_MAX).map_err(|error| format!("TickTick project group payload invalid: {error}"))?;
    let groups = payload.as_array().or_else(|| payload["data"].as_array())
        .ok_or("TickTick project group payload is missing the groups array")?;

    let mut result = Vec::new();
    for group in groups {
        let id = group["id"].as_str().unwrap_or_default().to_owned();
        let name = group["name"].as_str().unwrap_or_default().to_owned();
        if !id.is_empty() {
            result.push((id, name));
        }
    }
    Ok(result)
}

pub(crate) fn fetch_project_tasks(api: &Api<'_>, project_id: &str, project_name: &str) -> Result<Vec<TaskEntry>, String> {
    let response = ureq::get(&format!("{}/project/{project_id}/data", api.base))
        .set("Authorization", &api.token_header())
        .set("Accept", "application/json")
        .timeout(Duration::from_secs(10))
        .call()
        .map_err(|error| format!("TickTick tasks for project {project_id} failed: {error}"))?;

    let payload: Value = read_response(response, LIST_RESPONSE_MAX).map_err(|error| format!("TickTick task payload invalid for {project_id}: {error}"))?;
    let tasks = payload["tasks"].as_array().or_else(|| payload["data"]["tasks"].as_array())
        .ok_or("TickTick list payload is missing the tasks array")?;

    Ok(tasks.iter().filter_map(|task| entry_from_task(task, project_id, project_name)).collect())
}

/// The one reliable source of a completed task's status and real `completedTime`. `Ok(None)` means
/// the provider no longer knows the task (deleted, or moved to another list): there is nothing left
/// to verify, so the caller forgets the row instead of asking about it on every poll.
pub(crate) fn fetch_task(api: &Api<'_>, project_id: &str, task_id: &str) -> Result<Option<Value>, String> {
    let response = match ureq::get(&format!("{}/project/{project_id}/task/{task_id}", api.base))
        .set("Authorization", &api.token_header())
        .set("Accept", "application/json")
        .timeout(Duration::from_secs(10))
        .call()
    {
        Ok(response) => response,
        Err(ureq::Error::Status(404 | 410, _)) => return Ok(None),
        Err(error) => return Err(format!("TickTick task lookup failed: {error}")),
    };

    read_response(response, TASK_RESPONSE_MAX).map(Some).map_err(|error| format!("TickTick task payload invalid: {error}"))
}

/// Every task the account finished on `date`, straight from the provider. The open lists say
/// nothing about finished rows, so this is what lets the done group outlive the process: a
/// restarted plugin has no memory of what was completed before it started. The endpoint answers
/// at most 200 rows, filtered on `completedTime` and bounded to the local day.
pub(crate) fn fetch_completed(api: &Api<'_>, date: NaiveDate) -> Result<Vec<Value>, String> {
    let offset = local_offset(date);
    let body = json!({
        "startDate": format!("{date}T00:00:00{offset}"),
        "endDate": format!("{date}T23:59:59{offset}"),
    });
    let response = ureq::AgentBuilder::new().redirects(0).build()
        .post(&format!("{}/task/completed", api.base))
        .set("Authorization", &api.token_header())
        .set("Accept", "application/json")
        .set("Content-Type", "application/json")
        .timeout(Duration::from_secs(10))
        .send_string(&body.to_string())
        .map_err(|error| format!("TickTick completed tasks failed: {error}"))?;
    let payload: Value = read_response(response, LIST_RESPONSE_MAX).map_err(|error| format!("TickTick completed payload invalid: {error}"))?;
    let tasks = payload.as_array()
        .or_else(|| payload["data"].as_array())
        .or_else(|| payload["result"].as_array())
        .ok_or("TickTick completed payload is missing the tasks array")?;
    Ok(tasks.to_vec())
}

fn post_write(api: &Api<'_>, path: &str, body: &Value, action: &str) -> Result<ureq::Response, String> {
    // ureq 2 retries a sent request only for idempotent methods. A fresh agent also avoids
    // the early header-write retry on pooled sockets, and redirects cannot confirm a write.
    let result = ureq::AgentBuilder::new().redirects(0).build()
        .post(&format!("{}{path}", api.base))
        .set("Authorization", &api.token_header())
        .set("Accept", "application/json")
        .set("Content-Type", "application/json")
        .timeout(Duration::from_secs(10))
        .send_string(&body.to_string());
    match result {
        Ok(response) if (200..300).contains(&response.status()) => Ok(response),
        Err(ureq::Error::Status(status @ 400..=499, _)) if status != 408 => {
            Err(format!("TickTick {action} failed with status {status}"))
        }
        // A timeout, lost response or upstream failure can follow a committed write.
        _ => Err("plugin_action_unconfirmed".to_owned()),
    }
}

pub(crate) fn complete_task(api: &Api<'_>, project_id: &str, task_id: &str) -> Result<(), String> {
    let path = format!("/project/{project_id}/task/{task_id}/complete");
    post_write(api, &path, &json!({}), "completion")?;
    Ok(())
}

/// Remove the task outright — the opposite door to `complete_task`: completion closes it for
/// today and keeps the row, deletion takes it out of the provider for good. A 404/410 settles
/// as success: the task is already gone, so a retry after a lost reply lands quietly instead of
/// erroring over a deed already done.
pub(crate) fn delete_task(api: &Api<'_>, project_id: &str, task_id: &str) -> Result<(), String> {
    let result = ureq::AgentBuilder::new().redirects(0).build()
        .delete(&format!("{}/project/{project_id}/task/{task_id}", api.base))
        .set("Authorization", &api.token_header())
        .set("Accept", "application/json")
        .timeout(Duration::from_secs(10))
        .call();
    match result {
        Ok(response) if (200..300).contains(&response.status()) => Ok(()),
        Err(ureq::Error::Status(404 | 410, _)) => Ok(()),
        Err(ureq::Error::Status(status @ 400..=499, _)) if status != 408 => {
            Err(format!("TickTick deletion failed with status {status}"))
        }
        // A timeout, lost response or upstream failure can follow a committed delete.
        _ => Err("plugin_action_unconfirmed".to_owned()),
    }
}

/// Create a task list. A successful status confirms the write even when the optional project
/// body cannot be read; the caller then finds the new id from the provider's project list.
pub(crate) fn create_project(api: &Api<'_>, name: &str) -> Result<Option<Value>, String> {
    let body = json!({"name": name, "viewMode": "list"});
    let response = post_write(api, "/project", &body, "list create")?;
    Ok(read_response(response, TASK_RESPONSE_MAX).ok())
}

/// Rename a task list. The update endpoint patches only the fields it is given, so the provider's
/// colour, view mode and ordering stay as they are.
pub(crate) fn rename_project(api: &Api<'_>, project_id: &str, name: &str) -> Result<(), String> {
    post_write(api, &format!("/project/{project_id}"), &json!({"name": name}), "list rename")?;
    Ok(())
}

/// Remove a task list. A 404/410 settles as success, like task deletion: the list is already
/// gone, so a retry after a lost reply lands quietly instead of erroring over a done deed.
pub(crate) fn delete_project(api: &Api<'_>, project_id: &str) -> Result<(), String> {
    let result = ureq::AgentBuilder::new().redirects(0).build()
        .delete(&format!("{}/project/{project_id}", api.base))
        .set("Authorization", &api.token_header())
        .set("Accept", "application/json")
        .timeout(Duration::from_secs(10))
        .call();
    match result {
        Ok(response) if (200..300).contains(&response.status()) => Ok(()),
        Err(ureq::Error::Status(404 | 410, _)) => Ok(()),
        Err(ureq::Error::Status(status @ 400..=499, _)) if status != 408 => {
            Err(format!("TickTick list deletion failed with status {status}"))
        }
        // A timeout, lost response or upstream failure can follow a committed delete.
        _ => Err("plugin_action_unconfirmed".to_owned()),
    }
}

/// Create a folder (project group). A successful status confirms the write even when the optional
/// folder body cannot be read; the caller then finds the new id from the provider's folder list.
pub(crate) fn create_project_group(api: &Api<'_>, name: &str) -> Result<Option<Value>, String> {
    let response = post_write(api, "/project/group", &json!({"name": name}), "folder create")?;
    Ok(read_response(response, TASK_RESPONSE_MAX).ok())
}

/// Rename a folder. The update endpoint patches only the fields it is given, so the folder's
/// order and view settings stay as the provider holds them.
pub(crate) fn rename_project_group(api: &Api<'_>, group_id: &str, name: &str) -> Result<(), String> {
    post_write(api, &format!("/project/group/{group_id}"), &json!({"name": name}), "folder rename")?;
    Ok(())
}

/// Remove a folder. The provider keeps the folder's lists and turns them ungrouped (the official
/// help centre documents this; the API reference does not). A 404/410 settles as success, like the
/// other deletes: the folder is already gone, so a lost reply does not read as a failure.
pub(crate) fn delete_project_group(api: &Api<'_>, group_id: &str) -> Result<(), String> {
    let result = ureq::AgentBuilder::new().redirects(0).build()
        .delete(&format!("{}/project/group/{group_id}", api.base))
        .set("Authorization", &api.token_header())
        .set("Accept", "application/json")
        .timeout(Duration::from_secs(10))
        .call();
    match result {
        Ok(response) if (200..300).contains(&response.status()) => Ok(()),
        Err(ureq::Error::Status(404 | 410, _)) => Ok(()),
        Err(ureq::Error::Status(status @ 400..=499, _)) if status != 408 => {
            Err(format!("TickTick folder deletion failed with status {status}"))
        }
        _ => Err("plugin_action_unconfirmed".to_owned()),
    }
}

/// Put a list into a folder. `groupId` is the only field sent, so the list's name, colour and
/// ordering stay. The API reference omits the field, but the official CLI writes it to this same
/// endpoint (`project update --group-id`). Clearing it is ignored by the provider (the CLI says
/// so), so there is no ungroup call here — a folder is dissolved instead.
pub(crate) fn move_project_to_group(api: &Api<'_>, project_id: &str, group_id: &str) -> Result<(), String> {
    post_write(api, &format!("/project/{project_id}"), &json!({"groupId": group_id}), "folder move")?;
    Ok(())
}

/// Undo a completion. The update endpoint needs the task's own id in the body as well as the
/// project, otherwise it answers 404 and nothing changes.
pub(crate) fn reopen_task(api: &Api<'_>, project_id: &str, task_id: &str) -> Result<(), String> {
    let body = json!({"id": task_id, "projectId": project_id, "status": 0});
    post_write(api, &format!("/task/{task_id}"), &body, "reopen")?;
    Ok(())
}

/// Quick add goes to the inbox unless a list id is supplied. `priority` is the provider's own
/// scale (0 none, 1 low, 3 medium, 5 high); 0 is sent as-is rather than omitted, so the field's
/// meaning stays one number. A `None` date creates the task without a due date: both date fields
/// are omitted, since an all-day task cannot exist without a day.
pub(crate) fn create_task(api: &Api<'_>, date: Option<NaiveDate>, title: &str, project_id: Option<&str>, priority: i64) -> Result<Option<Value>, String> {
    let mut body = json!({
        "title": title,
        "priority": priority,
    });
    if let Some(date) = date {
        body["dueDate"] = json!(all_day_due(date));
        body["isAllDay"] = json!(true);
    }
    if let Some(project_id) = project_id {
        body["projectId"] = json!(project_id);
    }
    let response = post_write(api, "/task", &body, "create")?;
    // A successful status confirms the write even if the optional task body cannot be read.
    Ok(read_response(response, TASK_RESPONSE_MAX).ok())
}

/// Change the due day, preserving the provider's other task fields. `startDate` is cleared so an
/// old start day cannot keep the task on its previous calendar position. `None` removes both.
pub(crate) fn update_due_date(api: &Api<'_>, project_id: &str, task_id: &str, date: Option<NaiveDate>) -> Result<(), String> {
    let due_date = date.map(all_day_due);
    let body = json!({"id": task_id, "projectId": project_id, "isAllDay": true, "dueDate": due_date, "startDate": Value::Null});
    post_write(api, &format!("/task/{task_id}"), &body, "due date update")?;
    Ok(())
}

/// Replace the task's body text. The update endpoint is a patch: only `content` (or `desc` for a
/// CHECKLIST task, which the caller picks after reading the task's kind) is sent, so dates,
/// priority and everything else stay as the provider holds them. An empty string clears the body —
/// an explicit `null` does not: the endpoint reads it as "no change" and the old text survives
/// (实测 2026-11-29), so a clear must send a real value the provider can store.
pub(crate) fn update_task_body(api: &Api<'_>, project_id: &str, task_id: &str, field: &str, body: &str) -> Result<(), String> {
    let payload = json!({"id": task_id, "projectId": project_id, field: body});
    post_write(api, &format!("/task/{task_id}"), &payload, "detail save")?;
    Ok(())
}

/// Rename the task. The update endpoint is a patch like `update_task_body`: only `title` is sent,
/// so dates, priority and the body stay as the provider holds them. An empty string would clear
/// the title the way a cleared body clears the text, but the provider rejects it (实测
/// 2026-12-10), so a rename only reaches this endpoint with a non-empty name — the caller
/// checks that before calling.
pub(crate) fn rename_task(api: &Api<'_>, project_id: &str, task_id: &str, title: &str) -> Result<(), String> {
    let payload = json!({"id": task_id, "projectId": project_id, "title": title});
    post_write(api, &format!("/task/{task_id}"), &payload, "title update")?;
    Ok(())
}

/// Set the task's due day together with a wall-clock time, or as all-day when `time` is `None`.
/// The timestamp carries the machine's own offset like `all_day_due`, so the time the user
/// picked survives the provider's UTC storage; `startDate` is cleared as in `update_due_date`.
pub(crate) fn update_task_time(api: &Api<'_>, project_id: &str, task_id: &str, date: NaiveDate, time: Option<NaiveTime>) -> Result<(), String> {
    let body = timed_task_patch(project_id, task_id, date, time);
    post_write(api, &format!("/task/{task_id}"), &body, "time update")?;
    Ok(())
}

fn timed_task_patch(project_id: &str, task_id: &str, date: NaiveDate, time: Option<NaiveTime>) -> Value {
    let due_date = match time {
        Some(time) => format!("{date}T{time}{}", local_offset(date)),
        None => all_day_due(date),
    };
    json!({"id": task_id, "projectId": project_id, "isAllDay": time.is_none(), "dueDate": due_date, "startDate": Value::Null})
}

pub(crate) fn update_schedule(api: &Api<'_>, project_id: &str, task_id: &str, date: NaiveDate, time: Option<NaiveTime>, repeat: (&str, &str)) -> Result<(), String> {
    let (from, rule) = repeat;
    let mut body = timed_task_patch(project_id, task_id, date, time);
    body["repeatFlag"] = json!(rule);
    body["repeatFrom"] = json!(from);
    post_write(api, &format!("/task/{task_id}"), &body, "schedule update")?;
    Ok(())
}

/// Move a task to another list. The endpoint takes an array of move operations even for one
/// task; `to_project_id` may be the special inbox id. A list that no longer exists fails the
/// write normally, so the row stays where it was.
pub(crate) fn move_task(api: &Api<'_>, from_project_id: &str, task_id: &str, to_project_id: &str) -> Result<(), String> {
    let body = json!([{
        "fromProjectId": from_project_id,
        "toProjectId": to_project_id,
        "taskId": task_id,
    }]);
    post_write(api, "/task/move", &body, "move")?;
    Ok(())
}

/// Set or clear the recurrence rule. `rule` is the raw RRULE / ERULE string, `from` the anchor
/// (`"0"` due date, `"1"` completion time, `"2"` provider default — `repeatFrom` is missing from
/// the provider's own docs but works, 实测 2026-11-29). Clearing sends `""`: the endpoint ignores
/// a `null` outright — answers 200 but changes nothing, even in a full-object update (实测
/// 2026-11-29) — while `""` is stored and the provider reads it as "no repeat": completing such a
/// task closes it without spawning the next occurrence, like any non-repeating task (实测
/// 2026-11-29). (`content` is the opposite: its `""` would be stored as text; see `update_task_body`.)
pub(crate) fn update_repeat(api: &Api<'_>, project_id: &str, task_id: &str, rule: Option<&str>, from: Option<&str>) -> Result<(), String> {
    let mut body = json!({"id": task_id, "projectId": project_id});
    match rule {
        Some(rule) => {
            body["repeatFlag"] = json!(rule);
            body["repeatFrom"] = json!(from);
        }
        // An empty string is the only value the endpoint stores; a `null` is dropped on the floor.
        None => body["repeatFlag"] = json!(""),
    }
    post_write(api, &format!("/task/{task_id}"), &body, "repeat update")?;
    Ok(())
}

/// The `+HHMM` offset at `date`'s local midnight, so an all-day task keeps its calendar day on
/// either side of UTC. A hard-coded `+0000` would write 00:00 UTC, which is the previous day west
/// of UTC once the provider turns the instant back into local time.
fn local_offset(date: NaiveDate) -> String {
    let offset = Local
        .from_local_datetime(&date.and_time(NaiveTime::MIN))
        .single()
        .map(|dt| dt.offset().fix())
        .unwrap_or_else(|| Local::now().offset().fix());
    let seconds = offset.local_minus_utc();
    let sign = if seconds < 0 { '-' } else { '+' };
    let minutes = seconds.unsigned_abs() / 60;
    format!("{sign}{:02}{:02}", minutes / 60, minutes % 60)
}

/// The `dueDate` string for a new all-day task due on `date`.
pub(crate) fn all_day_due(date: NaiveDate) -> String {
    format!("{date}T00:00:00{}", local_offset(date))
}
