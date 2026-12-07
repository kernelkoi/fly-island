import type { PluginSession, PluginTaskListMeta } from "./api";

export type PluginTaskList = { key: string; id: string | null; name: string; count: number };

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
 */
export function pluginTaskLists(sessions: PluginSession[], inbox: string, metadata: PluginTaskListMeta[] = []) {
  const lists = new Map<string, PluginTaskList>();
  for (const session of sessions) {
    const key = listKey(session);
    const name = listLabel(session, inbox);
    if (!key || !name) continue;
    const entry = lists.get(key) ?? { key, id: session.listId || null, name, count: 0 };
    if (session.status !== "completed") entry.count += 1;
    lists.set(key, entry);
  }
  for (const meta of metadata) {
    if (!meta.id || !meta.name || meta.id === "inbox") continue;
    const key = `id:${meta.id}`;
    const entry = lists.get(key);
    if (entry) entry.name = meta.name;
    else lists.set(key, { key, id: meta.id, name: meta.name, count: 0 });
  }
  return lists;
}
