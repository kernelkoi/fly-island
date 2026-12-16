import type { PluginGroupedTaskList, PluginSession, PluginTaskGroup, PluginTaskListMeta } from "./api";

export type PluginTaskList = { key: string; id: string | null; name: string; count: number; groupId: string | null; groupName: string | null };

/**
 * One folder's block in the list UI: the folder title plus the lists the provider says sit under
 * it. The menu drops empty folders (decoration on the island); the manager keeps them, because a
 * folder with no lists yet is where a list is about to move.
 */
export type PluginTaskListGroup = { groupId: string; groupName: string; lists: PluginTaskList[] };

export function listLabel(session: PluginSession, inbox: string) {
  return session.listId === "inbox" ? inbox : session.cwd || session.listId;
}

export function listKey(session: PluginSession) {
  if (session.listId) return `id:${session.listId}`;
  return session.cwd ? `name:${session.cwd}` : null;
}

/**
 * The lists on a plugin's page. Rows count what is open in each list; the plugin's own list
 * metadata adds the lists with no rows, so a newly created or emptied list is still offered by
 * the filter and the manager. The metadata name wins: it is what a rename just wrote.
 * The result is two tiers: folders in provider order, then ungrouped lists. Lists with a folder
 * but an unknown folder (deleted in the provider, or a failed folder read) stay grouped by their
 * id under a name nobody declared yet, so a rename on the island never loses the row.
 */
export function pluginTaskLists(
  sessions: PluginSession[],
  inbox: string,
  metadata: PluginTaskListMeta[] = [],
  groups: PluginTaskGroup[] = [],
  grouped: PluginGroupedTaskList[] = [],
) {
  const lists = new Map<string, PluginTaskList>();
  const groupName = new Map(groups.map((group) => [group.id, group.name]));
  const groupedIds = new Set<string>();
  for (const meta of grouped) {
    groupedIds.add(meta.id);
    const entry = lists.get(`id:${meta.id}`) ?? { key: `id:${meta.id}`, id: meta.id, name: meta.name, count: 0, groupId: meta.groupId, groupName: groupName.get(meta.groupId) ?? meta.groupName };
    entry.name = meta.name;
    entry.groupId = meta.groupId;
    entry.groupName = groupName.get(meta.groupId) ?? meta.groupName;
    lists.set(entry.key, entry);
  }
  for (const session of sessions) {
    const key = listKey(session);
    const name = listLabel(session, inbox);
    if (!key || !name) continue;
    const entry = lists.get(key) ?? { key, id: session.listId || null, name, count: 0, groupId: null, groupName: null };
    if (session.status !== "completed") entry.count += 1;
    // A session whose list moved into a folder gains the membership its metadata already carried.
    if (entry.groupId === null && groupedIds.has(key.slice(3))) {
      const meta = grouped.find((row) => row.id === key.slice(3));
      if (meta) { entry.groupId = meta.groupId; entry.groupName = groupName.get(meta.groupId) ?? meta.groupName; }
    }
    lists.set(key, entry);
  }
  for (const meta of metadata) {
    if (!meta.id || !meta.name || meta.id === "inbox") continue;
    const key = `id:${meta.id}`;
    const entry = lists.get(key);
    if (entry) entry.name = meta.name;
    else lists.set(key, { key, id: meta.id, name: meta.name, count: 0, groupId: null, groupName: null });
  }
  const known = [...lists.values()];
  const byGroup = new Map<string, PluginTaskList[]>();
  const ungrouped: PluginTaskList[] = [];
  for (const list of known) {
    if (list.groupId) {
      const bucket = byGroup.get(list.groupId) ?? [];
      bucket.push(list);
      byGroup.set(list.groupId, bucket);
    } else {
      ungrouped.push(list);
    }
  }
  // Every declared folder keeps its block: the menu filters empty ones out, the manager shows
  // them so a newly created folder can receive its first list.
  const tiers: PluginTaskListGroup[] = [];
  for (const group of groups) {
    tiers.push({ groupId: group.id, groupName: group.name, lists: byGroup.get(group.id) ?? [] });
  }
  // Folders the provider no longer reports but lists still claim (a failed folder read): keep
  // the bucket under its last known name rather than silently demoting the lists to ungrouped.
  // A bucket with no name at all is not a folder anyone can act on (older snapshots kept the
  // provider's `NONE` sentinel), so its lists join the ungrouped tail instead of an empty header.
  for (const [groupId, bucket] of byGroup) {
    if (groups.some((group) => group.id === groupId)) continue;
    const lastKnown = bucket[0]?.groupName ?? "";
    if (lastKnown) tiers.push({ groupId, groupName: lastKnown, lists: bucket });
    else ungrouped.push(...bucket);
  }
  return { lists, groups: tiers, ungrouped };
}

/**
 * The sections the filter menu and the manager draw: each folder's lists plus the ungrouped
 * tail, sorted the way the flat list already was. `view` is the page's current map (a pick kept
 * after its list vanished resolves to a zero-count row); entries the plugin no longer publishes
 * stay in the ungrouped tail so a kept pick never disappears from its own menu.
 */
export function pluginListSections(
  sections: { groups: PluginTaskListGroup[]; ungrouped: PluginTaskList[] },
  view: Map<string, PluginTaskList>,
  locale: string,
  keepEmpty = false,
): { groups: PluginTaskListGroup[]; ungrouped: PluginTaskList[] } {
  const sorted = (items: PluginTaskList[]) =>
    [...items].sort((a, b) => a.name.localeCompare(b.name, locale) || a.key.localeCompare(b.key, locale));
  const resolve = (entry: PluginTaskList) => view.get(entry.key) ?? entry;
  const extra = [...view.values()].filter((entry) => !sections.ungrouped.some((row) => row.key === entry.key)
    && !sections.groups.some((group) => group.lists.some((row) => row.key === entry.key)));
  return {
    groups: sections.groups
      .map((group) => ({ ...group, lists: sorted(group.lists.map(resolve)) }))
      .filter((group) => keepEmpty || group.lists.length > 0),
    ungrouped: sorted([...sections.ungrouped.map(resolve), ...extra]),
  };
}

/**
 * Both section sets the page needs. The filter menu drops empty folders; the manager keeps them,
 * so a folder with no lists yet still has a place to receive its first one.
 */
export function pluginListSectionPair(
  sections: { groups: PluginTaskListGroup[]; ungrouped: PluginTaskList[] },
  view: Map<string, PluginTaskList>,
  locale: string,
) {
  return {
    menu: pluginListSections(sections, view, locale),
    manager: pluginListSections(sections, view, locale, true),
  };
}
