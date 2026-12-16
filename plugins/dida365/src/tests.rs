mod completed_list;
mod folders;
mod write_consistency;

use crate::actions::{detail_payload, parse_create_action, parse_delete_action, parse_detail_action, parse_due_action, parse_id_action, parse_list_create_action, parse_list_delete_action, parse_list_rename_action, parse_move_action, parse_rename_action, parse_repeat_action, parse_save_action, parse_search_action, parse_time_action, SEARCH_MAX_CHARS};
use crate::api::all_day_due;
use crate::folders::{parse_folder_create_action, parse_folder_delete_action, parse_folder_rename_action, parse_list_group_action};
use crate::model::{
    entry_from_task, now_millis, parse_epoch_millis, parse_local_due_date, parse_local_due_datetime,
    parse_priority, task_bucket_at, DoneEntry, PluginState, ProjectList, TaskEntry,
};
use crate::poll::{verified_task, Verified};
use crate::sessions::{append_done, build_sessions, done_row, snapshot_from_memory, ROW_CAP};
use crate::tests::write_consistency::{run_action, Server};
use chrono::{Duration, Local, NaiveDate, TimeZone};
use fly_island_plugin_sdk::json;
use std::sync::Mutex;

fn open_task(id: &str, title: &str, due: Option<NaiveDate>, modified_at: i64) -> TaskEntry {
    TaskEntry {
        id: id.into(),
        project_id: "p1".into(),
        project_name: "计划".into(),
        title: title.into(),
        due_date: due,
        due_at: None,
        modified_at,
        repeat_flag: false,
        repeat_rule: None,
        repeat_from: None,
        completed_at: None,
        priority: 0,
    }
}

fn done_entry(key: &str, title: &str, completed_at: i64) -> DoneEntry {
    DoneEntry {
        key: key.into(),
        project_id: "p1".into(),
        task_id: key.split(':').nth(1).unwrap_or(key).into(),
        project_name: "计划".into(),
        title: title.into(),
        due_date: None,
        due_at: None,
        repeat_flag: false,
        repeat_rule: None,
        repeat_from: None,
        completed_at,
        priority: 0,
    }
}

#[test]
fn parse_due_date_maps_same_instant_to_same_local_day() {
    // 15:00+00:00 与 16:00+01:00 是同一时刻，无论机器时区如何都应落在同一天。
    let left = parse_local_due_date("2026-11-08T15:00:00.000+0000").unwrap();
    let right = parse_local_due_date("2026-11-08T16:00:00+0100").unwrap();
    assert_eq!(left, right);
    assert_eq!(
        parse_local_due_date("2026-11-09"),
        NaiveDate::from_ymd_opt(2026, 11, 9)
    );
    assert_eq!(parse_local_due_date(""), None);
}

#[test]
fn repeated_past_due_task_is_overdue_not_today() {
    // 滴答的真实数据里 dueDate 就是当前这一次到期（不是历史锚点）：没完成的过去实例就是逾期，
    // 重复规则只决定完成后下一次落在哪天。真实账号核对：过去的重复任务都是未完成的实例。
    let today = Local::now().date_naive();
    let two_days_ago = today - Duration::days(2);
    let mut repeated = open_task("t1", "重复任务", Some(two_days_ago), 1);
    repeated.repeat_flag = true;
    let session = &build_sessions(&[repeated], ROW_CAP, false, false)[0];
    assert_eq!(session["bucket"], json!("overdue"));
    assert_eq!(session["due"], two_days_ago.to_string());
    assert_eq!(session["repeat"], json!(true));
}

#[test]
fn all_day_tasks_are_due_for_the_whole_day() {
    let today = NaiveDate::from_ymd_opt(2026, 12, 7).unwrap();
    let noon = Local.from_local_datetime(&today.and_hms_opt(12, 0, 0).unwrap()).unwrap().timestamp_millis();
    assert_eq!(task_bucket_at(Some(today), None, noon, today), "today");
    assert_eq!(task_bucket_at(Some(today - Duration::days(1)), None, noon, today), "overdue");
    assert_eq!(task_bucket_at(Some(today + Duration::days(1)), None, noon, today), "future");
    assert_eq!(task_bucket_at(None, None, noon, today), "future");
}

#[test]
fn a_timed_task_turns_overdue_once_its_clock_passes() {
    // 同一天的定时任务过了具体时刻就是逾期；全天任务则占满一整天。
    let today = NaiveDate::from_ymd_opt(2026, 12, 7).unwrap();
    let noon = Local.from_local_datetime(&today.and_hms_opt(12, 0, 0).unwrap()).unwrap().timestamp_millis();
    assert_eq!(task_bucket_at(Some(today), Some(noon - 1), noon, today), "overdue");
    assert_eq!(task_bucket_at(Some(today), Some(noon), noon, today), "today");
    assert_eq!(task_bucket_at(Some(today), Some(noon + 1), noon, today), "today");
    let yesterday = today - Duration::days(1);
    assert_eq!(task_bucket_at(Some(yesterday), Some(noon - Duration::days(1).num_milliseconds()), noon, today), "overdue");
    let tomorrow = today + Duration::days(1);
    assert_eq!(task_bucket_at(Some(tomorrow), Some(noon + Duration::days(1).num_milliseconds()), noon, today), "future");
}

