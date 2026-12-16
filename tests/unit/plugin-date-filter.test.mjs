import assert from "node:assert/strict";
import test from "node:test";
import { matchesDateFilter, matchesDateFilters, shiftDay } from "../../src/features/plugins/pluginDateFilter.ts";

const today = "2026-11-18";
const task = (id, due, extra = {}) => ({
  id, title: id, kind: "task", due, repeat: false, status: "running", updatedAt: 1, action: null, cwd: null, listId: null, ...extra,
});
const passes = (row, filter) => matchesDateFilter(row, filter, today);

test("shiftDay walks the calendar across month, year and DST boundaries", () => {
  assert.equal(shiftDay(today, 0), today);
  assert.equal(shiftDay(today, 1), "2026-11-19");
  assert.equal(shiftDay(today, -1), "2026-11-17");
  assert.equal(shiftDay(today, 6), "2026-11-24");
  assert.equal(shiftDay("2026-11-30", 1), "2026-12-01");
  assert.equal(shiftDay("2026-12-31", 1), "2027-01-01");
  // US DST starts on this Sunday: a noon date must not land on the previous day.
  assert.equal(shiftDay("2026-03-08", 1), "2026-03-09");
});

test("all is the off position: even undated tasks and agent rows stay", () => {
  assert.equal(passes(task("undated", null), "all"), true);
  assert.equal(passes({ ...task("agent", null), kind: null }, "all"), true);
  assert.equal(passes(task("late", "2026-11-10"), "all"), true);
});

test("today keeps only the rows worked today", () => {
  assert.equal(passes(task("today", today), "today"), true);
  assert.equal(passes(task("yesterday", "2026-11-17"), "today"), false);
  assert.equal(passes(task("tomorrow", "2026-11-19"), "today"), false);
  assert.equal(passes(task("undated", null), "today"), false);
});

test("tomorrow reads the next local day", () => {
  assert.equal(passes(task("tomorrow", "2026-11-19"), "tomorrow"), true);
  assert.equal(passes(task("today", today), "tomorrow"), false);
  assert.equal(passes(task("day-after", "2026-11-20"), "tomorrow"), false);
});

test("week is the coming seven days, today included", () => {
  assert.equal(passes(task("today", today), "week"), true);
  assert.equal(passes(task("tomorrow", "2026-11-19"), "week"), true);
  assert.equal(passes(task("last-of-window", "2026-11-24"), "week"), true);
  assert.equal(passes(task("past-window", "2026-11-25"), "week"), false);
  assert.equal(passes(task("yesterday", "2026-11-17"), "week"), false);
  assert.equal(passes(task("undated", null), "week"), false);
});

test("overdue is judged by the date, never the status word", () => {
  assert.equal(passes(task("late", "2026-11-17", { status: "running" }), "overdue"), true);
  assert.equal(passes(task("today", today), "overdue"), false);
  assert.equal(passes(task("tomorrow", "2026-11-19"), "overdue"), false);
  assert.equal(passes(task("undated", null), "overdue"), false);
});

test("the plugin's bucket decides overdue; a row without one falls back to its day", () => {
  // The plugin's own group wins over the day text: a row it deliberately keeps in today stays
  // out of overdue, and a row it marks overdue tops the list even if its day reads today.
  assert.equal(passes(task("moved", "2026-11-16", { bucket: "today" }), "overdue"), false);
  assert.equal(passes(task("marked", today, { bucket: "overdue" }), "overdue"), true);
  assert.equal(passes(task("future", "2026-11-19", { bucket: "future" }), "overdue"), false);
});

test("a repeating row is judged by its own occurrence, not treated as today", () => {
  // A past occurrence is overdue until completed; the rule only decides what comes next.
  const repeat = task("repeat", "2026-11-16", { repeat: true });
  assert.equal(passes(repeat, "overdue"), true);
  assert.equal(passes(repeat, "today"), false);
  assert.equal(passes(repeat, "week"), false);
  assert.equal(passes(repeat, "tomorrow"), false);
  // A future occurrence is still read as that day.
  assert.equal(passes(task("repeat-later", "2026-11-19", { repeat: true }), "tomorrow"), true);
  // A timed task whose clock passed today is overdue and still matches today by its date.
  const timed = task("timed", today, { bucket: "overdue" });
  assert.equal(passes(timed, "overdue"), true);
  assert.equal(passes(timed, "today"), true);
});

test("windows only ever keep rows that have a day", () => {
  const agent = { ...task("agent", null), kind: null };
  for (const filter of ["today", "tomorrow", "week", "overdue"]) {
    assert.equal(passes(agent, filter), false, `${filter} keeps no agent row`);
  }
});

test("several windows OR their rows, and no window counts every row", () => {
  const passesAny = (row, filters) => matchesDateFilters(row, filters, today);
  assert.equal(passesAny(task("today", today), ["today", "tomorrow"]), true);
  assert.equal(passesAny(task("tomorrow", "2026-11-19"), ["today", "tomorrow"]), true);
  assert.equal(passesAny(task("past", "2026-11-17"), ["today", "tomorrow"]), false);
  assert.equal(passesAny(task("today", today), ["overdue"]), false);
  assert.equal(passesAny(task("undated", null), []), true, "no pick counts every row");
  assert.equal(passesAny(task("undated", null), ["all"]), true, "all stays the off position");
});
