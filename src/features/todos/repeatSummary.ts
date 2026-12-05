import type { TodoRepeat } from "./recurrence.ts";

type RepeatSummaryText = {
  repeatWeekdays: string[];
  repeatSummaryDaily: (interval: number) => string;
  repeatSummaryWeekly: (interval: number, days: string) => string;
  repeatSummaryMonthly: (interval: number, day: number) => string;
};

/** The joiner between day names in a summary: CJK locales use "、", others a comma. */
const WHITESPACE_JOINER = ", ";

/** A short human-readable line for a rule, e.g. "每周（周一、周三）". */
export function describeTodoRepeat(repeat: TodoRepeat, text: RepeatSummaryText, joiner = WHITESPACE_JOINER): string {
  if (repeat.kind === "daily") return text.repeatSummaryDaily(repeat.interval);
  if (repeat.kind === "monthly") return text.repeatSummaryMonthly(repeat.interval, repeat.day);
  const days = repeat.weekdays.map((weekday) => text.repeatWeekdays[weekday]).join(joiner);
  return text.repeatSummaryWeekly(repeat.interval, days);
}