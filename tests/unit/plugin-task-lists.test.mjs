import { test } from "node:test";
import assert from "node:assert/strict";
import { pluginListSectionPair, pluginListSections, pluginTaskLists } from "../../src/features/plugins/pluginTaskLists.ts";
import {
  FOLDER_NAME_MAX_CHARS, LIST_NAME_MAX_CHARS, createdList, folderCreateAction, folderDeleteAction,
  folderRenameAction, listCreateAction, listDeleteAction, listGroupAction, listRenameAction,
  normalizeFolderName, normalizeListName, supportsListAction,
} from "../../src/features/plugins/pluginListActions.ts";

const row = (status, { listId = "p1", cwd = "工作" } = {}) => ({
  id: String(Math.random()), title: "t", cwd, listId, status, updatedAt: 0, action: null,
});

const list = (name) => ({ key: `id:${name}`, id: name, name, count: 0, groupId: null, groupName: null });

test("task lists count open rows and add lists the plugin published without rows", () => {
  const result = pluginTaskLists(
    [row("running", { listId: "p1" }), row("completed", { listId: "p1" }), row("running", { listId: "p2" })],
    "Inbox",
    [{ id: "p3", name: "空清单" }],
  );
  assert.equal(result.lists.get("id:p1").count, 1, "completed rows do not count");
  assert.equal(result.lists.get("id:p2").count, 1);
  assert.deepEqual(result.lists.get("id:p3"),
    { key: "id:p3", id: "p3", name: "空清单", count: 0, groupId: null, groupName: null });
});

test("metadata names win, so a rename shows before the rows are refetched", () => {
  const result = pluginTaskLists([row("running", { listId: "p1", cwd: "旧名字" })], "Inbox", [{ id: "p1", name: "新名字" }]);
  assert.equal(result.lists.get("id:p1").name, "新名字");
  assert.equal(result.lists.size, 1);
});

test("the inbox is named by the UI and never taken from metadata", () => {
  const result = pluginTaskLists([row("running", { listId: "inbox", cwd: null })], "Inbox", [{ id: "inbox", name: "" }]);
  assert.equal(result.lists.get("id:inbox").name, "Inbox");
  assert.equal(result.lists.size, 1);
});

test("lists sit in their folder's section; a declared folder with no lists keeps an empty block", () => {
  const result = pluginTaskLists(
    [row("running", { listId: "p1", cwd: "工作" })],
    "Inbox",
    [{ id: "p1", name: "工作" }, { id: "p2", name: "生活" }],
    [{ id: "g1", name: "公司" }, { id: "g2", name: "空文件夹" }],
    [{ id: "p1", name: "工作", groupId: "g1", groupName: "公司" }],
  );
  assert.deepEqual(result.groups.map((group) => group.groupName), ["公司", "空文件夹"]);
  assert.deepEqual(result.groups[0].lists.map((row) => row.name), ["工作"]);
  assert.deepEqual(result.groups[1].lists, [], "a new folder has a place to receive its first list");
  assert.deepEqual(result.ungrouped.map((row) => row.name), ["生活"]);
});

test("a group the provider dropped but lists still claim keeps its last known name", () => {
  const result = pluginTaskLists(
    [],
    "Inbox",
    [{ id: "p1", name: "工作" }],
    [],
    [{ id: "p1", name: "工作", groupId: "g1", groupName: "公司" }],
  );
  assert.deepEqual(result.groups.map((group) => group.groupName), ["公司"]);
  assert.equal(result.groups[0].lists[0].name, "工作");
});

test("a stale group with no name falls back to the ungrouped tail", () => {
  const result = pluginTaskLists(
    [],
    "Inbox",
    [{ id: "p1", name: "计划" }],
    [],
    [{ id: "p1", name: "计划", groupId: "NONE", groupName: "" }],
  );
  assert.deepEqual(result.groups, [], "an unnamed sentinel group is not a folder header");
  assert.deepEqual(result.ungrouped.map((row) => row.name), ["计划"]);
});

