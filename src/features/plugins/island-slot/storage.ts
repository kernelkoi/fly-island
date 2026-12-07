import { readJson, removeItem, writeJson } from "../../../lib/storage.ts";
import { hasPluginIslandSlotPreferences } from "../native/catalog.ts";

export const PLUGIN_ISLAND_SLOT_KEY = "fly-island-plugin-island-slot";

/**
 * A plugin's collapsed-island slot: whether it shows at all, and which list it counts. The list
 * name is kept beside the id so a chosen list keeps its label while a sync has no rows for it.
 */
export type PluginIslandSlot = Readonly<{ show: boolean; listId: string | null; listName: string | null }>;

export const DEFAULT_PLUGIN_ISLAND_SLOT: PluginIslandSlot = Object.freeze({
  show: true,
  listId: null,
  listName: null,
});

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
}

function asText(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

export function normalizePluginIslandSlot(value: unknown): PluginIslandSlot {
  const input = asRecord(value);
  const listId = asText(input.listId);
  return {
    // Only an explicit false switches the slot off; a missing or malformed value keeps it on.
    show: input.show !== false,
    listId,
    listName: listId === null ? null : asText(input.listName),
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
  if (Object.keys(stored).length > 0) all[pluginId] = stored;
  else delete all[pluginId];
  return Object.keys(all).length > 0 ? writeJson(PLUGIN_ISLAND_SLOT_KEY, all) : removeItem(PLUGIN_ISLAND_SLOT_KEY);
}
