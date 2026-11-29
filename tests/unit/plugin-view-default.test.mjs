import assert from "node:assert/strict";
import test from "node:test";
import { normalizeViewDefault, normalizeViewStore, sameViewDefault } from "../../src/features/plugins/pluginViewDefault.ts";

test("a damaged saved default falls back to the factory view instead of half-restoring", () => {
  assert.equal(normalizeViewDefault(null), null);
  assert.equal(normalizeViewDefault("nope"), null);
  assert.equal(normalizeViewDefault([]), null);
  // Unknown fields are dropped; unknown values fall back per field, and the whole default is
  // still usable.
  assert.deepEqual(
    normalizeViewDefault({ view: "calendar", dateFilter: "week", lists: ["id:p1"], priorities: ["high"] }),
    { view: "calendar", dateFilter: "week", lists: ["id:p1"], priorities: ["high"] },
  );
  assert.deepEqual(
    normalizeViewDefault({ view: "upcoming", dateFilter: "month", lists: "p1", priorities: ["urgent", "high", 3] }),
    { view: "today", dateFilter: "all", lists: [], priorities: ["high"] },
  );
  // Empty lists and priorities mean "everything": an object with no fields still reads as a
  // factory default, so a saved-but-blank entry is kept rather than turned into null.
  assert.deepEqual(normalizeViewDefault({}), { view: "today", dateFilter: "all", lists: [], priorities: [] });
  // List keys are deduplicated; blank keys are dropped.
  assert.deepEqual(
    normalizeViewDefault({ lists: ["id:p1", "id:p1", " ", "name:工作"] }).lists,
    ["id:p1", "name:工作"],
  );
});

test("the store keeps one default per plugin id and drops broken entries", () => {
  const store = normalizeViewStore({
    dida365: { view: "today", dateFilter: "today", lists: ["id:inbox"], priorities: ["high"] },
    broken: "nope",
    "": { view: "calendar" },
  });
  assert.deepEqual(store.dida365, { view: "today", dateFilter: "today", lists: ["id:inbox"], priorities: ["high"] });
  assert.equal(store.broken, undefined);
  assert.equal(store[""], undefined);
  assert.deepEqual(normalizeViewStore(null), {});
  assert.deepEqual(normalizeViewStore([1]), {});
});

test("two defaults are the same view when their filter sets match, order aside", () => {
  const saved = { view: "today", dateFilter: "today", lists: ["id:p1", "id:p2"], priorities: ["high", "low"] };
  assert.equal(sameViewDefault({ view: "today", dateFilter: "today", lists: ["id:p2", "id:p1"], priorities: ["low", "high"] }, saved), true);
  assert.equal(sameViewDefault({ view: "calendar", dateFilter: "today", lists: ["id:p1", "id:p2"], priorities: ["high", "low"] }, saved), false);
  assert.equal(sameViewDefault({ view: "today", dateFilter: "week", lists: ["id:p1", "id:p2"], priorities: ["high", "low"] }, saved), false);
  assert.equal(sameViewDefault({ view: "today", dateFilter: "today", lists: ["id:p1"], priorities: ["high", "low"] }, saved), false);
  assert.equal(sameViewDefault({ view: "today", dateFilter: "today", lists: ["id:p1", "id:p2"], priorities: ["high"] }, saved), false);
});
