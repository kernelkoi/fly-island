import assert from "node:assert/strict";
import test from "node:test";
import { firstOccurrence, isTodoRepeat, nextOccurrence, nextUpcomingOccurrence, normalizeTodoRepeat } from "../../src/features/todos/recurrence.ts";
import * as schedule from "../../src/features/todos/schedule.ts";
import { parseTodos } from "../../src/features/todos/normalize.ts";
import { takeDueReminders } from "../../src/features/todos/scheduledReminder.ts";
import { loadScheduledTodos, loadTodos, SCHEDULED_TODOS_STORAGE_KEY, TODO_DATE_STORAGE_KEY,
  TODOS_STORAGE_KEY, updateTodoStorage } from "../../src/features/todos/storage.ts";

test("the first occurrence honors the selected date as a lower bound", () => {
  assert.equal(firstOccurrence("2026-11-30", { kind: "weekly", interval: 2, weekdays: [3] }), "2026-12-02");
  assert.equal(firstOccurrence("2026-01-25", { kind: "monthly", interval: 1, day: 20 }), "2026-02-20");
  assert.equal(firstOccurrence("2028-02-01", { kind: "monthly", interval: 1, day: 31 }), "2028-02-29");
});

test("the upcoming preview is always a future date after today", () => {
  const today = "2026-11-30"; // a Monday
  // A daily rule previews tomorrow, never today.
  assert.equal(nextUpcomingOccurrence(today, { kind: "daily", interval: 1 }, today), "2026-12-01");
  assert.equal(nextUpcomingOccurrence(today, { kind: "daily", interval: 3 }, today), "2026-12-03");
  // Today itself matches the weekly rule, so the next one is a week later.
  assert.equal(nextUpcomingOccurrence(today, { kind: "weekly", interval: 1, weekdays: [1] }, today), "2026-12-07");
  // A later weekday this week is kept as-is.
  assert.equal(nextUpcomingOccurrence(today, { kind: "weekly", interval: 1, weekdays: [3] }, today), "2026-12-02");
  // A future start anchors the preview to that first occurrence.
  assert.equal(nextUpcomingOccurrence("2026-12-10", { kind: "weekly", interval: 1, weekdays: [3] }, today), "2026-12-16");
  // A stale past anchor is clamped forward to today rather than previewing the past.
  assert.equal(nextUpcomingOccurrence("2026-01-01", { kind: "monthly", interval: 1, day: 15 }, today), "2026-12-15");
});

const series = {
  id: "weekly-report", title: "Weekly report", date: "2026-11-30", createdAt: 1,
  repeat: { kind: "weekly", interval: 1, weekdays: [1] }, repeatTime: "09:00",
};

test("a timed series waits until its wall-clock time", () => {
  const before = new Date(2026, 10, 30, 8, 59).getTime();
  const due = new Date(2026, 10, 30, 9).getTime();
  const beforePlan = schedule.planScheduledTodos([series], [], "2026-11-30", before);
  assert.deepEqual(beforePlan.items, []);
  assert.equal(beforePlan.nextWake, due);
  const items = schedule.planScheduledTodos([series], [], "2026-11-30", due).items;
  assert.equal(items[0].title, "Weekly report");
  assert.equal(items[0].remindAt, due);
  assert.deepEqual(items[0].recurrence, { id: "weekly-report", date: "2026-11-30" });
});

test("a persisted instance prevents regeneration and completion queues the next date", () => {
  const now = new Date(2026, 10, 30, 9).getTime();
  const first = schedule.planScheduledTodos([series], [], "2026-11-30", now);
  assert.equal(first.scheduled[0].date, "2026-11-30");
  const savedItems = parseTodos(JSON.stringify(first.items));
  assert.deepEqual(savedItems[0].recurrence, { id: "weekly-report", date: "2026-11-30" });
  const reopened = schedule.planScheduledTodos(first.scheduled, savedItems, "2026-11-30", now);
  assert.deepEqual(reopened.items, []);
  const completed = schedule.planScheduledTodos(first.scheduled, [{ ...savedItems[0], completed: true }], "2026-11-30", now);
  assert.equal(completed.scheduled[0].date, "2026-12-07");
});

