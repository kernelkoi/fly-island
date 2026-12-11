// Task rows as the plugin remembers them, and the provider fields they come from.

use chrono::{DateTime, Local, NaiveDate, NaiveTime, TimeZone};
use fly_island_plugin_sdk::Value;
use std::collections::{HashMap, HashSet, VecDeque};
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Clone, Debug)]
pub(crate) struct TaskEntry {
    pub(crate) id: String,
    pub(crate) project_id: String,
    pub(crate) project_name: String,
    pub(crate) title: String,
    pub(crate) due_date: Option<NaiveDate>,
    /// The instant a timed task comes due; `None` for an all-day task or no due date at all.
    /// The day alone cannot tell a 09:00 task from a 23:00 one, so the list groups by this.
    pub(crate) due_at: Option<i64>,
    pub(crate) modified_at: i64,
    pub(crate) repeat_flag: bool,
    /// The provider's own recurrence rule string ("RRULE:…"/"ERULE:…"); `None` when the task
    /// does not repeat. The row publishes it raw — the wording stays with the frontend.
    pub(crate) repeat_rule: Option<String>,
    /// What the repetition counts from: "0" due date, "1" completion time, "2" default. `None`
    /// keeps the row from claiming an anchor the provider did not name.
    pub(crate) repeat_from: Option<String>,
    /// The provider's own importance: 0 none, 1 low, 3 medium, 5 high.
    pub(crate) priority: i64,
    /// Set when the provider itself reports the task as done (the list endpoint normally hides
    /// those rows, so this is the rare case where `/data` hands us one anyway).
    pub(crate) completed_at: Option<i64>,
}

/// A task the provider confirmed as completed today. The row keeps what it needs to be drawn
/// after the task stops appearing in the open list.
#[derive(Clone, Debug)]
pub(crate) struct DoneEntry {
    /// "project:task", the id the open row used, so the UI unmounts one and mounts the other.
    pub(crate) key: String,
    pub(crate) project_id: String,
    pub(crate) task_id: String,
    pub(crate) project_name: String,
    pub(crate) title: String,
    pub(crate) due_date: Option<NaiveDate>,
    pub(crate) due_at: Option<i64>,
    pub(crate) repeat_flag: bool,
    /// Kept so undoing the completion restores a row the repeat editor already understands.
    pub(crate) repeat_rule: Option<String>,
    pub(crate) repeat_from: Option<String>,
    pub(crate) priority: i64,
    pub(crate) completed_at: i64,
}

impl DoneEntry {
    pub(crate) fn from_task(task: &TaskEntry, completed_at: i64) -> Self {
        Self {
            key: format!("{}:{}", task.project_id, task.id),
            project_id: task.project_id.clone(),
            task_id: task.id.clone(),
            project_name: task.project_name.clone(),
            title: task.title.clone(),
            due_date: task.due_date,
            due_at: task.due_at,
            repeat_flag: task.repeat_flag,
            repeat_rule: task.repeat_rule.clone(),
            repeat_from: task.repeat_from.clone(),
            priority: task.priority,
            completed_at,
        }
    }
}

const DETAIL_COUNT_LIMIT: usize = 32;
const DETAIL_CACHE_BYTES: usize = 1024 * 1024;
// The SDK's 256 KiB line limit includes the JSON-RPC envelope, numeric id and newline.
const DETAIL_REPLY_BYTES: usize = 256 * 1024 - 128;

struct CachedDetail {
    key: String,
    payload: Value,
    bytes: usize,
    // The open row's modified_at when we fetched or saved the payload.
    read_at: i64,
}

/// Ordered from least to most recently opened or saved. With at most 32 entries, scans are cheap.
#[derive(Default)]
pub(crate) struct DetailCache(VecDeque<CachedDetail>);

impl DetailCache {
    fn take(&mut self, key: &str) -> Option<CachedDetail> {
        let index = self.0.iter().position(|detail| detail.key == key)?;
        self.0.remove(index)
    }

    pub(crate) fn remove(&mut self, key: &str) -> bool {
        self.take(key).is_some()
    }

    pub(crate) fn open(&mut self, key: &str, is_current: impl FnOnce(i64) -> bool) -> Option<Value> {
        let detail = self.take(key).filter(|detail| is_current(detail.read_at))?;
        let payload = detail.payload.clone();
        self.0.push_back(detail);
        Some(payload)
    }

