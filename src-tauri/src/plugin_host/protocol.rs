use serde::{Deserialize, Serialize};
use serde_json::Value;
use super::manifest::Manifest;

pub const MAX_LINE: usize = 256 * 1024;

#[derive(Clone, Default, Debug, Deserialize, Serialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Contributions {
    #[serde(default)]
    pub quota: Vec<Quota>,
    #[serde(default)]
    pub sessions: Vec<Session>,
    #[serde(default)]
    pub notifications: Vec<Notification>,
    /// The plugin's own island page; null when it has nothing to show.
    #[serde(default)]
    pub panel: Option<Panel>,
    /// The plugin can turn a `create.<YYYY-MM-DD>.<title>` action into a new row.
    #[serde(default)]
    pub composer: bool,
    #[serde(default, rename = "composerPriority", skip_serializing_if = "is_false")]
    pub composer_priority: bool,
    /// The plugin accepts `create.none.<title>`: a new task with no due date. Only sent to a
    /// host that advertised `_host-task-actions-v3`; older hosts reject the field.
    #[serde(default, rename = "composerUndated", skip_serializing_if = "is_false")]
    pub composer_undated: bool,
    /// The rows are the last successful snapshot: the refresh that produced them failed, so
    /// the UI shows them with a failure note instead of mistaking them for fresh.
    #[serde(default)]
    pub stale: bool,
    /// Task lists whose read failed in this snapshot. Only sent to a host that advertised
    /// support: the host then keeps the rows it last confirmed for those lists, which a
    /// restarted plugin has no memory of. Wire-only; older hosts reject the field.
    #[serde(default, rename = "failedTaskLists")]
    pub failed_task_lists: Vec<String>,
    /// Confirmed deletions excluded from failed-list carryover. Wire-only.
    #[serde(default, rename = "removedTaskIds", skip_serializing)]
    pub removed_task_ids: Vec<String>,
    /// Every task list the plugin knows, including lists with no open rows. The page's list
    /// filter and manager read these, so an empty list still exists there. Only sent to a host
    /// that advertised `_host-task-lists`; older hosts reject the field.
    #[serde(default, rename = "taskLists")]
    pub task_lists: Vec<TaskList>,
    /// Action id prefixes for list management (create, rename, delete) and folder management
    /// (create, rename, delete, move a list into a folder). A submitted id must start with one of
    /// these. Publish it together with `taskLists`; wire-only otherwise.
    #[serde(default, rename = "taskListActions")]
    pub task_list_actions: Vec<String>,
    /// Folders (project groups) the plugin accounts for, with the lists that sit under them.
    /// Only sent to a host that advertised `_host-task-groups`; older hosts reject the fields.
    #[serde(default, rename = "taskGroups")]
    pub task_groups: Vec<TaskGroup>,
    /// Lists carrying their folder membership: group id plus the group's name. Lists with no
    /// folder stay in `taskLists` only, so an ungrouped account is unchanged.
    #[serde(default, rename = "groupedTaskLists")]
    pub grouped_task_lists: Vec<GroupedTaskList>,
}

/// A task list's identity and name, without its rows: the row cap must not hide a list.
#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct TaskList {
    pub id: String,
    pub name: String,
}

/// A folder (project group): it groups lists, it holds no tasks of its own.
#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct TaskGroup {
    pub id: String,
    pub name: String,
}

/// A list inside a folder. `group_name` is the folder's display name; it lets the page render
/// the grouping without a second lookup when the folder id is known.
#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GroupedTaskList {
    pub id: String,
    pub name: String,
    pub group_id: String,
    pub group_name: String,
}

fn is_false(value: &bool) -> bool { !value }