#[test]
fn a_due_field_keeps_the_local_day_and_the_timed_instant() {
    // 时间点按带时区解析成本机日期；定时任务留下时刻，全天任务没有时刻。
    let timed = json!({"id": "t1", "title": "定时任务", "dueDate": "2026-12-06T23:30:00.000-0800", "isAllDay": false});
    let entry = entry_from_task(&timed, "p1", "计划").unwrap();
    let expected = parse_local_due_datetime("2026-12-06T23:30:00.000-0800").unwrap();
    assert_eq!(entry.due_date, Some(expected.date_naive()));
    assert_eq!(entry.due_at, Some(expected.timestamp_millis()));

    let all_day = json!({"id": "t2", "title": "全天任务", "dueDate": "2026-12-06T16:00:00.000+0000", "isAllDay": true});
    let entry = entry_from_task(&all_day, "p1", "计划").unwrap();
    assert_eq!(entry.due_date, parse_local_due_date("2026-12-06T16:00:00.000+0000"));
    assert_eq!(entry.due_at, None);

    // 没有 isAllDay 时，带时刻的写法按定时任务处理，纯日期没有时刻。
    let no_flag = json!({"id": "t3", "title": "没标志", "dueDate": "2026-12-07T12:00:00.000+0800"});
    assert!(entry_from_task(&no_flag, "p1", "计划").unwrap().due_at.is_some());
}

#[test]
fn task_rows_carry_the_calendar_day_and_repeat_metadata() {
    let today = Local::now().date_naive();
    let yesterday = today - Duration::days(1);
    let mut repeated = open_task("t1", "重复任务", Some(yesterday), 1);
    repeated.repeat_flag = true;
    let tasks = vec![repeated, open_task("t2", "逾期任务", Some(yesterday), 2)];
    let sessions = build_sessions(&tasks, ROW_CAP, false, false);
    // 重复任务的过去到期日就是逾期实例，留在原日期，供日历显示拖欠了几天。
    let repeated = sessions.iter().find(|session| session["title"] == "重复任务").unwrap();
    let overdue = sessions.iter().find(|session| session["title"] == "逾期任务").unwrap();
    assert_eq!(repeated["due"], yesterday.to_string());
    assert_eq!(overdue["due"], yesterday.to_string());
    // 到期措辞归前端所有：插件只发 repeat 标志与原始规则，不发 detail 文案。
    assert_eq!(repeated["repeat"], json!(true));
    assert_eq!(overdue["repeat"], json!(false));
    assert_eq!(repeated["detail"], json!(null));
    // The calendar group is explicit; an open row never borrows the agent's status words.
    assert_eq!(repeated["bucket"], json!("overdue"));
    assert_eq!(overdue["bucket"], json!("overdue"));
    assert_eq!(repeated["status"], json!("running"));
    assert_eq!(overdue["status"], json!("running"));
    let someday = &build_sessions(&[open_task("t3", "以后", None, 3)], ROW_CAP, false, false)[0];
    assert_eq!(someday["bucket"], json!("future"));
    assert_eq!(someday["due"], json!(null));
}

#[test]
fn inbox_rows_carry_the_inbox_list_id_but_no_list_name() {
    let today = Local::now().date_naive();
    let mut inbox = open_task("t1", "收件箱任务", Some(today), 1);
    inbox.project_id = "inbox".into();
    inbox.project_name = String::new();
    let session = &build_sessions(&[inbox], ROW_CAP, false, false)[0];
    // 前端凭 listId 识别收集箱并用自己的文案命名；清单名留空，避免把某种语言写死进插件。
    assert_eq!(session["listId"], json!("inbox"));
    assert_eq!(session["cwd"], json!(null));
}

#[test]
fn sessions_stop_at_the_hosts_two_hundred_row_cap() {
    let today = Local::now().date_naive();
    let tasks: Vec<TaskEntry> = (0..250)
        .map(|index| open_task(&format!("t{index}"), &format!("任务{index}"), Some(today), index as i64))
        .collect();
    assert_eq!(build_sessions(&tasks, ROW_CAP, false, false).len(), 200);
}

