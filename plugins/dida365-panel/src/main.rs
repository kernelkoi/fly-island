//! API 1 panel-only plugin: a read-only summary of the account's open TickTick tasks.
//! It uses only the stock `panel` contribution, so the host needs no task-specific UI or fields.

mod api;
mod model;
mod panel;

use fly_island_plugin_sdk::{json, run, Value};
use panel::Lang;
use std::time::Duration;

fn token(settings: &Value) -> Option<&str> {
    settings["token"].as_str().map(str::trim).filter(|value| !value.is_empty())
}

fn main() {
    let mut last = None;
    let mut last_success = None;
    let result = run(
        Duration::from_secs(180),
        |settings| poll(settings, &mut last, &mut last_success),
        action,
    );
    if result.is_err() {
        std::process::exit(1);
    }
}

fn poll(
    settings: &Value,
    last: &mut Option<Value>,
    last_success: &mut Option<i64>,
) -> Result<Value, String> {
    let lang = Lang::from_settings(settings);
    let Some(token) = token(settings) else {
        *last = None;
        *last_success = None;
        return Ok(panel::disconnected(lang));
    };
    let now = fly_island_plugin_sdk::now();
    match api::fetch_open_tasks(token) {
        Ok(fetched) => {
            let snapshot = panel::snapshot(lang, &fetched.tasks, now, fetched.failed_lists);
            *last = Some(snapshot.clone());
            *last_success = Some(now);
            Ok(snapshot)
        }
        // Keep the last successful rows visible and mark them stale instead of clearing the page.
        Err(_) => Ok(match last.as_ref() {
            Some(previous) => panel::stale(lang, previous.clone(), *last_success),
            None => panel::unreachable(lang),
        }),
    }
}

fn action(id: &str, settings: &Value) -> Result<Value, String> {
    let token = token(settings).ok_or("TickTick API token is missing")?;
    match id {
        // The SDK polls again right after an action returns, so syncing means validating the
        // token here and letting that immediate poll publish the refreshed rows.
        "sync" => Ok(json!({"ok": true})),
        "test" => {
            api::fetch_projects(token)?;
            Ok(json!({"ok": true}))
        }
        _ => Err("Unknown action".to_owned()),
    }
}

#[cfg(test)]
mod tests;
