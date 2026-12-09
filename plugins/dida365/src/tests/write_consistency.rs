use super::{done_entry, open_task};
use crate::{actions, api::Api, model::{now_millis, PluginState, ProjectList}, poll};
use fly_island_plugin_sdk::{json, Value};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::Duration;

pub(super) struct Server {
    base: String,
    requests: Arc<Mutex<Vec<String>>>,
    bodies: Arc<Mutex<Vec<String>>>,
    thread: Option<JoinHandle<()>>,
}

impl Server {
    pub(super) fn new(reply: impl Fn(&str) -> Option<(&'static str, &'static str)> + Send + 'static) -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let requests = Arc::new(Mutex::new(Vec::new()));
        let seen = Arc::clone(&requests);
        let bodies = Arc::new(Mutex::new(Vec::new()));
        let seen_bodies = Arc::clone(&bodies);
        let thread = thread::spawn(move || {
            for stream in listener.incoming() {
                let mut stream = stream.unwrap();
                stream.set_read_timeout(Some(Duration::from_secs(3))).unwrap();
                let mut reader = BufReader::new(&mut stream);
                let mut line = String::new();
                if reader.read_line(&mut line).unwrap() == 0 {
                    break;
                }
                let request = line.trim_end().split_once(" HTTP/").unwrap().0.to_owned();
                let mut length = 0;
                loop {
                    line.clear();
                    assert_ne!(reader.read_line(&mut line).unwrap(), 0, "missing end of headers");
                    if line == "\r\n" {
                        break;
                    }
                    if let Some((name, value)) = line.split_once(':') {
                        if name.eq_ignore_ascii_case("content-length") {
                            length = value.trim().parse().unwrap();
                        }
                    }
                }
                // Consume the POST before simulating a lost response, keeping the body for asserts.
                let mut payload = vec![0; length];
                reader.read_exact(&mut payload).unwrap();
                seen.lock().unwrap().push(request.clone());
                seen_bodies.lock().unwrap().push(String::from_utf8_lossy(&payload).into_owned());
                if let Some((status, body)) = reply(&request) {
                    write!(stream, "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len()).unwrap();
                }
            }
        });
        Self { base, requests, bodies, thread: Some(thread) }
    }

    pub(super) fn api(&self) -> Api<'_> {
        Api { base: &self.base, token: "fake-test-token" }
    }

    fn requests(&self) -> Vec<String> {
        self.requests.lock().unwrap().clone()
    }

    fn bodies(&self) -> Vec<String> {
        self.bodies.lock().unwrap().clone()
    }
}

impl Drop for Server {
    fn drop(&mut self) {
        drop(TcpStream::connect(self.base.trim_start_matches("http://")));
        self.thread.take().unwrap().join().unwrap();
    }
}

pub(super) fn run_action(action: &str, server: &Server, state: &Mutex<PluginState>) -> (Result<Value, String>, Option<Value>) {
    let mut published = None;
    let result = actions::handle(action, &server.api(), state, |value| published = Some(value));
    (result, published)
}

#[test]
fn confirmed_row_actions_without_memory_leave_refresh_to_the_sdk() {
    let server = Server::new(|request| {
        Some(if request.starts_with("POST ") { ("204 No Content", "") } else { ("503 Unavailable", "") })
    });
    let state = Mutex::new(PluginState::default());
    for action in ["complete.p1.t1", "due.p1.t1.2026-11-20", "reopen.p1.t1"] {
        assert_eq!(run_action(action, &server, &state), (Ok(json!(true)), None));
    }
    assert_eq!(server.requests(), ["POST /project/p1/task/t1/complete", "POST /task/t1", "POST /task/t1"]);
}

