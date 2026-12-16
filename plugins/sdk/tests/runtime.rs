use fly_island_plugin_sdk::{json, publish, run, run_with_action_refresh, run_with_background_refresh, session_with_detail, stale, ActionRefresh, Value};
use std::{
    io::Write,
    process::{Command, Stdio},
    time::Duration,
};

const CHILD_ENV: &str = "FLY_ISLAND_SDK_RUNTIME_TEST_CHILD";
const BACKGROUND_MODE: &str = "background";

fn snapshot(id: &str) -> Value {
    json!({"sessions": [session_with_detail(id, id, None, "running", 1, None, None)]})
}

#[test]
fn stdio_child() {
    let Ok(mode) = std::env::var(CHILD_ENV) else { return; };
    let mut first_poll = true;
    let poll = |_: &Value| {
            if std::mem::take(&mut first_poll) {
                Ok(snapshot("poll"))
            } else {
                Err("test refresh failure".into())
            }
    };
    let action = |id: &str, _: &Value| {
            publish(snapshot(id)).map_err(|error| error.to_string())?;
            if id == "write" {
                publish(stale(snapshot("stale-action"))).map_err(|error| error.to_string())?;
            }
            if id == "oversized" {
                return Ok(json!("长".repeat(100_000)));
            }
            if id == "oversized-error" {
                return Err("长".repeat(100_000));
            }
            Ok(json!(id))
    };
    let interval = Duration::from_secs(3600);
    if mode == BACKGROUND_MODE {
        run_with_background_refresh(interval, poll, action, |id| if id == "sync" {
            Some(Box::new(move |_: &Value| {
                std::thread::sleep(Duration::from_millis(50));
                Ok(snapshot("sync-result"))
            }) as Box<dyn FnOnce(&Value) -> Result<Value, String> + Send>)
        } else {
            None
        }, |id, _| match id {
            "sync" => ActionRefresh::KeepScheduled,
            _ => ActionRefresh::Now,
        }).unwrap();
    } else if mode == "policy" {
        run_with_action_refresh(interval, poll, action, |id, _| match id {
            "search.example" => ActionRefresh::KeepScheduled,
            "sync" => ActionRefresh::AfterInterval,
            _ => ActionRefresh::Now,
        }).unwrap();
    } else {
        run(interval, poll, action).unwrap();
    }
}

fn exchange(actions: &[Value]) -> Vec<Value> {
    exchange_with_mode(actions, "legacy")
}

fn exchange_with_mode(actions: &[Value], mode: &str) -> Vec<Value> {
    let mut child = Command::new(std::env::current_exe().unwrap())
        .args(["--exact", "stdio_child", "--nocapture"])
        .env(CHILD_ENV, mode)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    {
        let mut input = child.stdin.take().unwrap();
        writeln!(
            input,
            "{}",
            json!({"jsonrpc":"2.0","id":0,"method":"initialize","params":{"apiVersion":1}})
        )
        .unwrap();
        for (index, params) in actions.iter().enumerate() {
            writeln!(
                input,
                "{}",
                json!({"jsonrpc":"2.0","id":index + 1,"method":"action","params":params})
            )
            .unwrap();
            if params["id"] == "sync" {
                std::thread::sleep(Duration::from_millis(100));
            }
        }
        writeln!(input, "{}", json!({"jsonrpc":"2.0","method":"shutdown"})).unwrap();
        writeln!(input, "{}", json!({"jsonrpc":"2.0","method":"shutdown"})).unwrap();
    }
    let output = child.wait_with_output().unwrap();
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    // The test harness can prefix the first JSON-RPC line with the child test name.
    String::from_utf8(output.stdout)
        .unwrap()
        .lines()
        .filter_map(|line| line.find('{').map(|start| &line[start..]))
        .map(|line| serde_json::from_str(line).unwrap())
        .collect()
}

fn reply(messages: &[Value], id: u64) -> &Value {
    messages
        .iter()
        .find(|message| message["id"] == id)
        .unwrap()
}

fn published(messages: &[Value]) -> Vec<(&str, bool)> {
    messages
        .iter()
        .filter(|message| message["method"] == "publish")
        .map(|message| {
            let params = &message["params"];
            (
                params["sessions"][0]["id"].as_str().unwrap(),
                params["stale"] == true,
            )
        })
        .collect()
}

#[test]
fn handshake_announces_support_for_action_deadlines() {
    let messages = exchange(&[]);
    assert_eq!(reply(&messages, 0)["result"]["actionStartDeadline"], true);
}

#[test]
fn expired_action_is_rejected_before_callback() {
    let messages = exchange(&[json!({"id":"expired","startByMs":i64::MIN})]);
    assert_eq!(
        reply(&messages, 1)["error"]["message"],
        "plugin_action_expired"
    );
    assert_eq!(published(&messages), vec![("poll", false)]);
}

#[test]
fn actions_work_with_future_deadline_or_without_one() {
    let messages = exchange(&[
        json!({"id":"future","startByMs":i64::MAX}),
        json!({"id":"legacy"}),
    ]);
    assert_eq!(reply(&messages, 1)["result"], "future");
    assert_eq!(reply(&messages, 2)["result"], "legacy");
}

#[test]
fn invalid_deadline_is_rejected_before_callback() {
    let messages = exchange(&[
        json!({"id":"string","startByMs":"0"}),
        json!({"id":"fraction","startByMs":0.5}),
        json!({"id":"out-of-range","startByMs":i64::MAX as u64 + 1}),
    ]);
    for id in 1..=3 {
        assert_eq!(reply(&messages, id)["error"]["code"], -32602);
    }
    assert_eq!(published(&messages), vec![("poll", false)]);
}

#[test]
fn failed_poll_resends_latest_fresh_action_publish() {
    let messages = exchange(&[json!({"id":"write"})]);
    assert_eq!(reply(&messages, 1)["result"], "write");
    assert_eq!(
        published(&messages),
        vec![
            ("poll", false),
            ("write", false),
            ("stale-action", true),
            ("write", true),
        ]
    );
}

#[test]
fn background_action_acknowledges_then_publishes() {
    let messages = exchange_with_mode(&[json!({"id":"sync"})], BACKGROUND_MODE);
    assert_eq!(reply(&messages, 1)["result"], true);
    assert_eq!(published(&messages), vec![("poll", false), ("sync-result", false)]);
}

#[test]
fn configured_actions_can_keep_or_reset_the_poll_deadline() {
    let messages = exchange_with_mode(&[
        json!({"id":"search.example"}), json!({"id":"sync"}), json!({"id":"write"}),
    ], "policy");
    assert_eq!(published(&messages), vec![
        ("poll", false), ("search.example", false), ("sync", false),
        ("write", false), ("stale-action", true), ("write", true),
    ]);
}

#[test]
fn oversized_action_reply_returns_an_error_and_keeps_the_connection_open() {
    let messages = exchange(&[
        json!({"id":"oversized"}), json!({"id":"oversized-error"}), json!({"id":"next"}),
    ]);
    for id in [1, 2] {
        let message = reply(&messages, id)["error"]["message"].as_str().unwrap();
        assert!(message.len() < 300, "unexpected error size: {}", message.len());
    }
    assert_eq!(reply(&messages, 3)["result"], "next");
}
