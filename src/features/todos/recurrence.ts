import { addDays } from "../../utils/date.ts";

/** Sunday-first weekday numbers, for a UI that lays the days out in locale order. */
export const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const;

/**
 * A repeat rule a scheduled todo can carry. `weekdays` uses 0=Sunday … 6 =
 * Saturday so it never depends on the locale's week start; `day` is the day of
 * the month (1–31) for `monthly`. Missing fields only ever mean the kind does
 * not need them.
 */
export type TodoRepeat =
  | { kind: "daily"; interval: number }
  | { kind: "weekly"; interval: number; weekdays: number[] }
  | { kind: "monthly"; interval: number; day: number };

/** Whether `value` is a `TodoRepeat` that spells out a real rule. */
export function isTodoRepeat(value: unknown): value is TodoRepeat {
  if (!value || typeof value !== "object") return false;
  const repeat = value as Partial<TodoRepeat> & { kind?: string; interval?: unknown; weekdays?: unknown; day?: unknown };
  const interval = repeat.interval;
  if (typeof interval !== "number" || !Number.isInteger(interval) || interval < 1) return false;

  switch (repeat.kind) {
    case "daily":
      return interval <= 365;
    case "weekly": {
      const weekdays = repeat.weekdays;
      if (interval > 52 || !Array.isArray(weekdays) || weekdays.length === 0) return false;
      return weekdays.every((weekday) => Number.isInteger(weekday) && weekday >= 0 && weekday <= 6);
    }
    case "monthly": {
      const day = repeat.day;
      return interval <= 12 && typeof day === "number" && Number.isInteger(day) && day >= 1 && day <= 31;
    }
    default:
      return false;
  }
}

/** A repeat normalized from stored data; `null` when it cannot spell a rule. */
export function normalizeTodoRepeat(value: unknown): TodoRepeat | null {
  if (!isTodoRepeat(value)) return null;
  // Weekday picks only matter as a set for the next-date calculation, so sort and dedupe.
  if (value.kind === "weekly") {
    return { kind: "weekly", interval: value.interval, weekdays: [...new Set(value.weekdays)].sort((a, b) => a - b) };
  }
  return value.kind === "monthly"
    ? { kind: "monthly", interval: value.interval, day: value.day }
    : { kind: "daily", interval: value.interval };
}

function lastDayOfMonth(month: string): number {
  const [year, monthIndex] = month.split("-").map(Number);
  return new Date(year, monthIndex, 0).getDate();
}

/** The valid `day` for month YYYY-MM: a short month clamps to its last day. */
function withDay(month: string, day: number): string {
  const clamped = Math.min(day, lastDayOfMonth(month));
  return `${month}-${String(clamped).padStart(2, "0")}`;
}

// Monday starts the week, independent of how the UI orders its buttons.
function weekDay(date: string) {
  return (new Date(`${date}T12:00:00`).getDay() + 6) % 7;
}

function nextWeekly(date: string, interval: number, weekdays: number[]): string {
  const weekday = weekDay(date);
  const picked = weekdays.map((day) => (day + 6) % 7).sort((a, b) => a - b);
  const later = picked.find((day) => day > weekday);
  return addDays(date, later === undefined ? 7 * interval - weekday + picked[0] : later - weekday);
}

function nextMonthly(date: string, interval: number, day: number): string {
  const [year, monthIndex] = date.split("-").map(Number);
  const shifted = new Date(year, monthIndex - 1 + interval, 1);
  return withDay(`${shifted.getFullYear()}-${String(shifted.getMonth() + 1).padStart(2, "0")}`, day);
}

/** The first matching date on or after the day selected in the editor. */
export function firstOccurrence(date: string, repeat: TodoRepeat): string {
  if (repeat.kind === "daily") return date;
  if (repeat.kind === "weekly") {
    const weekday = new Date(`${date}T12:00:00`).getDay();
    return addDays(date, Math.min(...repeat.weekdays.map((day) => (day - weekday + 7) % 7)));
  }
  const inMonth = withDay(date.slice(0, 7), repeat.day);
  return inMonth >= date ? inMonth : nextMonthly(date, 1, repeat.day);
}

/**
 * The next day after `date` a repeating todo lands on; `date` itself is never
 * returned, so a due/moved instance always advances forward one step.
 */
export function nextOccurrence(date: string, repeat: TodoRepeat): string {
  if (repeat.kind === "daily") return addDays(date, repeat.interval);
  if (repeat.kind === "weekly") return nextWeekly(date, repeat.interval, repeat.weekdays);
  return nextMonthly(date, repeat.interval, repeat.day);
}

/**
 * The next date the rule actually fires on or after `today`, never today itself
 * or a past date. `from` is the earliest the series may run (a future start or
 * the scheduled day); it is clamped forward to `today` so a stale anchor never
 * previews a past occurrence.
 */
export function nextUpcomingOccurrence(from: string, repeat: TodoRepeat, today: string): string {
  const first = firstOccurrence(from < today ? today : from, repeat);
  return first > today ? first : nextOccurrence(first, repeat);
}