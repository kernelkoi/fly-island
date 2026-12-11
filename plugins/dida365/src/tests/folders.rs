// Folder actions: create, rename, dissolve, and moving a list into one. They live apart from the
// list and task writes so that file stays within its size limit.
use super::write_consistency::{run_action, Server};
use crate::model::{PluginState, ProjectGroup, ProjectList};
use fly_island_plugin_sdk::json;
use std::sync::Mutex;

#[test]
fn creating_a_folder_publishes_it_and_returns_the_new_id() {
    let server = Server::new(|request| Some(if request == "POST /project/group" {
        ("200", r#"{"id":"g9","name":"学习组"}"#)
    } else {
        ("404 Not Found", "")
    }));
    let state = Mutex::new(PluginState {
        host_task_lists: true, host_task_groups: true, host_folder_actions: true, ..Default::default()
    });
    let (result, published) = run_action("folder.create.学习组", &server, &state);
    assert_eq!(result, Ok(json!({"id":"g9","name":"学习组"})));
    assert_eq!(server.requests(), ["POST /project/group"]);
    assert!(server.bodies()[0].contains(r#""name":"学习组""#));
    let published = published.expect("published snapshot");
    assert_eq!(published["taskGroups"], json!([{"id":"g9","name":"学习组"}]));
    assert_eq!(published["taskListActions"].as_array().map(Vec::len), Some(7));
    assert_eq!(state.lock().unwrap().groups.len(), 1);
}

#[test]
fn a_folder_answer_without_a_body_finds_the_new_folder_once() {
    let server = Server::new(|request| Some(match request {
        "POST /project/group" => ("200", ""),
        "GET /project/group" => ("200", r#"[{"id":"g1","name":"旧"},{"id":"g9","name":"学习组"}]"#),
        _ => ("404 Not Found", ""),
    }));
    let mut state = PluginState { host_task_groups: true, ..Default::default() };
    state.groups.push(ProjectGroup { id: "g1".into(), name: "旧".into() });
    let state = Mutex::new(state);
    let (result, _) = run_action("folder.create.学习组", &server, &state);
    assert_eq!(result, Ok(json!({"id":"g9","name":"学习组"})));
    assert_eq!(server.requests(), ["POST /project/group", "GET /project/group"]);
}

#[test]
fn renaming_a_folder_renames_its_lists_without_a_poll() {
    let server = Server::new(|request| Some(if request == "POST /project/group/g1" {
        ("204 No Content", "")
    } else {
        ("404 Not Found", "")
    }));
    let mut state = PluginState { host_task_groups: true, ..Default::default() };
    state.groups.push(ProjectGroup { id: "g1".into(), name: "旧名".into() });
    state.lists.push(ProjectList { id: "p1".into(), name: "工作".into(), group_id: Some("g1".into()), group_name: Some("旧名".into()) });
    let state = Mutex::new(state);
    let (result, published) = run_action("folder.rename.g1.新组", &server, &state);
    assert_eq!(result, Ok(json!(true)));
    assert_eq!(server.requests(), ["POST /project/group/g1"]);
    assert!(server.bodies()[0].contains(r#""name":"新组""#));
    let published = published.expect("published snapshot");
    assert_eq!(published["taskGroups"], json!([{"id":"g1","name":"新组"}]));
    assert_eq!(published["groupedTaskLists"][0]["groupName"], "新组");
    assert_eq!(state.lock().unwrap().lists[0].group_name.as_deref(), Some("新组"));
}

#[test]
fn dissolving_a_folder_leaves_its_lists_ungrouped() {
    let server = Server::new(|request| Some(if request == "DELETE /project/group/g1" {
        ("204 No Content", "")
    } else {
        ("404 Not Found", "")
    }));
    let mut state = PluginState { host_task_groups: true, ..Default::default() };
    state.groups.push(ProjectGroup { id: "g1".into(), name: "公司".into() });
    state.lists.push(ProjectList { id: "p1".into(), name: "工作".into(), group_id: Some("g1".into()), group_name: Some("公司".into()) });
    let state = Mutex::new(state);
    let (result, published) = run_action("folder.delete.g1", &server, &state);
    assert_eq!(result, Ok(json!(true)));
    let published = published.expect("published snapshot");
    assert_eq!(published["taskGroups"], json!([]));
    assert_eq!(published["groupedTaskLists"], json!([]));
    let state = state.lock().unwrap();
    assert!(state.groups.is_empty());
    assert_eq!(state.lists[0].group_id, None);
}

#[test]
fn moving_a_list_into_a_folder_republishes_its_membership() {
    let server = Server::new(|request| Some(if request == "POST /project/p1" {
        ("204 No Content", "")
    } else {
        ("404 Not Found", "")
    }));
    let mut state = PluginState { host_task_groups: true, ..Default::default() };
    state.groups.push(ProjectGroup { id: "g1".into(), name: "公司".into() });
    state.lists.push(ProjectList { id: "p1".into(), name: "工作".into(), group_id: None, group_name: None });
    let state = Mutex::new(state);
    let (result, published) = run_action("list.group.p1.g1", &server, &state);
    assert_eq!(result, Ok(json!(true)));
    assert!(server.bodies()[0].contains(r#""groupId":"g1""#));
    let published = published.expect("published snapshot");
    assert_eq!(published["groupedTaskLists"], json!([{"id":"p1","name":"工作","groupId":"g1","groupName":"公司"}]));
    assert_eq!(state.lock().unwrap().lists[0].group_id.as_deref(), Some("g1"));
}
