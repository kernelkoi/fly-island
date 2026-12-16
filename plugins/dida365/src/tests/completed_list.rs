use super::write_consistency::Server;
use super::{done_entry, open_task};
use crate::model::{now_millis, PluginState};
use crate::poll;

/// One row as the completed-tasks endpoint answers it, with `at` written the way the provider
/// does: local wall clock plus its own offset.
fn completed_row(project_id: &str, id: &str, title: &str, at: i64) -> String {
    use chrono::TimeZone;
    let at = chrono::Local.timestamp_millis_opt(at).single().unwrap();
    let stamp = at.format("%Y-%m-%dT%H:%M:%S%z");
    format!(
        r#"{{"id":"{id}","projectId":"{project_id}","title":"{title}","status":2,"completedTime":"{stamp}","modifiedTime":"{stamp}"}}"#
    )
}

/// The server answer for a completed list, leaked so the reply closure can return `&'static str`.
fn completed_answer(rows: &[String]) -> &'static str {
    Box::leak(format!("[{}]", rows.join(",")).into_boxed_str())
}

#[test]
fn the_provider_completed_list_survives_a_restart() {
    let answer = completed_answer(&[completed_row("p1", "t9", "早就做完的", now_millis())]);
    let server = Server::new(move |request| Some(match request {
        "GET /project" => ("200 OK", r#"[{"id":"p1","name":"计划","kind":"TASK"}]"#),
        "GET /project/p1/data" | "GET /project/inbox/data" => ("200 OK", r#"{"tasks":[]}"#),
        "POST /task/completed" => ("200 OK", answer),
        _ => ("404 Not Found", ""),
    }));
    // A fresh state is what a restarted plugin has: it watched nothing vanish.
    let mut state = PluginState::default();
    let snapshot = poll::poll_ticktick(&server.api(), &mut state).unwrap();
    let rows = snapshot["sessions"].as_array().unwrap();
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0]["id"], "p1:t9");
    assert_eq!(rows[0]["status"], "completed");
    assert_eq!(rows[0]["title"], "早就做完的");
    assert_eq!(rows[0]["cwd"], "计划");
    // The request bounds the local day, not a UTC one.
    let today = chrono::Local::now().date_naive();
    assert!(server.bodies().iter().any(|body| body.contains(&format!(r#""startDate":"{today}T00:00:00"#))), "{:?}", server.bodies());
}

#[test]
fn a_reopened_row_is_not_put_back_by_the_completed_list() {
    let answer = completed_answer(&[completed_row("p1", "t9", "刚撤销的", now_millis())]);
    let listing = Server::new(move |request| Some(match request {
        "GET /project" => ("200 OK", r#"[{"id":"p1","name":"计划","kind":"TASK"}]"#),
        "GET /project/p1/data" | "GET /project/inbox/data" => ("200 OK", r#"{"tasks":[]}"#),
        "POST /task/completed" => ("200 OK", answer),
        _ => ("404 Not Found", ""),
    }));
    let mut state = PluginState::default();
    state.ignored_done.insert("p1:t9".into());
    let snapshot = poll::poll_ticktick(&listing.api(), &mut state).unwrap();
    assert!(snapshot.get("sessions").is_none(), "the undone row stays gone");
    // The provider still names it, so the guard has to outlive this answer.
    assert!(state.ignored_done.contains("p1:t9"));
    // Once the provider drops it, nothing can bring it back and the guard goes too.
    let quiet = Server::new(|request| Some(match request {
        "GET /project" => ("200 OK", r#"[{"id":"p1","name":"计划","kind":"TASK"}]"#),
        "GET /project/p1/data" | "GET /project/inbox/data" => ("200 OK", r#"{"tasks":[]}"#),
        "POST /task/completed" => ("200 OK", "[]"),
        _ => ("404 Not Found", ""),
    }));
    poll::poll_ticktick(&quiet.api(), &mut state).unwrap();
    assert!(state.ignored_done.is_empty());
}

#[test]
fn a_reopened_row_is_not_brought_back_by_the_single_task_lookup() {
    // The provider's batch list has already dropped the row, yet the single-task lookup still
    // calls it completed. It must wait for the provider to catch up, not re-enter the group.
    let row = completed_row("p1", "t9", "刚撤销的", now_millis());
    let task: &'static str = Box::leak(row.into_boxed_str());
    let server = Server::new(move |request| Some(match request {
        "GET /project" => ("200 OK", r#"[{"id":"p1","name":"计划","kind":"TASK"}]"#),
        "GET /project/p1/data" | "GET /project/inbox/data" => ("200 OK", r#"{"tasks":[]}"#),
        "POST /task/completed" => ("200 OK", "[]"),
        "GET /project/p1/task/t9" => ("200 OK", task),
        _ => ("404 Not Found", ""),
    }));
    let mut state = PluginState::default();
    state.last_open.insert("p1:t9".into(), open_task("t9", "刚撤销的", None, now_millis()));
    state.published.insert("p1:t9".into());
    state.ignored_done.insert("p1:t9".into());
    poll::poll_ticktick(&server.api(), &mut state).unwrap();
    assert!(state.done.is_empty(), "a reopened row must not re-enter the done group");
    assert!(state.last_open.contains_key("p1:t9"), "the row waits for the provider instead of vanishing");
}

#[test]
fn a_completion_the_provider_has_not_listed_yet_keeps_its_row() {
    let server = Server::new(|request| Some(match request {
        "GET /project" => ("200 OK", r#"[{"id":"p1","name":"计划","kind":"TASK"}]"#),
        "GET /project/p1/data" | "GET /project/inbox/data" => ("200 OK", r#"{"tasks":[]}"#),
        "POST /task/completed" => ("200 OK", "[]"),
        _ => ("404 Not Found", ""),
    }));
    let mut state = PluginState::default();
    state.done.push(done_entry("p1:just", "刚做完", now_millis()));
    state.done.push(done_entry("p1:old", "两天前做完", now_millis() - 2 * 24 * 60 * 60 * 1000));
    let snapshot = poll::poll_ticktick(&server.api(), &mut state).unwrap();
    let ids: Vec<&str> = snapshot["sessions"].as_array().unwrap().iter()
        .map(|row| row["id"].as_str().unwrap())
        .collect();
    // A click's completion reaches the provider with a delay; an answer that does not name it yet
    // must not make the row flicker out of the group.
    assert_eq!(ids, ["p1:just"]);
}

#[test]
fn a_completed_row_from_an_unknown_list_still_shows() {
    let answer = completed_answer(&[completed_row("p9", "t1", "别处的活", now_millis())]);
    let server = Server::new(move |request| Some(match request {
        "GET /project" => ("200 OK", r#"[{"id":"p1","name":"计划","kind":"TASK"}]"#),
        "GET /project/p1/data" | "GET /project/inbox/data" => ("200 OK", r#"{"tasks":[]}"#),
        "POST /task/completed" => ("200 OK", answer),
        _ => ("404 Not Found", ""),
    }));
    let snapshot = poll::poll_ticktick(&server.api(), &mut PluginState::default()).unwrap();
    let row = &snapshot["sessions"][0];
    assert_eq!(row["id"], "p9:t1");
    assert_eq!(row["cwd"], "TickTick");
}

#[test]
fn a_completed_row_the_provider_names_skips_its_lookup() {
    let answer = completed_answer(&[completed_row("p1", "t9", "做完的", now_millis())]);
    let server = Server::new(move |request| Some(match request {
        "GET /project" => ("200 OK", r#"[{"id":"p1","name":"计划","kind":"TASK"}]"#),
        "GET /project/p1/data" | "GET /project/inbox/data" => ("200 OK", r#"{"tasks":[]}"#),
        "POST /task/completed" => ("200 OK", answer),
        _ => ("404 Not Found", ""),
    }));
    let mut state = PluginState::default();
    state.last_open.insert("p1:t9".into(), open_task("t9", "做完的", None, 1));
    state.published.insert("p1:t9".into());
    let snapshot = poll::poll_ticktick(&server.api(), &mut state).unwrap();
    assert_eq!(snapshot["sessions"][0]["status"], "completed");
    // The completed list already settled the row; a per-row lookup would be a second request
    // for the same answer.
    assert!(!server.requests().iter().any(|request| request.starts_with("GET /project/p1/task/")), "{:?}", server.requests());
}