    pub(crate) fn insert(&mut self, key: String, payload: &Value, read_at: i64) -> Result<(), String> {
        self.remove(&key);
        let bytes = payload.to_string().len();
        if bytes > DETAIL_REPLY_BYTES {
            return Err("TickTick task detail is too large to display".to_owned());
        }
        let mut total_bytes = bytes + self.0.iter().map(|detail| detail.bytes).sum::<usize>();
        while self.0.len() >= DETAIL_COUNT_LIMIT || total_bytes > DETAIL_CACHE_BYTES {
            let Some(oldest) = self.0.pop_front() else { break };
            total_bytes -= oldest.bytes;
        }
        self.0.push_back(CachedDetail { key, payload: payload.clone(), bytes, read_at });
        Ok(())
    }

    pub(crate) fn iter(&self) -> impl Iterator<Item = (&str, &Value, i64)> {
        self.0.iter().map(|detail| (detail.key.as_str(), &detail.payload, detail.read_at))
    }

    pub(crate) fn retain_current(&mut self, last_open: &HashMap<String, TaskEntry>, done: &[DoneEntry]) {
        self.0.retain(|detail| detail_is_current(&detail.key, detail.read_at, last_open, done));
    }
}

/// Open rows use their modification time. Completed rows keep their last readable detail.
pub(crate) fn detail_is_current(
    key: &str,
    read_at: i64,
    last_open: &HashMap<String, TaskEntry>,
    done: &[DoneEntry],
) -> bool {
    last_open.get(key).is_some_and(|entry| entry.modified_at == read_at)
        || done.iter().any(|entry| entry.key == key)
}

/// A task list the provider returned, whether or not it has open rows. The page's filter and
/// manager show these, so a list that is still empty is not invisible.
#[derive(Clone, Debug)]
pub(crate) struct ProjectList {
    pub(crate) id: String,
    pub(crate) name: String,
    /// The folder (project group) this list sits under, if any. `None` for ungrouped lists.
    pub(crate) group_id: Option<String>,
    /// The folder's display name. A folder deleted in the provider leaves the id dangling;
    /// the frontend keeps showing the last known name, so the row never regresses to
    /// "未分组" over a transient group-read failure.
    pub(crate) group_name: Option<String>,
}

/// A folder (project group) the account holds. Names its lists; carries no tasks of its own.
#[derive(Clone, Debug)]
pub(crate) struct ProjectGroup {
    pub(crate) id: String,
    pub(crate) name: String,
}

/// What the plugin remembers between polls. The list endpoint never returns completed tasks, so
/// the done group comes from two places: rows this process watched vanish (verified one by one),
/// and the provider's own list of today's completions (`fetch_completed`), which is what keeps the
/// group intact across a restart.
#[derive(Default)]
pub(crate) struct PluginState {
    pub(crate) last_open: HashMap<String, TaskEntry>,
    pub(crate) done: Vec<DoneEntry>,
    /// Keys the user undid or deleted here. The provider may still report them completed for a
    /// moment; until it stops, the completed list must not put them back into the done group.
    pub(crate) ignored_done: HashSet<String>,
    /// Recently read details, keyed by "project:task".
    pub(crate) detail: DetailCache,
    /// Failed lookups per vanished row, dropped once the row settles or `VERIFY_RETRIES` is hit.
    pub(crate) verify_misses: HashMap<String, u8>,
    /// Keys of the open rows in the last published snapshot. `last_open` also holds vanished rows
    /// still waiting for a reply, which must not come back to the page when an action republishes.
    pub(crate) published: HashSet<String>,
    /// Lists the last poll could not read. Their rows stay in memory here, but after a restart
    /// there is no memory: the host carries what it last showed when these ids are published.
    pub(crate) failed_lists: HashSet<String>,
    /// The connected host advertised that it carries rows for `failed_lists` itself. Set from
    /// the reserved settings key on every poll and action; older hosts never send it.
    pub(crate) host_failed_lists: bool,
    pub(crate) host_task_actions_v2: bool,
    /// The connected host accepts `create.none.<title>`: a new task with no due date.
    pub(crate) host_task_actions_v3: bool,
    /// The provider's task lists, empty ones included. Sorted by id so a publish is stable.
    pub(crate) lists: Vec<ProjectList>,
    /// The provider's folders, empty ones included. Sorted by id so a publish is stable.
    pub(crate) groups: Vec<ProjectGroup>,
    /// The connected host accepts `taskLists` and list management actions.
    pub(crate) host_task_lists: bool,
    /// The connected host accepts `taskGroups` / `groupedTaskLists`: folders as display groupings.
    /// Older hosts reject the field over the whole snapshot.
    pub(crate) host_task_groups: bool,
    /// The connected host accepts folder management namespaces (`folder.create.` / `folder.rename.`
    /// / `folder.delete.`) and `list.group.` in `taskListActions`; older hosts cap the published
    /// list at three and reject the whole snapshot over the extra ones.
    pub(crate) host_folder_actions: bool,
    /// The connected host accepts a ninth row namespace (`move.<清单>.<任务>.`); older hosts
    /// reject the whole snapshot over it, so it is only published when advertised.
    pub(crate) host_task_move: bool,
    /// The connected host accepts a tenth row namespace (`name.<清单>.<任务>.`); older hosts
    /// reject the whole snapshot over it, so it is only published when advertised.
    pub(crate) host_task_rename: bool,
}