#[test]
fn create_action_keeps_dots_in_the_title_and_rejects_bad_dates() {
    let (date, project_id, priority, title) = parse_create_action("create.2026-11-17.买牛奶.两瓶").unwrap();
    assert_eq!(date, Some(NaiveDate::from_ymd_opt(2026, 11, 17).unwrap()));
    assert_eq!(project_id, None);
    assert_eq!(priority, 0);
    assert_eq!(title, "买牛奶.两瓶");
    // `none` is the undated form the v3 composer sends: the task keeps no due date at all.
    assert_eq!(parse_create_action("create.none.p:0.list:inbox.没日期的活"),
        Some((None, None, 0, "没日期的活")));
    assert_eq!(parse_create_action("create.none.p:3.list:p2.没日期.带点"),
        Some((None, Some("p2"), 3, "没日期.带点")));
    let (_, project_id, priority, title) = parse_create_action("create.2026-11-17.list:p1.写周报.下午").unwrap();
    assert_eq!(project_id, Some("p1"));
    assert_eq!(priority, 0);
    assert_eq!(title, "写周报.下午");
    let (_, project_id, priority, title) = parse_create_action("create.2026-11-17.p:5.带优先级.的活").unwrap();
    assert_eq!(project_id, None);
    assert_eq!(priority, 5);
    assert_eq!(title, "带优先级.的活");
    let (_, project_id, priority, title) = parse_create_action("create.2026-11-17.p:3.list:p2.两条都有").unwrap();
    assert_eq!(project_id, Some("p2"));
    assert_eq!(priority, 3);
    assert_eq!(title, "两条都有");
    assert_eq!(parse_create_action("create.2026-11-17.p:0.list:inbox.p:5.周报"),
        Some((date, None, 0, "p:5.周报")));
    assert_eq!(parse_create_action("create.2026-11-17.p:0.list:inbox.list:p2.周报"),
        Some((date, None, 0, "list:p2.周报")));    // The form's "none" is an explicit zero; only 1/3/5 (and 0) are the provider's levels.
    assert_eq!(parse_create_action("create.2026-11-17.p:0.无档位的活").map(|(_, _, priority, _)| priority), Some(0));
    for bad in [
        "create.2026-11-17.p:2.非法档位",
        "create.2026-11-17.p:4.非法档位",
        "create.2026-11-17.p:.缺档位",
        "create.2026-11-17.p:3",
        "create.2026-11-17.list:.bad",
        "create.2026-13-17.bad",
        "create.2026-11-17.",
        "create.none",
        "create.none.",
        "create.None.大小写不对",
    ] {
        assert_eq!(parse_create_action(bad), None, "{bad}");
    }
    assert_eq!(parse_create_action("complete.p1.t1"), None);
    // The 200 cap counts characters, not bytes: 200 CJK characters pass, one more fails.
    assert!(parse_create_action(&format!("create.2026-11-17.{}", "测".repeat(200))).is_some());
    assert_eq!(parse_create_action(&format!("create.2026-11-17.{}", "测".repeat(201))), None);
}

#[test]
fn all_day_due_round_trips_to_the_same_local_date() {
    let date = NaiveDate::from_ymd_opt(2026, 11, 20).unwrap();
    let due = all_day_due(date);
    assert_eq!(parse_local_due_date(&due), Some(date));
    // 偏移必须是本机时区的 ±HHMM，而不是写死 +0000。
    let tail = due.split_once("T00:00:00").unwrap().1;
    assert_eq!(tail.len(), 5);
    assert!(tail.starts_with('+') || tail.starts_with('-'));
    assert!(tail[1..].bytes().all(|byte| byte.is_ascii_digit()));
}

#[test]
fn only_tasks_the_provider_reports_as_done_get_a_completion_time() {
    // `status != 0` 即已完成；列表接口通常不返回这类行，但真返回时不能让它们消失。
    let completed = json!({
        "id": "t1",
        "title": "做完的活",
        "status": 2,
        "completedTime": "2026-11-18T04:09:39.614+0000",
    });
    let entry = entry_from_task(&completed, "p1", "计划").unwrap();
    assert_eq!(entry.completed_at, parse_epoch_millis(&completed["completedTime"]));

    let open = json!({"id": "t2", "title": "没做的活", "status": 0, "modifiedTime": "2026-11-18T04:09:39.614+0000"});
    assert_eq!(entry_from_task(&open, "p1", "计划").unwrap().completed_at, None);
}

#[test]
fn a_verified_lookup_counts_only_a_completion_the_provider_reports_for_today() {
    let today = Local::now().date_naive();
    let now = now_millis();
    let done = json!({"id": "t1", "status": 2, "completedTime": now});
    assert!(matches!(verified_task(&done, today), Verified::Completed(at) if at == now));
    // completedTime 在撤销后可能残留旧值：status 0 就是没完成，但列表与单条接口可能短暂不一致，
    // 所以保留重试而不是直接丢掉。
    let open = json!({"id": "t2", "status": 0, "completedTime": now});
    assert!(matches!(verified_task(&open, today), Verified::StillOpen));
    // 昨天完成的，不进今天的已完成分组。
    let yesterday = now - 24 * 60 * 60 * 1000;
    let old = json!({"id": "t3", "status": 2, "completedTime": yesterday});
    assert!(matches!(verified_task(&old, today), Verified::NotToday));
}

#[test]
fn done_rows_follow_the_open_rows_and_undo_instead_of_completing() {
    let mut sessions = build_sessions(&[open_task("t1", "没做的活", None, 1)], ROW_CAP, false, false);
    append_done(&mut sessions, &[done_entry("p1:t9", "刚做完的活", 1_700_000_000_000)]);
    assert_eq!(sessions.len(), 2);
    assert_eq!(sessions[0]["id"], json!("p1:t1"));
    let done = &sessions[1];
    assert_eq!(done["id"], json!("p1:t9"));
    assert_eq!(done["status"], json!("completed"));
    // 已完成行的勾选框是撤销，不是再次完成。
    assert_eq!(done["action"], json!("reopen.p1.t9"));
}

