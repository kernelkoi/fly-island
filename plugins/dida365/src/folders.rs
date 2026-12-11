// Folder (project group) actions: create, rename, dissolve, and moving a list into one.

use fly_island_plugin_sdk::{json, Value};
use crate::actions::valid_project_id;
use crate::api::{create_project_group, delete_project_group, fetch_project_groups, move_project_to_group, rename_project_group, Api};
use crate::model::{PluginState, ProjectGroup};

/// The provider caps folder names at 64 characters; count characters like every other name.
pub(crate) const FOLDER_NAME_MAX_CHARS: usize = 64;

fn valid_group_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 4096 && !id.contains('\0') && !id.contains('.')
}

fn valid_folder_name(payload: &str) -> Option<&str> {
    let name = payload.trim();
    (!name.is_empty() && name.chars().count() <= FOLDER_NAME_MAX_CHARS && !name.contains('\0')).then_some(name)
}

/// `folder.create.<name>`: everything after the prefix is the folder's name; dots are kept.
pub(crate) fn parse_folder_create_action(action_id: &str) -> Option<&str> {
    valid_folder_name(action_id.strip_prefix("folder.create.")?)
}

/// `folder.rename.<groupId>.<name>`: group ids carry no dots, so the first dot separates them
/// from a name that may contain them.
pub(crate) fn parse_folder_rename_action(action_id: &str) -> Option<(&str, &str)> {
    let (group_id, name) = action_id.strip_prefix("folder.rename.")?.split_once('.')?;
    let name = valid_folder_name(name)?;
    valid_group_id(group_id).then_some((group_id, name))
}

/// `folder.delete.<groupId>`: the prefix ends at a dot, so the id needs no verb of its own.
pub(crate) fn parse_folder_delete_action(action_id: &str) -> Option<&str> {
    let group_id = action_id.strip_prefix("folder.delete.")?;
    valid_group_id(group_id).then_some(group_id)
}

/// `list.group.<projectId>.<groupId>`: ids carry no dots, so the first dot separates them.
pub(crate) fn parse_list_group_action(action_id: &str) -> Option<(&str, &str)> {
    let (project_id, group_id) = action_id.strip_prefix("list.group.")?.split_once('.')?;
    (valid_project_id(project_id) && valid_group_id(group_id)).then_some((project_id, group_id))
}

/// What a folder action did. `Created` carries the answer the page selects with; `Changed` means
/// the snapshot must be republished; `Unchanged` means the provider has not named the new folder
/// yet and the next poll will pick it up.
pub(crate) enum FolderOutcome {
    Created(Value),
    Changed,
    Unchanged,
}

/// One folder action, if the id names one. Malformed ids under these prefixes answer an error, the
/// same way the list actions do: a silent `true` would make the page keep a name nobody accepted.
pub(crate) fn handle(action_id: &str, api: &Api<'_>, state: &mut PluginState) -> Option<Result<FolderOutcome, String>> {
    let ours = ["folder.create.", "folder.rename.", "folder.delete.", "list.group."]
        .iter()
        .any(|prefix| action_id.starts_with(prefix));
    ours.then(|| run(action_id, api, state))
}

fn run(action_id: &str, api: &Api<'_>, state: &mut PluginState) -> Result<FolderOutcome, String> {
    if let Some(name) = parse_folder_create_action(action_id) {
        let created = create_project_group(api, name)?;
        let payload = created.as_ref().map(|value| value.get("data").unwrap_or(value));
        let mut found = payload.and_then(|group| {
            let id = group["id"].as_str()?.trim();
            (!id.is_empty()).then(|| (id.to_owned(), group["name"].as_str().unwrap_or(name).to_owned()))
        });
        if found.is_none() {
            // The reply carried no folder body; ask the provider's folder list once for the new id.
            let known: Vec<&str> = state.groups.iter().map(|group| group.id.as_str()).collect();
            found = fetch_project_groups(api)?
                .into_iter()
                .find(|(id, group_name)| !known.contains(&id.as_str()) && group_name.trim() == name);
        }
        let Some((id, provider_name)) = found else {
            // Created, but neither reply nor folder list names it yet: the next poll will.
            return Ok(FolderOutcome::Unchanged);
        };
        state.groups.retain(|group| group.id != id);
        state.groups.push(ProjectGroup { id: id.clone(), name: provider_name.clone() });
        return Ok(FolderOutcome::Created(json!({"id": id, "name": provider_name})));
    }
    if action_id.starts_with("folder.create.") {
        return Err("Invalid TickTick folder name".to_owned());
    }
    if let Some((group_id, name)) = parse_folder_rename_action(action_id) {
        rename_project_group(api, group_id, name)?;
        if let Some(group) = state.groups.iter_mut().find(|group| group.id == group_id) {
            group.name = name.to_owned();
        }
        // Lists carry the folder name they were fetched with; the menu and the manager must agree
        // before the next poll replaces them.
        for list in state.lists.iter_mut().filter(|list| list.group_id.as_deref() == Some(group_id)) {
            list.group_name = Some(name.to_owned());
        }
        return Ok(FolderOutcome::Changed);
    }
    if action_id.starts_with("folder.rename.") {
        return Err("Invalid TickTick folder rename action".to_owned());
    }
    if let Some(group_id) = parse_folder_delete_action(action_id) {
        delete_project_group(api, group_id)?;
        state.groups.retain(|group| group.id != group_id);
        // The provider keeps the folder's lists and makes them ungrouped; the next poll confirms.
        for list in state.lists.iter_mut().filter(|list| list.group_id.as_deref() == Some(group_id)) {
            list.group_id = None;
            list.group_name = None;
        }
        return Ok(FolderOutcome::Changed);
    }
    if action_id.starts_with("folder.delete.") {
        return Err("Invalid TickTick folder delete action".to_owned());
    }
    if let Some((project_id, group_id)) = parse_list_group_action(action_id) {
        move_project_to_group(api, project_id, group_id)?;
        let group_name = state.groups.iter().find(|group| group.id == group_id).map(|group| group.name.clone());
        if let Some(list) = state.lists.iter_mut().find(|list| list.id == project_id) {
            list.group_id = Some(group_id.to_owned());
            list.group_name = group_name;
        }
        return Ok(FolderOutcome::Changed);
    }
    Err("Invalid TickTick folder move action".to_owned())
}
