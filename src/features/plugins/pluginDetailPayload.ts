// The detail payload a task row's popup shows, from the plugin's `detail.fetch` action result.

export type PluginTaskDetailItem = { id: string; title: string; status: number };
/** Mirrors the dida365 plugin's `detail_payload` (plugins/dida365/src/actions.rs). */
export type PluginTaskDetail = { title: string; kind: string; content: string; desc: string; items: PluginTaskDetailItem[] };

const asText = (value: unknown) => (typeof value === "string" ? value : "");

/**
 * The payload rides the action channel as raw JSON, so it is checked before anything renders it.
 * It must look like a detail answer, but the title may be empty: a task whose title lives in its
 * body reads as title-less once that body is cleared, and the popup headers with the row's own
 * title anyway. Empty checklist items are dropped, and any item status other than 1 reads as
 * unchecked.
 */
const DETAIL_KEYS = ["title", "kind", "content", "desc", "items"] as const;

export function parseTaskDetail(payload: unknown): PluginTaskDetail | null {
  if (typeof payload !== "object" || payload === null) return null;
  const data = payload as Record<string, unknown>;
  if (!DETAIL_KEYS.some((key) => key in data)) return null;
  const items = Array.isArray(data.items)
    ? data.items.flatMap((item) => {
        if (typeof item !== "object" || item === null) return [];
        const entry = item as Record<string, unknown>;
        const title = asText(entry.title).trim();
        return title ? [{ id: asText(entry.id), title, status: entry.status === 1 ? 1 : 0 }] : [];
      })
    : [];
  return { title: asText(data.title).trim(), kind: asText(data.kind), content: asText(data.content), desc: asText(data.desc), items };
}

/** A checklist task describes itself in `desc`; TEXT and NOTE tasks keep their body in `content`. */
export const isChecklistDetail = (detail: PluginTaskDetail) => detail.kind === "CHECKLIST";

/** The body text the popup shows: the kind decides which field the provider displays as the body. */
export const detailBody = (detail: PluginTaskDetail) => (isChecklistDetail(detail) ? detail.desc : detail.content);

/** The row's delete namespace, when the plugin declared one. Lives here beside the other
 *  namespace lookups so both the row's button and the detail popup ask the same way. */
export function deletePrefix(session: { id: string; actionPrefixes?: string[] }) {
  return session.actionPrefixes?.find((prefix) => prefix === `delete.${session.id.replace(":", ".")}.`);
}
