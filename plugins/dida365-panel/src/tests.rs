use super::*;
use crate::model::{parse_tasks, Task};
use chrono::{Local, NaiveDate, TimeZone};
use fly_island_plugin_sdk::{json, Value};

fn at(year: i32, month: u32, day: u32, hour: u32, minute: u32) -> i64 {
    Local.with_ymd_and_hms(year, month, day, hour, minute, 0).single().unwrap().timestamp_millis()
}

fn date(year: i32, month: u32, day: u32) -> NaiveDate {
    NaiveDate::from_ymd_opt(year, month, day).unwrap()
}

fn task(id: &str, title: &str, list: &str, due_date: Option<NaiveDate>, due_at: Option<i64>) -> Task {
    Task {
        key: format!("p1:{id}"),
        title: title.to_owned(),
        list: list.to_owned(),
        inbox: false,
        due_date,
        due_at,
    }
}

fn rows_of(panel: &Value) -> &Vec<Value> {
    panel["panel"]["rows"].as_array().unwrap()
}

#[test]
fn disconnected_panel_has_no_rows_or_actions() {
    let panel = panel::disconnected(Lang::En);
    assert_eq!(panel["panel"]["headline"], "TickTick is not connected");
    assert!(rows_of(&panel).is_empty());
    assert!(panel["panel"]["actions"].as_array().unwrap().is_empty());
    assert!(panel["panel"]["note"].as_str().unwrap().contains("API token"));
}

#[test]
fn unreachable_panel_keeps_retry_actions() {
    let panel = panel::unreachable(Lang::Zh);
    assert_eq!(panel["panel"]["headline"], "无法连接滴答清单");
    assert_eq!(panel["panel"]["actions"], json!(["sync", "test"]));
}

#[test]
fn snapshot_orders_buckets_and_caps_rows() {
    let now = at(2026, 12, 16, 15, 0);
    let today = date(2026, 12, 16);
    let mut tasks = Vec::new();
    for i in 0..5 {
        tasks.push(task(&format!("o{i}"), &format!("Overdue {i}"), "Work", Some(date(2026, 12, 14)), None));
        tasks.push(task(&format!("t{i}"), &format!("Today {i}"), "Work", Some(today), Some(at(2026, 12, 16, 18, i))));
        tasks.push(task(&format!("f{i}"), &format!("Future {i}"), "Work", Some(date(2026, 12, 20)), None));
        tasks.push(task(&format!("u{i}"), &format!("Undated {i}"), "Work", None, None));
    }
    let panel = panel::snapshot(Lang::En, &tasks, now, 0);
    let rows = rows_of(&panel);
    assert_eq!(rows.len(), 16);
    assert_eq!(panel["panel"]["headline"], "5 overdue · 5 due today");
    assert!(panel["panel"]["note"].as_str().unwrap().contains("20 open, showing first 16"));
    let titles: Vec<&str> = rows.iter().map(|row| row["title"].as_str().unwrap()).collect();
    assert!(titles[..5].iter().all(|title| title.starts_with("Overdue")));
    assert!(titles[5..10].iter().all(|title| title.starts_with("Today")));
    assert!(titles[10..15].iter().all(|title| title.starts_with("Future")));
    assert!(titles[15].starts_with("Undated"));
    assert_eq!(rows[0]["tone"], "danger");
    assert_eq!(rows[5]["tone"], "warning");
    assert_eq!(rows[10]["tone"], "normal");
}

#[test]
fn english_rows_show_due_detail_and_countdown_only_for_today() {
    let now = at(2026, 12, 16, 15, 0);
    let timed_later = at(2026, 12, 16, 17, 30);
    let tasks = vec![
        task("overdue", "Overdue task", "Work", Some(date(2026, 12, 15)), None),
        task("later", "Later today", "", Some(date(2026, 12, 16)), Some(timed_later)),
        task("past", "Past time", "Work", Some(date(2026, 12, 16)), Some(at(2026, 12, 16, 14, 0))),
        task("tomorrow", "Tomorrow task", "Work", Some(date(2026, 12, 17)), None),
        task("future", "Future task", "Work", Some(date(2026, 12, 18)), Some(at(2026, 12, 18, 9, 0))),
        task("undated", "Undated task", "Work", None, None),
    ];
    let mut tasks = tasks;
    tasks[1].inbox = true;
    let panel = panel::snapshot(Lang::En, &tasks, now, 1);
    let rows = rows_of(&panel);
    let by_title = |title: &str| rows.iter().find(|row| row["title"] == title).unwrap();
    assert_eq!(by_title("Overdue task")["detail"], "Overdue 1 day · Work");
    assert_eq!(by_title("Later today")["detail"], "Today 17:30 · Inbox");
    assert_eq!(by_title("Later today")["countdownTo"], json!(timed_later));
    assert_eq!(by_title("Past time")["detail"], "Overdue · Work");
    assert_eq!(by_title("Past time")["tone"], "danger");
    assert_eq!(by_title("Past time")["countdownTo"], Value::Null);
    assert_eq!(by_title("Tomorrow task")["detail"], "Tomorrow · Work");
    assert_eq!(by_title("Future task")["detail"], "Dec 18 09:00 · Work");
    assert_eq!(by_title("Future task")["countdownTo"], Value::Null);
    assert_eq!(by_title("Undated task")["detail"], "No date · Work");
    assert!(panel["panel"]["note"].as_str().unwrap().contains("1 list could not be read"));
}