#[test]
fn detail_fetch_serves_the_cache_until_the_task_changes() {
    // Each GET returns a different body, so a served cache and a wire fetch are distinguishable.
    let reads = Arc::new(Mutex::new(0u32));
    let counter = Arc::clone(&reads);
    let server = Server::new(move |request| {
        if request.starts_with("GET ") && request.contains("task/t9") {
            let read = { *counter.lock().unwrap() += 1; *counter.lock().unwrap() };
            let body = if read == 1 { "正文一" } else { "正文二" };
            return Some(("200", format!(r#"{{"id":"t9","title":"有详情的活","kind":"TEXT","content":"{body}"}}"#).leak() as &str));
        }
        Some(("204 No Content", ""))
    });
    let state = Mutex::new(PluginState::default());
    state.lock().unwrap_or_else(|error| error.into_inner()).published.insert("p1:t9".into());
    state.lock().unwrap_or_else(|error| error.into_inner()).last_open.insert("p1:t9".into(), open_task("t9", "有详情的活", None, 100));
    let get_count = || server.requests().iter().filter(|r| r.starts_with("GET ")).count();
    let (first, published) = run_action("detail.p1.t9.fetch", &server, &state);
    assert_eq!(first.unwrap()["content"], "正文一");
    assert!(published.is_none(), "读详情不发快照");
    // Unchanged since the read: the second open answers from the cache, no second GET.
    let (second, _) = run_action("detail.p1.t9.fetch", &server, &state);
    assert_eq!(second.unwrap()["content"], "正文一");
    assert_eq!(get_count(), 1);
    // The task changed somewhere else (the poll moved its modification time): back to the wire.
    state.lock().unwrap_or_else(|error| error.into_inner()).last_open.get_mut("p1:t9").unwrap().modified_at = 200;
    assert_eq!(run_action("search.正文一", &server, &state).0, Ok(json!([])));
    let (third, _) = run_action("detail.p1.t9.fetch", &server, &state);
    assert_eq!(third.unwrap()["content"], "正文二");
    assert_eq!(get_count(), 2);
    // A save rewrites the copy in place: the next open shows the saved body without another GET.
    // (The save itself does one GET, to learn which field is the task's body.)
    let (saved, _) = run_action("save.p1.t9.保存后的正文", &server, &state);
    assert_eq!(saved, Ok(json!(true)));
    assert_eq!(get_count(), 3);
    let (again, _) = run_action("detail.p1.t9.fetch", &server, &state);
    assert_eq!(again.unwrap()["content"], "保存后的正文");
    assert_eq!(get_count(), 3);
    // A cleared body reads as an empty one in the cached copy too.
    let _ = run_action("save.p1.t9.", &server, &state);
    let (cleared, _) = run_action("detail.p1.t9.fetch", &server, &state);
    assert_eq!(cleared.unwrap()["content"], "");
    assert_eq!(get_count(), 4);
    // The clear must reach the wire as an empty string: an explicit `null` reads as "no change"
    // on the endpoint, and the old body would resurface on the next poll (实测 2026-11-29).
    assert!(server.bodies().iter().any(|body| body.contains(r#""content":""#)), "清空正文发空字符串而不是 null");
}

#[test]
fn detail_fetch_reports_confirmed_due_time_in_local_wall_clock() {
    let utc_due = chrono::DateTime::parse_from_rfc3339("2026-11-20T15:07:42Z").unwrap();
    let local_time = utc_due.with_timezone(&chrono::Local).format("%H:%M").to_string();
    for (body, expected) in [
        (r#"{"dueDate":"2026-11-20T16:07:42.000+0100","isAllDay":false}"#, Some(local_time.as_str())),
        (r#"{"dueDate":"2026-11-20T15:07:42Z","isAllDay":false}"#, Some(local_time.as_str())),
        (r#"{"dueDate":"2026-11-20T15:07:42+00:00","isAllDay":true}"#, Some("allday")),
        // The completed-tasks endpoint has been seen sending the flag as a string.
        (r#"{"dueDate":"2026-11-20T15:07:42+00:00","isAllDay":"true"}"#, Some("allday")),
        (r#"{"dueDate":"2026-11-20"}"#, Some("allday")),
        (r#"{"dueDate":"2026-11-20T15:07:42+0000"}"#, None),
        (r#"{"dueDate":"2026-11-20","isAllDay":false}"#, None),
        (r#"{"dueDate":"invalid","isAllDay":true}"#, None),
        (r#"{"dueDate":null,"isAllDay":true,"startDate":"2026-11-20"}"#, None),
    ] {
        let server = Server::new(move |_| Some(("200 OK", body)));
        let state = Mutex::new(PluginState::default());
        let (result, _) = run_action("detail.p1.t1.fetch", &server, &state);
        assert_eq!(result.unwrap().get("dueTime").cloned(), expected.map(|time| json!(time)), "{body}");
    }
}

#[test]
fn confirmed_due_and_schedule_writes_refresh_cached_details() {
    use std::sync::atomic::{AtomicBool, Ordering};

    for (action, updated) in [
        ("due.p1.t1.clear", r#"{"dueDate":null,"isAllDay":true}"#),
        ("time.p1.t1.2026-11-20.09:30", r#"{"dueDate":"2026-11-20T09:30:00+0000","isAllDay":false}"#),
        ("schedule.p1.t1.2026-11-20.09:30.0:RRULE:FREQ=DAILY", r#"{"dueDate":"2026-11-20T09:30:00+0000","isAllDay":false}"#),
    ] {
        let written = AtomicBool::new(false);
        let server = Server::new(move |request| Some(match request {
            "POST /task/t1" => {
                written.store(true, Ordering::Relaxed);
                ("204 No Content", "")
            }
            _ if written.load(Ordering::Relaxed) => ("200 OK", updated),
            _ => ("200 OK", r#"{"dueDate":"2026-11-20","isAllDay":true}"#),
        }));
        let mut state = PluginState::default();
        state.done.push(done_entry("p1:t1", "Done task", now_millis()));
        let state = Mutex::new(state);
        let fetch = || run_action("detail.p1.t1.fetch", &server, &state).0.unwrap();
        assert_eq!(fetch()["dueTime"], "allday");
        assert_eq!(fetch()["dueTime"], "allday");
        assert_eq!(run_action(action, &server, &state).0, Ok(json!(true)));
        assert_ne!(fetch().get("dueTime"), Some(&json!("allday")), "{action}");
        assert_eq!(server.requests(), ["GET /project/p1/task/t1", "POST /task/t1", "GET /project/p1/task/t1"]);
    }
}

#[test]
fn time_and_repeat_writes_reach_the_wire_with_the_agreed_bodies() {
    let server = Server::new(|_| Some(("204 No Content", "")));
    let mut state = PluginState::default();
    state.last_open.insert("p1:t1".into(), open_task("t1", "Task", None, 1));
    state.published.insert("p1:t1".into());
    let state = Mutex::new(state);
    for action in ["time.p1.t1.2026-11-20.09:30", "time.p1.t1.2026-11-20.allday", "repeat.p1.t1.1:RRULE:FREQ=DAILY", "repeat.p1.t1.clear"] {
        assert_eq!(run_action(action, &server, &state).0, Ok(json!(true)));
    }
    assert_eq!(server.requests(), ["POST /task/t1"; 4]);
    let bodies = server.bodies();
    // The timed write carries the picked wall-clock time with isAllDay=false; the all-day write
    // is local midnight, both with the machine's own offset (same shape as a due-date write).
    assert!(bodies[0].contains(r#""dueDate":"2026-11-20T09:30:00"#) && bodies[0].contains(r#""isAllDay":false"#), "{}", bodies[0]);
    assert!(bodies[1].contains(r#""dueDate":"2026-11-20T00:00:00"#) && bodies[1].contains(r#""isAllDay":true"#), "{}", bodies[1]);
    // Setting a rule names the anchor alongside it; clearing must send an empty string:
    // the endpoint ignores a `null` outright (200 but no change) and stores `""`, which the
    // provider reads as "no repeat" — completion stops the recurrence (实测 2026-11-29, real
    // account: `null` left the rule standing through a partial and a full-object write).
    assert!(bodies[2].contains(r#""repeatFlag":"RRULE:FREQ=DAILY""#) && bodies[2].contains(r#""repeatFrom":"1""#), "{}", bodies[2]);
    assert!(bodies[3].contains(r#""repeatFlag":""#), "清除重复必须发空串，实测 null 被端点忽略: {}", bodies[3]);
    // The memory rows follow, so the republished snapshot shows the new rule at once.
    let (_, published) = run_action("repeat.p1.t1.0:RRULE:FREQ=WEEKLY;BYDAY=MO,WE", &server, &state);
    let row = &published.expect("published snapshot")["sessions"][0];
    assert_eq!(row["repeatRule"], json!("RRULE:FREQ=WEEKLY;BYDAY=MO,WE"));
    assert_eq!(row["repeatFrom"], json!("0"));
}

#[test]
fn search_matches_titles_and_cached_details_without_any_request() {
    let server = Server::new(|_| Some(("204 No Content", "")));
    let mut state = PluginState::default();
    state.last_open.insert("p1:t1".into(), open_task("t1", "Buy Milk", None, 1));
    state.last_open.insert("p1:t2".into(), open_task("t2", "无正文任务", None, 2));
    state.detail.insert("p1:t2".into(), &json!({
        "title": "无正文任务", "kind": "TEXT", "content": "藏在正文里的钥匙词", "desc": "", "items": []
    }), 2).unwrap();
    state.done.push(done_entry("p1:t3", "Finished 钥匙词 task", now_millis()));
    let state = Mutex::new(state);
    // Titles match case-insensitively; a keyword found only in a cached body matches that task;
    // a done row's title matches too; a miss leaves the page an empty answer.
    assert_eq!(run_action("search.milk", &server, &state), (Ok(json!(["p1:t1"])), None));
    assert_eq!(run_action("search.钥匙词", &server, &state), (Ok(json!(["p1:t2", "p1:t3"])), None));
    assert_eq!(run_action("search.不存在的词", &server, &state), (Ok(json!([])), None));
    // A search is pure memory: not one request reaches the provider.
    assert!(server.requests().is_empty());
}

#[test]
fn confirmed_row_actions_republish_from_memory() {
    let server = Server::new(|_| Some(("204 No Content", "")));
    let mut state = PluginState::default();
    state.last_open.insert("p1:t1".into(), open_task("t1", "Task", None, 1));
    state.published.insert("p1:t1".into());
    let state = Mutex::new(state);
    for (action, status, due) in [
        ("due.p1.t1.2026-11-20", "running", json!("2026-11-20")),
        ("complete.p1.t1", "completed", json!("2026-11-20")),
        ("reopen.p1.t1", "running", json!("2026-11-20")),
        ("due.p1.t1.clear", "running", Value::Null),
    ] {
        let (result, published) = run_action(action, &server, &state);
        assert_eq!(result, Ok(json!(true)));
        let published = published.expect("published snapshot");
        let rows = published["sessions"].as_array().unwrap();
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0]["id"], "p1:t1");
        assert_eq!(rows[0]["status"], status);
        assert_eq!(rows[0]["due"], due);
    }
    assert_eq!(server.requests(), ["POST /task/t1", "POST /project/p1/task/t1/complete", "POST /task/t1", "POST /task/t1"]);
}

#[test]
fn confirmed_reopen_can_republish_a_remembered_row_pending_verification() {
    let server = Server::new(|_| Some(("204 No Content", "")));
    let mut state = PluginState::default();
    state.last_open.insert("p1:t1".into(), open_task("t1", "Task", None, 1));
    state.verify_misses.insert("p1:t1".into(), 1);
    let state = Mutex::new(state);
    let (result, published) = run_action("reopen.p1.t1", &server, &state);
    assert_eq!(result, Ok(json!(true)));
    let published = published.expect("published snapshot");
    assert_eq!(published["sessions"][0]["id"], "p1:t1");
    assert_eq!(published["sessions"][0]["status"], "running");
    assert!(state.lock().unwrap_or_else(|error| error.into_inner()).verify_misses.is_empty());
    assert_eq!(server.requests(), ["POST /task/t1"]);
}

#[test]
fn quick_add_publishes_the_returned_task_without_refresh_reads() {
    let server = Server::new(|request| Some(match request {
        "POST /task" => ("201 Created", r#"{"id":"new","projectId":"p1","title":"Provider title","dueDate":"2026-11-20","status":0,"priority":3}"#),
        _ => ("503 Unavailable", ""),
    }));
    let mut state = PluginState::default();
    state.last_open.insert("p1:old".into(), open_task("old", "Existing task", None, 1));
    state.published.insert("p1:old".into());
    let state = Mutex::new(state);
    let (result, published) = run_action("create.2026-11-20.list:p1.New task", &server, &state);
    assert_eq!(result, Ok(json!(true)));
    let published = published.expect("published snapshot");
    let rows = published["sessions"].as_array().unwrap();
    let row = rows.iter().find(|row| row["id"] == "p1:new").unwrap();
    assert_eq!(row["title"], "Provider title");
    assert_eq!(row["cwd"], "计划");
    assert_eq!(row["due"], "2026-11-20");
    assert_eq!(row["priority"], 3);
    assert!(rows.iter().any(|row| row["id"] == "p1:old"));
    assert_eq!(server.requests(), ["POST /task"]);
}

#[test]
fn quick_add_sends_the_priority_and_shows_it_even_when_the_reply_omits_it() {
    // No `priority` in the reply: the row still shows the level the user picked, until the next
    // poll corrects it if the provider disagreed.
    let server = Server::new(|request| Some(match request {
        "POST /task" => ("201 Created", r#"{"id":"new","projectId":"p1","title":"Picked level","status":0}"#),
        _ => ("503 Unavailable", ""),
    }));
    let state = Mutex::new(PluginState::default());
    let (result, published) = run_action("create.2026-11-20.p:5.Picked level", &server, &state);
    assert_eq!(result, Ok(json!(true)));
    // The provider's four-level scale rides the request body, "none" included.
    assert!(server.bodies()[0].contains(r#""priority":5"#), "{}", server.bodies()[0]);
    let published = published.expect("published snapshot");
    assert_eq!(published["sessions"][0]["priority"], 5);
    // The default ("none") still names the field, so the wire format has one meaning.
    let plain = Server::new(|request| Some(match request {
        "POST /task" => ("201 Created", r#"{"id":"plain","projectId":"p1","title":"Plain","status":0}"#),
        _ => ("503 Unavailable", ""),
    }));
    let state = Mutex::new(PluginState::default());
    let (result, published) = run_action("create.2026-11-20.Plain", &plain, &state);
    assert_eq!(result, Ok(json!(true)));
    assert!(plain.bodies()[0].contains(r#""priority":0"#), "{}", plain.bodies()[0]);
    assert_eq!(published.expect("published snapshot")["sessions"][0]["priority"], 0);
}

#[test]
fn quick_add_without_a_date_sends_no_due_fields() {
    let server = Server::new(|request| Some(match request {
        "POST /task" => ("201 Created", r#"{"id":"undated","projectId":"inbox","title":"没日期的活","status":0,"priority":0}"#),
        _ => ("503 Unavailable", ""),
    }));
    let state = Mutex::new(PluginState::default());
    let (result, published) = run_action("create.none.p:0.list:inbox.没日期的活", &server, &state);
    assert_eq!(result, Ok(json!(true)));
    // No `dueDate` and no `isAllDay`: an undated task has neither, and the provider must not
    // fill in a default day of its own.
    let body = &server.bodies()[0];
    assert!(!body.contains("dueDate") && !body.contains("isAllDay"), "{body}");
    let published = published.expect("published snapshot");
    assert_eq!(published["sessions"][0]["title"], "没日期的活");
    assert_eq!(published["sessions"][0]["due"], json!(null));
}

#[test]
fn quick_add_confirms_even_with_no_usable_post_body() {
    for (status, body) in [
        ("204 No Content", ""),
        ("200 OK", "not JSON"),
        ("200 OK", r#"{"title":"No task ID"}"#),
    ] {
        let server = Server::new(move |request| {
            Some(if request == "POST /task" { (status, body) } else { ("503 Unavailable", "") })
        });
        let state = Mutex::new(PluginState::default());
        assert_eq!(run_action("create.2026-11-20.New task", &server, &state), (Ok(json!(true)), None));
        assert_eq!(server.requests(), ["POST /task"]);
    }
}

#[test]
fn a_lost_post_response_is_unconfirmed_and_not_replayed() {
    let server = Server::new(|_| None);
    let state = Mutex::new(PluginState::default());
    assert_eq!(run_action("create.2026-11-20.New task", &server, &state), (Err("plugin_action_unconfirmed".into()), None));
    assert_eq!(server.requests(), ["POST /task"]);
}

#[test]
fn http_rejection_reports_status_and_ambiguous_status_reports_unconfirmed() {
    for (status, message) in [
        ("401 Unauthorized", "TickTick reopen failed with status 401"),
        ("429 Too Many Requests", "TickTick reopen failed with status 429"),
        ("408 Request Timeout", "plugin_action_unconfirmed"),
        ("500 Internal Server Error", "plugin_action_unconfirmed"),
        ("502 Bad Gateway", "plugin_action_unconfirmed"),
    ] {
        let server = Server::new(move |_| Some((status, "fake-test-token or private data")));
        let mut state = PluginState::default();
        state.done.push(done_entry("p1:t1", "Done task", now_millis()));
        let state = Mutex::new(state);
        assert_eq!(run_action("reopen.p1.t1", &server, &state), (Err(message.into()), None));
        assert_eq!(state.lock().unwrap_or_else(|error| error.into_inner()).done.len(), 1);
        assert_eq!(server.requests(), ["POST /task/t1"]);
    }
}

#[test]
fn oversized_provider_details_are_rejected_before_caching() {
    static BODY: std::sync::LazyLock<String> = std::sync::LazyLock::new(|| {
        json!({"title":"Task", "content":"a".repeat(1024 * 1024)}).to_string()
    });
    let server = Server::new(|_| Some(("200 OK", BODY.as_str())));
    let state = Mutex::new(PluginState::default());
    let (result, _) = run_action("detail.p1.t1.fetch", &server, &state);
    assert_eq!(result.unwrap_err(), "TickTick task payload invalid: response is too large");
    assert!(state.lock().unwrap_or_else(|error| error.into_inner()).detail.iter().next().is_none());
}

#[test]
fn detail_cache_evicts_the_least_recently_opened_task_at_the_count_limit() {
    let server = Server::new(|_| Some(("200 OK", r#"{"title":"Task","content":"read"}"#)));
    let mut state = PluginState::default();
    for index in 0..33 {
        let id = format!("t{index}");
        state.last_open.insert(format!("p1:{id}"), open_task(&id, "Task", None, 1));
    }
    let state = Mutex::new(state);
    for index in (0..32).chain([0, 32, 0, 1]) {
        let (result, _) = run_action(&format!("detail.p1.t{index}.fetch"), &server, &state);
        assert_eq!(result.unwrap()["content"], "read");
    }
    assert_eq!(server.requests().len(), 34);
    assert_eq!(&server.requests()[32..], ["GET /project/p1/task/t32", "GET /project/p1/task/t1"]);
}

#[test]
fn saving_a_larger_body_rechecks_the_shared_detail_budget() {
    static BODY: std::sync::LazyLock<String> = std::sync::LazyLock::new(|| {
        json!({"title":"Task", "desc":"a".repeat(200 * 1024)}).to_string()
    });
    let server = Server::new(|request| Some(if request.starts_with("POST ") {
        ("204 No Content", "")
    } else {
        ("200 OK", BODY.as_str())
    }));
    let mut state = PluginState::default();
    for index in 0..5 {
        let id = format!("t{index}");
        state.last_open.insert(format!("p1:{id}"), open_task(&id, "Task", None, 1));
    }
    let state = Mutex::new(state);
    for index in 0..5 {
        assert!(run_action(&format!("detail.p1.t{index}.fetch"), &server, &state).0.is_ok());
    }
    let body = "中".repeat(15_000);
    assert_eq!(run_action(&format!("save.p1.t0.{body}"), &server, &state).0, Ok(json!(true)));
    assert_eq!(run_action("detail.p1.t0.fetch", &server, &state).0.unwrap()["content"], body);
    assert_eq!(server.requests().len(), 7);
    assert!(run_action("detail.p1.t1.fetch", &server, &state).0.is_ok());
    assert_eq!(server.requests().len(), 8);
    assert_eq!(server.requests().last().unwrap(), "GET /project/p1/task/t1");
}

#[test]
fn a_confirmed_save_drops_a_detail_that_no_longer_fits_the_reply() {
    static BODY: std::sync::LazyLock<String> = std::sync::LazyLock::new(|| {
        json!({"title":"Task", "content":"old", "desc":"a".repeat(240 * 1024)}).to_string()
    });
    let server = Server::new(|request| Some(if request.starts_with("POST ") {
        ("204 No Content", "")
    } else {
        ("200 OK", BODY.as_str())
    }));
    let mut state = PluginState::default();
    state.last_open.insert("p1:t1".into(), open_task("t1", "Task", None, 1));
    let state = Mutex::new(state);
    assert!(run_action("detail.p1.t1.fetch", &server, &state).0.is_ok());
    let body = "中".repeat(15_000);
    assert_eq!(run_action(&format!("save.p1.t1.{body}"), &server, &state).0, Ok(json!(true)));
    assert!(state.lock().unwrap_or_else(|error| error.into_inner()).detail.iter().next().is_none());
}

#[test]
fn a_provider_detail_that_fits_the_http_limit_can_still_exceed_the_reply_limit() {
    static BODY: std::sync::LazyLock<String> = std::sync::LazyLock::new(|| {
        // An empty title repeats the escaped body as a display title in the reply.
        json!({"title":"", "content":"\n字".repeat(30 * 1024)}).to_string()
    });
    let server = Server::new(|_| Some(("200 OK", BODY.as_str())));
    let state = Mutex::new(PluginState::default());
    let (result, _) = run_action("detail.p1.t1.fetch", &server, &state);
    assert_eq!(result.err().as_deref(), Some("TickTick task detail is too large to display"));
    assert!(state.lock().unwrap_or_else(|error| error.into_inner()).detail.iter().next().is_none());
}

#[test]
fn a_poll_reclaims_changed_details_and_preserves_completed_and_failed_list_details() {
    let checked_pending = std::sync::atomic::AtomicBool::new(false);
    let server = Server::new(move |request| Some(match request {
        "GET /project" => ("200 OK", r#"[{"id":"p1"}]"#),
        "GET /project/p1/data" => ("503 Unavailable", ""),
        "GET /project/inbox/data" => ("200 OK", r#"{"tasks":[{"id":"open","title":"Modified","modifiedTime":200}]}"#),
        "GET /project/inbox/task/pending" if checked_pending.swap(true, std::sync::atomic::Ordering::Relaxed) => {
            ("200 OK", r#"{"title":"Task","content":"updated body","status":0,"modifiedTime":200}"#)
        }
        "GET /project/inbox/task/pending" => ("200 OK", r#"{"title":"Task","content":"cached term","status":0,"modifiedTime":100}"#),
        "GET /project/inbox/task/open" | "GET /project/p1/task/failed" | "GET /project/p1/task/done" | "GET /project/p1/task/old" => {
            ("200 OK", r#"{"title":"Task","content":"cached term"}"#)
        }
        _ => ("404 Not Found", ""),
    }));
    let mut state = PluginState::default();
    for id in ["open", "pending"] {
        let mut changed = open_task(id, "Task", None, 100_000);
        changed.project_id = "inbox".into();
        state.last_open.insert(format!("inbox:{id}"), changed);
    }
    state.last_open.insert("p1:failed".into(), open_task("failed", "Task", None, 1));
    state.done.push(done_entry("p1:done", "Task", now_millis()));
    state.done.push(done_entry("p1:old", "Task", now_millis() - chrono::Duration::days(2).num_milliseconds()));
    let state = Mutex::new(state);
    for action in ["detail.inbox.open.fetch", "detail.inbox.pending.fetch", "detail.p1.failed.fetch", "detail.p1.done.fetch", "detail.p1.old.fetch"] {
        assert!(run_action(action, &server, &state).0.is_ok());
    }
    poll::poll_ticktick(&server.api(), &mut state.lock().unwrap_or_else(|error| error.into_inner())).unwrap();
    assert_eq!(run_action("search.cached term", &server, &state).0, Ok(json!(["p1:done", "p1:failed"])));
    let keys: Vec<_> = state.lock().unwrap_or_else(|error| error.into_inner()).detail.iter().map(|(key, _, _)| key.to_owned()).collect();
    assert_eq!(keys, ["p1:failed", "p1:done"]);
    assert!(state.lock().unwrap_or_else(|error| error.into_inner()).last_open.contains_key("inbox:pending"));
    let requests = server.requests().len();
    for action in ["detail.p1.done.fetch", "detail.p1.failed.fetch"] {
        assert_eq!(run_action(action, &server, &state).0.unwrap()["content"], "cached term");
    }
    assert_eq!(server.requests().len(), requests);
}

#[test]
fn combined_schedule_writes_one_patch_and_publishes_both_fields() {
    let date = chrono::Local::now().date_naive() + chrono::Days::new(2);
    let action = format!("schedule.p1.t1.{date}.09:30.0:RRULE:FREQ=DAILY;INTERVAL=2");
    for status in ["204 No Content", "401 Unauthorized"] {
        let server = Server::new(move |_| Some((status, "")));
        let mut state = PluginState::default();
        state.last_open.insert("p1:t1".into(), open_task("t1", "Task", None, 1));
        state.published.insert("p1:t1".into());
        let state = Mutex::new(state);
        let (result, published) = run_action(&action, &server, &state);
        assert_eq!(server.requests(), ["POST /task/t1"]);
        let bodies = server.bodies();
        let body = &bodies[0];
        assert!(body.contains(r#""repeatFlag":"RRULE:FREQ=DAILY;INTERVAL=2""#));
        assert!(body.contains(r#""repeatFrom":"0""#));
        assert!(body.contains(r#""isAllDay":false"#));
        assert!(body.contains(&format!(r#""dueDate":"{date}T09:30:00"#)));
        if status.starts_with("204") {
            assert_eq!(result, Ok(json!(true)));
            let published = published.unwrap();
            assert_eq!(published["sessions"][0]["due"], date.to_string());
            assert_eq!(published["sessions"][0]["repeatRule"], "RRULE:FREQ=DAILY;INTERVAL=2");
        } else {
            assert!(result.is_err() && published.is_none());
            let state = state.lock().unwrap_or_else(|error| error.into_inner());
            assert!(state.last_open["p1:t1"].due_date.is_none());
            assert!(state.last_open["p1:t1"].repeat_rule.is_none());
        }
    }
}

#[test]
fn redirect_to_get_does_not_confirm_the_post() {
    let server = Server::new(|request| Some(match request {
        "POST /task/p1" => ("302 Found\r\nLocation: /landing", ""),
        _ => ("200 OK", ""),
    }));
    let state = Mutex::new(PluginState::default());
    assert_eq!(run_action("reopen.p1.p1", &server, &state), (Err("plugin_action_unconfirmed".into()), None));
    assert_eq!(server.requests(), ["POST /task/p1"]);
}

#[test]
fn project_list_or_total_task_list_failure_leaves_memory_intact() {
    for (project_status, projects, list_status, tasks) in [
        ("401 Unauthorized", "", "200 OK", r#"{"tasks":[]}"#),
        ("200 OK", r#"{"error":"project list unavailable"}"#, "200 OK", r#"{"tasks":[]}"#),
        ("200 OK", r#"[{"id":"p1","name":"计划","kind":"TASK"}]"#, "503 Unavailable", ""),
        ("200 OK", r#"[{"id":"p1","name":"计划","kind":"TASK"}]"#, "200 OK", r#"{"data":{}}"#),
    ] {
        let server = Server::new(move |request| Some(if request == "GET /project" {
            (project_status, projects)
        } else {
            (list_status, tasks)
        }));
        let mut state = PluginState::default();
        state.last_open.insert("p1:t1".into(), open_task("t1", "Edited task", None, 1));
        state.published.insert("p1:t1".into());
        assert!(poll::poll_ticktick(&server.api(), &mut state).is_err());
        assert!(state.published.contains("p1:t1"));
        assert!(state.last_open.contains_key("p1:t1"));
        assert!(state.verify_misses.is_empty());
    }
}

#[test]
fn an_empty_successful_poll_is_distinct_from_failed_lists() {
    let server = Server::new(|request| Some(match request {
        "GET /project" => ("200 OK", "[]"),
        "GET /project/inbox/data" => ("200 OK", r#"{"tasks":[]}"#),
        _ => ("503 Unavailable", ""),
    }));
    assert_eq!(poll::poll_ticktick(&server.api(), &mut PluginState::default()), Ok(json!({"composer":true})));
}

#[test]
fn a_partial_poll_keeps_confirmed_rows_in_the_failed_list_without_verifying_them() {
    let server = Server::new(|request| Some(match request {
        "POST /task/t1" | "POST /project/p1/task/t2/complete" => ("204 No Content", ""),
        "GET /project" => ("200 OK", r#"[{"id":"p1","name":"计划","kind":"TASK"}]"#),
        "GET /project/p1/data" => ("503 Unavailable", ""),
        "GET /project/inbox/data" => ("200 OK", r#"{"tasks":[{"id":"fresh","title":"Fresh inbox task"}]}"#),
        _ => ("404 Not Found", ""),
    }));
    let mut state = PluginState::default();
    for id in ["t1", "t2"] {
        state.last_open.insert(format!("p1:{id}"), open_task(id, "Task", None, 1));
        state.published.insert(format!("p1:{id}"));
    }
    let state = Mutex::new(state);
    assert_eq!(run_action("due.p1.t1.2026-11-20", &server, &state).0, Ok(json!(true)));
    assert_eq!(run_action("complete.p1.t2", &server, &state).0, Ok(json!(true)));
    let snapshot = poll::poll_ticktick(&server.api(), &mut state.lock().unwrap_or_else(|error| error.into_inner())).unwrap();
    let rows = snapshot["sessions"].as_array().unwrap();
    assert_eq!(rows.len(), 3);
    let row = |id| rows.iter().find(|row| row["id"] == id).unwrap();
    assert_eq!(row("p1:t1")["due"], "2026-11-20");
    assert_eq!(row("p1:t2")["status"], "completed");
    assert_eq!(row("inbox:fresh")["title"], "Fresh inbox task");
    assert!(!server.requests().iter().any(|request| request.starts_with("GET /project/p1/task/")));
}

#[test]
fn a_restarted_plugin_names_unreadable_lists_for_a_host_that_carries_them() {
    let failing = Server::new(|request| Some(match request {
        "POST /project/inbox/task/fresh/complete" => ("204 No Content", ""),
        "GET /project" => ("200 OK", r#"[{"id":"p1","name":"计划","kind":"TASK"}]"#),
        "GET /project/p1/data" => ("503 Unavailable", ""),
        "GET /project/inbox/data" => ("200 OK", r#"{"tasks":[{"id":"fresh","title":"Fresh inbox task"}]}"#),
        _ => ("404 Not Found", ""),
    }));
    let state = Mutex::new(PluginState::default());
    // An older host rejects an unknown publish field, so the list ids are only named to a host
    // that advertised support in its reserved settings key.
    let snapshot = poll::poll_ticktick(&failing.api(), &mut state.lock().unwrap_or_else(|error| error.into_inner())).unwrap();
    assert!(snapshot.get("failedTaskLists").is_none());
    state.lock().unwrap_or_else(|error| error.into_inner()).host_failed_lists = true;
    let snapshot = poll::poll_ticktick(&failing.api(), &mut state.lock().unwrap_or_else(|error| error.into_inner())).unwrap();
    assert_eq!(snapshot["failedTaskLists"], json!(["p1"]));
    assert_eq!(snapshot["sessions"].as_array().unwrap().len(), 1);
    // An action snapshot names the same lists: the host keeps their rows across replies too.
    let (result, published) = run_action("complete.inbox.fresh", &failing, &state);
    assert_eq!(result, Ok(json!(true)));
    assert_eq!(published.expect("published snapshot")["failedTaskLists"], json!(["p1"]));
    // Reading every list again settles them; the note goes away.
    let healthy = Server::new(|request| Some(match request {
        "GET /project" => ("200 OK", r#"[{"id":"p1","name":"计划","kind":"TASK"}]"#),
        "GET /project/p1/data" => ("200 OK", r#"{"tasks":[]}"#),
        "GET /project/inbox/data" => ("200 OK", r#"{"tasks":[]}"#),
        _ => ("404 Not Found", ""),
    }));
    let snapshot = poll::poll_ticktick(&healthy.api(), &mut state.lock().unwrap_or_else(|error| error.into_inner())).unwrap();
    assert!(snapshot.get("failedTaskLists").is_none());
}

#[test]
fn creating_a_list_publishes_it_and_returns_the_new_id() {
    let server = Server::new(|request| Some(if request == "POST /project" {
        ("200", r#"{"id":"p9","name":"学习","kind":"TASK"}"#)
    } else {
        ("404 Not Found", "")
    }));
    let state = Mutex::new(PluginState { host_task_lists: true, ..Default::default() });
    let (result, published) = run_action("list.create.学习", &server, &state);
    assert_eq!(result, Ok(json!({"id":"p9","name":"学习"})));
    assert_eq!(server.requests(), ["POST /project"]);
    assert!(server.bodies()[0].contains(r#""viewMode":"list""#));
    let published = published.expect("published snapshot");
    assert_eq!(published["taskLists"], json!([{"id":"p9","name":"学习"}]));
    assert_eq!(published["taskListActions"], json!(["list.create.","list.rename.","list.delete."]));
    let state = state.lock().unwrap();
    assert_eq!(state.lists.len(), 1);
    assert_eq!(state.lists[0].name, "学习");
}

#[test]
fn a_create_answer_without_a_body_finds_the_new_list_once() {
    let server = Server::new(|request| Some(match request {
        "POST /project" => ("200", ""),
        "GET /project" => ("200", r#"[{"id":"p1","name":"计划"},{"id":"p9","name":"学习"}]"#),
        _ => ("404 Not Found", ""),
    }));
    let mut state = PluginState::default();
    state.host_task_lists = true;
    state.lists.push(ProjectList { id: "p1".into(), name: "计划".into() });
    let state = Mutex::new(state);
    let (result, _) = run_action("list.create.学习", &server, &state);
    assert_eq!(result, Ok(json!({"id":"p9","name":"学习"})));
    assert_eq!(server.requests(), ["POST /project", "GET /project"]);
}

#[test]
fn renaming_a_list_updates_its_rows_without_a_poll() {
    let server = Server::new(|request| Some(if request == "POST /project/p1" {
        ("204 No Content", "")
    } else {
        ("404 Not Found", "")
    }));
    let mut state = PluginState::default();
    state.host_task_lists = true;
    state.lists.push(ProjectList { id: "p1".into(), name: "计划".into() });
    state.published.insert("p1:t1".into());
    state.last_open.insert("p1:t1".into(), open_task("t1", "活", None, 1));
    let state = Mutex::new(state);
    let (result, published) = run_action("list.rename.p1.学习", &server, &state);
    assert_eq!(result, Ok(json!(true)));
    assert_eq!(server.requests(), ["POST /project/p1"]);
    assert!(server.bodies()[0].contains("学习"));
    let published = published.expect("published snapshot");
    assert_eq!(published["taskLists"], json!([{"id":"p1","name":"学习"}]));
    assert_eq!(published["sessions"][0]["cwd"], "学习");
    let state = state.lock().unwrap();
    assert_eq!(state.lists[0].name, "学习");
    assert_eq!(state.last_open["p1:t1"].project_name, "学习");
}

#[test]
fn deleting_a_list_forgets_its_rows_and_names_them_for_the_host() {
    let server = Server::new(|request| Some(if request == "DELETE /project/p1" {
        ("204 No Content", "")
    } else {
        ("404 Not Found", "")
    }));
    let mut state = PluginState::default();
    state.host_task_lists = true;
    state.host_task_actions_v2 = true;
    state.lists.push(ProjectList { id: "p1".into(), name: "计划".into() });
    state.lists.push(ProjectList { id: "p2".into(), name: "生活".into() });
    state.published.insert("p1:t1".into());
    state.last_open.insert("p1:t1".into(), open_task("t1", "要删的活", None, 1));
    let mut other = open_task("t2", "留下的活", None, 2);
    other.project_id = "p2".into();
    other.project_name = "生活".into();
    state.published.insert("p2:t2".into());
    state.last_open.insert("p2:t2".into(), other);
    state.done.push(done_entry("p1:t3", "做完的活", now_millis()));
    let state = Mutex::new(state);
    let (result, published) = run_action("list.delete.p1", &server, &state);
    assert_eq!(result, Ok(json!(true)));
    assert_eq!(server.requests(), ["DELETE /project/p1"]);
    let published = published.expect("published snapshot");
    assert_eq!(published["taskLists"], json!([{"id":"p2","name":"生活"}]));
    let rows = published["sessions"].as_array().unwrap();
    assert!(rows.iter().all(|row| row["listId"] != "p1"), "the deleted list's rows are gone");
    assert!(rows.iter().any(|row| row["listId"] == "p2"));
    let mut removed: Vec<&str> = published["removedTaskIds"].as_array().unwrap().iter()
        .map(|value| value.as_str().unwrap()).collect();
    removed.sort();
    assert_eq!(removed, ["p1:t1", "p1:t3"]);
    let state = state.lock().unwrap();
    assert_eq!(state.lists.len(), 1);
    assert_eq!(state.last_open.keys().map(String::as_str).collect::<Vec<_>>(), ["p2:t2"]);
    assert!(state.done.is_empty());
    assert!(state.verify_misses.is_empty());
}

#[test]
fn moving_a_task_rekeys_its_row_and_names_the_old_key_for_the_host() {
    let server = Server::new(|request| Some(if request == "POST /task/move" {
        ("204 No Content", "")
    } else {
        ("404 Not Found", "")
    }));
    let mut state = PluginState::default();
    state.host_task_actions_v2 = true;
    state.lists.push(ProjectList { id: "p1".into(), name: "计划".into() });
    state.lists.push(ProjectList { id: "p2".into(), name: "生活".into() });
    state.published.insert("p1:t1".into());
    state.last_open.insert("p1:t1".into(), open_task("t1", "换清单的活", None, 1));
    let state = Mutex::new(state);
    let (result, published) = run_action("move.p1.t1.p2", &server, &state);
    assert_eq!(result, Ok(json!(true)));
    // The endpoint takes an array of move operations; the body names both lists and the task.
    assert_eq!(server.requests(), ["POST /task/move"]);
    for field in [r#""fromProjectId":"p1""#, r#""toProjectId":"p2""#, r#""taskId":"t1""#] {
        assert!(server.bodies()[0].contains(field), "{field}");
    }
    let published = published.expect("published snapshot");
    // The old key must not come back through the host's failed-list carryover after the move.
    assert_eq!(published["removedTaskIds"], json!(["p1:t1"]));
    let row = &published["sessions"][0];
    assert_eq!(row["id"], json!("p2:t1"));
    assert_eq!(row["listId"], json!("p2"));
    assert_eq!(row["cwd"], json!("生活"));
    let state = state.lock().unwrap();
    assert!(!state.last_open.contains_key("p1:t1"));
    assert!(state.published.contains("p2:t1") && !state.published.contains("p1:t1"));
    assert_eq!(state.last_open["p2:t1"].project_name, "生活");
}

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

