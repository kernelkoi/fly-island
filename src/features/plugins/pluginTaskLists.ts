import type { PluginSession } from "./api";

export type PluginTaskList = { key: string; id: string | null; name: string; count: number };

export function listLabel(session: PluginSession, inbox: string) {
  return session.listId === "inbox" ? inbox : session.cwd || session.listId;
}

export function listKey(session: PluginSession) {
  if (session.listId) return `id:${session.listId}`;
  return session.cwd ? `name:${session.cwd}` : null;
}

export function pluginTaskLists(sessions: PluginSession[], inbox: string) {
  const lists = new Map<string, PluginTaskList>();
  for (const session of sessions) {
    const key = listKey(session);
    const name = listLabel(session, inbox);
    if (!key || !name) continue;
    const entry = lists.get(key) ?? { key, id: session.listId || null, name, count: 0 };
    if (session.status !== "completed") entry.count += 1;
    lists.set(key, entry);
  }
  return lists;
}
