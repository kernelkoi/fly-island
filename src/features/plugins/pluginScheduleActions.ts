// Turns the schedule editor's draft into the plugin actions one Save writes. Kept free of React
// so the action rules (combined schedule writes, legacy namespaces, blocking notes) are testable.
import { buildRule, type RepeatFields } from "./pluginRepeatRule.ts";

export type SchedulePrefixes = { due: string | null; time: string | null; repeat: string | null; schedule: string | null };

export type ScheduleDraft = {
  date: string | null;
  /** "allday", "HH:mm", "" (timed, clock not filled yet), or null when the time is unknown. */
  time: string | null;
  originalTime: string | null;
  timeChosen: boolean;
  repeat: RepeatFields;
  anchor: string;
  originalRule: string | null;
  originalAnchor: string;
  originalDue: string | null;
};

export type SchedulePlan = {
  actions: string[];
  /** The date moved but the task's time is unknown or still empty. */
  needsTime: boolean;
  /** An older plugin has no time namespace, so moving would silently make the task all-day. */
  cannotKeepTime: boolean;
  repeatNeedsDay: boolean;
  blocked: boolean;
};

/** One Save's actions, in order: the day (with its time, once touched), then the repeat rule.
 *  A day picked without touching the time keeps a timed task's clock through the time namespace;
 *  an all-day move goes through the day-only namespace (R24). When the plugin declares the
 *  combined schedule namespace, a date/time change plus a repeat rule goes out as one action. */
export function planSchedule(prefixes: SchedulePrefixes, draft: ScheduleDraft): SchedulePlan {
  const repeatNeedsDay = draft.repeat.choice === "weekly" && draft.repeat.days.length === 0;
  const rule = buildRule(draft.repeat);
  const custom = draft.repeat.choice === "custom";
  const desiredRule = custom ? draft.originalRule : rule;
  const repeatChanged = Boolean(prefixes.repeat) && !custom
    && (desiredRule !== draft.originalRule || (desiredRule !== null && draft.anchor !== draft.originalAnchor));
  const repeatAction = repeatChanged && prefixes.repeat
    ? (desiredRule === null ? `${prefixes.repeat}clear` : `${prefixes.repeat}${draft.anchor}:${desiredRule}`)
    : null;

  const dateChanged = draft.date !== draft.originalDue;
  const desiredTime = draft.time;
  const timeChanged = Boolean(prefixes.time) && desiredTime !== null
    && (draft.originalTime === null ? draft.timeChosen : desiredTime !== draft.originalTime);
  const touchingDateTime = Boolean(prefixes.due || prefixes.time) && draft.date !== null && (dateChanged || timeChanged);
  const needsTime = Boolean(prefixes.time) && touchingDateTime && (desiredTime === null || desiredTime === "");
  const cannotKeepTime = Boolean(prefixes.due && !prefixes.time) && draft.date !== null && dateChanged
    && draft.originalTime !== "allday";

  let dateTimeAction: string | null = null;
  if (draft.date === null) {
    if (draft.originalDue !== null && prefixes.due) dateTimeAction = `${prefixes.due}clear`;
  } else if (timeChanged && prefixes.time) {
    dateTimeAction = `${prefixes.time}${draft.date}.${desiredTime === "allday" ? "allday" : desiredTime}`;
  } else if (dateChanged) {
    if (desiredTime && desiredTime !== "allday" && prefixes.time) dateTimeAction = `${prefixes.time}${draft.date}.${desiredTime}`;
    else if (prefixes.due) dateTimeAction = `${prefixes.due}${draft.date}`;
    else if (prefixes.time) dateTimeAction = `${prefixes.time}${draft.date}.allday`;
  }

  const blocked = needsTime || cannotKeepTime || repeatNeedsDay;
  let actions: string[] = [];
  if (!blocked) {
    const timeValue = desiredTime === "allday" ? "allday" : desiredTime;
    const combined = Boolean(prefixes.schedule && repeatAction && desiredRule !== null && draft.date !== null
      && (dateChanged || timeChanged) && timeValue);
    actions = combined && prefixes.schedule
      ? [`${prefixes.schedule}${draft.date}.${timeValue}.${draft.anchor}:${desiredRule}`]
      : [dateTimeAction, repeatAction].filter((action): action is string => action !== null);
  }
  return { actions, needsTime, cannotKeepTime, repeatNeedsDay, blocked };
}

/** A local calendar day shifted by whole days, in "YYYY-MM-DD". */
export function shiftDate(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const shifted = new Date((year ?? 1970), (month ?? 1) - 1, (day ?? 1) + days);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${shifted.getFullYear()}-${pad(shifted.getMonth() + 1)}-${pad(shifted.getDate())}`;
}

/** The next Monday strictly after the given day. */
export function nextMonday(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  const weekday = new Date((year ?? 1970), (month ?? 1) - 1, day ?? 1).getDay();
  return shiftDate(date, ((1 - weekday + 7) % 7) || 7);
}
