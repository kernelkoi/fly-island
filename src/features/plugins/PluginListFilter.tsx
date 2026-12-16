import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Folder, Plus, Settings2 } from "lucide-react";
import { useTranslation } from "../../i18n";
import { holdIslandPicker } from "../../lib/islandPicker";
import { pluginFailureDetail } from "./errors";
import { normalizeListName } from "./pluginListActions";
import type { PluginTaskList, PluginTaskListGroup } from "./pluginTaskLists";
import "./PluginListFilter.css";

const GAP = 6;
const EDGE = 6;

/**
 * The todo view's list filter: one toolbar button naming what is in view — every list, one list,
 * or several — with the lists one click away. Several lists can be on screen at once: each pick
 * toggles, the menu stays open so more can be chosen, and 全部清单 resets to every list. The menu
 * is drawn into the page for the same reason as the sort picker: the plugin list scrolls and would
 * clip an absolutely placed menu.
 */
export function PluginListFilter({ lists, listName, total, selected, onChange, createList, manage, groups, ungrouped }: {
  lists: PluginTaskList[];
  listName: (list: PluginTaskList) => string;
  total: number;
  selected: string[];
  onChange: (keys: string[]) => void;
  /** Creates a list in the plugin and, on success, selects it for quick add. */
  createList?: (name: string) => Promise<void>;
  /** Opens the list manager; absent when the plugin cannot rename or delete lists. */
  manage?: () => void;
  /** Folder sections in provider order; absent on plugins that publish no folders. */
  groups?: PluginTaskListGroup[];
  /** Lists outside any folder, shown after the folder sections. */
  ungrouped?: PluginTaskList[];
}) {
  const t = useTranslation().plugins;
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const id = useId();
  const [place, setPlace] = useState<{ top: number; left: number } | null>(null);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const picked = lists.filter((list) => selected.includes(list.key));
  const label = picked.length === 0 ? t.allLists
    : picked.length === 1 ? listName(picked[0])
    : t.listsSelected(picked.length);
  const count = picked.length === 0 ? total : picked.reduce((sum, list) => sum + list.count, 0);
  // Folder sections first, then the lists outside any folder; a plugin that publishes no folders
  // renders one flat section, exactly as before.
  const sections: { title: string | null; items: PluginTaskList[] }[] = groups && ungrouped
    ? [...groups.map((group) => ({ title: group.groupName, items: group.lists })),
       ...(ungrouped.length ? [{ title: null, items: ungrouped }] : [])]
    : [{ title: null, items: lists }];

  // Placed under the button, above it when the page bottom is close, and kept inside the window.
  useLayoutEffect(() => {
    if (!open) {
      setPlace(null);
      return;
    }
    const button = buttonRef.current;
    const menu = menuRef.current;
    if (!button || !menu) return;
    const rect = button.getBoundingClientRect();
    const size = menu.getBoundingClientRect();
    const left = Math.min(Math.max(rect.right - size.width, EDGE), window.innerWidth - size.width - EDGE);
    const below = rect.bottom + GAP + size.height <= window.innerHeight - EDGE;
    setPlace({ top: Math.max(EDGE, below ? rect.bottom + GAP : rect.top - GAP - size.height), left });
  }, [open, label, count]);

  // Keep the island open while the menu is: it is a short-lived interaction, like the date picker.
  useLayoutEffect(() => (open ? holdIslandPicker() : undefined), [open]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent | FocusEvent) => {
      const target = event.target as Node;
      if (!menuRef.current?.contains(target) && !buttonRef.current?.contains(target)) setOpen(false);
    };
    // The plugins page stays mounted while collapsed; close when the island is no longer expanded.
    const island = buttonRef.current?.closest(".island");
    const observer = new MutationObserver(() => {
      if (!island?.classList.contains("island--expanded")) setOpen(false);
    });
    if (island) observer.observe(island, { attributes: true, attributeFilter: ["class"] });
    const blur = () => setOpen(false);
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside, true);
    window.addEventListener("blur", blur);
    return () => {
      observer.disconnect();
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside, true);
      window.removeEventListener("blur", blur);
    };
  }, [open]);

  const close = (refocus: boolean) => {
    setOpen(false);
    setCreating(false);
    setDraft("");
    setError(null);
    if (refocus) buttonRef.current?.focus({ preventScroll: true });
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!createList || busy) return;
    const name = normalizeListName(draft);
    if (!name) {
      if (draft.trim()) setError(t.listNameTooLong);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await createList(name);
      close(false);
    } catch (failure) {
      setError(pluginFailureDetail(failure, t) ?? String(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        ref={buttonRef}
        className="plugin-tasks__list"
        type="button"
        aria-label={`${t.filterLists} · ${label}`}
        data-tip={t.filterLists}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
        onKeyDown={(event) => {
          if (open && event.key === "Escape") {
            event.stopPropagation();
            close(true);
          }
        }}
      >
        <span className="plugin-tasks__list-name">{label}</span>
        <b>{count}</b>
        <ChevronDown size={12} strokeWidth={2.4} aria-hidden="true" />
      </button>
      {open && createPortal(
        <div
          ref={menuRef}
          id={id}
          className="plugin-sort-menu plugin-list-menu"
          role="menu"
          aria-label={t.filterLists}
          style={{ top: place?.top ?? 0, left: place?.left ?? 0, visibility: place ? undefined : "hidden" }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              close(true);
            }
          }}
        >
          <button
            className="plugin-sort-menu__item plugin-list-menu__item"
            type="button"
            role="menuitemcheckbox"
            aria-checked={picked.length === 0}
            onClick={() => {
              // Back to every list: a reset, not another toggle, so it reads as leaving the filter.
              onChange([]);
              close(true);
            }}
          >
            <span className="plugin-sort-menu__check" aria-hidden="true">
              {picked.length === 0 && <Check size={12} strokeWidth={3} />}
            </span>
            <span className="plugin-list-menu__name">{t.allLists}</span>
            <b className="plugin-list-menu__count">{total}</b>
          </button>
          {sections.map((section) => (
            <div key={section.title ?? "\u0000ungrouped"}
              className={`plugin-list-menu__section${section.title !== null ? " plugin-list-menu__section--folder" : ""}`}>
              {section.title === null && !!groups?.length && (
                <p className="plugin-list-menu__ungrouped" role="presentation">{t.ungroupedLists}</p>
              )}
              {section.title !== null && (
                <p className="plugin-list-menu__folder" role="presentation">
                  <Folder size={12} strokeWidth={2.2} aria-hidden="true" />
                  <span>{section.title}</span>
                </p>
              )}
              {section.items.map((list) => {
                const active = selected.includes(list.key);
                return (
                  <button
                    key={list.key}
                    className="plugin-sort-menu__item plugin-list-menu__item"
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={active}
                    onClick={() => onChange(active ? selected.filter((key) => key !== list.key) : [...selected, list.key])}
                  >
                    <span className="plugin-sort-menu__check" aria-hidden="true">
                      {active && <Check size={12} strokeWidth={3} />}
                    </span>
                    <span className="plugin-list-menu__name">{listName(list)}</span>
                    <b className="plugin-list-menu__count">{list.count}</b>
                  </button>
                );
              })}
            </div>
          ))}
          {(createList || manage) && (
            <div className="plugin-list-menu__footer">
              {createList && (creating ? (
                <form className="plugin-list-menu__create" onSubmit={(event) => void submit(event)}>
                  <input
                    autoFocus
                    value={draft}
                    placeholder={t.newListPlaceholder}
                    aria-label={t.newListPlaceholder}
                    aria-invalid={error ? true : undefined}
                    spellCheck={false}
                    disabled={busy}
                    onChange={(event) => setDraft(event.currentTarget.value)}
                  />
                  <button type="submit" aria-label={t.createList} disabled={busy || !draft.trim()}>
                    <Check size={13} strokeWidth={3} aria-hidden="true" />
                  </button>
                </form>
              ) : (
                <button className="plugin-list-menu__action" type="button" onClick={() => { setCreating(true); setError(null); }}>
                  <Plus size={13} strokeWidth={2.2} aria-hidden="true" />
                  <span>{t.newList}</span>
                </button>
              ))}
              {error && <p className="plugin-list-menu__error" role="alert">{error}</p>}
              {manage && (
                <button className="plugin-list-menu__action" type="button"
                  onClick={() => { close(false); manage(); }}>
                  <Settings2 size={13} strokeWidth={2.2} aria-hidden="true" />
                  <span>{t.manageLists}</span>
                </button>
              )}
            </div>
          )}
        </div>,
        document.body,
      )}
    </>
  );
}
