import type { PluginsSnapshot } from "./api.ts";
import { DEFAULT_PLUGIN_ISLAND_SLOT, type PluginIslandSlot } from "./island-slot/storage.ts";
import { matchesDateFilter } from "./pluginDateFilter.ts";
import { matchesPriorityFilter } from "./pluginPriority.ts";

const DIDA365 = "dida365";

/**
 * The dida365 (TickTick) collapsed-island slot's count: the open task rows the plugin published,
 * narrowed by the slot's list, date window and priority levels the same way the task page filters
 * its rows. "Today" counts tasks due today only; an overdue task is its own window, as on the task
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
  const open = (snapshot.live[DIDA365]?.sessions ?? []).filter((row) =>
    row.status !== "completed"
    && (slot.listId === null || row.listId === slot.listId)
    && matchesDateFilter(row, slot.dateFilter, today)
    && matchesPriorityFilter(row, slot.priorities)).length;
  return open > 0 ? open : null;
}

/**
 * What the slot's count covers: the chosen list's name, or null while it counts every list. The
 * inbox is a pseudo list whose name comes from the UI language instead of the provider.
 */
export function dida365SlotListName(
  snapshot: PluginsSnapshot,
  slot: PluginIslandSlot,
  inbox: string,
): string | null {
  if (slot.listId === null) return null;
  if (slot.listId === "inbox") return inbox;
  const row = (snapshot.live[DIDA365]?.sessions ?? []).find((session) => session.listId === slot.listId);
  return row?.cwd || slot.listName || slot.listId;
}
