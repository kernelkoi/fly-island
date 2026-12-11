import type { PluginSession } from "./api";
import { priorityRank } from "./pluginPriority.ts";

/** How the todo view orders its open rows. `due` is the order the page always used. */
export type PluginSortMode = "due" | "updated" | "list" | "priority";

/** Menu order. The first one is the default. */
export const PLUGIN_SORT_MODES: PluginSortMode[] = ["due", "updated", "list", "priority"];

/** The order a page uses when the preference is missing or the sort control is off. */
export const DEFAULT_PLUGIN_SORT_MODE: PluginSortMode = "due";

/** A stored mode that is missing or no longer known reads as the default. */
export function normalizeSortMode(value: unknown): PluginSortMode {
  return PLUGIN_SORT_MODES.includes(value as PluginSortMode) ? value as PluginSortMode : DEFAULT_PLUGIN_SORT_MODE;
}

/**
 * Grouping by list can only reorder rows when more than one list is in view, so the option is
 * dropped once a single list is picked (or the plugin only has one) instead of offering a mode
 * that would change nothing.
 */
export function sortModesFor(listCount: number) {
  return PLUGIN_SORT_MODES.filter((mode) => mode !== "list" || listCount > 1);
}

/**
 * The order the page actually applies: the sort control must be on and the mode must be one it
 * can honour right now. The caller keeps its own pick, so turning the control back on, or
 * widening the list filter back to several lists, restores the mode rather than resetting it.
 */
export function effectiveSortMode(
  mode: PluginSortMode,
  modes: readonly PluginSortMode[],
  enabled: boolean,
): PluginSortMode {
  return enabled && modes.includes(mode) ? mode : DEFAULT_PLUGIN_SORT_MODE;
}

/** 0 = overdue, 1 = a task with a day, 2 = a task without one, 3 = an agent session. Overdue
 *  always tops, undated tasks always trail dated ones, and agent rows always come after the
 *  tasks — the same frame in every mode, so switching the mode never hides overdue work. The
 *  plugin says a row is overdue with `bucket`, and the day is the fallback for an old row. */
const overdue = (session: PluginSession, today: string) =>
  session.bucket === "overdue" || (session.bucket == null && session.due != null && session.due < today);
const rankOf = (session: PluginSession, today: string) => {
  if (overdue(session, today)) return 0;
  if (session.kind !== "task") return 3;
  return session.due ? 1 : 2;
};

/**
 * Open rows: overdue first, then tasks, then agent sessions; inside each, the chosen mode.
 *
 * `updated` is the one mode that skips the rank frame — it orders strictly by last-edit time so a
 * freshly created task appears at the top regardless of whether it has a day or is overdue. The
 * other three keep the frame so overdue work stays visible.
 *
 * Within a rank the three non-updated modes differ only in their first key — `due` reads the day,
 * `list` reads the list name, `priority` reads the level — and every mode breaks a full tie by
 * the most recent edit, so two rows that tie on the mode's key still have one stable order.
 */
export function sortOpenSessions(
  sessions: PluginSession[],
  mode: PluginSortMode,
  today: string,
  listLabel: (session: PluginSession) => string,
  locale: string,
) {
  const byMode = {
    due: (a: PluginSession, b: PluginSession) => compareDue(a, b),
    updated: (a: PluginSession, b: PluginSession) => b.updatedAt - a.updatedAt,
    list: (a: PluginSession, b: PluginSession) =>
      listLabel(a).localeCompare(listLabel(b), locale) || compareDue(a, b),
    priority: (a: PluginSession, b: PluginSession) =>
      priorityRank(b) - priorityRank(a) || compareDue(a, b),
  }[mode];
  if (mode === "updated") {
    return [...sessions].sort((a, b) => b.updatedAt - a.updatedAt);
  }
  return [...sessions].sort(
    (a, b) => rankOf(a, today) - rankOf(b, today) || byMode(a, b) || b.updatedAt - a.updatedAt,
  );
}

/** By due day ascending, empty last. */
function compareDue(a: PluginSession, b: PluginSession) {
  const adue = a.due ?? null;
  const bdue = b.due ?? null;
  if (adue && bdue && adue !== bdue) return adue.localeCompare(bdue);
  if (adue !== bdue) return adue ? -1 : 1;
  return 0;
}