#[test]
fn the_done_group_only_uses_what_the_open_rows_leave() {
    // 200 条未完成任务已经用满额度时，已完成行不应把待办挤出去。
    let tasks: Vec<TaskEntry> = (0..200).map(|index| open_task(&format!("t{index}"), "活", None, index)).collect();
    let mut sessions = build_sessions(&tasks, ROW_CAP, false, false);
    append_done(&mut sessions, &[done_entry("p1:t9", "刚做完的活", 1)]);
    assert_eq!(sessions.len(), 200);
    assert!(!sessions.iter().any(|session| session["status"] == "completed"));
}

#[test]
fn a_snapshot_from_memory_hides_unpublished_rows_and_draws_a_completed_row_once() {
    let mut state = PluginState::default();
    state.published.insert("p1:t1".into());
    state.last_open.insert("p1:t1".into(), open_task("t1", "没做的活", None, 1));
    // 消失后还在等复核的行不在已发布快照里，不能因为一次动作重新出现。
    state.last_open.insert("p1:t2".into(), open_task("t2", "消失待复核", None, 2));
    // 刚完成的行仍留在 last_open 里，重发时只能以已完成行的形式出现一次。
    let completed = open_task("t3", "刚做完的活", None, 3);
    state.published.insert("p1:t3".into());
    state.last_open.insert("p1:t3".into(), completed.clone());
    state.done.push(DoneEntry::from_task(&completed, 1_700_000_000_000));

    let snapshot = snapshot_from_memory(&state);
    let sessions = snapshot["sessions"].as_array().unwrap();
    assert_eq!(sessions.len(), 2);
    assert!(sessions.iter().any(|session| session["id"] == json!("p1:t1")));
    assert!(!sessions.iter().any(|session| session["id"] == json!("p1:t2")));
    assert_eq!(sessions.iter().filter(|session| session["id"] == json!("p1:t3")).count(), 1);
    assert_eq!(sessions.iter().find(|session| session["id"] == json!("p1:t3")).unwrap()["status"], json!("completed"));
}

#[test]
fn only_the_providers_four_priority_levels_survive_the_round_trip() {
    // 滴答用 0 / 1 / 3 / 5 表示无 / 低 / 中 / 高；其他值一律当作「无」，不凭空造档位。
    for (raw, expected) in [(0, 0), (1, 1), (3, 3), (5, 5), (2, 0), (4, 0)] {
        let task = json!({"id": "t1", "title": "有优先级的活", "priority": raw});
        assert_eq!(parse_priority(&task), expected);
        let entry = entry_from_task(&task, "p1", "计划").unwrap();
        assert_eq!(build_sessions(&[entry], ROW_CAP, false, false)[0]["priority"], json!(expected));
    }
    // The done group carries the same level: an undone row comes back with its priority.
    let mut entry = open_task("t1", "高优先级的活", None, 1);
    entry.priority = 5;
    assert_eq!(done_row(&DoneEntry::from_task(&entry, 1))["priority"], json!(5));
}

#[test]
fn due_actions_carry_a_day_or_a_clear_and_rows_declare_only_the_namespace() {
    let day = NaiveDate::from_ymd_opt(2026, 11, 20).unwrap();
    assert_eq!(parse_due_action("due.p1.t9.2026-11-20"), Some(("p1", "t9", Some(day))));
    assert_eq!(parse_due_action("due.p1.t9.clear"), Some(("p1", "t9", None)));
    for bad in ["due.p1", "due.p1.t9", "due.p1.t9.today", "due..t9.2026-11-20", "complete.p1.t9.2026-11-20"] {
        assert_eq!(parse_due_action(bad), None, "{bad}");
    }
    // The snapshot declares one namespace per editable field, not one id per possible day.
    let session = &build_sessions(&[open_task("t1", "改到期日", None, 1)], ROW_CAP, false, false)[0];
    assert_eq!(session["actionPrefixes"], json!(["due.p1.t1.", "detail.p1.t1.", "save.p1.t1.", "search.", "repeat.p1.t1.", "time.p1.t1.", "delete.p1.t1.", "schedule.p1.t1."]));
    // A host that advertised the extra slot also gets the move namespace, reaching nine.
    let moved = &build_sessions(&[open_task("t1", "改到期日", None, 1)], ROW_CAP, true, false)[0];
    assert_eq!(moved["actionPrefixes"].as_array().map(Vec::len), Some(9));
    assert_eq!(moved["actionPrefixes"][8], json!("move.p1.t1."));
    // A host that advertised the tenth slot also gets the rename namespace.
    let renamed = &build_sessions(&[open_task("t1", "改到期日", None, 1)], ROW_CAP, false, true)[0];
    assert_eq!(renamed["actionPrefixes"].as_array().map(Vec::len), Some(9));
    assert_eq!(renamed["actionPrefixes"][8], json!("name.p1.t1."));
    // A done row reads its detail, takes part in the page's search and can be deleted.
    assert_eq!(done_row(&done_entry("p1:t9", "刚做完的活", 1))["actionPrefixes"], json!(["detail.p1.t9.", "search.", "delete.p1.t9."]));
}

