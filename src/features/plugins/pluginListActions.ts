/** The list-name cap, matching the plugin's `LIST_NAME_MAX_CHARS`; the provider enforces its own. */
export const LIST_NAME_MAX_CHARS = 100;

/** The provider's folder-name cap; shorter than a list's. */
export const FOLDER_NAME_MAX_CHARS = 64;

function normalizeName(name: string, max: number): string | null {
  const trimmed = name.trim();
  return trimmed && [...trimmed].length <= max ? trimmed : null;
}

/** A trimmed, non-empty list name within the cap; null when the input cannot be submitted. */
export function normalizeListName(name: string): string | null {
  return normalizeName(name, LIST_NAME_MAX_CHARS);
}

/** A trimmed, non-empty folder name within the provider's cap. */
export function normalizeFolderName(name: string): string | null {
  return normalizeName(name, FOLDER_NAME_MAX_CHARS);
}

export type PluginListAction =
  | "create" | "rename" | "delete"
  | "folderCreate" | "folderRename" | "folderDelete" | "move";

const actionPrefix: Record<PluginListAction, string> = {
  create: "list.create.", rename: "list.rename.", delete: "list.delete.",
  folderCreate: "folder.create.", folderRename: "folder.rename.", folderDelete: "folder.delete.",
  move: "list.group.",
};

/** Whether the plugin published the namespace for one management action. */
export function supportsListAction(prefixes: string[] | undefined, action: PluginListAction) {
  return prefixes?.includes(actionPrefix[action]) ?? false;
}

export const listCreateAction = (name: string) => `list.create.${name}`;
export const listRenameAction = (id: string, name: string) => `list.rename.${id}.${name}`;
export const listDeleteAction = (id: string) => `list.delete.${id}`;
export const folderCreateAction = (name: string) => `folder.create.${name}`;
export const folderRenameAction = (id: string, name: string) => `folder.rename.${id}.${name}`;
export const folderDeleteAction = (id: string) => `folder.delete.${id}`;
export const listGroupAction = (id: string, groupId: string) => `list.group.${id}.${groupId}`;

/**
 * The list a create action answered with. A provider that echoed no project body gets the id
 * from its project list instead, so `true` without an id is a complete, if less useful, answer.
 */
export function createdList(value: unknown): { id: string; name: string } | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  return typeof record.id === "string" && record.id && typeof record.name === "string" && record.name
    ? { id: record.id, name: record.name }
    : null;
}
