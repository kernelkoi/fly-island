import type { TodoView } from "../todos/TodoViewSwitch";
import { PLUGIN_DATE_WINDOWS, type PluginDateFilter } from "./pluginDateFilter.ts";
import { PLUGIN_PRIORITY_FILTERS, type PluginPriority } from "./pluginPriority.ts";
import { DEFAULT_PLUGIN_SORT_MODE, normalizeSortMode, type PluginSortMode } from "./pluginSort.ts";
import { readJson, writeJson, removeItem } from "../../lib/storage.ts";
import { hasPluginDefaultViewPreferences } from "./native/catalog.ts";

/**
 * A list the default view shows and counts. The id is used when the plugin publishes one; a list
 * known only by name (the task page's `name:` keys) keeps the name instead. The name is stored
 * beside the id so a chosen list keeps its label while a sync has no rows for it.
 */
export type PluginViewList = { id: string | null; name: string | null };

/**
 * A plugin's default view, shared by its task page and its collapsed-island slot: the view and
 * sort the page opens with (the toolbar bookmark returns to the view), whether the island slot
 * shows, and the lists, date windows and priorities both show. Picks inside a group are OR'ed and
 * the groups are AND'ed; an empty group means every value.
 */
export type PluginViewDefault = {
  view: TodoView;
  sort: PluginSortMode;
  show: boolean;
  dateFilters: PluginDateFilter[];
  lists: PluginViewList[];
  priorities: PluginPriority[];
};

export const PLUGIN_VIEW_STORAGE_KEY = "fly-island-plugin-view-default";
/** The key the collapsed-island slot used before it shared the default view. Read as a fallback
 * until this plugin's view is written once, then cleared so a reset does not resurrect it. */
export const LEGACY_ISLAND_SLOT_KEY = "fly-island-plugin-island-slot";

const TODO_VIEWS: TodoView[] = ["today", "calendar"];

export const DEFAULT_PLUGIN_VIEW: PluginViewDefault = {
  view: "today",
  sort: DEFAULT_PLUGIN_SORT_MODE,
  show: true,
  dateFilters: [],
  lists: [],
  priorities: [],
};

const asRecord = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};

const asText = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" ? value : null;

/** The key a list pick compares and stores under: the id wins, the name covers name-only lists. */
export function viewListKey(list: PluginViewList): string | null {
  if (list.id) return `id:${list.id}`;
  return list.name ? `name:${list.name}` : null;
}

const fromKey = (key: string): PluginViewList | null => {
  if (key.startsWith("id:")) return { id: key.slice(3), name: null };
  if (key.startsWith("name:")) return { id: null, name: key.slice(5) };
  return null;
};

const asList = (value: unknown): PluginViewList | null => {
  const record = asRecord(value);
  const id = asText(record.id);
  const name = asText(record.name);
  return id || name ? { id, name } : null;
};

/** Reads the shared shape, the old task-page shape (string list keys, a single date window) and
 * the old island-slot shape (`listId` / `listName`, a single `dateFilter`). */
function asLists(input: Record<string, unknown>): PluginViewList[] {
  const legacy = asText(input.listId);
  const raw = Array.isArray(input.lists)
    ? input.lists
    : legacy ? [{ id: legacy, name: input.listName }] : [];
  const seen = new Set<string>();
  const lists: PluginViewList[] = [];
  for (const value of raw) {
    const list = typeof value === "string" ? fromKey(value) : asList(value);
    const key = list ? viewListKey(list) : null;
    if (!list || !key || seen.has(key)) continue;
    seen.add(key);
    lists.push(list);
  }
  return lists;
}

function asDateFilters(input: Record<string, unknown>): PluginDateFilter[] {
  const raw = Array.isArray(input.dateFilters)
    ? input.dateFilters
    : input.dateFilter === "all" || input.dateFilter === undefined ? [] : [input.dateFilter];
  return PLUGIN_DATE_WINDOWS.filter((window) => raw.includes(window));
}

const asPriorities = (value: unknown): PluginPriority[] =>
  Array.isArray(value) ? PLUGIN_PRIORITY_FILTERS.filter((level) => value.includes(level)) : [];

export function normalizeViewDefault(value: unknown): PluginViewDefault | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  return {
    view: TODO_VIEWS.includes(raw.view as TodoView) ? raw.view as TodoView : "today",
    sort: normalizeSortMode(raw.sort),
    show: raw.show !== false,
    dateFilters: asDateFilters(raw),
    lists: asLists(raw),
    priorities: asPriorities(raw.priorities),
  };
}

export function normalizeViewStore(value: unknown): Record<string, PluginViewDefault> {
  const store: Record<string, PluginViewDefault> = {};
  for (const [pluginId, entry] of Object.entries(asRecord(value))) {
    const view = normalizeViewDefault(entry);
    if (pluginId && view) store[pluginId] = view;
  }
  return store;
}

/** The plugin's default view, or null when nothing but the factory view is configured. */
export function readViewDefault(pluginId: string): PluginViewDefault | null {
  if (!hasPluginDefaultViewPreferences(pluginId)) return null;
  const saved = normalizeViewStore(readJson(PLUGIN_VIEW_STORAGE_KEY))[pluginId];
  if (saved) return saved;
  return normalizeViewStore(readJson(LEGACY_ISLAND_SLOT_KEY))[pluginId] ?? null;
}

const sameSet = (left: readonly string[], right: readonly string[]) => {
  const leftSet = new Set(left);
  const rightSet = new Set(right);
  return leftSet.size === rightSet.size && [...leftSet].every((value) => rightSet.has(value));
};

const listKeys = (lists: readonly PluginViewList[]) =>
  lists.map(viewListKey).filter((key): key is string => key !== null);

export function sameViewDefault(
  current: Pick<PluginViewDefault, "view" | "dateFilters" | "lists" | "priorities">,
  saved: Pick<PluginViewDefault, "view" | "dateFilters" | "lists" | "priorities">,
): boolean {
  return current.view === saved.view
    && sameSet(current.dateFilters, saved.dateFilters)
    && sameSet(listKeys(current.lists), listKeys(saved.lists))
    && sameSet(current.priorities, saved.priorities);
}

const isFactory = (view: PluginViewDefault) =>
  view.show && view.sort === DEFAULT_PLUGIN_SORT_MODE && sameViewDefault(view, DEFAULT_PLUGIN_VIEW);

function clearLegacy(pluginId: string): void {
  const store = normalizeViewStore(readJson(LEGACY_ISLAND_SLOT_KEY));
  if (!(pluginId in store)) return;
  delete store[pluginId];
  if (Object.keys(store).length > 0) writeJson(LEGACY_ISLAND_SLOT_KEY, store);
  else removeItem(LEGACY_ISLAND_SLOT_KEY);
}

/** Stores the default view, or removes the entry when it is the factory view. Writing always
 * drops the plugin's old slot entry, so clearing the view cannot bring the old picks back. */
export function writeViewDefault(pluginId: string, saved: PluginViewDefault | null): void {
  if (!hasPluginDefaultViewPreferences(pluginId)) return;
  const store = normalizeViewStore(readJson(PLUGIN_VIEW_STORAGE_KEY));
  const next = saved ? normalizeViewDefault(saved) : null;
  if (next && !isFactory(next)) store[pluginId] = next;
  else delete store[pluginId];
  if (Object.keys(store).length > 0) writeJson(PLUGIN_VIEW_STORAGE_KEY, store);
  else removeItem(PLUGIN_VIEW_STORAGE_KEY);
  clearLegacy(pluginId);
}
