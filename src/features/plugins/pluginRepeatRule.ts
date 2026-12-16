// The recurrence presets the plugin task editor can spell, shared by the editor, the row summary
// and the tests: parse turns a provider rule into editor fields, build turns the fields back.
export const WEEKDAYS = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"] as const;
export type Weekday = (typeof WEEKDAYS)[number];
export type RuleKind = "daily" | "weekly" | "monthly";
export type RepeatChoice = "none" | "custom" | RuleKind;

/** What the editor's repeat section holds: one of the common presets, "none" (does not repeat)
 *  or a rule the editor cannot spell ("custom", shown read-only). */
export type RepeatFields = { choice: RepeatChoice; interval: number; day: number; days: Weekday[] };

function localDate(date: string | null | undefined): Date {
  if (date) {
    const [year, month, day] = date.split("-").map(Number);
    if (year && month && day) return new Date(year, month - 1, day);
  }
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

/** The weekday a new weekly rule starts on: the day the task is due (or today without one). */
export function weekdayOf(date: string | null | undefined): Weekday {
  return WEEKDAYS[(localDate(date).getDay() + 6) % 7] ?? "MO";
}

/** The day of month a new monthly rule starts on, from the same date. */
export function dayOfMonth(date: string | null | undefined): number {
  return localDate(date).getDate();
}

/** A fresh repeat state; presets seed from the task's own day so switching frequency keeps the
 *  task on its weekday / day of month instead of jumping to Monday or the 1st. */
export function blankFields(date?: string | null, choice: RepeatChoice = "none"): RepeatFields {
  return { choice, interval: 1, day: dayOfMonth(date), days: [weekdayOf(date)] };
}

/** Switching frequency keeps a predictable starting point: the due date's weekday / day. */
export function chooseKind(fields: RepeatFields, choice: RepeatChoice, date?: string | null): RepeatFields {
  if (choice === fields.choice) return fields;
  if (choice === "none" || choice === "custom") return { ...fields, choice };
  if (choice === "daily") return { ...fields, choice, interval: 1 };
  return { choice, interval: 1, day: dayOfMonth(date), days: [weekdayOf(date)] };
}

/** What the current rule maps onto: one of the common presets, "none" for a missing rule, or
 *  "custom" for a rule the editor cannot rewrite without losing parts of it. */
export function parseRule(rule: string | null | undefined, date?: string | null): { fields: RepeatFields; custom: string | null } {
  if (!rule) return { fields: blankFields(date), custom: null };
  const custom = { fields: blankFields(date, "custom"), custom: rule };
  if (!rule.startsWith("RRULE:")) return custom;
  const parts = new Map(rule.slice("RRULE:".length).split(";").map((part) => part.split("=", 2) as [string, string]));
  const interval = Math.max(1, Number(parts.get("INTERVAL")) || 1);
  let fields: RepeatFields | null = null;
  switch (parts.get("FREQ")) {
    case "DAILY":
      fields = { choice: "daily", interval, day: dayOfMonth(date), days: [weekdayOf(date)] };
      break;
    case "WEEKLY": {
      const days = WEEKDAYS.filter((day) => (parts.get("BYDAY") ?? "").split(",").includes(day));
      if (days.length) fields = { choice: "weekly", interval, day: dayOfMonth(date), days };
      break;
    }
    case "MONTHLY": {
      const day = Number(parts.get("BYMONTHDAY"));
      if (day >= 1 && day <= 31) fields = { choice: "monthly", interval, day, days: [weekdayOf(date)] };
      break;
    }
  }
  // Anything the presets cannot spell back byte-for-byte (ERULE, YEARLY, extra parts) stays
  // read-only, so opening the editor never marks the rule changed on its own.
  return fields && buildRule(fields) === rule ? { fields, custom: null } : custom;
}

/** Builds the provider's rule string from the editor's fields; `null` when there is no preset
 *  to write (no repeat, a custom rule, or a weekly rule with no weekday picked). */
export function buildRule(fields: RepeatFields): string | null {
  const { choice, interval, day, days } = fields;
  if (choice === "none" || choice === "custom" || interval < 1) return null;
  if (choice === "daily") return `RRULE:FREQ=DAILY${interval > 1 ? `;INTERVAL=${interval}` : ""}`;
  if (choice === "weekly") {
    if (!days.length) return null;
    const byday = WEEKDAYS.filter((weekday) => days.includes(weekday)).join(",");
    return `RRULE:FREQ=WEEKLY${interval > 1 ? `;INTERVAL=${interval}` : ""};BYDAY=${byday}`;
  }
  return day >= 1 && day <= 31 ? `RRULE:FREQ=MONTHLY${interval > 1 ? `;INTERVAL=${interval}` : ""};BYMONTHDAY=${day}` : null;
}

export type RepeatSummaryText = {
  repeatSummaryDaily: (every: number) => string;
  repeatSummaryWeekly: (every: number, days: string) => string;
  repeatSummaryMonthly: (every: number, day: number) => string;
  repeatWeekdays: Record<Weekday, string>;
  repeatWeekdaySeparator: string;
  repeatCustom: string;
};

/** One readable line for a rule, used by the row detail and the editor's summary. */
export function repeatSummary(fields: RepeatFields, text: RepeatSummaryText): string | null {
  switch (fields.choice) {
    case "none":
      return null;
    case "custom":
      return text.repeatCustom;
    case "daily":
      return text.repeatSummaryDaily(fields.interval);
    case "weekly": {
      if (!fields.days.length) return null;
      const days = WEEKDAYS.filter((day) => fields.days.includes(day))
        .map((day) => text.repeatWeekdays[day]).join(text.repeatWeekdaySeparator);
      return text.repeatSummaryWeekly(fields.interval, days);
    }
    default:
      return text.repeatSummaryMonthly(fields.interval, fields.day);
  }
}
