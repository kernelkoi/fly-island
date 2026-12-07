import type { PluginsSnapshot } from "./api.ts";
import { DEFAULT_PLUGIN_ISLAND_SLOT, type PluginIslandSlot } from "./island-slot/storage.ts";
import { matchesDateFilters } from "./pluginDateFilter.ts";
import { matchesPriorityFilter } from "./pluginPriority.ts";

const DIDA365 = "dida365";

/**
 * The dida365 (TickTick) collapsed-island slot's count: the open task rows the plugin published,
 * narrowed by the slot's lists, date windows and priority levels the same way the task page filters
 * its rows. Picks within a group are OR'ed and the groups are AND'ed; an empty group counts every
 * value. "Today" counts tasks due today only; an overdue task is its own window, as on the task
 * page. Null while the plugin is switched off, the slot is hidden in settings, or nothing is open
 * — the slot then takes no room, like the mail badge without a preview. The snapshot holds at most
 * 200 rows, so the count is what the island's plugin page shows, not the provider's total.
 */
export function dida365OpenCount(
  snapshot: PluginsSnapshot,
  today: string,
  slot: PluginIslandSlot = DEFAULT_PLUGIN_ISLAND_SLOT,
): number | null {
  if (!snapshot.registry.installed[DIDA365]?.enabled) return null;
  if (!slot.show) return null;
  const listIds = slot.lists.map((list) => list.id);
  const open = (snapshot.live[DIDA365]?.sessions ?? []).filter((row) =>
    row.status !== "completed"
    && (listIds.length === 0 || (row.listId != null && listIds.includes(row.listId)))
    && matchesDateFilters(row, slot.dateFilters, today)
    && matchesPriorityFilter(row, slot.priorities)).length;
  return open > 0 ? open : null;
}

/**
 * What the slot's count covers: the chosen lists' names joined in one label, or null while it
 * counts every list. The inbox is a pseudo list whose name comes from the UI language instead of
 * the provider.
 */
export function dida365SlotListName(
  snapshot: PluginsSnapshot,
  slot: PluginIslandSlot,
  inbox: string,
): string | null {
  if (slot.lists.length === 0) return null;
  const sessions = snapshot.live[DIDA365]?.sessions ?? [];
  return slot.lists.map((list) => {
    if (list.id === "inbox") return inbox;
    const row = sessions.find((session) => session.listId === list.id);
    return row?.cwd || list.name || list.id;
  }).join(", ");
}
