import { useSyncExternalStore } from "react";
import { hasPluginDefaultViewPreferences } from "./native/catalog.ts";
import {
  DEFAULT_PLUGIN_VIEW, LEGACY_ISLAND_SLOT_KEY, PLUGIN_VIEW_STORAGE_KEY,
  readViewDefault, sameViewDefault, writeViewDefault, type PluginViewDefault,
} from "./pluginViewDefault.ts";

export type { PluginViewDefault, PluginViewList } from "./pluginViewDefault.ts";

const same = (left: PluginViewDefault, right: PluginViewDefault) =>
  left.show === right.show && left.sort === right.sort && sameViewDefault(left, right);

const read = (pluginId: string) => readViewDefault(pluginId) ?? DEFAULT_PLUGIN_VIEW;

function createStore(pluginId: string) {
  let current = read(pluginId);
  const listeners = new Set<() => void>();
  const reread = () => {
    const next = read(pluginId);
    if (same(next, current)) return;
    current = next;
    listeners.forEach((listener) => listener());
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === PLUGIN_VIEW_STORAGE_KEY || event.key === LEGACY_ISLAND_SLOT_KEY) reread();
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    if (listeners.size === 1) {
      window.addEventListener("storage", onStorage);
      // Webviews can miss a storage event; refresh on interaction as well.
      window.addEventListener("focus", reread);
      document.documentElement.addEventListener("pointerenter", reread);
      reread();
    }
    return () => {
      listeners.delete(listener);
      if (!listeners.size) {
        window.removeEventListener("storage", onStorage);
        window.removeEventListener("focus", reread);
        document.documentElement.removeEventListener("pointerenter", reread);
      }
    };
  };
  return { snapshot: () => current, subscribe, reread };
}

const stores = new Map<string, ReturnType<typeof createStore>>();
const defaults = { snapshot: () => DEFAULT_PLUGIN_VIEW, subscribe: () => () => {} };

function getStore(pluginId: string) {
  if (!hasPluginDefaultViewPreferences(pluginId)) return defaults;
  const existing = stores.get(pluginId);
  if (existing) return existing;
  const store = createStore(pluginId);
  stores.set(pluginId, store);
  return store;
}

/** The plugin's default view, shared by its task page and its collapsed-island slot. */
export function usePluginViewDefault(pluginId: string): PluginViewDefault {
  const { subscribe, snapshot } = getStore(pluginId);
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

export function setPluginViewDefault(pluginId: string, view: PluginViewDefault): void {
  writeViewDefault(pluginId, view);
  stores.get(pluginId)?.reread();
}
