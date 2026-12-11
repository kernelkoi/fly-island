import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { Check, Folder, Pencil, Trash2, X } from "lucide-react";
import { useTranslation } from "../../i18n";
import { holdIslandPicker } from "../../lib/islandPicker";
import { runPluginAction } from "./api";
import { pluginFailureDetail } from "./errors";
import { listDeleteAction, listRenameAction, normalizeListName } from "./pluginListActions";
import type { PluginTaskList, PluginTaskListGroup } from "./pluginTaskLists";
import { refreshPlugins } from "./usePlugins";
import "./PluginListManager.css";

/**
 * Every list the plugin knows, with rename and delete. Opens from the list filter's footer, so
 * the lists and the place that adds tasks to them stay one step apart. Deleting arms a
 * confirmation first: the provider deletes the list's tasks with it.
 * Folders, when the plugin publishes them, become section titles over their lists; the
 * manager never creates, moves or deletes folders — that stays in the provider app.
 */
export function PluginListManager({ pluginId, lists, groups, ungrouped, onClose }: {
  pluginId: string;
  lists: PluginTaskList[];
  /** Folder sections in provider order; absent on plugins that publish no folders. */
  groups?: PluginTaskListGroup[];
  /** Lists outside any folder, shown after the folder sections. */
  ungrouped?: PluginTaskList[];
  onClose: () => void;
}) {
  const t = useTranslation().plugins;
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  // The card is portaled and its listeners are mounted once; Escape reads the live state.
  const current = useRef({ editing, confirming });
  current.current = { editing, confirming };

  useLayoutEffect(() => holdIslandPicker(), []);
  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
    const island = document.querySelector(".island");
    const observer = new MutationObserver(() => {
      if (!island?.classList.contains("island--expanded")) onClose();
    });
    if (island) observer.observe(island, { attributes: true, attributeFilter: ["class"] });
    const blur = () => onClose();
    const outside = (event: PointerEvent | FocusEvent) => {
      if (!cardRef.current?.contains(event.target as Node)) onClose();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      // One step at a time: a confirmation or an open rename closes before the card does.
      if (current.current.confirming) setConfirming(null);
      else if (current.current.editing) setEditing(null);
      else onClose();
    };
    window.addEventListener("blur", blur);
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside, true);
    document.addEventListener("keydown", key, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("blur", blur);
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside, true);
      document.removeEventListener("keydown", key, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!editing) return;
    nameRef.current?.focus({ preventScroll: true });
    nameRef.current?.select();
  }, [editing]);

  const rename = async (event: FormEvent) => {
    event.preventDefault();
    if (!editing || busyId) return;
    const name = normalizeListName(draft);
    if (!name) {
      if (draft.trim()) setError(t.listNameTooLong);
      return;
    }
    if (name === lists.find((list) => list.id === editing)?.name) {
      setEditing(null);
      return;
    }
    setBusyId(editing);
    setError(null);
    try {
      await runPluginAction(pluginId, listRenameAction(editing, name));
      await refreshPlugins();
      setEditing(null);
    } catch (failure) {
      setError(pluginFailureDetail(failure, t) ?? String(failure));
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (list: PluginTaskList) => {
    if (!list.id || busyId) return;
    setBusyId(list.id);
    setError(null);
    try {
      await runPluginAction(pluginId, listDeleteAction(list.id));
      await refreshPlugins();
      setConfirming(null);
    } catch (failure) {
      setError(pluginFailureDetail(failure, t) ?? String(failure));
    } finally {
      setBusyId(null);
    }
  };

  // The inbox is not a project to rename or delete, and a list without a provider id cannot be
  // addressed; neither belongs in the manager.
  const inManager = (list: PluginTaskList) => Boolean(list.id) && list.id !== "inbox";
  const manageable = lists.filter(inManager);
  const sections: { title: string | null; items: PluginTaskList[] }[] = groups && ungrouped
    ? [...groups.map((group) => ({ title: group.groupName, items: group.lists.filter(inManager) })),
       ...(ungrouped.some(inManager) ? [{ title: null, items: ungrouped.filter(inManager) }] : [])]
      .filter((section) => section.items.length > 0)
    : [{ title: null, items: manageable }];

  const renderRow = (list: PluginTaskList) => (
    <div className="plugin-list-manager__row" key={list.key}>
      {editing === list.id ? (
        <form className="plugin-list-manager__edit" onSubmit={(event) => void rename(event)}>
          <input
            ref={nameRef}
            value={draft}
            aria-label={t.newListPlaceholder}
            aria-invalid={error ? true : undefined}
            spellCheck={false}
            disabled={busyId === list.id}
            onChange={(event) => setDraft(event.currentTarget.value)}
          />
          <button type="submit" aria-label={t.saveListName} disabled={busyId === list.id || !draft.trim()}>
            <Check size={13} strokeWidth={3} aria-hidden="true" />
          </button>
          <button type="button" aria-label={t.cancelListEdit} onClick={() => { setEditing(null); setError(null); }}>
            <X size={13} strokeWidth={2.4} aria-hidden="true" />
          </button>
        </form>
      ) : (
        <>
          <span className="plugin-list-manager__name">{list.name}</span>
          <span className="plugin-list-manager__count" aria-hidden="true">{list.count}</span>
          <div className="plugin-list-manager__actions">
            <button type="button" aria-label={t.renameList(list.name)} data-tip={t.renameList(list.name)}
              disabled={busyId !== null}
              onClick={() => { setEditing(list.id); setDraft(list.name); setConfirming(null); setError(null); }}>
              <Pencil size={13} strokeWidth={2.2} aria-hidden="true" />
            </button>
            <button type="button" aria-label={t.deleteList(list.name)} data-tip={t.deleteList(list.name)}
              disabled={busyId !== null}
              onClick={() => { setConfirming(list.id); setEditing(null); setError(null); }}>
              <Trash2 size={13} strokeWidth={2.2} aria-hidden="true" />
            </button>
          </div>
        </>
      )}
      {confirming === list.id && (
        <div className="plugin-list-manager__confirm" role="alertdialog" aria-label={t.confirmDeleteList(list.name, list.count)}>
          <p>{t.confirmDeleteList(list.name, list.count)}</p>
          <small>{t.deleteListHint}</small>
          <div className="plugin-list-manager__confirm-actions">
            <button type="button" onClick={() => setConfirming(null)}>{t.deleteConfirmCancel}</button>
            <button className="plugin-list-manager__confirm-ok" type="button" disabled={busyId === list.id}
              onClick={() => void remove(list)}>{t.deleteConfirmAction}</button>
          </div>
        </div>
      )}
    </div>
  );

  return createPortal(
    <div className="plugin-detail-overlay">
      <div ref={cardRef} className="plugin-detail plugin-list-manager" role="dialog" aria-label={t.manageLists}>
        <div className="plugin-detail__head">
          <span className="plugin-detail__title">{t.manageLists}</span>
          <button ref={closeRef} className="plugin-detail__close" type="button" aria-label={t.closeListManager} onClick={onClose}>
            <X size={14} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>
        <div className="plugin-detail__body">
          {error && <p className="plugin-list-manager__error" role="alert">{error}</p>}
          {manageable.length === 0
            ? <p className="plugin-list-manager__empty">{t.noLists}</p>
            : sections.map((section) => (
              <div key={section.title ?? "\u0000ungrouped"} className="plugin-list-manager__section">
                {section.title !== null && (
                  <p className="plugin-list-manager__folder" role="presentation">
                    <Folder size={12} strokeWidth={2.2} aria-hidden="true" />
                    <span>{section.title}</span>
                  </p>
                )}
                {section.items.map(renderRow)}
              </div>
            ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}