#[test]
fn move_actions_name_the_destination_list_and_reject_malformed_targets() {
    assert_eq!(parse_move_action("move.p1.t9.p2"), Some(("p1", "t9", "p2")));
    // The inbox is a real destination under its special id, like `create.list:inbox`.
    assert_eq!(parse_move_action("move.p1.t9.inbox"), Some(("p1", "t9", "inbox")));
    for bad in [
        "move.p1.t9", "move.p1.t9.", "move.p1.t9.a.b", "move..t9.p2", "move.p1.t9. ",
        "delete.p1.t9.p2",
    ] {
        assert_eq!(parse_move_action(bad), None, "{bad}");
    }
}

#[test]
fn repeat_and_time_actions_parse_the_rule_the_day_and_the_rejections() {
    // The rule keeps its colons and semicolons; the leading digit is the anchor.
    assert_eq!(parse_repeat_action("repeat.p1.t9.1:RRULE:FREQ=DAILY"), Some(("p1", "t9", Some(("1", "RRULE:FREQ=DAILY")))));
    assert_eq!(parse_repeat_action("repeat.p1.t9.0:ERULE:NAME=CUSTOM;BYDATE=20260325,20260330"), Some(("p1", "t9", Some(("0", "ERULE:NAME=CUSTOM;BYDATE=20260325,20260330")))));
    assert_eq!(parse_repeat_action("repeat.p1.t9.clear"), Some(("p1", "t9", None)));
    for bad in [
        "repeat.p1.t9.3:RRULE:FREQ=DAILY",
        "repeat.p1.t9.RRULE:FREQ=DAILY",
        "repeat.p1.t9.0:FREQ=DAILY",
        "repeat.p1.t9.0:RRULE:",
        "repeat.p1.t9.other",
        &format!("repeat.p1.t9.0:RRULE:{}", "A".repeat(300)),
    ] {
        assert_eq!(parse_repeat_action(bad), None, "{bad}");
    }
    let day = NaiveDate::from_ymd_opt(2026, 11, 20).unwrap();
    assert_eq!(parse_time_action("time.p1.t9.2026-11-20.09:30"), Some(("p1", "t9", day, Some(chrono::NaiveTime::from_hms_opt(9, 30, 0).unwrap()))));
    assert_eq!(parse_time_action("time.p1.t9.2026-11-20.allday"), Some(("p1", "t9", day, None)));
    for bad in ["time.p1.t9.2026-11-20", "time.p1.t9.2026-11-20.9:30", "time.p1.t9.2026-13-20.09:30", "time.p1.t9.2026-11-20.25:00", "time.p1.t9.clear"] {
        assert_eq!(parse_time_action(bad), None, "{bad}");
    }
}

#[test]
fn rows_publish_the_recurrence_rule_and_anchor_the_provider_holds() {
    let task = json!({"id": "t1", "title": "每天重复", "repeatFlag": "RRULE:FREQ=DAILY", "repeatFrom": "1"});
    let session = &build_sessions(&[crate::model::entry_from_task(&task, "p1", "计划").unwrap()], ROW_CAP, false, false)[0];
    assert_eq!(session["repeat"], json!(true));
    assert_eq!(session["repeatRule"], json!("RRULE:FREQ=DAILY"));
    assert_eq!(session["repeatFrom"], json!("1"));
    // An anchor the plugin cannot write back publishes as absent, not as a value the editor
    // would echo into a write; a plain task carries neither field.
    let odd = json!({"id": "t2", "title": "奇怪的锚点", "repeatFlag": "RRULE:FREQ=DAILY", "repeatFrom": "9"});
    let session = &build_sessions(&[crate::model::entry_from_task(&odd, "p1", "计划").unwrap()], ROW_CAP, false, false)[0];
    assert_eq!(session["repeatFrom"], json!(null));
    // A legacy or nonstandard flag string never reaches the wire: the host rejects a whole
    // publish over one invalid repeatRule, so anything without the rule prefix stays absent.
    let legacy = json!({"id": "t4", "title": "老格式", "repeatFlag": "every day", "repeatFrom": "0"});
    let session = &build_sessions(&[crate::model::entry_from_task(&legacy, "p1", "计划").unwrap()], ROW_CAP, false, false)[0];
    assert_eq!(session["repeatRule"], json!(null));
    assert_eq!(session["repeatFrom"], json!(null));
    let plain = &build_sessions(&[open_task("t3", "普通任务", None, 3)], ROW_CAP, false, false)[0];
    assert_eq!(plain["repeatRule"], json!(null));
    assert_eq!(plain["repeatFrom"], json!(null));
}

