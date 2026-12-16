import { useSyncExternalStore } from "react";
import { hasPluginTaskControlPreferences } from "./native/catalog.ts";
import {
  DEFAULT_PLUGIN_TASK_CONTROLS, PLUGIN_TASK_CONTROL_KEYS, PLUGIN_TASK_CONTROLS_KEY,
  loadPluginTaskControls, savePluginTaskControl, type PluginTaskControl, type PluginTaskControls,
} from "./task-controls/storage.ts";

export type { PluginTaskControls } from "./task-controls/storage.ts";

function createStore(pluginId: string) {
  let current = loadPluginTaskControls(pluginId);
  const listeners = new Set<() => void>();
  const reread = () => {
    const next = loadPluginTaskControls(pluginId);
    if (PLUGIN_TASK_CONTROL_KEYS.every((key) => next[key] === current[key])) return;
    current = next;
    listeners.forEach((listener) => listener());
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === PLUGIN_TASK_CONTROLS_KEY) reread();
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
const defaults = { snapshot: () => DEFAULT_PLUGIN_TASK_CONTROLS, subscribe: () => () => {} };

function getStore(pluginId: string) {
  if (!hasPluginTaskControlPreferences(pluginId)) return defaults;
  const existing = stores.get(pluginId);
  if (existing) return existing;
  const store = createStore(pluginId);
  stores.set(pluginId, store);
  return store;
}

export function usePluginTaskControls(pluginId: string): PluginTaskControls {
  const { subscribe, snapshot } = getStore(pluginId);
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

export function setPluginTaskControl(pluginId: string, control: PluginTaskControl, enabled: boolean): void {
  if (savePluginTaskControl(pluginId, control, enabled)) stores.get(pluginId)?.reread();
}
