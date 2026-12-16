import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_PLUGIN_TASK_CONTROLS, PLUGIN_TASK_CONTROLS_KEY, loadPluginTaskControls,
  normalizePluginTaskControls, savePluginTaskControl,
} from "../../src/features/plugins/task-controls/storage.ts";

const keys = [
  "calendar", "sync", "search", "bookmark", "listFilter", "dateFilter", "priorityFilter", "sort",
  "quickAdd", "quickAddDate", "quickAddPriority", "details", "editBody", "schedule", "moveTask", "focus", "deleteTask",
];
const allOn = Object.fromEntries(keys.map((key) => [key, true]));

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

test("defaults, absent controls and invalid values are enabled; only a boolean false hides a control", () => {
  assert.deepEqual(DEFAULT_PLUGIN_TASK_CONTROLS, allOn);
  for (const bad of [undefined, null, false, [], "false", 0]) {
    assert.deepEqual(normalizePluginTaskControls(bad), allOn);
  }
  assert.deepEqual(normalizePluginTaskControls({
    calendar: false, sync: "false", search: 0, bookmark: null, listFilter: [], dateFilter: {}, newControl: false,
  }), { ...allOn, calendar: false });
});

test("updates preserve independent and child preferences under the plugin's own key", (t) => {
  const values = mockStorage(t);
  assert.deepEqual(loadPluginTaskControls("dida365"), allOn);
  values.set(PLUGIN_TASK_CONTROLS_KEY, '{broken');
  assert.deepEqual(loadPluginTaskControls("dida365"), allOn);
  assert.equal(savePluginTaskControl("dida365", "quickAddDate", false), true);
  assert.equal(savePluginTaskControl("dida365", "quickAdd", false), true);
  assert.equal(savePluginTaskControl("dida365", "calendar", false), true);
  assert.equal(savePluginTaskControl("dida365", "quickAdd", true), true);
  const expected = { ...allOn, quickAddDate: false, calendar: false };
  assert.deepEqual(loadPluginTaskControls("dida365"), expected);
  assert.deepEqual(JSON.parse(values.get("fly-island-plugin-task-controls")), { dida365: { calendar: false, quickAddDate: false } });
  assert.equal(savePluginTaskControl("dida365", "calendar", true), true);
  assert.equal(savePluginTaskControl("dida365", "quickAddDate", true), true);
  assert.equal(values.has(PLUGIN_TASK_CONTROLS_KEY), false);
  assert.deepEqual(loadPluginTaskControls("dida365"), allOn);
});

test("preferences are ignored and may not be written for plugins that did not opt in", (t) => {
  const values = mockStorage(t);
  const stored = JSON.stringify({ "another-tasks": { calendar: false } });
  values.set(PLUGIN_TASK_CONTROLS_KEY, stored);
  assert.strictEqual(loadPluginTaskControls("another-tasks"), DEFAULT_PLUGIN_TASK_CONTROLS);
  assert.strictEqual(loadPluginTaskControls("eye-care"), DEFAULT_PLUGIN_TASK_CONTROLS);
  assert.equal(savePluginTaskControl("another-tasks", "search", false), false);
  assert.equal(values.get(PLUGIN_TASK_CONTROLS_KEY), stored);
});