pub(crate) fn now_millis() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

pub(crate) fn local_date_of(millis: i64) -> Option<NaiveDate> {
    Local.timestamp_millis_opt(millis).single().map(|dt| dt.date_naive())
}

/// 滴答 API 的时间字段可能是毫秒数或带时区的 ISO 字符串，统一成 Unix 毫秒。
pub(crate) fn parse_epoch_millis(value: &Value) -> Option<i64> {
    if let Some(seconds_or_millis) = value.as_i64() {
        return Some(if seconds_or_millis < 10_000_000_000 {
            seconds_or_millis.saturating_mul(1000)
        } else {
            seconds_or_millis
        });
    }
    let raw = value.as_str()?;
    if let Ok(dt) = DateTime::parse_from_str(raw.trim(), "%Y-%m-%dT%H:%M:%S%.f%z") {
        return Some(dt.timestamp_millis());
    }
    if let Ok(dt) = DateTime::parse_from_str(raw.trim(), "%Y-%m-%dT%H:%M:%S%z") {
        return Some(dt.timestamp_millis());
    }
    None
}

pub(crate) fn parse_local_due_datetime(raw: &str) -> Option<DateTime<Local>> {
    DateTime::parse_from_rfc3339(raw)
        .or_else(|_| DateTime::parse_from_str(raw, "%Y-%m-%dT%H:%M:%S%.f%z"))
        .or_else(|_| DateTime::parse_from_str(raw, "%Y-%m-%dT%H:%M:%S%z"))
        .ok()
        .map(|dt| dt.with_timezone(&Local))
}

pub(crate) fn parse_local_due_date(raw: &str) -> Option<NaiveDate> {
    let raw = raw.trim();
    NaiveDate::parse_from_str(raw, "%Y-%m-%d")
        .ok()
        .or_else(|| parse_local_due_datetime(raw).map(|dt| dt.date_naive()))
}

/// A due field as the two readings the list needs: the local calendar day, and the instant a timed
/// task comes due. An all-day task owns its whole day, so it has no clock to compare; without the
/// provider's `isAllDay` flag a timestamp is timed.
fn parse_due_field(raw: &str, all_day: Option<bool>) -> Option<(NaiveDate, Option<i64>)> {
    let raw = raw.trim();
    if let Ok(date) = NaiveDate::parse_from_str(raw, "%Y-%m-%d") {
        return Some((date, None));
    }
    let at = parse_local_due_datetime(raw)?;
    let timed = !all_day.unwrap_or(false);
    Some((at.date_naive(), timed.then(|| at.timestamp_millis())))
}

/// The instant of a local wall-clock day and time, for rows updated in memory after a write.
pub(crate) fn local_due_millis(date: NaiveDate, time: NaiveTime) -> Option<i64> {
    Local.from_local_datetime(&date.and_time(time)).single().map(|dt| dt.timestamp_millis())
}

pub(crate) fn detail_due_time(task: &Value) -> Option<String> {
    let due = task["dueDate"].as_str()?.trim();
    match all_day_flag(task) {
        Some(true) => parse_local_due_date(due).map(|_| "allday".to_owned()),
        Some(false) => parse_local_due_datetime(due).map(|dt| dt.format("%H:%M").to_string()),
        // A date without a clock can represent an all-day task even without the flag.
        None => NaiveDate::parse_from_str(due, "%Y-%m-%d").ok().map(|_| "allday".to_owned()),
    }
}

/// The row's calendar group. A timed task turns overdue the moment its clock passes, even on the
/// same day; an all-day task is due for its whole day. Recurrence does not change the group: an
/// uncompleted occurrence in the past is overdue, and the rule only describes the next one. (The
/// provider has no separate "anchor" field — `dueDate` is the occurrence itself, verified against
/// the real account: every past-due repeating task had simply not been completed.)
pub(crate) fn task_bucket_at(due_date: Option<NaiveDate>, due_at: Option<i64>, now_millis: i64, today: NaiveDate) -> &'static str {
    let Some(due) = due_date else {
        return "future";
    };
    if due_at.is_some_and(|at| at < now_millis) || due < today {
        "overdue"
    } else if due == today {
        "today"
    } else {
        "future"
    }
}

