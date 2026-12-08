import type { PluginSession } from "./api";
import type { PluginTaskList } from "./pluginTaskLists";
import type { PluginTaskControls } from "./usePluginTaskControls";

/** A destination the row may be moved to: a list id the plugin published, or the inbox. */
export type PluginMoveTarget = { id: string; name: string };

export type PluginTaskMenuActions = {
  /** Date, time and recurrence live in one editor behind this item. */
  schedule: boolean;
  move: boolean;
  remove: boolean;
  /** The namespace a move appends its destination list to, when the row declared one. */
  movePrefix: string | null;
};

/**
 * The destinations the ⋯ menu offers: the inbox first — the plugin names it in the action
 * itself and it always exists — then every other named list, sorted so the panel is stable.
 */
export function pluginMoveTargets(lists: PluginTaskList[], inbox: string): PluginMoveTarget[] {
  const targets: PluginMoveTarget[] = [{ id: "inbox", name: inbox }];
  const seen = new Set(["inbox"]);
  for (const list of [...lists].sort((a, b) => a.name.localeCompare(b.name))) {
    if (!list.id || seen.has(list.id)) continue;
    seen.add(list.id);
    targets.push({ id: list.id, name: list.name });
  }
  return targets;
}

/**
 * What a row's ⋯ menu offers. An item only appears when the row declared its namespace — an
 * older plugin build keeps plain rows without these doors — and its row control is on.
 */
export function taskMenuActions(
  session: PluginSession,
  controls: PluginTaskControls,
  moveTargets: PluginMoveTarget[],
): PluginTaskMenuActions {
  const id = session.id.replace(":", ".");
  const prefixes = session.actionPrefixes ?? [];
  const declared = (kind: string) => prefixes.includes(`${kind}.${id}.`);
  const completed = session.status === "completed";
  return {
    schedule: !completed && controls.schedule && (declared("due") || declared("time") || declared("repeat")),
    move: !completed && controls.moveTask && declared("move")
      && moveTargets.some((target) => target.id !== session.listId),
    remove: controls.deleteTask && declared("delete"),
    movePrefix: declared("move") ? `move.${id}.` : null,
  };
}
