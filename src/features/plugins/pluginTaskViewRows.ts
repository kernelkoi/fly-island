import type { PluginSession } from "./api";
import { matchesDateFilters, type PluginDateFilter } from "./pluginDateFilter.ts";
import { matchesPriorityFilter, type PluginPriority } from "./pluginPriority.ts";
import { listKey } from "./pluginTaskLists.ts";
import type { PluginSearchScope } from "./usePluginSearch";

export function filterPluginTaskLists(sessions: PluginSession[], lists: string[]) {
  if (lists.length === 0) return sessions;
  const selected = new Set(lists);
  return sessions.filter((session) => {
    const key = listKey(session);
    return key !== null && selected.has(key);
  });
}

/** Calendar uses only the list filter. A nonempty todo search can reach across all lists. */
export function selectPluginTaskRows(
  sessions: PluginSession[],
  inList: PluginSession[],
  filters: { dates: PluginDateFilter[]; priorities: PluginPriority[] },
  search: { query: string; matched: { q: string; keys: Set<string> } | null; scope: PluginSearchScope },
  today: string,
) {
  const { matched, scope } = search;
  const query = search.query.trim();
  const keyword = query.toLowerCase();
  const matchesKeyword = matched && matched.q === query
    ? (session: PluginSession) => matched.keys.has(session.id)
    : (session: PluginSession) => session.title.toLowerCase().includes(keyword);
  if (keyword && scope === "all") {
    return { shown: sessions.filter(matchesKeyword), searching: true, emptyDateFilter: false };
  }
  const inDate = filters.dates.length === 0
    ? inList
    : inList.filter((session) => matchesDateFilters(session, filters.dates, today));
  const filtered = filters.priorities.length === 0 ? inDate : inDate.filter((session) => matchesPriorityFilter(session, filters.priorities));
  return {
    shown: keyword ? filtered.filter(matchesKeyword) : filtered,
    searching: Boolean(keyword),
    emptyDateFilter: filters.dates.length > 0 && filtered.length === 0,
  };
}