test("a new occurrence appears even if last week's task was never completed", () => {
  const first = schedule.planScheduledTodos([series], [], "2026-11-30", new Date(2026, 10, 30, 9).getTime());
  const following = schedule.planScheduledTodos(first.scheduled, first.items, "2026-12-07", new Date(2026, 11, 7, 9).getTime());
  assert.equal(following.items.length, 1);
  assert.notEqual(following.items[0].id, first.items[0].id);
  assert.equal(following.items[0].recurrence.date, "2026-12-07");
});

test("deleting an instance does not recreate it and the series still moves on", () => {
  const now = new Date(2026, 10, 30, 9).getTime();
  const first = schedule.planScheduledTodos([series], [], "2026-11-30", now);
  const persisted = JSON.parse(JSON.stringify(first.scheduled)).map(schedule.normalizeScheduledTodo);
  assert.deepEqual(schedule.planScheduledTodos(persisted, [], "2026-11-30", now).items, []);
  const tomorrow = schedule.planScheduledTodos(persisted, [], "2026-12-01", new Date(2026, 11, 1, 10).getTime());
  assert.deepEqual(tomorrow.items, []);
  assert.equal(tomorrow.scheduled[0].date, "2026-12-07");
});

test("opening after a missed occurrence surfaces it before today's later reminder", () => {
  const daily = { ...series, repeat: { kind: "daily", interval: 1 } };
  const now = new Date(2026, 11, 1, 8).getTime();
  const result = schedule.planScheduledTodos([daily], [], "2026-12-01", now);
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].recurrence.date, "2026-11-30");
  assert.equal(result.scheduled[0].date, "2026-12-01");
});

test("after several missed weeks only the latest occurrence becomes a todo", () => {
  const now = new Date(2026, 11, 16, 10).getTime();
  const result = schedule.planScheduledTodos([series], [], "2026-12-16", now);
  assert.equal(result.items.length, 1);
  assert.deepEqual(result.items[0].recurrence, { id: "weekly-report", date: "2026-12-14" });
});

test("a short-month occurrence preserves its wall-clock reminder for the next month", () => {
  const february = { ...series, date: "2028-02-29", repeat: { kind: "monthly", interval: 1, day: 31 } };
  const now = new Date(2028, 1, 29, 9).getTime();
  const first = schedule.planScheduledTodos([february], [], "2028-02-29", now);
  const completed = schedule.planScheduledTodos(first.scheduled, [{ ...first.items[0], completed: true }], "2028-02-29", now);
  assert.equal(completed.scheduled[0].date, "2028-03-31");
  assert.equal(completed.scheduled[0].remindAt, new Date(2028, 2, 31, 9).getTime());
});

test("two-week rules keep all selected weekdays inside an active week", () => {
  const repeat = { kind: "weekly", interval: 2, weekdays: [1, 3] };
  assert.equal(nextOccurrence("2026-11-30", repeat), "2026-12-02");
  assert.equal(nextOccurrence("2026-12-02", repeat), "2026-12-14");
});

test("daily advances by its interval and never returns the same day", () => {
  assert.equal(nextOccurrence("2026-11-30", { kind: "daily", interval: 1 }), "2026-12-01");
  assert.equal(nextOccurrence("2026-11-30", { kind: "daily", interval: 3 }), "2026-12-03");
  assert.equal(nextOccurrence("2026-12-31", { kind: "daily", interval: 1 }), "2027-01-01");
});

test("weekly steps to the next chosen weekday, later this week or next week", () => {
  // 2026-11-30 is a Monday (weekday 1).
  const repeat = { kind: "weekly", interval: 1, weekdays: [1, 3, 5] };
  assert.equal(nextOccurrence("2026-11-30", repeat), "2026-12-02"); // Mon -> Wed
  assert.equal(nextOccurrence("2026-12-04", repeat), "2026-12-07"); // Fri -> next Mon
  assert.equal(nextOccurrence("2026-12-07", repeat), "2026-12-09"); // Mon -> Wed
});

test("weekly wraps to the next week when no chosen weekday is ahead", () => {
  // 2026-11-30 is Monday (1); only Sunday (0) was picked, which is behind, so wrap.
  const repeat = { kind: "weekly", interval: 1, weekdays: [0] };
  assert.equal(nextOccurrence("2026-11-30", repeat), "2026-12-06");
});

test("monthly clamps 29-31 to a short month's last day", () => {
  const repeat = { kind: "monthly", interval: 1, day: 31 };
  assert.equal(nextOccurrence("2026-01-15", repeat), "2026-02-28"); // 2026 is not a leap year
  assert.equal(nextOccurrence("2026-02-28", repeat), "2026-03-31");
  assert.equal(nextOccurrence("2026-03-31", repeat), "2026-04-30");
});

