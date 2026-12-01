import type { PluginSession } from "./api";
import { matchesDateFilter, type PluginDateFilter } from "./pluginDateFilter";
import { matchesPriorityFilter, type PluginPriority } from "./pluginPriority";
import { listKey } from "./pluginTaskLists";
import type { PluginSearchScope } from "./usePluginSearch";

/** Calendar uses only the list filter. Todo search can use the filtered rows or all lists. */
export function selectPluginTaskRows(
  sessions: PluginSession[],
  filters: { lists: string[]; date: PluginDateFilter; priorities: PluginPriority[] },
  search: { query: string; matched: { q: string; keys: Set<string> } | null; scope: PluginSearchScope },
  today: string,
) {
  const inList = filters.lists.length === 0 ? sessions : sessions.filter((session) => {
    const key = listKey(session);
    return key !== null && filters.lists.includes(key);
  });
  const inDate = filters.date === "all" ? inList : inList.filter((session) => matchesDateFilter(session, filters.date, today));
  const filtered = filters.priorities.length === 0 ? inDate : inDate.filter((session) => matchesPriorityFilter(session, filters.priorities));
  const { matched, scope } = search;
  const query = search.query.trim();
  const keyword = query.toLowerCase();
  const base = scope === "all" ? sessions : filtered;
  // Use title matches until the plugin answers this exact query with IDs.
  const shown = matched && matched.q === query
    ? base.filter((session) => matched.keys.has(session.id))
    : keyword ? base.filter((session) => session.title.toLowerCase().includes(keyword)) : base;
  return { inList, shown, searching: Boolean(keyword), emptyDateFilter: filters.date !== "all" && filtered.length === 0 };
}
