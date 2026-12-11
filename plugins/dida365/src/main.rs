// The plugin's wiring: SDK lifecycle, poll and action callbacks. The work lives beside it:
// `model` (task rows and provider fields), `api` (TickTick calls), `sessions` (published rows),
// `poll` (reconciling vanished rows) and `actions` (action ids and what they do).

mod actions;
mod api;
mod folders;
mod model;
mod poll;
mod sessions;

use fly_island_plugin_sdk::{empty, publish, run_with_background_refresh, ActionRefresh, Value};
use model::PluginState;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

fn main() {
    let state = Arc::new(Mutex::new(PluginState::default()));
    let poll_state = Arc::clone(&state);
    let action_state = Arc::clone(&state);
    // An action that already republished its row from memory needs no full pull; only one that
    // could not find the row there falls back to the SDK's immediate poll.
    let action_published = Arc::new(AtomicBool::new(false));
    let publish_flag = Arc::clone(&action_published);
    let refresh_flag = Arc::clone(&action_published);
    if run_with_background_refresh(Duration::from_secs(180), move |settings| {
        let token = settings["token"].as_str().map(str::trim).filter(|value| !value.is_empty());
        let Some(token) = token else {
            poll_state.lock().unwrap_or_else(|error| error.into_inner()).host_failed_lists = false;
            return Ok(empty());
        };
        let mut state = poll_state.lock().unwrap_or_else(|error| error.into_inner());
        // Reserved host capability; absent on older hosts, which reject the publish field.
        state.host_failed_lists = settings["_host-failed-task-lists"] == true;
        state.host_task_actions_v2 = settings["_host-task-actions-v2"] == true;
        state.host_task_actions_v3 = settings["_host-task-actions-v3"] == true;
        state.host_task_lists = settings["_host-task-lists"] == true;
        state.host_task_groups = settings["_host-task-groups"] == true;
        state.host_folder_actions = settings["_host-list-folders"] == true;
        state.host_task_move = settings["_host-task-move"] == true;
        state.host_task_rename = settings["_host-task-rename"] == true;
        poll::poll_ticktick(&api::Api::new(token), &mut state)
    }, move |action_id, settings| {
        let Some(token) = settings["token"].as_str().map(str::trim).filter(|value| !value.is_empty()) else {
            return Err("TickTick API token is missing".to_owned());
        };
        publish_flag.store(false, Ordering::Relaxed);
        {
            let mut state = action_state.lock().unwrap_or_else(|error| error.into_inner());
            state.host_failed_lists = settings["_host-failed-task-lists"] == true;
            state.host_task_actions_v2 = settings["_host-task-actions-v2"] == true;
            state.host_task_actions_v3 = settings["_host-task-actions-v3"] == true;
            state.host_task_lists = settings["_host-task-lists"] == true;
            state.host_task_groups = settings["_host-task-groups"] == true;
            state.host_folder_actions = settings["_host-list-folders"] == true;
            state.host_task_move = settings["_host-task-move"] == true;
            state.host_task_rename = settings["_host-task-rename"] == true;
        }
        actions::handle(action_id, &api::Api::new(token), &action_state, |snapshot| {
            publish_flag.store(true, Ordering::Relaxed);
            let _ = publish(snapshot);
        })
    }, |id| {
        if id == "sync" {
            let state = Arc::clone(&state);
            Some(Box::new(move |settings: &Value| {
                let token = settings["token"].as_str().map(str::trim).filter(|value| !value.is_empty());
                let Some(token) = token else { return Ok(empty()); };
                // A sync clicked while a poll or another sync holds the state is already covered
                // by that pull; wait for it and publish what it left instead of queueing a
                // second full pull. The worker still has to return a snapshot: the SDK publishes
                // whatever it gets, so an empty value would wipe the page.
                let mut state = match state.try_lock() {
                    Ok(guard) => guard,
                    Err(std::sync::TryLockError::WouldBlock) => {
                        let state = state.lock().unwrap_or_else(|error| error.into_inner());
                        return Ok(sessions::snapshot_from_memory(&state));
                    }
                    Err(std::sync::TryLockError::Poisoned(error)) => error.into_inner(),
                };
                state.host_failed_lists = settings["_host-failed-task-lists"] == true;
                state.host_task_actions_v2 = settings["_host-task-actions-v2"] == true;
                state.host_task_actions_v3 = settings["_host-task-actions-v3"] == true;
                state.host_task_lists = settings["_host-task-lists"] == true;
                state.host_task_groups = settings["_host-task-groups"] == true;
                state.host_folder_actions = settings["_host-list-folders"] == true;
                state.host_task_move = settings["_host-task-move"] == true;
                state.host_task_rename = settings["_host-task-rename"] == true;
                poll::poll_ticktick(&api::Api::new(token), &mut state)
            }) as Box<dyn FnOnce(&Value) -> Result<Value, String> + Send>)
        } else {
            None
        }
    }, |id, result| next_refresh(id, refresh_flag.swap(false, Ordering::Relaxed), result)).is_err() {
        std::process::exit(1);
    }
}

/// An action that republished its row from memory keeps the scheduled rhythm; one that had no row
/// to show still falls back to an immediate full pull. Reads never change the plan.
fn next_refresh(id: &str, published: bool, result: &Result<Value, String>) -> ActionRefresh {
    if id == "sync" || id == "test" || id.starts_with("search.") || id.starts_with("detail.") {
        return ActionRefresh::KeepScheduled;
    }
    if result.as_ref().is_err_and(|error| error == "plugin_action_unconfirmed") {
        return ActionRefresh::Now;
    }
    if result.is_err() || published {
        return ActionRefresh::KeepScheduled;
    }
    ActionRefresh::Now
}

#[cfg(test)]
mod tests;
