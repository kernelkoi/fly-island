import { test } from "node:test";
import assert from "node:assert/strict";
import { dida365OpenCount, dida365SlotListName } from "../../src/features/plugins/dida365SlotCount.ts";
import { DEFAULT_PLUGIN_VIEW } from "../../src/features/plugins/pluginViewDefault.ts";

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

const slot = (change) => ({ ...DEFAULT_PLUGIN_VIEW, ...change });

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

test("chosen lists limit the count to their open rows", () => {
  const rows = [
    task("running", { listId: "p1" }), task("running", { listId: "p1" }),
    task("running", { listId: "p2" }), task("running", { listId: "p3" }), task("completed", { listId: "p2" }),
  ];
  const list = (id, name) => ({ id, name });
  assert.equal(dida365OpenCount(snapshot({ rows }), TODAY, slot({ lists: [list("p1", "工作")] })), 2);
  assert.equal(dida365OpenCount(snapshot({ rows }), TODAY, slot({ lists: [list("p2", "生活")] })), 1);
  assert.equal(dida365OpenCount(snapshot({ rows }), TODAY, slot({ lists: [list("p1", "工作"), list("p2", "生活")] })), 3,
    "several lists OR their rows");
  assert.equal(dida365OpenCount(snapshot({ rows }), TODAY, slot({ lists: [list("p4", "空清单")] })), null, "a list with nothing open leaves no slot");
  const nameless = [task("running", { listId: null, cwd: "工作" }), task("running", { listId: null, cwd: "工作" })];
  assert.equal(dida365OpenCount(snapshot({ rows: nameless }), TODAY, slot({ lists: [{ id: null, name: "工作" }] })), 2,
    "a list known only by name matches rows that publish no list id");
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
  assert.equal(dida365OpenCount(snapshot({ rows }), TODAY, slot({ dateFilters: ["today"] })), 1, "today does not include yesterday's overdue task");
  assert.equal(dida365OpenCount(snapshot({ rows }), TODAY, slot({ dateFilters: ["tomorrow"] })), 1);
  assert.equal(dida365OpenCount(snapshot({ rows }), TODAY, slot({ dateFilters: ["week"] })), 2, "the coming seven days include today and tomorrow");
  assert.equal(dida365OpenCount(snapshot({ rows }), TODAY, slot({ dateFilters: ["overdue"] })), 1, "overdue is its own group");
  assert.equal(dida365OpenCount(snapshot({ rows }), TODAY, slot({ dateFilters: ["today", "overdue"] })), 2,
    "several windows OR their rows");
  assert.equal(dida365OpenCount(snapshot({ rows }), TODAY, slot({ dateFilters: [] })), 5, "undated rows count only while no date window is picked");
});

test("an old snapshot without a bucket still reads its due day for overdue", () => {
  const rows = [task("running", { due: "2026-12-06" }), task("running", { due: TODAY }), task("running", { due: "2026-12-08" })];
  assert.equal(dida365OpenCount(snapshot({ rows }), TODAY, slot({ dateFilters: ["overdue"] })), 1);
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
  const terms = (lists, dateFilters, priorities) => slot({ lists, dateFilters, priorities });
  assert.equal(dida365OpenCount(snapshot({ rows }), TODAY,
    terms([{ id: "p1", name: "工作" }], ["today"], ["high"])), 1);
  assert.equal(dida365OpenCount(snapshot({ rows }), TODAY,
    terms([{ id: "p2", name: "生活" }], ["today", "tomorrow"], ["high", "low"])), 1,
    "a different list excludes p1's rows even when the other groups match");
  assert.equal(dida365OpenCount(snapshot({ rows }), TODAY,
    terms([{ id: "p1", name: "工作" }], ["week"], ["high", "low"])), 3);
  assert.equal(dida365OpenCount(snapshot({ rows }), TODAY,
    terms([{ id: "p1", name: "工作" }, { id: "p2", name: "生活" }], ["today"], ["high"])), 2,
    "groups OR inside and AND across");
});

test("the slot names the lists it counts; the inbox uses the UI language name", () => {
  const rows = [
    task("running", { listId: "p1", cwd: "工作" }), task("running", { listId: "p2", cwd: "生活" }),
    task("running", { listId: "inbox", cwd: null }),
  ];
  assert.equal(dida365SlotListName(snapshot({ rows }), slot({ lists: [] }), "收集箱"), null);
  assert.equal(dida365SlotListName(snapshot({ rows }), slot({ lists: [{ id: "p1", name: "旧名" }] }), "收集箱"), "工作");
  assert.equal(dida365SlotListName(snapshot({ rows }), slot({ lists: [{ id: "inbox", name: null }] }), "收集箱"), "收集箱");
  assert.equal(dida365SlotListName(snapshot({ rows }), slot({ lists: [{ id: "p1", name: "旧名" }, { id: "p2", name: null }, { id: "inbox", name: null }] }), "收集箱"),
    "工作, 生活, 收集箱", "several lists read as one label in their chosen order");
  assert.equal(dida365SlotListName(snapshot({ rows }), slot({ lists: [{ id: "p9", name: "已改名" }] }), "收集箱"), "已改名", "a list absent from the snapshot keeps its stored name");
});
