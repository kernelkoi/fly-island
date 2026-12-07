import { readJson, removeItem, writeJson } from "../../../lib/storage.ts";
import { PLUGIN_DATE_FILTERS, type PluginDateFilter } from "../pluginDateFilter.ts";
import { PLUGIN_PRIORITY_FILTERS, type PluginPriority } from "../pluginPriority.ts";
import { hasPluginIslandSlotPreferences } from "../native/catalog.ts";

export const PLUGIN_ISLAND_SLOT_KEY = "fly-island-plugin-island-slot";

/**
 * A plugin's collapsed-island slot: whether it shows at all, and which list, date window and
 * priorities it counts. The list name is kept beside the id so a chosen list keeps its label
 * while a sync has no rows for it. The date and priority filters stack with the list, matching
 * the task page; an empty priority list counts every level.
 */
export type PluginIslandSlot = Readonly<{
  show: boolean;
  listId: string | null;
  listName: string | null;
  dateFilter: PluginDateFilter;
  priorities: readonly PluginPriority[];
}>;

export const DEFAULT_PLUGIN_ISLAND_SLOT: PluginIslandSlot = Object.freeze({
  show: true,
  listId: null,
  listName: null,
  dateFilter: "all",
  priorities: Object.freeze([]) as readonly PluginPriority[],
});

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
}

function asText(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function asDateFilter(value: unknown): PluginDateFilter {
  return PLUGIN_DATE_FILTERS.includes(value as PluginDateFilter) ? value as PluginDateFilter : "all";
}

/** Unknown levels are dropped and duplicates collapse, so the stored array always reads the same. */
function asPriorities(value: unknown): PluginPriority[] {
  if (!Array.isArray(value)) return [];
  return PLUGIN_PRIORITY_FILTERS.filter((level) => value.includes(level));
}

export function normalizePluginIslandSlot(value: unknown): PluginIslandSlot {
  const input = asRecord(value);
  const listId = asText(input.listId);
  return {
    // Only an explicit false switches the slot off; a missing or malformed value keeps it on.
    show: input.show !== false,
    listId,
    listName: listId === null ? null : asText(input.listName),
    dateFilter: asDateFilter(input.dateFilter),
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
  if (next.listId !== null) {
    stored.listId = next.listId;
    if (next.listName !== null) stored.listName = next.listName;
  }
  if (next.dateFilter !== "all") stored.dateFilter = next.dateFilter;
  if (next.priorities.length > 0) stored.priorities = next.priorities;
  if (Object.keys(stored).length > 0) all[pluginId] = stored;
  else delete all[pluginId];
  return Object.keys(all).length > 0 ? writeJson(PLUGIN_ISLAND_SLOT_KEY, all) : removeItem(PLUGIN_ISLAND_SLOT_KEY);
}