#[test]
fn chinese_labels_and_headline() {
    let now = at(2026, 12, 16, 15, 0);
    let tasks = vec![
        task("o", "逾期", "工作", Some(date(2026, 12, 14)), None),
        task("t", "今天", "工作", Some(date(2026, 12, 16)), Some(at(2026, 12, 16, 17, 30))),
        task("m", "明天", "工作", Some(date(2026, 12, 17)), None),
    ];
    let panel = panel::snapshot(Lang::Zh, &tasks, now, 0);
    assert_eq!(panel["panel"]["headline"], "1 个逾期 · 今天 1 个");
    assert!(panel["panel"]["note"].as_str().unwrap().contains("上次同步 15:00"));
    let rows = rows_of(&panel);
    assert_eq!(rows[0]["detail"], "已逾期 2 天 · 工作");
    assert_eq!(rows[1]["detail"], "今天 17:30 · 工作");
    assert_eq!(rows[2]["detail"], "明天 · 工作");
}

#[test]
fn stale_keeps_rows_and_replaces_note() {
    let now = at(2026, 12, 16, 15, 0);
    let tasks = vec![task("a", "Task", "Work", Some(date(2026, 12, 16)), None)];
    let snapshot = panel::snapshot(Lang::Zh, &tasks, now, 0);
    let stale = panel::stale(Lang::Zh, snapshot.clone(), Some(now));
    assert_eq!(stale["panel"]["rows"], snapshot["panel"]["rows"]);
    assert_eq!(stale["panel"]["headline"], snapshot["panel"]["headline"]);
    assert_eq!(stale["panel"]["note"], "刷新失败，显示 15:00 的同步结果");
}

#[test]
fn snapshot_collapses_whitespace_and_clips_long_titles() {
    let now = at(2026, 12, 16, 15, 0);
    let long = format!("  {}\nnext\u{0}line ", "x".repeat(200));
    let tasks = vec![task("a", &long, "Work", None, None)];
    let panel = panel::snapshot(Lang::En, &tasks, now, 0);
    let title = rows_of(&panel)[0]["title"].as_str().unwrap().to_owned();
    assert_eq!(title.chars().count(), 120);
    assert!(title.ends_with('…'));
    assert!(!title.contains('\n') && !title.contains('\u{0}'));
}

#[test]
fn parse_tasks_reads_provider_fields_and_skips_notes_and_done() {
    let tasks = json!({"tasks": [
        {"id": "timed", "title": " Write report ", "dueDate": "2026-12-16T17:30:00+0800", "isAllDay": false},
        {"id": "all-day", "title": "", "content": "From content", "dueDate": "2026-12-17", "isAllDay": true},
        {"id": "note", "kind": "note", "title": "A note"},
        {"id": "done", "title": "Done", "status": 2},
        {"title": "No id"}
    ]});
    let list = parse_tasks(tasks["tasks"].as_array().unwrap(), "inbox", "收集箱");
    assert_eq!(list.len(), 2);
    assert_eq!(list[0].key, "inbox:timed");
    assert_eq!(list[0].title, " Write report ");
    assert!(list[0].due_at.is_some());
    assert!(list[0].inbox);
    assert_eq!(list[1].title, "From content");
    assert_eq!(list[1].due_date, Some(date(2026, 12, 17)));
    assert_eq!(list[1].due_at, None);
}

#[test]
fn manifest_declares_the_panel_and_actions_used_by_the_snapshot() {
    let manifest: Value = include_str!("../fly-island-plugin.json").parse().unwrap();
    assert_eq!(manifest["id"], "dida365-panel");
    assert_eq!(manifest["apiVersion"], 1);
    assert_eq!(manifest["panel"]["icon"], "activity");
    let permissions: Vec<&str> = manifest["permissions"].as_array().unwrap().iter().filter_map(Value::as_str).collect();
    assert!(permissions.contains(&"panel") && permissions.contains(&"network"));
    let contributes: Vec<&str> = manifest["contributes"].as_array().unwrap().iter().filter_map(Value::as_str).collect();
    assert_eq!(contributes, vec!["panel"]);
    for id in panel::ACTIONS {
        assert!(manifest["actions"].as_array().unwrap().iter().any(|action| action["id"] == *id));
    }
}
