import { test } from "node:test";
import assert from "node:assert/strict";
import { dida365OpenCount } from "../../src/features/plugins/dida365SlotCount.ts";

/** A snapshot with only what the count reads; the host fills in the rest. */
function snapshot({ installed = true, enabled = true, rows = [] } = {}) {
  return {
    registry: { developerMode: false, indexUrl: "", installed: installed ? { dida365: { enabled } } : {} },
    live: { dida365: { status: "running", quota: [], notifications: [], sessions: rows } },
  };
}

const task = (status) => ({ id: String(Math.random()), title: "t", cwd: null, status, updatedAt: 0, action: null });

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
