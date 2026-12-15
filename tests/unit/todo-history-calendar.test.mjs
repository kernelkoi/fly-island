import assert from "node:assert/strict";
import test from "node:test";
import { collectCalendarNotes, collectCalendarTodos, collectNoteHistory, dayDots, dayHeading, getMonthGrid, monthOf, relativeDay, shiftMonth } from "../../src/features/todos/calendar.ts";
import { en, zhCN } from "../../src/i18n/sections/notebook.ts";
import { changeTodayTodoRepeat } from "../../src/features/todos/schedule.ts";

const todo = (id, title, completed = false, extra = {}) => ({ id, title, completed, createdAt: 0, ...extra });
const archive = (date, todos, dailyNote = "") => ({ date, todos, dailyNote, savedAt: 0, savedToDisk: false });

test("the calendar follows the same retained and reactivated schedule ID", () => {
  const currentDate = "2026-11-30";
  const tomorrow = "2026-12-01";
  const nextWeek = "2026-12-07";
  const now = new Date(2026, 10, 30, 9).getTime();
  const source = todo("recurring:report:2026-11-30", "Report", true, { recurrence: { id: "report", date: currentDate } });
  const scheduled = [{
    id: "report", title: "Report", createdAt: 0, date: currentDate, generatedDate: currentDate,
    repeat: { kind: "daily", interval: 1 },
  }];
  const collect = ({ scheduled: scheduledTodos, items: todos }) => collectCalendarTodos({
    archives: [], todos, scheduledTodos, currentDate,
  });
  const stopped = changeTodayTodoRepeat(scheduled, [source], source.id, null, currentDate, currentDate, now);
  const stoppedDays = collect(stopped);
  assert.equal(stoppedDays.get(currentDate)[0].id, source.id);
  assert.deepEqual(stoppedDays.get(tomorrow), [{ id: "report", title: "Report", completed: false, scheduled: true }]);
  assert.deepEqual([...stoppedDays.keys()], [currentDate, tomorrow]);
  const restarted = changeTodayTodoRepeat(stopped.scheduled, stopped.items, source.id,
    { kind: "weekly", interval: 1, weekdays: [1] }, currentDate, currentDate, now);
  const restartedDays = collect(restarted);
  assert.deepEqual([...restartedDays.keys()], [currentDate, nextWeek]);
  assert.equal(restartedDays.get(nextWeek)[0].id, stopped.scheduled[0].id);
});

test("day headings read today, yesterday, tomorrow or a short date", () => {
  assert.equal(relativeDay("2026-11-01", "2026-11-01"), "today");
  assert.equal(relativeDay("2026-10-31", "2026-11-01"), "yesterday");
  assert.equal(relativeDay("2026-11-02", "2026-11-01"), "tomorrow");
  assert.equal(relativeDay("2026-11-05", "2026-11-01"), null);
  assert.equal(dayHeading("2026-11-10", "2026-11-11", zhCN), "昨天");
  assert.equal(dayHeading("2026-11-09", "2026-11-11", zhCN), "11月9日 周一");
  assert.equal(dayHeading("2026-11-09", "2026-11-11", en), "Mon, Nov 9");
  assert.equal(dayHeading("2026-11-11", "2026-11-11", en), "Today");
  assert.equal(dayHeading("legacy-date", "2026-11-11", en), "legacy-date");
});

test("month helpers cross years", () => {
  assert.equal(monthOf("2026-11-11"), "2026-11");
  assert.equal(shiftMonth("2026-12", 1), "2027-01");
  assert.equal(shiftMonth("2026-01", -1), "2025-12");
});

test("month grid is the whole Monday-first weeks covering the month", () => {
  // 2026-11-01 is a Sunday: six weeks from Oct 26 to Dec 6.
  const november = getMonthGrid("2026-11");
  assert.equal(november.length, 42);
  assert.equal(november[0], "2026-10-26");
  assert.equal(november[6], "2026-11-01");
  assert.equal(november[41], "2026-12-06");
  // February 2027 starts on a Monday and has 28 days: exactly four weeks.
  const february = getMonthGrid("2027-02");
  assert.deepEqual([february.length, february[0], february[27]], [28, "2027-02-01", "2027-02-28"]);
  assert.equal(getMonthGrid("2026-12").length, 35);
});

