import assert from "node:assert/strict";
import test from "node:test";
import { blankFields, buildRule, chooseKind, parseRule, repeatSummary } from "../../src/features/plugins/pluginRepeatRule.ts";
import { nextMonday, planSchedule, shiftDate } from "../../src/features/plugins/pluginScheduleActions.ts";

const text = {
  repeatSummaryDaily: (every) => (every === 1 ? "daily" : `every ${every} days`),
  repeatSummaryWeekly: (every, days) => (every === 1 ? `weekly ${days}` : `every ${every} weeks ${days}`),
  repeatSummaryMonthly: (every, day) => (every === 1 ? `monthly ${day}` : `every ${every} months ${day}`),
  repeatWeekdays: { MO: "Mo", TU: "Tu", WE: "We", TH: "Th", FR: "Fr", SA: "Sa", SU: "Su" },
  repeatWeekdaySeparator: ",",
  repeatCustom: "custom",
};
const prefixes = { due: "due.p.t.", time: "time.p.t.", repeat: "repeat.p.t.", schedule: "schedule.p.t." };
const draft = (overrides = {}) => ({
  date: "2026-12-16", time: "allday", originalTime: "allday", timeChosen: false,
  repeat: blankFields("2026-12-16"), anchor: "0", originalRule: null, originalAnchor: "0",
  originalDue: "2026-12-16", ...overrides,
});

test("a task without a rule reads as not repeating, not as daily", () => {
  const { fields, custom } = parseRule(null, "2026-12-16");
  assert.equal(fields.choice, "none");
  assert.equal(custom, null);
  assert.equal(buildRule(fields), null);
  assert.equal(repeatSummary(fields, text), null);
});

test("presets parse and rebuild byte-for-byte; anything else stays custom", () => {
  assert.deepEqual(parseRule("RRULE:FREQ=DAILY").fields.choice, "daily");
  assert.deepEqual(parseRule("RRULE:FREQ=WEEKLY;BYDAY=MO,WE").fields.days, ["MO", "WE"]);
  assert.equal(parseRule("RRULE:FREQ=MONTHLY;BYMONTHDAY=16").fields.day, 16);
  assert.equal(parseRule("RRULE:FREQ=DAILY;INTERVAL=3").fields.interval, 3);
  for (const raw of ["ERULE:DAILY", "RRULE:FREQ=YEARLY", "RRULE:FREQ=WEEKLY", "RRULE:FREQ=DAILY;WKST=MO"]) {
    const parsed = parseRule(raw);
    assert.equal(parsed.fields.choice, "custom", raw);
    assert.equal(parsed.custom, raw);
    assert.equal(buildRule(parsed.fields), null);
  }
});

test("switching frequency seeds the weekday and day of month from the task's date", () => {
  // 2026-12-16 is a Wednesday.
  const weekly = chooseKind(blankFields("2026-12-16"), "weekly", "2026-12-16");
  assert.deepEqual(weekly.days, ["WE"]);
  const monthly = chooseKind(weekly, "monthly", "2026-12-16");
  assert.equal(monthly.day, 16);
  assert.equal(buildRule(monthly), "RRULE:FREQ=MONTHLY;BYMONTHDAY=16");
  const daily = chooseKind(monthly, "daily", "2026-12-16");
  assert.equal(daily.interval, 1);
  assert.equal(buildRule({ ...weekly, days: [] }), null);
});

test("repeat summaries name the rule in words", () => {
  assert.equal(repeatSummary(blankFields(), text), null);
  assert.equal(repeatSummary({ ...blankFields(), choice: "daily" }, text), "daily");
  assert.equal(repeatSummary({ ...blankFields(), choice: "daily", interval: 2 }, text), "every 2 days");
  assert.equal(repeatSummary({ ...blankFields(), choice: "weekly", days: ["MO", "WE"] }, text), "weekly Mo,We");
  assert.equal(repeatSummary({ ...blankFields(), choice: "monthly", day: 16 }, text), "monthly 16");
  assert.equal(repeatSummary({ ...blankFields(), choice: "custom" }, text), "custom");
});

