/** The list-name cap, matching the plugin's `LIST_NAME_MAX_CHARS`; the provider enforces its own. */
export const LIST_NAME_MAX_CHARS = 100;

/** A trimmed, non-empty list name within the cap; null when the input cannot be submitted. */
export function normalizeListName(name: string): string | null {
  const trimmed = name.trim();
  return trimmed && [...trimmed].length <= LIST_NAME_MAX_CHARS ? trimmed : null;
}

/** Whether the plugin published the namespace for one management action. */
export function supportsListAction(prefixes: string[] | undefined, action: "create" | "rename" | "delete") {
  return prefixes?.includes(`list.${action}.`) ?? false;
}

export const listCreateAction = (name: string) => `list.create.${name}`;
export const listRenameAction = (id: string, name: string) => `list.rename.${id}.${name}`;
export const listDeleteAction = (id: string) => `list.delete.${id}`;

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
