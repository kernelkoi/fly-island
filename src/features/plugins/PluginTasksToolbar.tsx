import { useState, type ReactNode } from "react";
import { Bookmark, RefreshCw, Search, Settings2 } from "lucide-react";
import { useTranslation } from "../../i18n";
import { runPluginAction } from "./api";
import { refreshPlugins } from "./usePlugins";
import "./PluginTasksToolbar.css";

export function PluginTasksToolbar({ pluginId, viewSwitch, quota, showSync, available, bookmark, search, settings, children }: {
  pluginId: string;
  viewSwitch: ReactNode;
  quota: ReactNode;
  showSync: boolean;
  available: boolean;
  bookmark?: { saved: boolean; restore: () => void };
  search?: { open: boolean; toggle: () => void };
  /** Opens this plugin's page in Settings; absent when the plugin has nothing to set. */
  settings?: () => void;
  children: ReactNode;
}) {
  const { plugins: t, settings: settingsText } = useTranslation();
  const [syncing, setSyncing] = useState(false);
  const sync = async () => {
    if (syncing || !available) return;
    setSyncing(true);
    try {
      await runPluginAction(pluginId, "sync");
      await refreshPlugins();
    } catch { /* A failed pull publishes the last snapshot as stale. */ }
    finally { setSyncing(false); }
  };
  const syncLabel = syncing ? t.syncingNow : t.syncNow;
  const bookmarkLabel = bookmark?.saved ? t.atViewDefault : t.viewDefault;
  return (
    <div className="plugin-tasks__toolbar">
      {viewSwitch}
      <div className="plugin-tasks__aside">
        {quota}
        {showSync && (
          <button className="plugin-tasks__sync" type="button" disabled={!available || syncing}
            aria-label={syncLabel} data-tip={syncLabel} onClick={() => { void sync(); }}>
            <RefreshCw size={14} strokeWidth={2.2} aria-hidden="true" className={syncing ? "plugin-tasks__sync-icon--spin" : undefined} />
          </button>
        )}
        {bookmark && (
          <button className="plugin-tasks__view-default" type="button" aria-pressed={bookmark.saved}
            aria-label={bookmarkLabel} data-tip={bookmarkLabel} onClick={bookmark.restore}>
            <Bookmark size={14} strokeWidth={2.2} fill={bookmark.saved ? "currentColor" : "none"} aria-hidden="true" />
          </button>
        )}
        {search && (
          <button className="plugin-tasks__search-toggle" type="button" aria-pressed={search.open}
            aria-label={t.searchToggle} data-tip={t.searchToggle} onClick={search.toggle}>
            <Search size={14} strokeWidth={2.2} aria-hidden="true" />
          </button>
        )}
        {settings && (
          <button className="plugin-tasks__settings" type="button"
            aria-label={settingsText.plugins.openSettings} data-tip={settingsText.plugins.openSettings} onClick={settings}>
            <Settings2 size={14} strokeWidth={2.2} aria-hidden="true" />
          </button>
        )}
        {children}
      </div>
    </div>
  );
}