/// What a plugin's island page shows. The host draws it with its own components: no HTML,
/// no styles and no images come from the plugin.
#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Panel {
    /// One line at the top, such as "专注中" or "2 个设备".
    pub headline: String,
    /// A quieter second line; null when there is nothing to add.
    pub note: Option<String>,
    /// The entries, each a title and at most a percentage or a deadline.
    #[serde(default)]
    pub rows: Vec<PanelRow>,
    /// Ids of the plugin's declared actions to offer as buttons.
    #[serde(default)]
    pub actions: Vec<String>,
    /// The subset of `actions` the page shows; null shows all of them. A plugin keeps actions
    /// its own windows offer (a break window's postpone and skip) in `actions` and leaves them
    /// out here, so the page and the window can offer different ones from one payload.
    #[serde(default)]
    pub island_actions: Option<Vec<String>>,
    /// A dot on the page's button, for something the user should look at (a break is due,
    /// a battery is low) without a notification.
    #[serde(default)]
    pub attention: bool,
    /// The page's event is over (Eye Care's break ran its full length): it stays on screen
    /// without actions, waiting for the user. Absent in panels written before it existed.
    #[serde(default)]
    pub done: bool,
}

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct PanelRow {
    pub id: String,
    pub title: String,
    /// A short line under the title.
    pub detail: Option<String>,
    /// A 0–100 bar under the title, when the entry measures something.
    pub percent: Option<f64>,
    /// Unix milliseconds the host counts down to, when the entry is a deadline.
    pub countdown_to: Option<i64>,
    /// Unix milliseconds the host counts up from, when the entry is a running total (Eye Care's
    /// break counting its rest up). Never combined with a deadline or a fixed duration.
    #[serde(default)]
    pub count_up_from: Option<i64>,
    /// Milliseconds of a fixed duration the host shows as it is, when the entry stopped counting:
    /// a held timer's remaining time or a finished round's total. Never combined with a deadline.
    #[serde(default)]
    pub duration_ms: Option<i64>,
    /// Milliseconds the running timer spans, so the host can move the bar on the same tick as
    /// the digits rather than on the plugin's publish. Only with a deadline or a running total.
    #[serde(default)]
    pub total_ms: Option<i64>,
    /// "normal", "warning" or "danger"; anything else reads as normal.
    pub tone: Option<String>,
}

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Quota {
    pub id: String,
    pub label: String,
    pub remaining_percent: Option<f64>,
    pub secondary_percent: Option<f64>,
    pub balance: Option<String>,
    pub resets_at: Option<i64>,
    pub updated_at: i64,
}

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Session {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub detail: Option<String>,
    /// "agent" (the default) is an AI agent session listed on the Agent page; "task" is a
    /// to-do-like row the plugin page lists instead.
    #[serde(default)]
    pub kind: Option<String>,
    /// Local calendar day ("YYYY-MM-DD") a task row belongs on; agent sessions leave it null.
    #[serde(default)]
    pub due: Option<String>,
    /// Provider list id a task row belongs to. The composer uses it to target the filtered
    /// list instead of the provider's default inbox.
    #[serde(default)]
    pub list_id: Option<String>,
    /// A repeating task. Its `due` is the current occurrence, not a display anchor: a past one is
    /// overdue like any other task, and the rule only decides what the next occurrence would be.
    #[serde(default)]
    pub repeat: bool,
    /// The provider's own recurrence rule ("RRULE:…"/"ERULE:…") of a repeating task row, for an
    /// editor that shows and modifies the actual rule; absent when the task does not repeat.
    #[serde(default)]
    pub repeat_rule: Option<String>,
    /// What the repetition counts from: "0" the due date, "1" the completion time, "2" the
    /// provider default. Absent when the row does not name an anchor.
    #[serde(default)]
    pub repeat_from: Option<String>,
    /// The provider's own importance for a task row (0 = none). The UI decides how to show it.
    #[serde(default)]
    pub priority: Option<i64>,
    /// The calendar group a task row belongs on: "overdue", "today" or "future" (which also
    /// covers a row without a day). Agent sessions leave it null.
    #[serde(default)]
    pub bucket: Option<String>,
    pub cwd: Option<String>,
    pub status: String,
    pub updated_at: i64,
    pub action: Option<String>,
    /// Action id prefixes this row also accepts, for editing its fields rather than completing
    /// it (a due-day editor needs one id per day, a rename needs the new title). A submitted id
    /// must start with one of these. Prefixes end with `.`, so a shorter id cannot be matched by
    /// accident.
    #[serde(default)]
    pub action_prefixes: Vec<String>,
}

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Notification {
    pub id: String,
    pub source_id: String,
    pub app_name: String,
    pub icon: String,
    pub title: String,
    pub body: String,
    pub received_at: i64,
    pub action: Option<String>,
}

