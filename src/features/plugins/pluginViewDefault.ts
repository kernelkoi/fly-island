import type { TodoView } from "../todos/TodoViewSwitch";
import { PLUGIN_DATE_FILTERS, type PluginDateFilter } from "./pluginDateFilter.ts";
import { PLUGIN_PRIORITY_FILTERS, type PluginPriority } from "./pluginPriority.ts";
import { readJson, writeJson, removeItem } from "../../lib/storage.ts";

/**
 * The filter combination a plugin page opens with: what the user saw when they saved the default.
 * An empty `lists` means every list, an empty `priorities` means no priority filter.
 */
export type PluginViewDefault = {
  view: TodoView;
  dateFilter: PluginDateFilter;
  lists: string[];
  priorities: PluginPriority[];
};

export const PLUGIN_VIEW_STORAGE_KEY = "fly-island-plugin-view-default";

const TODO_VIEWS: TodoView[] = ["today", "calendar"];

const viewLists = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  for (const key of value) {
    if (typeof key === "string" && key.trim()) seen.add(key);
  }
  return [...seen];
};

const viewPriorities = (value: unknown): PluginPriority[] =>
  Array.isArray(value) ? value.filter((level): level is PluginPriority => PLUGIN_PRIORITY_FILTERS.includes(level as PluginPriority)) : [];

/** A stored default that is damaged or from another shape is dropped rather than half-restored. */
export function normalizeViewDefault(value: unknown): PluginViewDefault | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  return {
    view: TODO_VIEWS.includes(raw.view as TodoView) ? raw.view as TodoView : "today",
    dateFilter: PLUGIN_DATE_FILTERS.includes(raw.dateFilter as PluginDateFilter) ? raw.dateFilter as PluginDateFilter : "all",
    lists: viewLists(raw.lists),
    priorities: viewPriorities(raw.priorities),
  };
}

/** What is kept in localStorage: one saved default per plugin id. */
export function normalizeViewStore(value: unknown): Record<string, PluginViewDefault> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const store: Record<string, PluginViewDefault> = {};
  for (const [pluginId, saved] of Object.entries(value as Record<string, unknown>)) {
    const view = normalizeViewDefault(saved);
    if (pluginId && view) store[pluginId] = view;
  }
  return store;
}

export function readViewDefault(pluginId: string): PluginViewDefault | null {
  return normalizeViewStore(readJson(PLUGIN_VIEW_STORAGE_KEY))[pluginId] ?? null;
}

export function writeViewDefault(pluginId: string, saved: PluginViewDefault | null): void {
  const store = normalizeViewStore(readJson(PLUGIN_VIEW_STORAGE_KEY));
  if (saved) store[pluginId] = saved;
  else delete store[pluginId];
  if (Object.keys(store).length > 0) writeJson(PLUGIN_VIEW_STORAGE_KEY, store);
  else removeItem(PLUGIN_VIEW_STORAGE_KEY);
}

const sameSet = (left: string[], right: string[]) => {
  if (left.length !== right.length) return false;
  const sortedLeft = [...left].sort();
  const sortedRight = [...right].sort();
  return sortedLeft.every((key, index) => key === sortedRight[index]);
};

/** Whether the filters on screen are exactly the saved default, so the bookmark can offer "clear". */
export function sameViewDefault(current: PluginViewDefault, saved: PluginViewDefault): boolean {
  return current.view === saved.view
    && current.dateFilter === saved.dateFilter
    && sameSet(current.lists, saved.lists)
    && sameSet(current.priorities, saved.priorities);
}
