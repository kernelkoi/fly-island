import { readJson, writeJson } from "../../lib/storage.ts";
import { hasPluginDefaultViewPreferences } from "./native/catalog.ts";
import { normalizeViewDefault, type PluginViewDefault } from "./pluginViewDefault.ts";

/**
 * The combination the task page was left in. It is the page's own state, not the default view:
 * the Settings default seeds the first launch and the toolbar bookmark restores it, while every
 * later open continues from here.
 */
export type PluginLastView = Pick<PluginViewDefault, "view" | "dateFilters" | "lists" | "priorities">;

export const PLUGIN_LAST_VIEW_STORAGE_KEY = "fly-island-plugin-last-view";

export function normalizeLastView(value: unknown): PluginLastView | null {
  const view = normalizeViewDefault(value);
  if (!view) return null;
  return { view: view.view, dateFilters: view.dateFilters, lists: view.lists, priorities: view.priorities };
}

function normalizeStore(value: unknown): Record<string, PluginLastView> {
  const store: Record<string, PluginLastView> = {};
  if (value === null || typeof value !== "object" || Array.isArray(value)) return store;
  for (const [pluginId, entry] of Object.entries(value as Record<string, unknown>)) {
    const view = normalizeLastView(entry);
    if (pluginId && view) store[pluginId] = view;
  }
  return store;
}

/** The page state stored when the plugin page last changed, or null on a first launch. */
export function readLastView(pluginId: string): PluginLastView | null {
  if (!hasPluginDefaultViewPreferences(pluginId)) return null;
  return normalizeStore(readJson(PLUGIN_LAST_VIEW_STORAGE_KEY))[pluginId] ?? null;
}

export function writeLastView(pluginId: string, view: PluginLastView): void {
  if (!hasPluginDefaultViewPreferences(pluginId)) return;
  const normalized = normalizeLastView(view);
  if (!normalized) return;
  const store = normalizeStore(readJson(PLUGIN_LAST_VIEW_STORAGE_KEY));
  store[pluginId] = normalized;
  writeJson(PLUGIN_LAST_VIEW_STORAGE_KEY, store);
}
