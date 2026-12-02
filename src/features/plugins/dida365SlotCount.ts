import type { PluginsSnapshot } from "./api.ts";

/**
 * The dida365 (TickTick) collapsed-island slot's count: the open task rows the plugin published.
 * Null while the plugin is switched off or has nothing open — the slot then takes no room, like
 * the mail badge without a preview. The snapshot holds at most 200 rows, so the count is what the
 * island's plugin page shows, not the provider's total.
 */
export function dida365OpenCount(snapshot: PluginsSnapshot): number | null {
  if (!snapshot.registry.installed["dida365"]?.enabled) return null;
  const open = (snapshot.live["dida365"]?.sessions ?? []).filter((row) => row.status !== "completed").length;
  return open > 0 ? open : null;
}
