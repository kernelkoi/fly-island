// The recurrence presets the plugin task editor can spell, shared by the editor and its tests:
// parse turns a provider rule into editor fields, build turns the fields back into a rule.
export const WEEKDAYS = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"] as const;
export type Weekday = (typeof WEEKDAYS)[number];
export type RuleKind = "daily" | "weekly" | "monthly";

/** What the editor's repeat section holds: one of the common presets. */
export type RepeatFields = { kind: RuleKind; interval: number; day: number; days: Weekday[] };

const blankFields = (): RepeatFields => ({ kind: "daily", interval: 1, day: 1, days: ["MO"] });

/** What the current rule maps onto: one of the common presets, or a rule the editor cannot
 *  edit (shown raw, with clearing available). A missing rule reads as "does not repeat". */
export function parseRule(rule: string | null | undefined): { fields: RepeatFields; custom: string | null } {
  if (!rule) return { fields: blankFields(), custom: null };
  if (!rule.startsWith("RRULE:")) return { fields: blankFields(), custom: rule };
  const parts = new Map(rule.slice("RRULE:".length).split(";").map((part) => part.split("=", 2) as [string, string]));
  const interval = Math.max(1, Number(parts.get("INTERVAL")) || 1);
  switch (parts.get("FREQ")) {
    case "DAILY":
      return { fields: { kind: "daily", interval, day: 1, days: ["MO"] }, custom: null };
    case "WEEKLY": {
      const days = WEEKDAYS.filter((day) => (parts.get("BYDAY") ?? "").split(",").includes(day));
      return days.length
        ? { fields: { kind: "weekly", interval, day: 1, days }, custom: null }
        : { fields: blankFields(), custom: rule };
    }
    case "MONTHLY": {
      const day = Number(parts.get("BYMONTHDAY"));
      return day >= 1 && day <= 31
        ? { fields: { kind: "monthly", interval, day, days: ["MO"] }, custom: null }
        : { fields: blankFields(), custom: rule };
    }
    default:
      return { fields: blankFields(), custom: rule };
  }
}

/** Builds the provider's rule string from the editor's fields; `null` when the fields do not
 *  add up to a rule yet (no weekday picked). */
export function buildRule(fields: RepeatFields): string | null {
  const { kind, interval, day, days } = fields;
  if (interval < 1) return null;
  if (kind === "daily") return `RRULE:FREQ=DAILY${interval > 1 ? `;INTERVAL=${interval}` : ""}`;
  if (kind === "weekly") {
    if (!days.length) return null;
    const byday = WEEKDAYS.filter((day) => days.includes(day)).join(",");
    return `RRULE:FREQ=WEEKLY${interval > 1 ? `;INTERVAL=${interval}` : ""};BYDAY=${byday}`;
  }
  return day >= 1 && day <= 31 ? `RRULE:FREQ=MONTHLY${interval > 1 ? `;INTERVAL=${interval}` : ""};BYMONTHDAY=${day}` : null;
}