test("the filter menu drops empty folders while the manager keeps them", () => {
  const sections = {
    groups: [
      { groupId: "g1", groupName: "公司", lists: [list("工作")] },
      { groupId: "g2", groupName: "空文件夹", lists: [] },
    ],
    ungrouped: [list("生活")],
  };
  const view = new Map();
  const menu = pluginListSections(sections, view, "zh");
  const manager = pluginListSections(sections, view, "zh", true);
  assert.deepEqual(menu.groups.map((group) => group.groupName), ["公司"], "an empty folder is not drawn in the menu");
  assert.deepEqual(manager.groups.map((group) => group.groupName), ["公司", "空文件夹"]);
  assert.deepEqual(pluginListSectionPair(sections, view, "zh"), { menu, manager });
});

test("list names are trimmed and capped by characters", () => {
  assert.equal(normalizeListName("  学习  "), "学习");
  assert.equal(normalizeListName("   "), null);
  assert.equal(normalizeListName("学".repeat(LIST_NAME_MAX_CHARS)), "学".repeat(LIST_NAME_MAX_CHARS));
  assert.equal(normalizeListName("学".repeat(LIST_NAME_MAX_CHARS + 1)), null);
  assert.equal(normalizeListName("🎯".repeat(LIST_NAME_MAX_CHARS)), "🎯".repeat(LIST_NAME_MAX_CHARS), "counts code points");
});

test("folder names are trimmed and capped at the provider's 64 characters", () => {
  assert.equal(normalizeFolderName("  公司  "), "公司");
  assert.equal(normalizeFolderName("   "), null);
  assert.equal(normalizeFolderName("组".repeat(FOLDER_NAME_MAX_CHARS)), "组".repeat(FOLDER_NAME_MAX_CHARS));
  assert.equal(normalizeFolderName("组".repeat(FOLDER_NAME_MAX_CHARS + 1)), null);
  assert.equal(normalizeFolderName("🎯".repeat(FOLDER_NAME_MAX_CHARS)), "🎯".repeat(FOLDER_NAME_MAX_CHARS), "counts code points");
});

test("actions use the namespaces the plugin declares", () => {
  assert.equal(listCreateAction("学习"), "list.create.学习");
  assert.equal(listRenameAction("p1", "新.名字"), "list.rename.p1.新.名字");
  assert.equal(listDeleteAction("p1"), "list.delete.p1");
  assert.equal(folderCreateAction("研.发"), "folder.create.研.发");
  assert.equal(folderRenameAction("g1", "新.名字"), "folder.rename.g1.新.名字");
  assert.equal(folderDeleteAction("g1"), "folder.delete.g1");
  assert.equal(listGroupAction("p1", "g1"), "list.group.p1.g1");
  const declared = ["list.create.", "list.rename.", "list.delete."];
  assert.equal(supportsListAction(declared, "create"), true);
  assert.equal(supportsListAction(declared, "rename"), true);
  assert.equal(supportsListAction(declared, "delete"), true);
  assert.equal(supportsListAction(["list.create."], "delete"), false);
  assert.equal(supportsListAction(undefined, "create"), false);
  // An older plugin publishes only the list namespaces; the folder controls stay hidden.
  assert.equal(supportsListAction(declared, "folderCreate"), false);
  assert.equal(supportsListAction(declared, "move"), false);
  const all = [...declared, "folder.create.", "folder.rename.", "folder.delete.", "list.group."];
  assert.equal(supportsListAction(all, "folderCreate"), true);
  assert.equal(supportsListAction(all, "folderRename"), true);
  assert.equal(supportsListAction(all, "folderDelete"), true);
  assert.equal(supportsListAction(all, "move"), true);
});

test("a create answer carries the new list only when it has an id and a name", () => {
  assert.deepEqual(createdList({ id: "p9", name: "学习" }), { id: "p9", name: "学习" });
  assert.equal(createdList(true), null, "an id-less success is still a success");
  assert.equal(createdList({ id: "", name: "学习" }), null);
  assert.equal(createdList({ id: "p9" }), null);
  assert.equal(createdList(null), null);
});
