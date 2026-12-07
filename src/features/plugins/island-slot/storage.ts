import { readJson, removeItem, writeJson } from "../../../lib/storage.ts";
import { PLUGIN_DATE_WINDOWS, type PluginDateFilter } from "../pluginDateFilter.ts";
import { PLUGIN_PRIORITY_FILTERS, type PluginPriority } from "../pluginPriority.ts";
import { hasPluginIslandSlotPreferences } from "../native/catalog.ts";

export const PLUGIN_ISLAND_SLOT_KEY = "fly-island-plugin-island-slot";

/** A list the slot counts. The name is kept beside the id so a chosen list keeps its label
 * while a sync has no rows for it. */
export type PluginIslandList = Readonly<{ id: string; name: string | null }>;

/**
 * A plugin's collapsed-island slot: whether it shows at all, and which lists, date windows and
 * priorities it counts. Picks inside a group are OR'ed; the groups are AND'ed, matching the task
 * page's filters. An empty group counts every value, so defaults need no stored entry.
 */
export type PluginIslandSlot = Readonly<{
  show: boolean;
  lists: readonly PluginIslandList[];
  dateFilters: readonly PluginDateFilter[];
  priorities: readonly PluginPriority[];
}>;

export const DEFAULT_PLUGIN_ISLAND_SLOT: PluginIslandSlot = Object.freeze({
  show: true,
  lists: Object.freeze([]) as readonly PluginIslandList[],
  dateFilters: Object.freeze([]) as readonly PluginDateFilter[],
  priorities: Object.freeze([]) as readonly PluginPriority[],
});

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
}

function asText(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

/** Unknown levels are dropped and duplicates collapse, so the stored array always reads the same. */
function asPriorities(value: unknown): PluginPriority[] {
  if (!Array.isArray(value)) return [];
  return PLUGIN_PRIORITY_FILTERS.filter((level) => value.includes(level));
}

/** Reads the list picks, falling back to the older single `listId` / `listName` pair. */
function asLists(input: Record<string, unknown>): PluginIslandList[] {
  if (Array.isArray(input.lists)) {
    const seen = new Set<string>();
    const lists: PluginIslandList[] = [];
    for (const value of input.lists) {
      const entry = asRecord(value);
      const id = asText(entry.id);
      if (id === null || seen.has(id)) continue;
      seen.add(id);
      lists.push({ id, name: asText(entry.name) });
    }
    return lists;
  }
  const listId = asText(input.listId);
  return listId === null ? [] : [{ id: listId, name: asText(input.listName) }];
}

/** Reads the date picks, falling back to the older single `dateFilter`; `all` means no pick. */
function asDateFilters(input: Record<string, unknown>): PluginDateFilter[] {
  const value = Array.isArray(input.dateFilters) ? input.dateFilters : [input.dateFilter];
  return PLUGIN_DATE_WINDOWS.filter((window) => value.includes(window));
}

export function normalizePluginIslandSlot(value: unknown): PluginIslandSlot {
  const input = asRecord(value);
  return {
    // Only an explicit false switches the slot off; a missing or malformed value keeps it on.
    show: input.show !== false,
    lists: asLists(input),
    dateFilters: asDateFilters(input),
    priorities: asPriorities(input.priorities),
  };
}

export function loadPluginIslandSlot(pluginId: string): PluginIslandSlot {
  if (!hasPluginIslandSlotPreferences(pluginId)) return DEFAULT_PLUGIN_ISLAND_SLOT;
  return normalizePluginIslandSlot(asRecord(readJson(PLUGIN_ISLAND_SLOT_KEY))[pluginId]);
}

export function savePluginIslandSlot(pluginId: string, slot: PluginIslandSlot): boolean {
  if (!hasPluginIslandSlotPreferences(pluginId)) return false;
  const next = normalizePluginIslandSlot(slot);
  const all = asRecord(readJson(PLUGIN_ISLAND_SLOT_KEY));
  // Store only what differs from the defaults, so the key disappears with default preferences.
  const stored: Record<string, unknown> = {};
  if (!next.show) stored.show = false;
  if (next.lists.length > 0) stored.lists = next.lists.map((list) => list.name === null ? { id: list.id } : list);
  if (next.dateFilters.length > 0) stored.dateFilters = next.dateFilters;
  if (next.priorities.length > 0) stored.priorities = next.priorities;
  if (Object.keys(stored).length > 0) all[pluginId] = stored;
  else delete all[pluginId];
  return Object.keys(all).length > 0 ? writeJson(PLUGIN_ISLAND_SLOT_KEY, all) : removeItem(PLUGIN_ISLAND_SLOT_KEY);
}
