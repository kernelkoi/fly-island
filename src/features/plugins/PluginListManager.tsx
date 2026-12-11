import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { Check, Folder, FolderInput, FolderPlus, Pencil, Trash2, X } from "lucide-react";
import { useTranslation } from "../../i18n";
import { holdIslandPicker } from "../../lib/islandPicker";
import { runPluginAction } from "./api";
import { pluginFailureDetail } from "./errors";
import {
  folderCreateAction, folderDeleteAction, folderRenameAction, listDeleteAction, listGroupAction,
  listRenameAction, normalizeFolderName, normalizeListName, supportsListAction,
} from "./pluginListActions";
import type { PluginTaskList, PluginTaskListGroup } from "./pluginTaskLists";
import { refreshPlugins } from "./usePlugins";
import "./PluginListManager.css";

/**
 * Every list and folder the plugin knows, with its management actions. Opens from the list
 * filter's footer, so the lists and the place that adds tasks to them stay one step apart.
 * Deleting a list arms a confirmation first: the provider deletes its tasks with it. Folders
 * group the rows; the plugin's published namespaces decide which controls appear, so an older
 * plugin keeps them read-only. Dissolving a folder keeps its lists (they become ungrouped), and
 * the confirmation says so.
 */
export function PluginListManager({ pluginId, lists, groups, ungrouped, actions, onClose }: {
  pluginId: string;
  lists: PluginTaskList[];
  /** Folder sections in provider order; empty folders are kept so a new one has a place to fill. */
  groups?: PluginTaskListGroup[];
  /** Lists outside any folder, shown after the folder sections. */
  ungrouped?: PluginTaskList[];
  /** The plugin's published list-action namespaces; absent on plugins that publish none. */
  actions?: string[];
  onClose: () => void;
}) {
  const t = useTranslation().plugins;
  const [editing, setEditing] = useState<{ kind: "list" | "folder"; id: string } | null>(null);
  const [confirming, setConfirming] = useState<{ kind: "list" | "folder"; id: string; name: string; count: number } | null>(null);
  const [moving, setMoving] = useState<string | null>(null);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [draft, setDraft] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  // The card is portaled and its listeners are mounted once; Escape reads the live state.
  const current = useRef({ editing, confirming, moving, creatingFolder });
  current.current = { editing, confirming, moving, creatingFolder };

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
      // One step at a time: a confirmation or an open editor closes before the card does.
      if (current.current.confirming) setConfirming(null);
      else if (current.current.editing) setEditing(null);
      else if (current.current.moving) setMoving(null);
      else if (current.current.creatingFolder) setCreatingFolder(false);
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
    if (!editing && !creatingFolder) return;
    nameRef.current?.focus({ preventScroll: true });
    nameRef.current?.select();
  }, [editing, creatingFolder]);

  const canFolderCreate = supportsListAction(actions, "folderCreate");
  const canFolderRename = supportsListAction(actions, "folderRename");
  const canFolderDelete = supportsListAction(actions, "folderDelete");
  const canMove = supportsListAction(actions, "move");

  const startEdit = (kind: "list" | "folder", id: string, name: string) => {
    setEditing({ kind, id });
    setDraft(name);
    setConfirming(null);
    setMoving(null);
    setCreatingFolder(false);
    setError(null);
  };

  const rename = async (event: FormEvent) => {
    event.preventDefault();
    if (!editing || busyId) return;
    const folder = editing.kind === "folder";
    const name = folder ? normalizeFolderName(draft) : normalizeListName(draft);
    if (!name) {
      if (draft.trim()) setError(folder ? t.folderNameTooLong : t.listNameTooLong);
      return;
    }
    const previous = folder
      ? groups?.find((group) => group.groupId === editing.id)?.groupName
      : lists.find((list) => list.id === editing.id)?.name;
    if (name === previous) {
      setEditing(null);
      return;
    }
    setBusyId(editing.id);
    setError(null);
    try {
      await runPluginAction(pluginId, folder ? folderRenameAction(editing.id, name) : listRenameAction(editing.id, name));
      await refreshPlugins();
      setEditing(null);
    } catch (failure) {
      setError(pluginFailureDetail(failure, t) ?? String(failure));
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (target: { kind: "list" | "folder"; id: string }) => {
    if (busyId) return;
    setBusyId(target.id);
    setError(null);
    try {
      await runPluginAction(pluginId, target.kind === "folder" ? folderDeleteAction(target.id) : listDeleteAction(target.id));
      await refreshPlugins();
      setConfirming(null);
    } catch (failure) {
      setError(pluginFailureDetail(failure, t) ?? String(failure));
    } finally {
      setBusyId(null);
    }
  };

  const createFolder = async (event: FormEvent) => {
    event.preventDefault();
    if (busyId) return;
    const name = normalizeFolderName(draft);
    if (!name) {
      if (draft.trim()) setError(t.folderNameTooLong);
      return;
    }
    setBusyId("new-folder");
    setError(null);
    try {
      await runPluginAction(pluginId, folderCreateAction(name));
      await refreshPlugins();
      setCreatingFolder(false);
    } catch (failure) {
      setError(pluginFailureDetail(failure, t) ?? String(failure));
    } finally {
      setBusyId(null);
    }
  };

  const moveList = async (list: PluginTaskList, group: PluginTaskListGroup) => {
    if (!list.id || busyId) return;
    setBusyId(list.id);
    setError(null);
    try {
      await runPluginAction(pluginId, listGroupAction(list.id, group.groupId));
      await refreshPlugins();
      setMoving(null);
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
  const sections: { group: PluginTaskListGroup | null; items: PluginTaskList[] }[] = groups && ungrouped
    ? [...groups.map((group) => ({ group, items: group.lists.filter(inManager) })),
       ...(ungrouped.some(inManager) ? [{ group: null, items: ungrouped.filter(inManager) }] : [])]
    : [{ group: null, items: manageable }];
  const empty = manageable.length === 0 && !(groups ?? []).length;

  const renderRow = (list: PluginTaskList) => (
    <div className="plugin-list-manager__row" key={list.key}>
      {editing?.kind === "list" && editing.id === list.id ? (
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
            {canMove && (groups ?? []).some((group) => group.groupId !== list.groupId) && (
              <button type="button" aria-label={t.moveListToFolder(list.name)} data-tip={t.moveListToFolder(list.name)}
                disabled={busyId !== null}
                onClick={() => { setMoving(list.id); setEditing(null); setConfirming(null); setError(null); }}>
                <FolderInput size={13} strokeWidth={2.2} aria-hidden="true" />
              </button>
            )}
            <button type="button" aria-label={t.renameList(list.name)} data-tip={t.renameList(list.name)}
              disabled={busyId !== null}
              onClick={() => startEdit("list", list.id ?? "", list.name)}>
              <Pencil size={13} strokeWidth={2.2} aria-hidden="true" />
            </button>
            <button type="button" aria-label={t.deleteList(list.name)} data-tip={t.deleteList(list.name)}
              disabled={busyId !== null}
              onClick={() => { setConfirming({ kind: "list", id: list.id ?? "", name: list.name, count: list.count }); setEditing(null); setMoving(null); setError(null); }}>
              <Trash2 size={13} strokeWidth={2.2} aria-hidden="true" />
            </button>
          </div>
        </>
      )}
      {moving === list.id && groups && (
        <div className="plugin-list-manager__move" role="group" aria-label={t.moveToFolder}>
          <p>{t.moveToFolder}</p>
          <div className="plugin-list-manager__move-list">
            {groups.map((group) => (
              <button key={group.groupId} type="button"
                disabled={busyId !== null || group.groupId === list.groupId}
                onClick={() => void moveList(list, group)}>
                <span>{group.groupName}</span>
                {group.groupId === list.groupId && <Check size={12} strokeWidth={2.6} aria-hidden="true" />}
              </button>
            ))}
          </div>
          {list.groupId && <small>{t.moveOutHint}</small>}
        </div>
      )}
      {confirming?.kind === "list" && confirming.id === list.id && (
        <div className="plugin-list-manager__confirm" role="alertdialog" aria-label={t.confirmDeleteList(confirming.name, confirming.count)}>
          <p>{t.confirmDeleteList(confirming.name, confirming.count)}</p>
          <small>{t.deleteListHint}</small>
          <div className="plugin-list-manager__confirm-actions">
            <button type="button" onClick={() => setConfirming(null)}>{t.deleteConfirmCancel}</button>
            <button className="plugin-list-manager__confirm-ok" type="button" disabled={busyId === confirming.id}
              onClick={() => void remove(confirming)}>{t.deleteConfirmAction}</button>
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
          {empty && <p className="plugin-list-manager__empty">{t.noLists}</p>}
          {sections.map((section) => (
            <div key={section.group?.groupId ?? "\u0000ungrouped"}
              className={`plugin-list-manager__section${section.group ? " plugin-list-manager__section--folder" : ""}`}>
              {!section.group && !!groups?.length && (
                <p className="plugin-list-manager__ungrouped">{t.ungroupedLists}</p>
              )}
              {section.group && (
                <div className="plugin-list-manager__folder">
                  <Folder size={12} strokeWidth={2.2} aria-hidden="true" />
                  {editing?.kind === "folder" && editing.id === section.group.groupId ? (
                    <form className="plugin-list-manager__edit" onSubmit={(event) => void rename(event)}>
                      <input
                        ref={nameRef}
                        value={draft}
                        aria-label={t.folderNamePlaceholder}
                        aria-invalid={error ? true : undefined}
                        spellCheck={false}
                        disabled={busyId === section.group.groupId}
                        onChange={(event) => setDraft(event.currentTarget.value)}
                      />
                      <button type="submit" aria-label={t.saveListName} disabled={busyId === section.group.groupId || !draft.trim()}>
                        <Check size={13} strokeWidth={3} aria-hidden="true" />
                      </button>
                      <button type="button" aria-label={t.cancelListEdit} onClick={() => { setEditing(null); setError(null); }}>
                        <X size={13} strokeWidth={2.4} aria-hidden="true" />
                      </button>
                    </form>
                  ) : (
                    <>
                      <span className="plugin-list-manager__folder-name">{section.group.groupName}</span>
                      <div className="plugin-list-manager__actions">
                        {canFolderRename && (
                          <button type="button" aria-label={t.renameFolder(section.group.groupName)} data-tip={t.renameFolder(section.group.groupName)}
                            disabled={busyId !== null}
                            onClick={() => startEdit("folder", section.group!.groupId, section.group!.groupName)}>
                            <Pencil size={13} strokeWidth={2.2} aria-hidden="true" />
                          </button>
                        )}
                        {canFolderDelete && (
                          <button type="button" aria-label={t.deleteFolder(section.group.groupName)} data-tip={t.deleteFolder(section.group.groupName)}
                            disabled={busyId !== null}
                            onClick={() => { setConfirming({ kind: "folder", id: section.group!.groupId, name: section.group!.groupName, count: 0 }); setEditing(null); setMoving(null); setError(null); }}>
                            <Trash2 size={13} strokeWidth={2.2} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}
              {confirming?.kind === "folder" && section.group && confirming.id === section.group.groupId && (
                <div className="plugin-list-manager__confirm" role="alertdialog" aria-label={t.confirmDeleteFolder(confirming.name)}>
                  <p>{t.confirmDeleteFolder(confirming.name)}</p>
                  <small>{t.deleteFolderHint}</small>
                  <div className="plugin-list-manager__confirm-actions">
                    <button type="button" onClick={() => setConfirming(null)}>{t.deleteConfirmCancel}</button>
                    <button className="plugin-list-manager__confirm-ok" type="button" disabled={busyId === confirming.id}
                      onClick={() => void remove(confirming)}>{t.folderConfirmAction}</button>
                  </div>
                </div>
              )}
              {section.items.map(renderRow)}
            </div>
          ))}
          {canFolderCreate && (
            <div className="plugin-list-manager__create">
              {creatingFolder ? (
                <form className="plugin-list-manager__edit" onSubmit={(event) => void createFolder(event)}>
                  <input
                    ref={nameRef}
                    value={draft}
                    placeholder={t.folderNamePlaceholder}
                    aria-label={t.folderNamePlaceholder}
                    aria-invalid={error ? true : undefined}
                    spellCheck={false}
                    disabled={busyId === "new-folder"}
                    onChange={(event) => setDraft(event.currentTarget.value)}
                  />
                  <button type="submit" aria-label={t.createFolder} disabled={busyId === "new-folder" || !draft.trim()}>
                    <Check size={13} strokeWidth={3} aria-hidden="true" />
                  </button>
                  <button type="button" aria-label={t.cancelListEdit} onClick={() => { setCreatingFolder(false); setError(null); }}>
                    <X size={13} strokeWidth={2.4} aria-hidden="true" />
                  </button>
                </form>
              ) : (
                <button type="button" className="plugin-list-manager__new"
                  onClick={() => { setCreatingFolder(true); setDraft(""); setEditing(null); setConfirming(null); setMoving(null); setError(null); }}>
                  <FolderPlus size={13} strokeWidth={2.2} aria-hidden="true" />
                  <span>{t.newFolder}</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