test("an unchanged draft writes nothing", () => {
  assert.deepEqual(planSchedule(prefixes, draft()).actions, []);
  assert.deepEqual(planSchedule(prefixes, draft({
    repeat: parseRule("RRULE:FREQ=DAILY").fields, originalRule: "RRULE:FREQ=DAILY",
  })).actions, []);
  assert.deepEqual(planSchedule(prefixes, draft({
    repeat: parseRule("ERULE:DAILY").fields, originalRule: "ERULE:DAILY",
  })).actions, []);
});

test("moving a day keeps a timed task's clock through the time namespace", () => {
  const plan = planSchedule(prefixes, draft({
    date: "2026-12-17", originalTime: "18:30", time: "18:30", originalDue: "2026-12-16",
  }));
  assert.deepEqual(plan.actions, ["time.p.t.2026-12-17.18:30"]);
  const allDay = planSchedule(prefixes, draft({ date: "2026-12-17" }));
  assert.deepEqual(allDay.actions, ["due.p.t.2026-12-17"]);
  const timeOnly = planSchedule(prefixes, draft({ time: "09:30", timeChosen: true }));
  assert.deepEqual(timeOnly.actions, ["time.p.t.2026-12-16.09:30"]);
});

test("clearing the date is a draft edit that writes due.clear on save", () => {
  assert.deepEqual(planSchedule(prefixes, draft({ date: null })).actions, ["due.p.t.clear"]);
  assert.deepEqual(planSchedule({ ...prefixes, due: null }, draft({ date: null })).actions, []);
});

test("repeat set and clear use the anchor and the clear action", () => {
  const set = planSchedule(prefixes, draft({ repeat: parseRule("RRULE:FREQ=WEEKLY;BYDAY=MO,WE").fields, anchor: "1" }));
  assert.deepEqual(set.actions, ["repeat.p.t.1:RRULE:FREQ=WEEKLY;BYDAY=MO,WE"]);
  const clear = planSchedule(prefixes, draft({
    repeat: parseRule(null).fields, originalRule: "RRULE:FREQ=DAILY",
  }));
  assert.deepEqual(clear.actions, ["repeat.p.t.clear"]);
  assert.equal(planSchedule(prefixes, draft({ repeat: { ...blankFields(), choice: "weekly", days: [] } })).blocked, true);
});

test("a date change plus a repeat rule folds into one schedule action", () => {
  const plan = planSchedule(prefixes, draft({
    date: "2026-12-17", originalTime: "18:30", time: "18:30",
    repeat: parseRule("RRULE:FREQ=DAILY").fields,
  }));
  assert.deepEqual(plan.actions, ["schedule.p.t.2026-12-17.18:30.0:RRULE:FREQ=DAILY"]);
  const noSchedule = planSchedule({ ...prefixes, schedule: null }, draft({
    date: "2026-12-17", repeat: parseRule("RRULE:FREQ=DAILY").fields,
  }));
  assert.deepEqual(noSchedule.actions, ["due.p.t.2026-12-17", "repeat.p.t.0:RRULE:FREQ=DAILY"]);
});

test("legacy plugins block a move that cannot keep the original time", () => {
  const legacy = { ...prefixes, time: null, schedule: null };
  const timed = planSchedule(legacy, draft({ date: "2026-12-17", originalTime: "18:30", time: null }));
  assert.equal(timed.cannotKeepTime, true);
  assert.deepEqual(timed.actions, []);
  const unknown = planSchedule(legacy, draft({ date: "2026-12-17", originalTime: null, time: null }));
  assert.equal(unknown.cannotKeepTime, true);
  const allDay = planSchedule(legacy, draft({ date: "2026-12-17" }));
  assert.equal(allDay.cannotKeepTime, false);
  assert.deepEqual(allDay.actions, ["due.p.t.2026-12-17"]);
});

test("quick dates walk local days and land on the next Monday", () => {
  assert.equal(shiftDate("2026-12-31", 1), "2027-01-01");
  assert.equal(shiftDate("2026-03-01", -1), "2026-02-28");
  assert.equal(nextMonday("2026-12-16"), "2026-12-21");
  assert.equal(nextMonday("2026-12-21"), "2026-12-28");
});
