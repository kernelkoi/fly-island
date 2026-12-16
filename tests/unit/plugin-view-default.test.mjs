import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_PLUGIN_VIEW, LEGACY_ISLAND_SLOT_KEY, PLUGIN_VIEW_STORAGE_KEY,
  normalizeViewDefault, normalizeViewStore, readViewDefault, sameViewDefault, viewListKey, writeViewDefault,
} from "../../src/features/plugins/pluginViewDefault.ts";
import { toggleDateWindow } from "../../src/features/plugins/pluginDateFilter.ts";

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

test("a damaged saved view falls back per field instead of half-restoring", () => {
  assert.equal(normalizeViewDefault(null), null);
  assert.equal(normalizeViewDefault("nope"), null);
  assert.equal(normalizeViewDefault([]), null);
  assert.deepEqual(DEFAULT_PLUGIN_VIEW, { view: "today", sort: "due", show: true, dateFilters: [], lists: [], priorities: [] });
  assert.deepEqual(
    normalizeViewDefault({ view: "calendar", show: false, dateFilters: ["week", "today"], lists: [{ id: "p1", name: "工作" }], priorities: ["high"] }),
    { view: "calendar", sort: "due", show: false, dateFilters: ["today", "week"], lists: [{ id: "p1", name: "工作" }], priorities: ["high"] },
  );
  assert.deepEqual(
    normalizeViewDefault({ view: "upcoming", dateFilters: ["month", "today", 3], lists: "p1", priorities: ["urgent", "high", 3] }),
    { view: "today", sort: "due", show: true, dateFilters: ["today"], lists: [], priorities: ["high"] },
  );
  // An object with no fields still reads as a factory view, so a saved-but-blank entry is kept
  // rather than turned into null.
  assert.deepEqual(normalizeViewDefault({}), DEFAULT_PLUGIN_VIEW);
});

test("the old task-page shape still loads: one date window and string list keys", () => {
  assert.deepEqual(
    normalizeViewDefault({ view: "calendar", dateFilter: "week", lists: ["id:p1", "name:工作", "id:p1", " "], priorities: ["low", "high"] }),
    { view: "calendar", sort: "due", show: true, dateFilters: ["week"], lists: [{ id: "p1", name: null }, { id: null, name: "工作" }], priorities: ["high", "low"] },
  );
  assert.deepEqual(normalizeViewDefault({ dateFilter: "all" }).dateFilters, [], "the old all filter reads as no pick");
});

test("the old island-slot shape still loads: listId, a single date and the show switch", () => {
  assert.deepEqual(
    normalizeViewDefault({ show: false, listId: "p1", listName: "工作", dateFilter: "today" }),
    { view: "today", sort: "due", show: false, dateFilters: ["today"], lists: [{ id: "p1", name: "工作" }], priorities: [] },
  );
  assert.deepEqual(normalizeViewDefault({ lists: [], listId: "p1" }).lists, [],
    "an empty new list means every list, not the old field");
  // Unknown entries drop, duplicates collapse and the windows keep the filter's order.
  assert.deepEqual(
    normalizeViewDefault({
      lists: [{ id: "p2", name: "生活" }, { id: "p1" }, { id: "p2", name: "重复" }, { id: 7 }],
      dateFilters: ["overdue", "today", "bogus", "all"],
      priorities: ["low", "high", "low", "bogus", 5],
    }),
    { view: "today", sort: "due", show: true, dateFilters: ["today", "overdue"],
      lists: [{ id: "p2", name: "生活" }, { id: "p1", name: null }], priorities: ["high", "low"] },
  );
});

test("the store keeps one view per plugin id and drops broken entries", () => {
  const store = normalizeViewStore({
    dida365: { view: "today", dateFilters: ["today"], lists: [{ id: "inbox" }] },
    broken: "nope",
    "": { view: "calendar" },
  });
  assert.deepEqual(store.dida365,
    { view: "today", sort: "due", show: true, dateFilters: ["today"], lists: [{ id: "inbox", name: null }], priorities: [] });
  assert.equal(store.broken, undefined);
  assert.equal(store[""], undefined);
  assert.deepEqual(normalizeViewStore(null), {});
  assert.deepEqual(normalizeViewStore([1]), {});
});

test("two views are the same when their filter sets match, order and list spelling aside", () => {
  const saved = {
    view: "today", show: true, dateFilters: ["today", "overdue"],
    lists: [{ id: "p1", name: "工作" }, { id: null, name: "生活" }], priorities: ["high", "low"],
  };
  assert.equal(sameViewDefault({
    view: "today", dateFilters: ["overdue", "today"],
    lists: [{ id: "p1", name: "旧名" }, { id: null, name: "生活" }], priorities: ["low", "high"],
  }, saved), true);
  assert.equal(sameViewDefault({ ...saved, view: "calendar" }, saved), false);
  assert.equal(sameViewDefault({ ...saved, dateFilters: ["today"] }, saved), false);
  assert.equal(sameViewDefault({ ...saved, lists: [{ id: "p1", name: "工作" }] }, saved), false);
  assert.equal(sameViewDefault({ ...saved, priorities: ["high"] }, saved), false);
  assert.equal(viewListKey({ id: null, name: null }), null);
});