pub(crate) fn parse_repeat_flag(task: &Value) -> bool {
    task["repeatFlag"].as_bool().unwrap_or(false)
        || task["repeatFlag"].as_i64().is_some_and(|v| v != 0)
        || task["repeatFlag"].as_str().is_some_and(|v| !v.trim().is_empty() && v != "0")
}

/// The recurrence rule a row's editor shows and modifies, exactly as the provider holds it.
/// Only the shapes the host accepts go out (`RRULE:`/`ERULE:` prefix): the host rejects a whole
/// publish over one invalid field, so a legacy or nonstandard flag value must publish as absent
/// instead of taking every row of the page down with it.
pub(crate) fn parse_repeat_rule(task: &Value) -> Option<String> {
    let rule = task["repeatFlag"].as_str()?.trim();
    (rule.starts_with("RRULE:") || rule.starts_with("ERULE:")).then(|| rule.to_owned())
}

/// The rule's anchor, normalized to the three values the write path accepts; anything else
/// publishes as absent rather than as a value the editor would put back verbatim.
pub(crate) fn parse_repeat_from(task: &Value) -> Option<String> {
    let from = task["repeatFrom"].as_str()?.trim();
    matches!(from, "0" | "1" | "2").then(|| from.to_owned())
}

pub(crate) fn pretty_task_title(task: &Value) -> String {
    // A blank string still counts as `Some`, so the fallback must skip it: a task whose title
    // lives in its body shows that body, and after the body is cleared nothing invents a name.
    task["title"].as_str().filter(|title| !title.trim().is_empty())
        .or_else(|| task["content"].as_str())
        .unwrap_or("Untitled task")
        .to_owned()
}

/// The list a row shows, if it has one. The inbox is a pseudo list the UI names in the user's
/// language, so its rows go nameless; an unnamed list falls back to the app name.
pub(crate) fn list_name(project_id: &str, project_name: &str) -> Option<String> {
    if project_id == "inbox" {
        None
    } else if project_name.trim().is_empty() {
        Some("TickTick".to_owned())
    } else {
        Some(project_name.to_owned())
    }
}

/// `isAllDay` as the list endpoint sends it (a bool). The completed-tasks endpoint has been seen
/// sending it as a string, so both readings are accepted rather than mistaking an all-day task
/// for a timed one.
fn all_day_flag(task: &Value) -> Option<bool> {
    task["isAllDay"].as_bool()
        .or_else(|| task["isAllDay"].as_str().map(|value| value.eq_ignore_ascii_case("true")))
}

/// One task row's worth of data, or `None` for notes, nameless tasks and other non-tasks.
pub(crate) fn entry_from_task(task: &Value, project_id: &str, project_name: &str) -> Option<TaskEntry> {
    if task["kind"].as_str().is_some_and(|kind| kind.eq_ignore_ascii_case("note")) {
        return None;
    }
    let task_id = task["id"].as_str().filter(|id| !id.is_empty())?.to_owned();
    let title = pretty_task_title(task);
    if title.trim().is_empty() {
        return None;
    }
    let all_day = all_day_flag(task);
    let due = task["dueDate"].as_str().and_then(|raw| parse_due_field(raw, all_day)).or_else(|| {
        task["startDate"].as_str().and_then(|raw| parse_due_field(raw, all_day))
    });
    let (due_date, due_at) = due.map_or((None, None), |(date, at)| (Some(date), at));
    let modified_at = parse_epoch_millis(&task["modifiedTime"])
        .or_else(|| parse_epoch_millis(&task["createdTime"]))
        .unwrap_or_else(now_millis);
    // `status != 0` means done. The timing is what tells us whether it belongs to today's group;
    // swallowing these rows would hide a completed to-do the moment the list endpoint returns it.
    let completed_at = (task["status"].as_i64().unwrap_or(0) != 0)
        .then(|| parse_epoch_millis(&task["completedTime"]).or(Some(modified_at)))
        .flatten();

    Some(TaskEntry {
        id: task_id,
        project_id: project_id.to_owned(),
        project_name: project_name.to_owned(),
        title,
        due_date,
        due_at,
        modified_at,
        repeat_flag: parse_repeat_flag(task),
        repeat_rule: parse_repeat_rule(task),
        repeat_from: parse_repeat_from(task),
        priority: parse_priority(task),
        completed_at,
    })
}

/// The provider's importance: 0 none, 1 low, 3 medium, 5 high. Anything else is treated as none,
/// so an unexpected value never invents a level the UI has no word for.
pub(crate) fn parse_priority(task: &Value) -> i64 {
    match task["priority"].as_i64() {
        Some(1) => 1,
        Some(3) => 3,
        Some(5) => 5,
        _ => 0,
    }
}