#[test]
fn detail_actions_end_in_fetch_and_the_payload_splits_body_by_kind() {
    assert_eq!(parse_detail_action("detail.p1.t9.fetch"), Some(("p1", "t9")));
    for bad in ["detail.p1.t9", "detail.p1.t9.save:x", "detail.p1.t9.fetch.x", "detail..t9.fetch", "due.p1.t9.fetch"] {
        assert_eq!(parse_detail_action(bad), None, "{bad}");
    }
    // A TEXT task keeps its body in `content`; a CHECKLIST task describes itself in `desc`
    // and lists its steps in `items`, with empty titles dropped and statuses kept.
    let text = json!({"id": "t1", "title": "正文任务", "kind": "TEXT", "content": "第一段\n第二段", "desc": "清单描述"});
    let payload = detail_payload(&text);
    assert_eq!(payload["title"], json!("正文任务"));
    assert_eq!(payload["content"], json!("第一段\n第二段"));
    assert_eq!(payload["items"], json!([]));
    let checklist = json!({"id": "t2", "title": "清单任务", "kind": "CHECKLIST", "content": "不被清单展示", "desc": "清单描述",
        "items": [
            {"id": "i1", "title": "买牛奶", "status": 0},
            {"id": "i2", "title": "", "status": 0},
            {"id": "i3", "title": "取快递", "status": 1},
        ]});
    let payload = detail_payload(&checklist);
    assert_eq!(payload["desc"], json!("清单描述"));
    assert_eq!(payload["items"], json!([
        {"id": "i1", "title": "买牛奶", "status": 0},
        {"id": "i3", "title": "取快递", "status": 1},
    ]));
    // A task whose title lives in its body: the body names the row, and after the body is
    // cleared the payload's title reads empty rather than falling back to nothing.
    let titled_by_body = json!({"id": "t3", "title": "", "kind": "TEXT", "content": "正文当标题"});
    assert_eq!(detail_payload(&titled_by_body)["title"], json!("正文当标题"));
    let cleared = json!({"id": "t3", "title": "", "kind": "TEXT", "content": ""});
    assert_eq!(detail_payload(&cleared)["title"], json!(""));
}

#[test]
fn save_actions_carry_the_whole_body_and_an_empty_one_clears_it() {
    // Everything after the ids is the body: dots, colons and newlines stay as written.
    assert_eq!(parse_save_action("save.p1.t9.第一段.第二段"), Some(("p1", "t9", Some("第一段.第二段"))));
    assert_eq!(parse_save_action("save.p1.t9.写完.save:x.fetch"), Some(("p1", "t9", Some("写完.save:x.fetch"))));
    assert_eq!(parse_save_action("save.p1.t9.抓一条大的\n晾起来"), Some(("p1", "t9", Some("抓一条大的\n晾起来"))));
    // Only emptiness ignores the edges; a body with content keeps its blank lines and spaces.
    assert_eq!(parse_save_action("save.p1.t9.\n  第一段  \n"), Some(("p1", "t9", Some("\n  第一段  \n"))));
    // An empty (or blank) body clears the provider's text.
    assert_eq!(parse_save_action("save.p1.t9."), Some(("p1", "t9", None)));
    assert_eq!(parse_save_action("save.p1.t9.   "), Some(("p1", "t9", None)));
    // The cap counts characters, not bytes: 20000 CJK characters pass, one more fails.
    assert!(parse_save_action(&format!("save.p1.t9.{}", "测".repeat(20_000))).is_some());
    assert_eq!(parse_save_action(&format!("save.p1.t9.{}", "测".repeat(20_001))), None);
    for bad in ["save.p1", "save.p1.t9", "detail.p1.t9.fetch", "save..t9.x"] {
        assert_eq!(parse_save_action(bad), None, "{bad}");
    }
}

#[test]
fn a_move_target_must_be_a_known_list_and_a_different_one() {
    let server = Server::new(|_| Some(("204 No Content", "")));
    let state = Mutex::new(PluginState::default());
    {
        let mut state = state.lock().unwrap_or_else(|error| error.into_inner());
        state.lists = vec![
            ProjectList { id: "p1".into(), name: "计划".into(), group_id: None, group_name: None },
            ProjectList { id: "p2".into(), name: "工作".into(), group_id: None, group_name: None },
        ];
    }
    for action in ["move.p1.t1.p9", "move.p1.t1.p1"] {
        let (result, _) = run_action(action, &server, &state);
        assert!(result.is_err(), "{action}");
    }
    assert!(server.requests().is_empty(), "a rejected move must not reach the provider");
    for action in ["move.p1.t1.p2", "move.p1.t1.inbox"] {
        let (result, _) = run_action(action, &server, &state);
        assert_eq!(result, Ok(json!(true)), "{action}");
    }
}

