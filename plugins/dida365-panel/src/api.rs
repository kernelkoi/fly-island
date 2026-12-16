//! TickTick Open API reads for the summary. Only GET requests; the token stays in the
//! Authorization header and response bodies are never echoed to the host.

use crate::model::{parse_tasks, Task};
use fly_island_plugin_sdk::Value;
use std::io::Read;
use std::time::{Duration, Instant};

const API_BASE: &str = "https://api.dida365.com/open/v1";
const RESPONSE_MAX: u64 = 8 * 1024 * 1024;
const REQUEST_TIMEOUT: Duration = Duration::from_secs(10);
/// Stop reading lists after this budget so a slow list cannot stall the whole poll.
const POLL_BUDGET: Duration = Duration::from_secs(20);

pub(crate) struct Fetched {
    pub(crate) tasks: Vec<Task>,
    pub(crate) failed_lists: usize,
}

fn get_json(token: &str, path: &str) -> Result<Value, String> {
    let response = ureq::get(&format!("{API_BASE}{path}"))
        .set("Authorization", &format!("Bearer {token}"))
        .set("Accept", "application/json")
        .timeout(REQUEST_TIMEOUT)
        .call()
        .map_err(|_| "TickTick request failed".to_owned())?;
    let mut body = String::new();
    response.into_reader().take(RESPONSE_MAX + 1).read_to_string(&mut body)
        .map_err(|_| "TickTick response could not be read".to_owned())?;
    if body.len() as u64 > RESPONSE_MAX {
        return Err("TickTick response is too large".to_owned());
    }
    body.parse().map_err(|_| "TickTick response is not JSON".to_owned())
}

pub(crate) fn fetch_projects(token: &str) -> Result<Vec<(String, String)>, String> {
    let payload = get_json(token, "/project")?;
    let projects = payload.as_array().or_else(|| payload["data"].as_array())
        .ok_or_else(|| "TickTick project list is invalid".to_owned())?;
    Ok(projects.iter().filter_map(|project| {
        let id = project["id"].as_str().filter(|id| !id.is_empty())?;
        Some((id.to_owned(), project["name"].as_str().unwrap_or("").trim().to_owned()))
    }).collect())
}

pub(crate) fn fetch_open_tasks(token: &str) -> Result<Fetched, String> {
    let projects = fetch_projects(token)?;
    let started = Instant::now();
    let mut tasks = Vec::new();
    let mut failed_lists = 0;
    for (index, (id, name)) in projects.iter().enumerate() {
        if index > 0 && started.elapsed() > POLL_BUDGET {
            failed_lists += 1;
            continue;
        }
        match get_json(token, &format!("/project/{id}/data")) {
            Ok(payload) => {
                let Some(list) = payload["tasks"].as_array().or_else(|| payload["data"]["tasks"].as_array()) else {
                    failed_lists += 1;
                    continue;
                };
                tasks.extend(parse_tasks(list, id, name));
            }
            Err(_) => failed_lists += 1,
        }
    }
    if !projects.is_empty() && failed_lists == projects.len() {
        return Err("TickTick task lists could not be read".to_owned());
    }
    Ok(Fetched { tasks, failed_lists })
}
