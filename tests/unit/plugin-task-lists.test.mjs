import { test } from "node:test";
import assert from "node:assert/strict";
import { pluginTaskLists } from "../../src/features/plugins/pluginTaskLists.ts";
import {
  LIST_NAME_MAX_CHARS, createdList, listCreateAction, listDeleteAction, listRenameAction,
  normalizeListName, supportsListAction,
} from "../../src/features/plugins/pluginListActions.ts";

const row = (status, { listId = "p1", cwd = "工作" } = {}) => ({
  id: String(Math.random()), title: "t", cwd, listId, status, updatedAt: 0, action: null,
});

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

test("lists sit in their folder's section; empty folders are dropped and ungrouped stay last", () => {
  const result = pluginTaskLists(
    [row("running", { listId: "p1", cwd: "工作" })],
    "Inbox",
    [{ id: "p1", name: "工作" }, { id: "p2", name: "生活" }],
    [{ id: "g1", name: "公司" }, { id: "g2", name: "空文件夹" }],
    [{ id: "p1", name: "工作", groupId: "g1", groupName: "公司" }],
  );
  assert.deepEqual(result.groups.map((group) => group.groupName), ["公司"], "an empty folder is not drawn");
  assert.deepEqual(result.groups[0].lists.map((list) => list.name), ["工作"]);
  assert.deepEqual(result.ungrouped.map((list) => list.name), ["生活"]);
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

test("list names are trimmed and capped by characters", () => {
  assert.equal(normalizeListName("  学习  "), "学习");
  assert.equal(normalizeListName("   "), null);
  assert.equal(normalizeListName("学".repeat(LIST_NAME_MAX_CHARS)), "学".repeat(LIST_NAME_MAX_CHARS));
  assert.equal(normalizeListName("学".repeat(LIST_NAME_MAX_CHARS + 1)), null);
  assert.equal(normalizeListName("🎯".repeat(LIST_NAME_MAX_CHARS)), "🎯".repeat(LIST_NAME_MAX_CHARS), "counts code points");
});

test("actions use the namespaces the plugin declares", () => {
  assert.equal(listCreateAction("学习"), "list.create.学习");
  assert.equal(listRenameAction("p1", "新.名字"), "list.rename.p1.新.名字");
  assert.equal(listDeleteAction("p1"), "list.delete.p1");
  const declared = ["list.create.", "list.rename.", "list.delete."];
  assert.equal(supportsListAction(declared, "create"), true);
  assert.equal(supportsListAction(declared, "rename"), true);
  assert.equal(supportsListAction(declared, "delete"), true);
  assert.equal(supportsListAction(["list.create."], "delete"), false);
  assert.equal(supportsListAction(undefined, "create"), false);
});

test("a create answer carries the new list only when it has an id and a name", () => {
  assert.deepEqual(createdList({ id: "p9", name: "学习" }), { id: "p9", name: "学习" });
  assert.equal(createdList(true), null, "an id-less success is still a success");
  assert.equal(createdList({ id: "", name: "学习" }), null);
  assert.equal(createdList({ id: "p9" }), null);
  assert.equal(createdList(null), null);
});
