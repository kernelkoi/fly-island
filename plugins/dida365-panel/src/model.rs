//! The TickTick task fields the summary needs and how the provider's JSON maps to them.

use chrono::{DateTime, Local, NaiveDate};
use fly_island_plugin_sdk::Value;

#[derive(Clone, Debug)]
pub(crate) struct Task {
    /// "projectId:taskId", unique across lists for the panel row id.
    pub(crate) key: String,
    pub(crate) title: String,
    pub(crate) list: String,
    pub(crate) inbox: bool,
    pub(crate) due_date: Option<NaiveDate>,
    /// The instant a timed task comes due; `None` for all-day or undated tasks.
    pub(crate) due_at: Option<i64>,
}

pub(crate) fn parse_tasks(tasks: &[Value], project_id: &str, project_name: &str) -> Vec<Task> {
    tasks.iter().filter_map(|task| parse_task(task, project_id, project_name)).collect()
}

fn parse_task(task: &Value, project_id: &str, project_name: &str) -> Option<Task> {
    if task["kind"].as_str().is_some_and(|kind| kind.eq_ignore_ascii_case("note")) {
        return None;
    }
    if task["status"].as_i64().unwrap_or(0) != 0 {
        return None;
    }
    let id = task["id"].as_str().filter(|id| !id.is_empty())?;
    let title = task["title"].as_str().filter(|title| !title.trim().is_empty())
        .or_else(|| task["content"].as_str().filter(|content| !content.trim().is_empty()))
        .unwrap_or("")
        .to_owned();
    let all_day = all_day_flag(task);
    let (due_date, due_at) = task["dueDate"].as_str().and_then(|raw| parse_due(raw, all_day))
        .or_else(|| task["startDate"].as_str().and_then(|raw| parse_due(raw, all_day)))
        .map_or((None, None), |(date, at)| (Some(date), at));
    Some(Task {
        key: format!("{project_id}:{id}").chars().filter(|ch| !ch.is_control()).take(200).collect(),
        title,
        list: project_name.trim().to_owned(),
        inbox: project_id == "inbox",
        due_date,
        due_at,
    })
}

fn parse_due(raw: &str, all_day: Option<bool>) -> Option<(NaiveDate, Option<i64>)> {
    let raw = raw.trim();
    if let Ok(date) = NaiveDate::parse_from_str(raw, "%Y-%m-%d") {
        return Some((date, None));
    }
    let at = parse_datetime(raw)?;
    let timed = !all_day.unwrap_or(false);
    Some((at.date_naive(), timed.then(|| at.timestamp_millis())))
}

fn parse_datetime(raw: &str) -> Option<DateTime<Local>> {
    DateTime::parse_from_rfc3339(raw)
        .or_else(|_| DateTime::parse_from_str(raw, "%Y-%m-%dT%H:%M:%S%.f%z"))
        .or_else(|_| DateTime::parse_from_str(raw, "%Y-%m-%dT%H:%M:%S%z"))
        .ok()
        .map(|value| value.with_timezone(&Local))
}

fn all_day_flag(task: &Value) -> Option<bool> {
    task["isAllDay"].as_bool()
        .or_else(|| task["isAllDay"].as_str().map(|value| value.eq_ignore_ascii_case("true")))
}
