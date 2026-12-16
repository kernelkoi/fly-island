import assert from "node:assert/strict";
import test from "node:test";
import { PLUGIN_LAST_VIEW_STORAGE_KEY, normalizeLastView, readLastView, writeLastView } from "../../src/features/plugins/pluginLastView.ts";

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

const view = { view: "calendar", dateFilters: ["today"], lists: [{ id: "p1", name: null }], priorities: ["high"] };

test("a last view keeps only the page's combination, normalized like the default", () => {
  assert.deepEqual(normalizeLastView({ ...view, show: false }), view);
  assert.deepEqual(normalizeLastView({ dateFilter: "week", lists: ["id:p1"] }),
    { view: "today", dateFilters: ["week"], lists: [{ id: "p1", name: null }], priorities: [] });
  assert.equal(normalizeLastView(null), null);
  assert.equal(normalizeLastView("nope"), null);
});

test("a first launch has no last view and the store keeps one per plugin", (t) => {
  const values = mockStorage(t);
  assert.equal(readLastView("dida365"), null);
  values.set(PLUGIN_LAST_VIEW_STORAGE_KEY, "{broken");
  assert.equal(readLastView("dida365"), null);
  writeLastView("dida365", view);
  assert.deepEqual(JSON.parse(values.get(PLUGIN_LAST_VIEW_STORAGE_KEY)), { dida365: view });
  assert.deepEqual(readLastView("dida365"), view);
  writeLastView("dida365", { ...view, view: "today", dateFilters: [] });
  assert.deepEqual(readLastView("dida365"), { ...view, view: "today", dateFilters: [] });
});

test("last views are ignored and may not be written for plugins that did not opt in", (t) => {
  const values = mockStorage(t);
  writeLastView("another-tasks", view);
  assert.equal(values.has(PLUGIN_LAST_VIEW_STORAGE_KEY), false);
  values.set(PLUGIN_LAST_VIEW_STORAGE_KEY, JSON.stringify({ "another-tasks": view }));
  assert.equal(readLastView("another-tasks"), null);
});
