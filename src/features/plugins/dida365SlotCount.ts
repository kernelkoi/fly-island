import type { PluginsSnapshot } from "./api.ts";
import { DEFAULT_PLUGIN_VIEW, viewListKey, type PluginViewDefault } from "./pluginViewDefault.ts";
import { matchesDateFilters } from "./pluginDateFilter.ts";
import { matchesPriorityFilter } from "./pluginPriority.ts";
import { listKey, listLabel } from "./pluginTaskLists.ts";

const DIDA365 = "dida365";

/**
 * The dida365 (TickTick) collapsed-island slot's count: the open task rows the plugin published,
 * narrowed by the default view's lists, date windows and priority levels the same way the task page
 * filters its rows. Picks within a group are OR'ed and the groups are AND'ed; an empty group counts
 * every value. "Today" counts tasks due today only; an overdue task is its own window, as on the
 * task page. Null while the plugin is switched off, the slot is hidden in settings, or nothing is
 * open — the slot then takes no room, like the mail badge without a preview. The snapshot holds at
 * most 200 rows, so the count is what the island's plugin page shows, not the provider's total.
 */
export function dida365OpenCount(
  snapshot: PluginsSnapshot,
  today: string,
  view: PluginViewDefault = DEFAULT_PLUGIN_VIEW,
): number | null {
  if (!snapshot.registry.installed[DIDA365]?.enabled) return null;
  if (!view.show) return null;
  const keys = new Set(view.lists.map(viewListKey).filter((key): key is string => key !== null));
  const open = (snapshot.live[DIDA365]?.sessions ?? []).filter((row) => {
    const key = listKey(row);
    return row.status !== "completed"
      && (keys.size === 0 || (key !== null && keys.has(key)))
      && matchesDateFilters(row, view.dateFilters, today)
      && matchesPriorityFilter(row, view.priorities);
  }).length;
  return open > 0 ? open : null;
}

/**
 * What the slot's count covers: the chosen lists' names joined in one label, or null while it
 * counts every list. The inbox is a pseudo list whose name comes from the UI language instead of
 * the provider.
 */
export function dida365SlotListName(
  snapshot: PluginsSnapshot,
  view: PluginViewDefault,
  inbox: string,
): string | null {
  if (view.lists.length === 0) return null;
  const sessions = snapshot.live[DIDA365]?.sessions ?? [];
  return view.lists.map((list) => {
    const key = viewListKey(list);
    const row = key ? sessions.find((session) => listKey(session) === key) : undefined;
    if (row) return listLabel(row, inbox) || list.name || list.id || "";
    return list.id === "inbox" ? inbox : list.name || list.id || "";
  }).filter(Boolean).join(", ");
}