test("monthly with an interval skips months and rolls the year", () => {
  assert.equal(nextOccurrence("2026-11-15", { kind: "monthly", interval: 2, day: 15 }), "2027-01-15");
  assert.equal(nextOccurrence("2026-12-15", { kind: "monthly", interval: 1, day: 15 }), "2027-01-15");
});

test("weekly with an interval shifts the wrapped start a week per interval", () => {
  // 2026-11-30 is Monday (1); a 2-week Monday-only rule lands two weeks later.
  assert.equal(nextOccurrence("2026-11-30", { kind: "weekly", interval: 2, weekdays: [1] }), "2026-12-14");
});

test("normalize keeps valid rules and rejects invalid ones", () => {
  assert.deepEqual(normalizeTodoRepeat({ kind: "daily", interval: 2 }), { kind: "daily", interval: 2 });
  assert.deepEqual(normalizeTodoRepeat({ kind: "weekly", interval: 1, weekdays: [5, 1, 5, 3] }), { kind: "weekly", interval: 1, weekdays: [1, 3, 5] });
  assert.equal(normalizeTodoRepeat({ kind: "weekly", interval: 1, weekdays: [] }), null);
  assert.equal(normalizeTodoRepeat({ kind: "weekly", interval: 1, weekdays: [7] }), null);
  assert.equal(normalizeTodoRepeat({ kind: "monthly", interval: 1, day: 0 }), null);
  assert.equal(normalizeTodoRepeat({ kind: "yearly", interval: 1 }), null);
  assert.equal(normalizeTodoRepeat("daily"), null);
  assert.equal(normalizeTodoRepeat(null), null);
  assert.equal(isTodoRepeat({ kind: "daily", interval: 1 }), true);
  assert.equal(isTodoRepeat({ kind: "daily", interval: 0 }), false);
});

const daily = { kind: "daily", interval: 1 };
const monday = { kind: "weekly", interval: 1, weekdays: [1] };
const november30 = "2026-11-30";
const mondayMorning = new Date(2026, 10, 30, 9).getTime();

test("a completed Today row keeps its identity and reminder through repeated toggles", () => {
  const original = { id: "report", title: "Report", completed: true, createdAt: 1, remindAt: mondayMorning };
  const setRepeat = (state, rule) => schedule.changeTodayTodoRepeat(
    state.scheduled, state.items, original.id, rule, november30, november30, mondayMorning,
  );
  let state = setRepeat({ scheduled: [], items: [original] }, daily);
  const [source] = state.items;
  const seriesId = state.scheduled[0].id;
  assert.deepEqual(source, { ...original, recurrence: { id: seriesId, date: november30 } });
  assert.equal(state.scheduled[0].date, "2026-12-01");
  for (let i = 0; i < 3; i++) {
    const next = state.scheduled[0];
    state = setRepeat(state, null);
    assert.deepEqual(state.scheduled, [{
      id: seriesId, title: original.title, createdAt: mondayMorning, date: next.date, remindAt: next.remindAt,
    }]);
    assert.equal(setRepeat(state, null).scheduled, state.scheduled);
    // Read the retained one-off again as another page or a refresh would.
    state.scheduled = state.scheduled.map(schedule.normalizeScheduledTodo);
    state = setRepeat(state, monday);
    assert.equal(state.items[0], source);
    assert.equal(state.scheduled.length, 1);
    assert.equal(state.scheduled[0].id, seriesId);
    assert.equal(state.scheduled[0].date, "2026-12-07");
    assert.equal(state.scheduled[0].remindAt, new Date(2026, 11, 7, 9).getTime());
    assert.equal(setRepeat(state, monday).scheduled, state.scheduled);
  }
});