test("day dots: up to three, open ones first", () => {
  const item = (completed, scheduled = false) => ({ id: "x", title: "x", completed, scheduled });
  assert.deepEqual(dayDots([]), []);
  assert.deepEqual(dayDots([item(true), item(false)]), ["open", "done"]);
  assert.deepEqual(dayDots([item(false, true), item(true), item(true), item(true)]), ["open", "done", "done"]);
});

test("calendar collects archived, current and scheduled todos by day", () => {
  const days = collectCalendarTodos({
    archives: [
      archive("2026-11-10", [todo("a", "A", true)]),
      archive("2026-11-11", [todo("old", "saved today")]),
      archive("2026-11-10", [todo("duplicate", "Older archive")]),
    ],
    todos: [todo("t", "Today"), todo("u", "update", false, { kind: "update" })],
    currentDate: "2026-11-11",
    scheduledTodos: [{ id: "s", title: "Later", date: "2026-11-20", createdAt: 0 }],
  });
  assert.deepEqual(days.get("2026-11-10"), [{ id: "a", title: "A", completed: true, scheduled: false }]);
  assert.deepEqual(days.get("2026-11-11").map((item) => item.id), ["t"]);
  assert.deepEqual(days.get("2026-11-20"), [{ id: "s", title: "Later", completed: false, scheduled: true }]);
  assert.equal(days.has("2026-11-12"), false);
});

test("calendar shows a recurring series at its next day once the current occurrence is generated", () => {
  // 2026-11-11 is a Wednesday; a weekly Wednesday rule next lands on 2026-11-18.
  const weekly = { kind: "weekly", interval: 1, weekdays: [3] };
  const generated = collectCalendarTodos({
    archives: [],
    todos: [{ id: "recurring:w:2026-11-11", title: "Weekly", completed: false, createdAt: 0 }],
    currentDate: "2026-11-11",
    scheduledTodos: [{ id: "w", title: "Weekly", date: "2026-11-11", createdAt: 0, repeat: weekly, generatedDate: "2026-11-11" }],
  });
  // The generated instance lives in Today's list, so the series projects its next day.
  assert.deepEqual(generated.get("2026-11-18"), [{ id: "w", title: "Weekly", completed: false, scheduled: true, repeat: weekly }]);
  assert.equal(generated.get("2026-11-11").some((item) => item.scheduled), false);

  const upcoming = collectCalendarTodos({
    archives: [],
    todos: [],
    currentDate: "2026-11-10",
    scheduledTodos: [{ id: "w", title: "Weekly", date: "2026-11-11", createdAt: 0, repeat: weekly }],
  });
  // Nothing generated yet: the next scheduled day is the series' own date.
  assert.deepEqual(upcoming.get("2026-11-11"), [{ id: "w", title: "Weekly", completed: false, scheduled: true, repeat: weekly }]);
  assert.equal(upcoming.has("2026-11-18"), false);
});

test("note history and calendar notes collect non-empty archived and current daily notes", () => {
  const archives = [
    archive("2026-11-08", [], "  Earlier note  "),
    archive("2026-11-10", [], "Yesterday note"),
    archive("2026-11-10", [], "Duplicate date ignored"),
    archive("2026-11-09", [], "   "),
    archive("2026-11-11", [], "Archived today ignored"),
  ];
  assert.deepEqual(collectNoteHistory(archives, "2026-11-11"), [
    { date: "2026-11-10", note: "Yesterday note" },
    { date: "2026-11-08", note: "Earlier note" },
  ]);
  assert.deepEqual(collectNoteHistory(archives, "2026-11-11", "2026-11-09").map((entry) => entry.date), [
    "2026-11-10", "2026-11-09", "2026-11-08",
  ]);
  const notes = collectCalendarNotes({ archives, dailyNote: "Today note", currentDate: "2026-11-11" });
  assert.equal(notes.get("2026-11-10"), "Yesterday note");
  assert.equal(notes.get("2026-11-08"), "Earlier note");
  assert.equal(notes.get("2026-11-11"), "Today note");
  assert.equal(notes.has("2026-11-09"), false);
});