#[test]
fn a_rename_carries_the_whole_title_and_republishes_the_row() {
    // Everything after the ids is the new title: dots and spaces stay as written.
    assert_eq!(parse_rename_action("name.p1.t9.新的.名字"), Some(("p1", "t9", "新的.名字")));
    assert_eq!(parse_rename_action("name.p1.t9.  改个名  "), Some(("p1", "t9", "改个名")));
    for bad in [
        "name.p1.t9",
        "name.p1.t9.",
        "name.p1.t9.   ",
        "name..t9.x",
        "save.p1.t9.x",
    ] {
        assert_eq!(parse_rename_action(bad), None, "{bad}");
    }
    assert!(parse_rename_action(&format!("name.p1.t9.{}", "测".repeat(201))).is_none());
    let server = Server::new(|_| Some(("204 No Content", "")));
    let state = Mutex::new(PluginState::default());
    {
        let mut state = state.lock().unwrap_or_else(|error| error.into_inner());
        state.last_open.insert("p1:t1".into(), open_task("t1", "旧名字", None, 1));
        state.published.insert("p1:t1".into());
    }
    let (result, published) = run_action("name.p1.t1.新名字", &server, &state);
    assert_eq!(result, Ok(json!(true)));
    let saved = state.lock().unwrap_or_else(|error| error.into_inner()).last_open["p1:t1"].title.clone();
    assert_eq!(saved, "新名字");
    assert_eq!(published.unwrap()["sessions"][0]["title"], json!("新名字"));
}

#[test]
fn only_an_action_that_could_not_publish_forces_an_immediate_poll() {
    use crate::next_refresh;
    use fly_island_plugin_sdk::ActionRefresh;
    let ok = Ok(json!(true));
    // A write that republished its row from memory does not need a full pull.
    assert!(matches!(next_refresh("complete.p1.t1", true, &ok), ActionRefresh::KeepScheduled));
    // A write that had no row to show still falls back to one.
    assert!(matches!(next_refresh("complete.p1.t1", false, &ok), ActionRefresh::Now));
    // Reads and the background sync never change the plan.
    for id in ["sync", "test", "search.牛奶", "detail.p1.t1.fetch"] {
        assert!(matches!(next_refresh(id, true, &ok), ActionRefresh::KeepScheduled), "{id}");
    }
    // A failed write leaves the next scheduled poll as it was; an unconfirmed one asks for a pull
    // so the page can find out what the provider actually stored.
    let failed = Err("TickTick API token is missing".to_owned());
    assert!(matches!(next_refresh("complete.p1.t1", false, &failed), ActionRefresh::KeepScheduled));
    let unconfirmed = Err("plugin_action_unconfirmed".to_owned());
    assert!(matches!(next_refresh("complete.p1.t1", false, &unconfirmed), ActionRefresh::Now));
}

#[test]
fn search_actions_carry_the_whole_query_and_an_empty_one_is_rejected() {
    // Everything after the prefix is the query: dots, spaces and CJK stay as written.
    assert_eq!(parse_search_action("search.买 牛奶"), Some("买 牛奶"));
    assert_eq!(parse_search_action("search.正文.第二段"), Some("正文.第二段"));
    assert_eq!(parse_search_action("search.  mixed CASE  "), Some("mixed CASE"));
    assert_eq!(parse_search_action(&format!("search.{}", "测".repeat(SEARCH_MAX_CHARS))), Some("测".repeat(SEARCH_MAX_CHARS).as_str()));
    for bad in ["search.", "search.   ", &format!("search.{}", "测".repeat(SEARCH_MAX_CHARS + 1)), "due.p1.t1"] {
        assert_eq!(parse_search_action(bad), None, "{bad}");
    }
}

#[test]
fn reopen_actions_split_into_a_project_and_a_task() {
    assert_eq!(parse_id_action("reopen.p1.t9", "reopen."), Some(("p1", "t9")));
    assert_eq!(parse_id_action("reopen.p1", "reopen."), None);
    assert_eq!(parse_id_action("reopen..t9", "reopen."), None);
    assert_eq!(parse_id_action("complete.p1.t9", "reopen."), None);
}

#[test]
fn list_actions_keep_names_with_dots_and_reject_the_inbox() {
    assert_eq!(parse_list_create_action("list.create.学习"), Some("学习"));
    assert_eq!(parse_list_create_action("list.create.学习.英语"), Some("学习.英语"), "the name keeps its dots");
    assert_eq!(parse_list_create_action("list.create.   "), None);
    assert_eq!(parse_list_create_action("list.rename.p1.新名字"), None, "each action has its own prefix");
    assert_eq!(parse_list_rename_action("list.rename.p1.新.名字"), Some(("p1", "新.名字")));
    assert_eq!(parse_list_rename_action("list.rename.p1."), None);
    assert_eq!(parse_list_rename_action("list.rename.inbox.学习"), None, "the inbox cannot be renamed");
    assert_eq!(parse_list_delete_action("list.delete.p1"), Some("p1"));
    assert_eq!(parse_list_delete_action("list.delete.p1.extra"), None, "ids carry no dots");
    assert_eq!(parse_list_delete_action("list.delete.inbox"), None, "the inbox cannot be deleted");
    // The cap counts characters, like every other name the page accepts.
    assert!(parse_list_create_action(&format!("list.create.{}", "学".repeat(100))).is_some());
    assert!(parse_list_create_action(&format!("list.create.{}", "学".repeat(101))).is_none());
}

