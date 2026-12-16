import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

// Mirrors plugin_host/{manifest,protocol,storage,service,packages}.rs.
export type Localized = { "zh-CN": string; en: string; es?: string; ja?: string; ko?: string };
export type PluginSetting = { key: string; label: Localized; description?: Localized; type: "toggle" | "text" | "secret" | "select" | "number" | "choice"; default: boolean | string; options: { value: string; label: Localized }[]; min?: number; max?: number; showWhen?: { key: string; value: string }; card?: Localized };
import type { PluginPanelIcon } from "./panelTypes";
export type { PluginPanelIcon } from "./panelTypes";
export type PluginPanelRow = { id: string; title: string; detail: string | null; percent: number | null; countdownTo: number | null; countUpFrom?: number | null; durationMs?: number | null; totalMs?: number | null; tone: "normal" | "warning" | "danger" | null };
/** What a plugin's own island page shows; the host draws it with its own components. */
export type PluginPanel = { headline: string; note: string | null; rows: PluginPanelRow[]; actions: string[]; islandActions: string[] | null; attention: boolean; done?: boolean };
export type PluginManifest = { id: string; name: Localized; description: Localized; icon?: string | null; version: string; apiVersion: 1; runtime: { command: string }; permissions: string[]; contributes: string[]; panel?: { icon: PluginPanelIcon }; settings: PluginSetting[]; actions: { id: string; label: Localized; done?: Localized; failed?: Localized; card?: Localized }[] };
export type PluginQuota = { id: string; label: string; remainingPercent: number | null; secondaryPercent: number | null; balance: string | null; resetsAt: number | null; updatedAt: number };
export type PluginSession = { id: string; title: string; detail?: string | null; /** "task" rows stay on the plugin page; absent means an agent session. */ kind?: "task" | "agent" | null; /** Local day "YYYY-MM-DD" a task row belongs on; agent sessions leave it null. */ due?: string | null; /** Provider list id a task belongs to; the composer targets this list. */ listId?: string | null; /** A repeating task. Its due day is the current occurrence: a past one is overdue like any task. */ repeat?: boolean;
/** The provider's own recurrence rule ("RRULE:…" / "ERULE:…") of a repeating row, for its repeat editor. */ repeatRule?: string | null;
/** What the rule counts from: "0" the due date, "1" the completion time, "2" the provider default. */ repeatFrom?: string | null; /** The provider's own importance for a task row (0 = none). */ priority?: number | null; /** The calendar group the row belongs on; agents leave it null. */ bucket?: "overdue" | "today" | "future" | null; /** Action id prefixes this row also accepts, e.g. one `due.<list>.<task>.` namespace for its due-day editor. */ actionPrefixes?: string[]; cwd: string | null; status: "running" | "waiting" | "completed"; updatedAt: number; action: string | null };
export type PluginNotification = { id: string; sourceId: string; appName: string; icon: string; title: string; body: string; receivedAt: number; action: string | null };
/** A task list's identity and name, including lists with no rows. Mirrors protocol.rs `TaskList`. */
export type PluginTaskListMeta = { id: string; name: string };
/** A task list inside a folder. Mirrors protocol.rs `GroupedTaskList`. */
export type PluginGroupedTaskList = { id: string; name: string; groupId: string; groupName: string };
/** A folder (project group) that groups task lists. Mirrors protocol.rs `TaskGroup`. */
export type PluginTaskGroup = { id: string; name: string };
export type InstalledPlugin = { manifest: PluginManifest; enabled: boolean; directory: string; development: boolean; settings: Record<string, boolean | string> };
export type PluginsSnapshot = { registry: { developerMode: boolean; indexUrl: string; installed: Record<string, InstalledPlugin> }; live: Record<string, { status: string; /** Every secret setting has a value; the secrets themselves stay in the host. */ settingsConfigured?: boolean; /** A masked preview of each stored secret, for showing which key is in use. */ settingsPreviews?: Record<string, string>; quota: PluginQuota[]; sessions: PluginSession[]; notifications: PluginNotification[]; panel?: PluginPanel | null; /** The plugin accepts `create.<day>.<title>` and republishes after adding. */ composer?: boolean; composerPriority?: boolean; /** The plugin accepts `create.none.<title>`: a task with no due date. */ composerUndated?: boolean; /** Every task list the plugin knows, empty ones included. */ taskLists?: PluginTaskListMeta[]; /** Action prefixes for list management (`list.create.`, `list.rename.`, `list.delete.`). */ taskListActions?: string[]; /** Folders (project groups) the plugin knows; lists inside them ride `groupedTaskLists`. */ taskGroups?: PluginTaskGroup[]; /** Lists carrying their folder membership; lists with no folder appear only in `taskLists`. */ groupedTaskLists?: PluginGroupedTaskList[]; /** The rows are the last good snapshot: the refresh that produced them failed. */ stale?: boolean }> };
export type PluginIndexEntry = { id: string; version: string; name: Localized; description: Localized; apiVersion: number; url: string; sha256: string; size: number; minAppVersion: string };
/** Mirrors plugin_host/jobs.rs (Phase, Progress). */
export type PluginInstallPhase = "downloading" | "verifying" | "installing" | "uninstalling" | "done" | "failed" | "cancelled";
export type PluginInstallProgress = { id: string; phase: PluginInstallPhase; downloaded: number; total: number; error: string | null };
export const PLUGINS_EVENT = "plugins-changed";
export const PLUGIN_PROGRESS_EVENT = "plugin-install-progress";
export const getPlugins = () => invoke<PluginsSnapshot>("get_plugins");
/** The registry answer is untrusted: a missing/mock host can resolve null, so normalize once for every caller. */
export const getPluginsIndex = async () => {
  const entries = await invoke<PluginIndexEntry[]>("get_plugins_index");
  return Array.isArray(entries) ? entries : [];
};
/** `enable` switches the plugin on as part of the same job, even if this window closes meanwhile. */
export const installPlugin = (id: string, enable = false) => invoke<void>("install_plugin", { id, enable });
/** Stops a download or its check; false once the package is already being installed. */
export const cancelPluginInstall = (id: string) => invoke<boolean>("cancel_plugin_install", { id });
export const getPluginInstalls = () => invoke<PluginInstallProgress[]>("get_plugin_installs");
export const onPluginInstallProgress = (handle: (progress: PluginInstallProgress) => void) =>
  listen<PluginInstallProgress>(PLUGIN_PROGRESS_EVENT, (event) => handle(event.payload));
export const uninstallPlugin = (id: string) => invoke<void>("uninstall_plugin", { id });
export const setPluginEnabled = (id: string, enabled: boolean) => invoke<void>("set_plugin_enabled", { id, enabled });
export const setPluginSetting = (id: string, key: string, value: boolean | string) => invoke<void>("set_plugin_setting", { id, key, value });
export const runPluginAction = (id: string, action: string) => invoke<unknown>("run_plugin_action", { id, action });
export const configurePlugins = (developerMode: boolean, indexUrl: string) => invoke<void>("configure_plugins", { developerMode, indexUrl });
export const loadDevelopmentPlugin = (directory: string) => invoke<void>("load_development_plugin", { directory });
export const onPluginsChanged = (refresh: () => void) => listen(PLUGINS_EVENT, refresh);
