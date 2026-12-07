import { useSyncExternalStore } from "react";
import { hasPluginIslandSlotPreferences } from "./native/catalog.ts";
import {
  DEFAULT_PLUGIN_ISLAND_SLOT, PLUGIN_ISLAND_SLOT_KEY,
  loadPluginIslandSlot, savePluginIslandSlot, type PluginIslandSlot,
} from "./island-slot/storage.ts";

export type { PluginIslandSlot } from "./island-slot/storage.ts";

const samePriorities = (left: readonly string[], right: readonly string[]) =>
  left.length === right.length && left.every((level, index) => level === right[index]);

const same = (left: PluginIslandSlot, right: PluginIslandSlot) =>
  left.show === right.show && left.listId === right.listId && left.listName === right.listName
  && left.dateFilter === right.dateFilter && samePriorities(left.priorities, right.priorities);

function createStore(pluginId: string) {
  let current = loadPluginIslandSlot(pluginId);
  const listeners = new Set<() => void>();
  const reread = () => {
    const next = loadPluginIslandSlot(pluginId);
    if (same(next, current)) return;
    current = next;
    listeners.forEach((listener) => listener());
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === PLUGIN_ISLAND_SLOT_KEY) reread();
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
const defaults = { snapshot: () => DEFAULT_PLUGIN_ISLAND_SLOT, subscribe: () => () => {} };

function getStore(pluginId: string) {
  if (!hasPluginIslandSlotPreferences(pluginId)) return defaults;
  const existing = stores.get(pluginId);
  if (existing) return existing;
  const store = createStore(pluginId);
  stores.set(pluginId, store);
  return store;
}

export function usePluginIslandSlot(pluginId: string): PluginIslandSlot {
  const { subscribe, snapshot } = getStore(pluginId);
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

export function setPluginIslandSlot(pluginId: string, slot: PluginIslandSlot): void {
  if (savePluginIslandSlot(pluginId, slot)) stores.get(pluginId)?.reread();
}