#[test]
fn folder_actions_split_names_from_ids_and_cap_at_64_characters() {
    assert_eq!(parse_folder_create_action("folder.create.公司.项目"), Some("公司.项目"), "the name keeps its dots");
    assert_eq!(parse_folder_create_action("folder.create.   "), None);
    assert_eq!(parse_folder_rename_action("folder.rename.g1.新.名字"), Some(("g1", "新.名字")));
    assert_eq!(parse_folder_rename_action("folder.rename.g1."), None);
    assert_eq!(parse_folder_rename_action("folder.rename..x"), None, "the id cannot be empty");
    assert_eq!(parse_folder_delete_action("folder.delete.g1"), Some("g1"));
    assert_eq!(parse_folder_delete_action("folder.delete.g1.extra"), None, "ids carry no dots");
    assert_eq!(parse_folder_delete_action("folder.delete."), None);
    assert_eq!(parse_list_group_action("list.group.p1.g1"), Some(("p1", "g1")));
    assert_eq!(parse_list_group_action("list.group.inbox.g1"), None, "the inbox has no project row");
    assert_eq!(parse_list_group_action("list.group.p1"), None);
    assert_eq!(parse_list_group_action("list.group.p1."), None);
    // The provider's folder cap is 64 characters, not the list's 100.
    assert!(parse_folder_create_action(&format!("folder.create.{}", "学".repeat(64))).is_some());
    assert!(parse_folder_create_action(&format!("folder.create.{}", "学".repeat(65))).is_none());
    assert_eq!(parse_folder_create_action("folder.delete.g1"), None, "each action has its own prefix");
}

#[test]
fn a_delete_carries_its_own_verb() {
    // The host only authorizes an action that starts with a declared prefix, and a prefix ends
    // at a dot — so the delete names the operation instead of stopping at the task id.
    assert_eq!(parse_delete_action("delete.p1.t9.remove"), Some(("p1", "t9")));
    assert_eq!(parse_delete_action("delete.p1.t9"), None);
    assert_eq!(parse_delete_action("delete.p1.t9.drop"), None);
    assert_eq!(parse_delete_action("delete.p1"), None);
    assert_eq!(parse_delete_action("complete.p1.t9.remove"), None);
}

#[test]
fn a_delete_forgets_the_row_from_every_place_memory_keeps_it() {
    let server = Server::new(|request| {
        Some(if request == "DELETE /project/p1/task/t1" || request == "DELETE /project/p1/task/t2" { ("204 No Content", "") } else { ("503 Unavailable", "") })
    });
    let mut state = PluginState::default();
    state.published.insert("p1:t1".into());
    state.last_open.insert("p1:t1".into(), open_task("t1", "要删的活", None, 1));
    state.done.push(done_entry("p1:t2", "做完也要删的活", now_millis()));
    state.detail.insert("p1:t2".into(), &json!({"title": "做完也要删的活", "kind": "TEXT", "content": "正文", "desc": "", "items": []}), 1).unwrap();
    state.verify_misses.insert("p1:t2".into(), 2);
    let state = Mutex::new(state);
    let (result, published) = run_action("delete.p1.t1.remove", &server, &state);
    assert_eq!(result, Ok(json!(true)));
    // The open row is gone from the republished snapshot, and the done group is untouched.
    let published = published.expect("published snapshot");
    assert!(!published["sessions"].as_array().unwrap().iter().any(|session| session["id"] == "p1:t1"));
    assert!(published["sessions"].as_array().unwrap().iter().any(|session| session["id"] == "p1:t2"));
    // The open row leaves every map behind; deleting a done row clears those places too.
    let (result, published) = run_action("delete.p1.t2.remove", &server, &state);
    assert_eq!(result, Ok(json!(true)));
    let published = published.expect("published snapshot");
    assert!(published["sessions"].as_array().is_none_or(Vec::is_empty));
    assert!(state.lock().unwrap_or_else(|error| error.into_inner()).last_open.is_empty() && state.lock().unwrap_or_else(|error| error.into_inner()).done.is_empty()
        && state.lock().unwrap_or_else(|error| error.into_inner()).detail.iter().next().is_none() && state.lock().unwrap_or_else(|error| error.into_inner()).verify_misses.is_empty());
    // A task the provider already forgot settles as deleted rather than an error.
    let gone = Server::new(|_| Some(("404 Not Found", "")));
    let (result, _) = run_action("delete.p1.t3.remove", &gone, &state);
    assert_eq!(result, Ok(json!(true)));
    // The memory row is not there, so the republish is a plain snapshot without it.
    let (result, _) = run_action("delete.p1.t1.remove", &server, &state);
    assert_eq!(result, Ok(json!(true)));
}

#[test]
fn lists_outside_every_folder_are_not_filed_under_the_provider_sentinel() {
    use crate::poll::folder_id;
    use std::collections::HashMap;
    let names: HashMap<&str, &str> = [("g1", "公司")].into_iter().collect();
    assert_eq!(folder_id("NONE", &names, true), None, "the provider's no-folder sentinel");
    assert_eq!(folder_id(" none ", &names, true), None);
    assert_eq!(folder_id("", &names, true), None);
    assert_eq!(folder_id("g1", &names, true), Some("g1"));
    assert_eq!(folder_id("g2", &names, true), None, "a fresh folder read that does not name it");
    assert_eq!(folder_id("g2", &names, false), Some("g2"), "a failed read keeps the last grouping");
}
