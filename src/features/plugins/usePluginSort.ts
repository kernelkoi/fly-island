import { useEffect, useState } from "react";
import { DEFAULT_PLUGIN_SORT_MODE, type PluginSortMode } from "./pluginSort";
import { readViewDefault } from "./pluginViewDefault";
import { usePluginViewDefault } from "./usePluginViewDefault";

/**
 * The task page's sort. A pick made on the page stays local and never writes the default, while a
 * default-sort edit in Settings re-seeds the page that is already open: the island keeps its pages
 * mounted while collapsed, so reading the default only at mount would wait for a restart.
 */
export function usePluginSort(pluginId: string) {
  const defaultSort = usePluginViewDefault(pluginId).sort;
  // Read storage directly so a remount starts from what is saved now, not a cached snapshot.
  const [sort, setSort] = useState<PluginSortMode>(() => readViewDefault(pluginId)?.sort ?? DEFAULT_PLUGIN_SORT_MODE);
  useEffect(() => { setSort(defaultSort); }, [defaultSort]);
  return [sort, setSort] as const;
}
