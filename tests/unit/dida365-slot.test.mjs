import { test } from "node:test";
import assert from "node:assert/strict";
import { dida365OpenCount, dida365SlotListName } from "../../src/features/plugins/dida365SlotCount.ts";
import { DEFAULT_PLUGIN_ISLAND_SLOT } from "../../src/features/plugins/island-slot/storage.ts";

const TODAY = "2026-12-07";

/** A snapshot with only what the count reads; the host fills in the rest. */
function snapshot({ installed = true, enabled = true, rows = [] } = {}) {
  return {
    registry: { developerMode: false, indexUrl: "", installed: installed ? { dida365: { enabled } } : {} },
    live: { dida365: { status: "running", quota: [], notifications: [], sessions: rows } },
  };
}

const task = (status, { listId = "p1", cwd = "工作", due = null, priority = 0, bucket = null } = {}) => ({
  id: String(Math.random()), title: "t", cwd, listId, status, due, priority, bucket, updatedAt: 0, action: null,
});

const slot = (change) => ({ ...DEFAULT_PLUGIN_ISLAND_SLOT, ...change });

test("the TickTick slot counts the open rows the plugin published", () => {
  assert.equal(dida365OpenCount(snapshot({ rows: [task("running"), task("waiting")] }), TODAY), 2);
  assert.equal(dida365OpenCount(snapshot({ rows: [task("running"), task("completed"), task("running")] }), TODAY), 2, "completed rows do not count");
});

test("the TickTick slot takes no room without open tasks or while switched off", () => {
  assert.equal(dida365OpenCount(snapshot({ rows: [] }), TODAY), null);
  assert.equal(dida365OpenCount(snapshot({ rows: [task("completed")] }), TODAY), null, "only completed rows leave nothing to show");
  assert.equal(dida365OpenCount(snapshot({ enabled: false, rows: [task("running")] }), TODAY), null, "a switched-off plugin shows no slot");
  assert.equal(dida365OpenCount({ registry: { developerMode: false, indexUrl: "", installed: {} }, live: {} }, TODAY), null, "not installed");
});

test("the slot's own switch hides it without switching the plugin off", () => {
  assert.equal(dida365OpenCount(snapshot({ rows: [task("running")] }), TODAY, slot({ show: false })), null);
  assert.equal(dida365OpenCount(snapshot({ rows: [task("running")] }), TODAY, slot({ show: true })), 1);
});

test("a chosen list limits the count to that list's open rows", () => {
  const rows = [task("running", { listId: "p1" }), task("running", { listId: "p1" }), task("running", { listId: "p2" }), task("completed", { listId: "p2" })];
  assert.equal(dida365OpenCount(snapshot({ rows }), TODAY, slot({ listId: "p1", listName: "工作" })), 2);
  assert.equal(dida365OpenCount(snapshot({ rows }), TODAY, slot({ listId: "p2", listName: "生活" })), 1);
  assert.equal(dida365OpenCount(snapshot({ rows }), TODAY, slot({ listId: "p3", listName: "空清单" })), null, "a list with nothing open leaves no slot");
});

test("the date window counts today's tasks only, with overdue as its own window", () => {
  const rows = [
    task("running", { due: TODAY, bucket: "today" }),
    task("running", { due: "2026-12-08", bucket: "future" }),
    task("running", { due: "2026-12-06", bucket: "overdue" }),
    task("running", { due: null }),
    task("running", { due: "2026-12-14", bucket: "future" }),
    task("completed", { due: TODAY, bucket: "today" }),
  ];
  assert.equal(dida365OpenCount(snapshot({ rows }), TODAY, slot({ dateFilter: "today" })), 1, "today does not include yesterday's overdue task");
  assert.equal(dida365OpenCount(snapshot({ rows }), TODAY, slot({ dateFilter: "tomorrow" })), 1);
  assert.equal(dida365OpenCount(snapshot({ rows }), TODAY, slot({ dateFilter: "week" })), 2, "the coming seven days include today and tomorrow");
  assert.equal(dida365OpenCount(snapshot({ rows }), TODAY, slot({ dateFilter: "overdue" })), 1, "overdue is its own group");
  assert.equal(dida365OpenCount(snapshot({ rows }), TODAY, slot({ dateFilter: "all" })), 5, "undated rows count only while no date window is picked");
});

test("an old snapshot without a bucket still reads its due day for overdue", () => {
  const rows = [task("running", { due: "2026-12-06" }), task("running", { due: TODAY }), task("running", { due: "2026-12-08" })];
  assert.equal(dida365OpenCount(snapshot({ rows }), TODAY, slot({ dateFilter: "overdue" })), 1);
});

test("the priority filter keeps any picked level, and none means every level", () => {
  const rows = [
    task("running", { priority: 5 }),
    task("running", { priority: 3 }),
    task("running", { priority: 1 }),
    task("running", { priority: 0 }),
    task("running", { priority: 2 }),
  ];
  assert.equal(dida365OpenCount(snapshot({ rows }), TODAY, slot({ priorities: ["high", "low"] })), 2);
  assert.equal(dida365OpenCount(snapshot({ rows }), TODAY, slot({ priorities: ["medium"] })), 1);
  assert.equal(dida365OpenCount(snapshot({ rows }), TODAY, slot({ priorities: ["none"] })), 2, "an unexpected level reads as none, like the task page");
  assert.equal(dida365OpenCount(snapshot({ rows }), TODAY, slot({ priorities: [] })), 5, "an empty priority filter counts every level");
});

test("list, date and priority filters stack like the task page", () => {
  const rows = [
    task("running", { listId: "p1", due: TODAY, priority: 5 }),
    task("running", { listId: "p1", due: TODAY, priority: 1 }),
    task("running", { listId: "p2", due: TODAY, priority: 5 }),
    task("running", { listId: "p1", due: "2026-12-08", priority: 5 }),
    task("completed", { listId: "p1", due: TODAY, priority: 5 }),
  ];
  assert.equal(dida365OpenCount(snapshot({ rows }), TODAY,
    slot({ listId: "p1", dateFilter: "today", priorities: ["high"] })), 1);
  assert.equal(dida365OpenCount(snapshot({ rows }), TODAY,
    slot({ listId: "p1", dateFilter: "week", priorities: ["high", "low"] })), 3);
});

test("the slot names the list it counts; the inbox uses the UI language name", () => {
  const rows = [task("running", { listId: "p1", cwd: "工作" }), task("running", { listId: "inbox", cwd: null })];
  assert.equal(dida365SlotListName(snapshot({ rows }), slot({ listId: null }), "收集箱"), null);
  assert.equal(dida365SlotListName(snapshot({ rows }), slot({ listId: "p1", listName: "旧名" }), "收集箱"), "工作");
  assert.equal(dida365SlotListName(snapshot({ rows }), slot({ listId: "inbox" }), "收集箱"), "收集箱");
  assert.equal(dida365SlotListName(snapshot({ rows }), slot({ listId: "p9", listName: "已改名" }), "收集箱"), "已改名", "a list absent from the snapshot keeps its stored name");
});