test("preferences persist under the shared key and a factory view clears it", (t) => {
  const values = mockStorage(t);
  assert.equal(readViewDefault("dida365"), null);
  values.set(PLUGIN_VIEW_STORAGE_KEY, "{broken");
  assert.equal(readViewDefault("dida365"), null);
  assert.equal(writeViewDefault("dida365", {
    ...DEFAULT_PLUGIN_VIEW, view: "calendar", show: false, dateFilters: ["today", "overdue"],
    lists: [{ id: "p1", name: "工作" }, { id: null, name: "生活" }], priorities: ["high"],
  }), undefined);
  assert.deepEqual(JSON.parse(values.get(PLUGIN_VIEW_STORAGE_KEY)), {
    dida365: {
      view: "calendar", sort: "due", show: false, dateFilters: ["today", "overdue"],
      lists: [{ id: "p1", name: "工作" }, { id: null, name: "生活" }], priorities: ["high"],
    },
  });
  assert.deepEqual(readViewDefault("dida365").view, "calendar");
  writeViewDefault("dida365", DEFAULT_PLUGIN_VIEW);
  assert.equal(values.has(PLUGIN_VIEW_STORAGE_KEY), false);
});

test("a default sort persists on its own and a reset back to due clears it", (t) => {
  const values = mockStorage(t);
  // Only the sort differs from the factory view; it still needs an entry so the page can read it.
  writeViewDefault("dida365", { ...DEFAULT_PLUGIN_VIEW, sort: "updated" });
  assert.deepEqual(readViewDefault("dida365"), { ...DEFAULT_PLUGIN_VIEW, sort: "updated" });
  assert.equal(JSON.parse(values.get(PLUGIN_VIEW_STORAGE_KEY)).dida365.sort, "updated");
  // A damaged value reads as the default instead of failing the whole entry.
  values.set(PLUGIN_VIEW_STORAGE_KEY, JSON.stringify({ dida365: { sort: "bogus" } }));
  assert.deepEqual(readViewDefault("dida365"), DEFAULT_PLUGIN_VIEW);
  writeViewDefault("dida365", { ...DEFAULT_PLUGIN_VIEW, sort: "priority" });
  assert.equal(readViewDefault("dida365").sort, "priority");
  writeViewDefault("dida365", DEFAULT_PLUGIN_VIEW);
  assert.equal(values.has(PLUGIN_VIEW_STORAGE_KEY), false);
});

test("the old island-slot picks apply until the shared view is written once", (t) => {
  const values = mockStorage(t);
  values.set(LEGACY_ISLAND_SLOT_KEY, JSON.stringify({
    dida365: { show: false, listId: "p1", listName: "工作", dateFilter: "today", priorities: ["high"] },
  }));
  assert.deepEqual(readViewDefault("dida365"), {
    view: "today", sort: "due", show: false, dateFilters: ["today"], lists: [{ id: "p1", name: "工作" }], priorities: ["high"],
  });
  writeViewDefault("dida365", { ...DEFAULT_PLUGIN_VIEW, view: "calendar" });
  assert.equal(values.has(LEGACY_ISLAND_SLOT_KEY), false, "writing migrates the plugin off the old key");
  assert.equal(readViewDefault("dida365").view, "calendar");
  // Clearing the view afterwards must not resurrect the old picks.
  writeViewDefault("dida365", DEFAULT_PLUGIN_VIEW);
  assert.equal(readViewDefault("dida365"), null);
});

test("views are ignored and may not be written for plugins that did not opt in", (t) => {
  const values = mockStorage(t);
  const stored = JSON.stringify({ "another-tasks": { view: "calendar" } });
  values.set(PLUGIN_VIEW_STORAGE_KEY, stored);
  assert.equal(readViewDefault("another-tasks"), null);
  writeViewDefault("another-tasks", { ...DEFAULT_PLUGIN_VIEW, view: "calendar" });
  assert.equal(values.get(PLUGIN_VIEW_STORAGE_KEY), stored);
});
test("date windows toggle in chip order and 'any date' clears the pick", () => {
  assert.deepEqual(toggleDateWindow([], "today", true), ["today"]);
  assert.deepEqual(toggleDateWindow(["week"], "today", true), ["today", "week"], "stored order follows the chips");
  assert.deepEqual(toggleDateWindow(["today"], "tomorrow", true), ["today", "tomorrow"]);
  assert.deepEqual(toggleDateWindow(["tomorrow", "today"], "today", false), ["tomorrow"]);
  assert.deepEqual(toggleDateWindow(["today"], "today", false), [], "clearing the last window means any date");
  assert.deepEqual(toggleDateWindow(["today", "tomorrow"], "all", true), [], "'any date' clears every window");
  assert.deepEqual(toggleDateWindow([], "all", false), [], "'any date' stays cleared when unchecked");
  assert.deepEqual(toggleDateWindow([], "overdue", false), []);
});
