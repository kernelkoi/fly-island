import { test } from "node:test";
import assert from "node:assert/strict";
import { dida365OpenCount, dida365SlotListName } from "../../src/features/plugins/dida365SlotCount.ts";
import { DEFAULT_PLUGIN_ISLAND_SLOT } from "../../src/features/plugins/island-slot/storage.ts";

/** A snapshot with only what the count reads; the host fills in the rest. */
function snapshot({ installed = true, enabled = true, rows = [] } = {}) {
  return {
    registry: { developerMode: false, indexUrl: "", installed: installed ? { dida365: { enabled } } : {} },
    live: { dida365: { status: "running", quota: [], notifications: [], sessions: rows } },
  };
}

const task = (status, listId = "p1", cwd = "工作") => ({ id: String(Math.random()), title: "t", cwd, listId, status, updatedAt: 0, action: null });

test("the TickTick slot counts the open rows the plugin published", () => {
  assert.equal(dida365OpenCount(snapshot({ rows: [task("running"), task("waiting")] })), 2);
  assert.equal(dida365OpenCount(snapshot({ rows: [task("running"), task("completed"), task("running")] })), 2, "completed rows do not count");
});

test("the TickTick slot takes no room without open tasks or while switched off", () => {
  assert.equal(dida365OpenCount(snapshot({ rows: [] })), null);
  assert.equal(dida365OpenCount(snapshot({ rows: [task("completed")] })), null, "only completed rows leave nothing to show");
  assert.equal(dida365OpenCount(snapshot({ enabled: false, rows: [task("running")] })), null, "a switched-off plugin shows no slot");
  assert.equal(dida365OpenCount({ registry: { developerMode: false, indexUrl: "", installed: {} }, live: {} }), null, "not installed");
});

test("the slot's own switch hides it without switching the plugin off", () => {
  assert.equal(dida365OpenCount(snapshot({ rows: [task("running")] }), { ...DEFAULT_PLUGIN_ISLAND_SLOT, show: false }), null);
  assert.equal(dida365OpenCount(snapshot({ rows: [task("running")] }), { ...DEFAULT_PLUGIN_ISLAND_SLOT, show: true }), 1);
});

test("a chosen list limits the count to that list's open rows", () => {
  const rows = [task("running", "p1"), task("running", "p1"), task("running", "p2"), task("completed", "p2")];
  assert.equal(dida365OpenCount(snapshot({ rows }), { show: true, listId: "p1", listName: "工作" }), 2);
  assert.equal(dida365OpenCount(snapshot({ rows }), { show: true, listId: "p2", listName: "生活" }), 1);
  assert.equal(dida365OpenCount(snapshot({ rows }), { show: true, listId: "p3", listName: "空清单" }), null, "a list with nothing open leaves no slot");
});

test("the slot names the list it counts; the inbox uses the UI language name", () => {
  const rows = [task("running", "p1", "工作"), task("running", "inbox", null)];
  assert.equal(dida365SlotListName(snapshot({ rows }), { show: true, listId: null, listName: null }, "收集箱"), null);
  assert.equal(dida365SlotListName(snapshot({ rows }), { show: true, listId: "p1", listName: "旧名" }, "收集箱"), "工作");
  assert.equal(dida365SlotListName(snapshot({ rows }), { show: true, listId: "inbox", listName: null }, "收集箱"), "收集箱");
  assert.equal(dida365SlotListName(snapshot({ rows }), { show: true, listId: "p9", listName: "已改名" }, "收集箱"), "已改名", "a list absent from the snapshot keeps its stored name");
});