pub fn parse_publish(line: &str, manifest: &Manifest) -> Result<Option<Contributions>, String> {
    if line.len() > MAX_LINE { return Err("RPC line too large".into()); }
    let v: Value = serde_json::from_str(line).map_err(|_| "Invalid JSON-RPC".to_owned())?;
    if v["jsonrpc"] != "2.0" || !v.is_object() { return Err("Invalid JSON-RPC version".into()); }
    if v.get("id").is_some() {
        if v.get("result").is_some() != v.get("error").is_some() { return Ok(None); }
        return Err("Invalid RPC response".into());
    }
    if v["method"] != "publish" { return Err("Unsupported plugin method".into()); }
    // The serde text names the offending field; the payload itself (task titles, paths) stays out of the log.
    let c: Contributions = serde_json::from_value(v["params"].clone()).map_err(|e| format!("Invalid contribution: {e}"))?;
    if c.quota.len() > 32 || c.sessions.len() > 200 || c.notifications.len() > 100
        || c.panel.as_ref().is_some_and(|p| p.rows.len() > 16 || p.actions.len() > 4)
        || (!c.quota.is_empty() && !manifest.contributes.iter().any(|p| p == "quota"))
        || (!c.sessions.is_empty() && !manifest.contributes.iter().any(|p| p == "sessions"))
        || (!c.notifications.is_empty() && !manifest.contributes.iter().any(|p| p == "notifications"))
        || (c.panel.is_some() && !manifest.contributes.iter().any(|p| p == "panel")) {
        return Err("Undeclared or excessive contributions".into());
    }
    let text = |s: &str| s.len() <= 4096 && !s.contains('\0');
    let option = |value: &Option<String>| value.as_deref().is_none_or(text);
    let action = option;
    // A prefix is a namespace, not a whole id: it must end at a dot so `due.p.t.` cannot
    // authorize `due.p.t2.…`. One per editable field is plenty; more is a plugin bug. The
    // ninth slot is the task's move namespace and the tenth its rename, both only published to
    // a host that advertised them.
    let prefix = |value: &str| value.len() <= 256 && value.ends_with('.') && !value.contains('\0');
    let unique = |ids: Vec<&str>| {
        let mut seen = std::collections::HashSet::new();
        ids.into_iter().all(|id| !id.is_empty() && seen.insert(id))
    };
    let percent = |p: Option<f64>| p.is_none_or(|v| v.is_finite() && (0.0..=100.0).contains(&v));
    let iso_date = |value: &str| {
        let bytes = value.as_bytes();
        value.len() == 10
            && bytes[4] == b'-'
            && bytes[7] == b'-'
            && bytes.iter().enumerate().all(|(index, byte)| {
                if index == 4 || index == 7 { *byte == b'-' } else { byte.is_ascii_digit() }
            })
            && value[5..7].parse::<u32>().is_ok_and(|month| (1..=12).contains(&month))
            && value[8..10].parse::<u32>().is_ok_and(|day| (1..=31).contains(&day))
    };
    if c.quota.iter().any(|q| !text(&q.id) || !text(&q.label) || !percent(q.remaining_percent) || !percent(q.secondary_percent) || q.balance.as_deref().is_some_and(|b| !text(b)))
        || c.sessions.iter().any(|s| !text(&s.id) || !text(&s.title) || !action(&s.action) || !option(&s.detail) || !["running", "waiting", "completed"].contains(&s.status.as_str()) || s.cwd.as_deref().is_some_and(|v| !text(v)) || s.kind.as_deref().is_some_and(|k| k != "agent" && k != "task") || s.due.as_deref().is_some_and(|v| !iso_date(v)) || s.list_id.as_deref().is_some_and(|v| !text(v)) || s.priority.is_some_and(|p| !(0..=5).contains(&p)) || s.bucket.as_deref().is_some_and(|v| !["overdue", "today", "future"].contains(&v)) || s.repeat_rule.as_deref().is_some_and(|v| !text(v) || !(v.starts_with("RRULE:") || v.starts_with("ERULE:"))) || s.repeat_from.as_deref().is_some_and(|v| !["0", "1", "2"].contains(&v)) || s.action_prefixes.len() > 10 || s.action_prefixes.iter().any(|v| !prefix(v)))
        || c.notifications.iter().any(|n| !action(&n.action) || [&n.id, &n.source_id, &n.app_name, &n.icon, &n.title, &n.body].iter().any(|s| !text(s)))
        || !unique(c.quota.iter().map(|q| q.id.as_str()).collect())
        || !unique(c.sessions.iter().map(|s| s.id.as_str()).collect())
        || !unique(c.notifications.iter().map(|n| n.id.as_str()).collect())
        // One id per failed list, bounded like the rows themselves: a plugin names the lists it
        // could not read, and the host matches them against rows it already has.
        || c.failed_task_lists.len() > 200
        || c.failed_task_lists.iter().any(|list| !text(list) || list.is_empty())
        || !unique(c.failed_task_lists.iter().map(String::as_str).collect())
        || c.removed_task_ids.len() > 200
        || c.removed_task_ids.iter().any(|id| !text(id))
        || !unique(c.removed_task_ids.iter().map(String::as_str).collect())
        // Lists are task-list metadata: they come with the same contribution as their rows, and
        // a manager needs an id and a name it can show for every one of them.
        || (!c.task_lists.is_empty() && !manifest.contributes.iter().any(|p| p == "sessions"))
        || c.task_lists.len() > 200
        || c.task_lists.iter().any(|list| list.id.is_empty() || list.name.is_empty() || !text(&list.id) || !text(&list.name))
        || !unique(c.task_lists.iter().map(|list| list.id.as_str()).collect())
        || c.task_list_actions.len() > 7
        || c.task_list_actions.iter().any(|value| !prefix(value))
        || !unique(c.task_list_actions.iter().map(String::as_str).collect())
        || (c.composer_priority && !c.composer)
        || (c.composer_undated && !c.composer) {
        return Err("Invalid contribution fields".into());
    }
    if let Some(panel) = &c.panel {
        let declared = |id: &str| manifest.actions.iter().any(|a| a.id == id);
        if !text(&panel.headline) || panel.note.as_deref().is_some_and(|note| !text(note))
            || panel.rows.iter().any(|r| {
                !text(&r.id) || !text(&r.title) || r.detail.as_deref().is_some_and(|detail| !text(detail))
                    || !percent(r.percent)
                    || r.countdown_to.is_some_and(|deadline| deadline <= 0)
                    || r.count_up_from.is_some_and(|from| from <= 0 || r.countdown_to.is_some() || r.duration_ms.is_some())
                    || r.duration_ms.is_some_and(|total| total < 0 || r.countdown_to.is_some())
                    || r.total_ms.is_some_and(|total| total <= 0
                        || (r.countdown_to.is_none() && r.count_up_from.is_none()))
                    || r.tone.as_deref().is_some_and(|tone| !["normal", "warning", "danger"].contains(&tone))
            })
            || !unique(panel.rows.iter().map(|r| r.id.as_str()).collect())
            || !unique(panel.actions.iter().map(String::as_str).collect())
            || panel.actions.iter().any(|id| !declared(id))
            || panel.island_actions.as_ref().is_some_and(|island| {
                island.len() > 4
                    || !unique(island.iter().map(String::as_str).collect())
                    || island.iter().any(|id| !panel.actions.contains(id))
            }) {
            return Err("Invalid plugin panel".into());
        }
    }
    Ok(Some(c))
}
