import { readJson, removeItem, writeJson } from "../../../lib/storage.ts";
import { hasPluginTaskControlPreferences } from "../native/catalog.ts";

export const PLUGIN_TASK_CONTROLS_KEY = "fly-island-plugin-task-controls";

export const DEFAULT_PLUGIN_TASK_CONTROLS = Object.freeze({
  calendar: true,
  sync: true,
  search: true,
  bookmark: true,
  listFilter: true,
  dateFilter: true,
  priorityFilter: true,
  sort: true,
  quickAdd: true,
  quickAddDate: true,
  quickAddPriority: true,
  details: true,
  editBody: true,
  schedule: true,
  moveTask: true,
  focus: true,
  deleteTask: true,
});

export type PluginTaskControl = keyof typeof DEFAULT_PLUGIN_TASK_CONTROLS;
export type PluginTaskControls = Readonly<Record<PluginTaskControl, boolean>>;
export const PLUGIN_TASK_CONTROL_KEYS = Object.keys(DEFAULT_PLUGIN_TASK_CONTROLS) as PluginTaskControl[];
/** The controls that narrow and order the page's rows; Settings presents them as one group. */
export const PLUGIN_FILTER_SORT_CONTROLS: readonly PluginTaskControl[] =
  ["listFilter", "dateFilter", "priorityFilter", "sort"];

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
}

export function normalizePluginTaskControls(value: unknown): PluginTaskControls {
  const input = asRecord(value);
  const controls: Record<PluginTaskControl, boolean> = { ...DEFAULT_PLUGIN_TASK_CONTROLS };
  for (const key of PLUGIN_TASK_CONTROL_KEYS) controls[key] = input[key] !== false;
  return controls;
}

export function loadPluginTaskControls(pluginId: string): PluginTaskControls {
  if (!hasPluginTaskControlPreferences(pluginId)) return DEFAULT_PLUGIN_TASK_CONTROLS;
  return normalizePluginTaskControls(asRecord(readJson(PLUGIN_TASK_CONTROLS_KEY))[pluginId]);
}

export function savePluginTaskControl(pluginId: string, control: PluginTaskControl, enabled: boolean): boolean {
  if (!hasPluginTaskControlPreferences(pluginId)) return false;
  const allControls = asRecord(readJson(PLUGIN_TASK_CONTROLS_KEY));
  const current = normalizePluginTaskControls(allControls[pluginId]);
  if (current[control] === enabled) return true;
  const next = { ...current, [control]: enabled };
  const hidden = PLUGIN_TASK_CONTROL_KEYS.filter((key) => !next[key]);
  if (hidden.length > 0) allControls[pluginId] = Object.fromEntries(hidden.map((key) => [key, false]));
  else delete allControls[pluginId];
  return Object.keys(allControls).length > 0 ? writeJson(PLUGIN_TASK_CONTROLS_KEY, allControls) : removeItem(PLUGIN_TASK_CONTROLS_KEY);
}