test("stopping an old series leaves the original row and preserves the next future one-off", () => {
  const source = {
    id: "recurring:weekly-report:2026-11-30", title: series.title, createdAt: 1, completed: true,
    recurrence: { id: series.id, date: november30 },
  };
  const stop = schedule.changeTodayTodoRepeat([{ ...series, generatedDate: november30 }], [source], source.id,
    null, november30, november30, mondayMorning);
  assert.equal(stop.items[0], source);
  assert.equal(stop.scheduled[0].date, "2026-12-07");
  const renamed = schedule.normalizeScheduledTodo(schedule.editScheduledTodo(stop.scheduled[0], {
    title: "Edited separately", date: "2026-12-07", repeat: null,
  }, [source]));
  const start = schedule.changeTodayTodoRepeat([renamed], [source], source.id,
    daily, november30, november30, mondayMorning);
  assert.equal(start.scheduled[0].date, "2026-12-01");
  assert.notEqual(start.scheduled[0].id, series.id);
  assert.equal(start.scheduled[1], renamed);
  assert.equal(start.items[0].id, source.id);
  assert.equal(start.items[0].completed, true);
});

test("editing after midnight uses the commit date and later restarts catch up once", () => {
  const source = {
    id: "recurring:weekly-report:2026-11-30", title: series.title, createdAt: 1, completed: true,
    recurrence: { id: series.id, date: november30 },
  };
  const midnight = new Date(2026, 11, 1).getTime();
  const retained = { id: series.id, title: series.title, createdAt: 1, date: "2026-12-02",
    remindAt: new Date(2026, 11, 2, 9).getTime() };
  const plan = schedule.changeTodayTodoRepeat([retained], [source], source.id,
    daily, november30, "2026-12-01", midnight);
  const [restarted] = plan.scheduled;
  assert.equal(plan.items[0], source);
  assert.equal(restarted.id, series.id);
  assert.equal(restarted.date, "2026-12-02");
  const before = new Date(2026, 11, 5, 8).getTime();
  const due = new Date(2026, 11, 5, 9).getTime();
  const wait = schedule.planScheduledTodos(plan.scheduled, [], "2026-12-05", before);
  const missedDate = "2026-12-04";
  assert.deepEqual(wait.items.map((item) => item.recurrence.date), [missedDate]);
  assert.equal(wait.scheduled[0].date, "2026-12-05");
  const pending = schedule.planScheduledTodos(wait.scheduled, wait.items, "2026-12-05", before);
  assert.deepEqual(pending.items, []);
  assert.equal(pending.nextWake, due);
  const generate = schedule.planScheduledTodos(pending.scheduled, wait.items, "2026-12-05", due);
  assert.deepEqual(generate.items.map(({ id, remindAt }) => [id, remindAt]), [[`recurring:${series.id}:2026-12-05`, due]]);
  const firstClaim = takeDueReminders(generate.items, due);
  assert.deepEqual(firstClaim.titles, [series.title]);
  const saved = parseTodos(JSON.stringify(firstClaim.todos));
  assert.deepEqual(takeDueReminders(saved, due).titles, []);
  assert.deepEqual(schedule.planScheduledTodos(generate.scheduled, saved, "2026-12-05", due).items, []);
});

test("invalid repeat start dates cannot change tasks or schedules", () => {
  const items = [{ id: "source", title: "Report", completed: false, createdAt: 1 }];
  const scheduled = [];
  for (const date of ["41414-05-31", "", "2026-02-30", "2026-11-29", "2101-01-01", "2100-12-31"]) {
    const result = schedule.changeTodayTodoRepeat(scheduled, items, "source",
      { kind: "weekly", interval: 1, weekdays: [1] }, "2026-11-30", "2026-11-30", 1, date);
    assert.equal(result.items, items, date);
    assert.equal(result.scheduled, scheduled, date);
  }
  assert.equal(schedule.normalizeScheduledTodo({ id: "old", title: "Old", date: "2101-01-01" }).date, "2101-01-01");
});

test("a custom start date anchors a new series to its first matching day", () => {
  const source = { id: "source", title: "Report", completed: false, createdAt: 1 };
  const result = schedule.changeTodayTodoRepeat(
    [], [source], source.id, { kind: "weekly", interval: 1, weekdays: [3] },
    november30, november30, mondayMorning, "2026-12-02",
  );
  assert.equal(result.scheduled[0].id, "repeat:source");
  assert.equal(result.scheduled[0].date, "2026-12-02");
  assert.deepEqual(result.items[0].recurrence, { id: "repeat:source", date: november30 });
});

