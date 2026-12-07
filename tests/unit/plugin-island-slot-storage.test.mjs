import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_PLUGIN_ISLAND_SLOT, PLUGIN_ISLAND_SLOT_KEY, loadPluginIslandSlot,
  normalizePluginIslandSlot, savePluginIslandSlot,
} from "../../src/features/plugins/island-slot/storage.ts";

function mockStorage(t) {
  const values = new Map();
  const previous = globalThis.window;
  globalThis.window = {
    localStorage: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => { values.set(key, value); },
      removeItem: (key) => { values.delete(key); },
    },
  };
  t.after(() => {
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  });
  return values;
}

test("the slot is on by default and counts every list, date and priority; malformed values fall back", () => {
  assert.deepEqual(DEFAULT_PLUGIN_ISLAND_SLOT,
    { show: true, listId: null, listName: null, dateFilter: "all", priorities: [] });
  for (const bad of [undefined, null, false, [], "false", 0]) {
    assert.deepEqual(normalizePluginIslandSlot(bad), DEFAULT_PLUGIN_ISLAND_SLOT);
  }
  assert.deepEqual(normalizePluginIslandSlot({ show: "false", listId: 7, listName: [], dateFilter: "decade", priorities: "high" }),
    DEFAULT_PLUGIN_ISLAND_SLOT);
  assert.deepEqual(normalizePluginIslandSlot({ show: false, listId: "p1", listName: "工作" }),
    { show: false, listId: "p1", listName: "工作", dateFilter: "all", priorities: [] });
  assert.deepEqual(normalizePluginIslandSlot({ listId: "p1" }),
    { show: true, listId: "p1", listName: null, dateFilter: "all", priorities: [] });
});

test("date and priority filters normalize to the task page's values", () => {
  assert.deepEqual(normalizePluginIslandSlot({ dateFilter: "today", priorities: ["high", "low"] }),
    { show: true, listId: null, listName: null, dateFilter: "today", priorities: ["high", "low"] });
  assert.deepEqual(normalizePluginIslandSlot({ dateFilter: "week", priorities: ["low", "high", "low", "bogus", 5] }),
    { show: true, listId: null, listName: null, dateFilter: "week", priorities: ["high", "low"] },
    "unknown levels drop and the rest keep the filter's order");
  assert.deepEqual(normalizePluginIslandSlot({ dateFilter: "tomorrow", priorities: null }),
    { show: true, listId: null, listName: null, dateFilter: "tomorrow", priorities: [] });
});

test("preferences persist under the plugin's own key and defaults clear it", (t) => {
  const values = mockStorage(t);
  assert.deepEqual(loadPluginIslandSlot("dida365"), DEFAULT_PLUGIN_ISLAND_SLOT);
  values.set(PLUGIN_ISLAND_SLOT_KEY, "{broken");
  assert.deepEqual(loadPluginIslandSlot("dida365"), DEFAULT_PLUGIN_ISLAND_SLOT);
  // Older settings only had the list: the new filters read as "all".
  values.set(PLUGIN_ISLAND_SLOT_KEY, JSON.stringify({ dida365: { listId: "p1", listName: "工作" } }));
  assert.deepEqual(loadPluginIslandSlot("dida365"),
    { show: true, listId: "p1", listName: "工作", dateFilter: "all", priorities: [] });
  assert.equal(savePluginIslandSlot("dida365", { show: true, listId: "p1", listName: "工作", dateFilter: "all", priorities: [] }), true);
  assert.deepEqual(JSON.parse(values.get(PLUGIN_ISLAND_SLOT_KEY)), { dida365: { listId: "p1", listName: "工作" } });
  assert.equal(savePluginIslandSlot("dida365", { show: false, listId: "p1", listName: "工作", dateFilter: "today", priorities: ["high"] }), true);
  assert.deepEqual(JSON.parse(values.get(PLUGIN_ISLAND_SLOT_KEY)),
    { dida365: { show: false, listId: "p1", listName: "工作", dateFilter: "today", priorities: ["high"] } });
  assert.equal(savePluginIslandSlot("dida365", DEFAULT_PLUGIN_ISLAND_SLOT), true);
  assert.equal(values.has(PLUGIN_ISLAND_SLOT_KEY), false);
});

test("preferences are ignored and may not be written for plugins that did not opt in", (t) => {
  const values = mockStorage(t);
  const stored = JSON.stringify({ "another-tasks": { show: false } });
  values.set(PLUGIN_ISLAND_SLOT_KEY, stored);
  assert.strictEqual(loadPluginIslandSlot("another-tasks"), DEFAULT_PLUGIN_ISLAND_SLOT);
  assert.equal(savePluginIslandSlot("another-tasks", { show: false, listId: null, listName: null, dateFilter: "today", priorities: [] }), false);
  assert.equal(values.get(PLUGIN_ISLAND_SLOT_KEY), stored);
});
