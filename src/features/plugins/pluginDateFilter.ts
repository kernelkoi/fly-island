import type { PluginSession } from "./api";

/** The date windows above a plugin's task list. `all` turns the window off. */
export type PluginDateFilter = "all" | "today" | "tomorrow" | "week" | "overdue";

/** The concrete windows; `all` is the absence of a window, not a pick. */
export const PLUGIN_DATE_WINDOWS: PluginDateFilter[] = ["today", "tomorrow", "week", "overdue"];

/** Chip order: the widest window first, so the row reads as a narrowing filter. */
export const PLUGIN_DATE_FILTERS: PluginDateFilter[] = ["all", ...PLUGIN_DATE_WINDOWS];

/**
 * Adds or removes one window in a date-filter pick. "all" is the empty pick (the window is off),
 * and clearing the last window lands there too; the result keeps the chip order so two picks with
 * the same windows compare equal.
 */
export function toggleDateWindow(
  filters: readonly PluginDateFilter[],
  window: PluginDateFilter,
  enabled: boolean,
): PluginDateFilter[] {
  if (window === "all") return [];
  const picked = enabled ? [...filters, window] : filters.filter((value) => value !== window);
  return PLUGIN_DATE_WINDOWS.filter((value) => picked.includes(value));
}

/**
 * The local day `offset` days after `today` (YYYY-MM-DD). Noon keeps a DST switch at midnight
 * from turning the result into the previous or next day.
 */
export function shiftDay(today: string, offset: number) {
  const date = new Date(`${today}T12:00:00`);
  date.setDate(date.getDate() + offset);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/**
 * Whether a row falls in the chosen window. `week` is the coming seven days, today included, so
 * it covers `today` and `tomorrow`. Undated rows and agent sessions have no day to place them,
 * so they only pass `all` (the same way they stay out of the calendar). Overdue is the plugin's
 * own group: a repeating task's past due day is an uncompleted occurrence like any other, so it
 * is overdue too; a timed task already past its clock is overdue on the same day and still
 * matches `today` by its date. Old snapshots without a bucket fall back to the day.
 */
export function matchesDateFilter(session: PluginSession, filter: PluginDateFilter, today: string): boolean {
  if (filter === "all") return true;
  const { due } = session;
  if (!due) return false;
  if (filter === "overdue") return session.bucket === "overdue"
    || (session.bucket == null && due < today);
  switch (filter) {
    case "today":
      return due === today;
    case "tomorrow":
      return due === shiftDay(today, 1);
    case "week":
      return due >= today && due <= shiftDay(today, 6);
    default:
      return false;
  }
}

/**
 * Whether a row falls in any chosen window. No window (or `all`) counts every row, including
 * undated and agent rows; picks are OR'ed like the priority filter, then AND'ed with the other
 * filter groups. `week` already covers `today` and `tomorrow`, so overlapping picks stay simple.
 */
export function matchesDateFilters(session: PluginSession, filters: readonly PluginDateFilter[], today: string): boolean {
  if (filters.length === 0 || filters.includes("all")) return true;
  return filters.some((filter) => matchesDateFilter(session, filter, today));
}