test("changing an existing series' start date re-anchors its next occurrence", () => {
  const source = { id: "recurring:report:2026-11-30", title: "Report", completed: true, createdAt: 1,
    recurrence: { id: "report", date: november30 } };
  const existing = { id: "report", title: "Report", date: "2026-12-01", createdAt: 1, repeat: daily,
    repeatTime: "09:00", generatedDate: november30, skipMissed: true };
  const result = schedule.changeTodayTodoRepeat([existing], [source], source.id, daily,
    november30, november30, mondayMorning, "2026-12-10");
  assert.equal(result.scheduled.length, 1);
  assert.equal(result.scheduled[0].id, "report");
  assert.equal(result.scheduled[0].date, "2026-12-10");
  assert.equal(result.scheduled[0].remindAt, new Date(2026, 11, 10, 9).getTime());
  assert.equal(result.items[0], source);
});

test("concurrent storage commits produce one series, one occurrence and one reminder claim", async (t) => {
  const source = { id: "source", title: "Report", completed: false, createdAt: 1, remindAt: mondayMorning };
  const local = new Map([[TODOS_STORAGE_KEY, JSON.stringify([source])], [TODO_DATE_STORAGE_KEY, november30]]);
  const window = Object.assign(new EventTarget(), {
    localStorage: { getItem: (key) => local.get(key) ?? null, setItem: (key, value) => local.set(key, value) },
  });
  const StorageEvent = class extends Event {
    constructor(type, { key }) { super(type); this.key = key; }
  };
  for (const [key, value] of Object.entries({ window, StorageEvent })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original);
      else delete globalThis[key];
    });
  }
  const submit = () => updateTodoStorage(({ scheduled, todos, date }) => {
    const next = schedule.changeTodayTodoRepeat(scheduled, todos, source.id, daily, date, date, mondayMorning);
    return { scheduled: next.scheduled, todos: next.items };
  });
  await Promise.all([submit(), submit(), submit()]);
  assert.equal(JSON.parse(local.get(SCHEDULED_TODOS_STORAGE_KEY)).length, 1);
  const [series] = loadScheduledTodos();
  const due = series.remindAt;
  local.set(TODOS_STORAGE_KEY, "[]");
  local.set(TODO_DATE_STORAGE_KEY, series.date);
  const generate = () => updateTodoStorage(({ scheduled, todos, date }) => {
    const plan = schedule.planScheduledTodos(scheduled, todos, date, due);
    return { scheduled: plan.scheduled, todos: [...plan.items, ...todos] };
  });
  await Promise.all([generate(), generate()]);
  assert.deepEqual(loadTodos().map(({ id }) => id), [`recurring:${series.id}:${series.date}`]);
  const claim = async () => {
    let titles;
    const saved = await updateTodoStorage(({ todos }) => {
      const dueReminders = takeDueReminders(todos, due);
      titles = dueReminders.titles;
      return titles.length ? { todos: dueReminders.todos } : undefined;
    });
    return saved ? titles : [];
  };
  assert.deepEqual((await Promise.all([claim(), claim()])).flat(), [source.title]);
  assert.equal(loadTodos()[0].remindAt, undefined);
});

test("the editor preview date matches what the save path writes", () => {
  const today = "2026-11-30"; // a Monday
  const weekly = { kind: "weekly", interval: 1, weekdays: [3] };
  const base = { id: "w", title: "Weekly", date: today, createdAt: 1, repeat: weekly };
  const items = [{ id: "recurring:w:2026-11-30", title: "Weekly", completed: false, createdAt: 0,
    recurrence: { id: "w", date: today } }];
  for (const [date, repeat] of [
    [today, weekly],
    ["2026-12-02", weekly],
    ["2026-12-02", { kind: "daily", interval: 1 }],
    [today, null],
  ]) {
    const preview = schedule.resolveEditedSeries(base, date, repeat, items).date;
    const saved = schedule.editScheduledTodo(base, { title: "Weekly", date, repeat }, items).date;
    assert.equal(preview, saved, `${date} / ${repeat === null ? "off" : repeat.kind}`);
  }
});

test("stopping a series previews the next one-off it keeps", () => {
  const today = "2026-11-30";
  const daily = { kind: "daily", interval: 1 };
  assert.equal(schedule.stoppedSeriesDate({ id: "w", title: "Weekly", date: today, createdAt: 1, repeat: daily }, today), "2026-12-01");
  assert.equal(schedule.stoppedSeriesDate({ id: "w", title: "Weekly", date: "2026-12-10", createdAt: 1, repeat: daily }, today), "2026-12-10");
  assert.equal(schedule.stoppedSeriesDate({ id: "w", title: "Weekly", date: today, createdAt: 1 }, today), undefined);
});
