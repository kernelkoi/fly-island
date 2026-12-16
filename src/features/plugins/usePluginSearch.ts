import { useEffect, useState } from "react";
import { runPluginAction } from "./api";

/** Where the search runs: inside the filters on screen, or across every list the plugin holds. */
export type PluginSearchScope = "filtered" | "all";

/**
 * The keyword state of one plugin's todo view: the box's own open flag, the scope the keyword runs
 * in, the plugin's id answer while it is current, and the debounced fetch behind it. Split out of
 * the panel component so the panel stays within its size caps as the search grows.
 */
export function usePluginSearch(pluginId: string, enabled: boolean, canSearchBodies: boolean, rowsKey: string) {
  // The keyword narrowing the rows below. The plugin answers which ids match — titles, plus the
  // bodies of tasks opened before — without touching the provider; until its answer lands (and
  // for a plugin without a search namespace) the typed text still narrows the rows by title.
  const [query, setQuery] = useState("");
  const [matched, setMatched] = useState<{ q: string; keys: Set<string> } | null>(null);
  // Search is an occasional tool: the toolbar holds a toggle icon, and the input row appears
  // only while it is on. Toggling off drops the keyword (and with it the scope) so closing never
  // leaves a hidden filter.
  const [searchOpen, setSearchOpen] = useState(false);
  const [scope, setScope] = useState<PluginSearchScope>("filtered");
  useEffect(() => {
    if (enabled) return;
    setQuery("");
    setScope("filtered");
    setSearchOpen(false);
    setMatched(null);
  }, [enabled]);
  useEffect(() => {
    const q = query.trim();
    if (!canSearchBodies || !q || Array.from(q).length > 200) { setMatched(null); return; }
    let alive = true;
    const timer = window.setTimeout(() => {
      runPluginAction(pluginId, `search.${q}`)
        .then((payload) => {
          if (alive) setMatched(Array.isArray(payload) && payload.every((key) => typeof key === "string")
            ? { q, keys: new Set(payload as string[]) } : null);
        })
        .catch(() => { if (alive) setMatched(null); });
    }, 300);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [pluginId, query, canSearchBodies, rowsKey]);
  /** Fold the search away and reset the keyword and scope with it. */
  const closeSearch = () => {
    setQuery("");
    setScope("filtered");
    setSearchOpen(false);
  };
  /** The toolbar's toggle: open when closed, and close — resetting keyword and scope — when open. */
  const toggleSearch = () => {
    if (searchOpen) closeSearch();
    else setSearchOpen(true);
  };
  return { query, setQuery, matched, searchOpen, scope, setScope, toggleSearch, closeSearch };
}
