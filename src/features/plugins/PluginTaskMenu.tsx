import { useCallback, useEffect, useId, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, CalendarClock, ChevronRight, FolderInput, MoreHorizontal, Trash2 } from "lucide-react";
import { useTranslation } from "../../i18n";
import { runPluginAction, type PluginSession } from "./api";
import { pluginFailureDetail } from "./errors";
import { deletePrefix } from "./pluginDetailPayload";
import { PluginScheduleEditor } from "./PluginScheduleEditor";
import { usePopover } from "./usePluginPopover";
import { taskMenuActions, type PluginMoveTarget } from "./pluginTaskMenuActions";
import type { PluginTaskControls } from "./usePluginTaskControls";
import "./PluginTaskMenu.css";

type View = "main" | "move" | "delete";

/**
 * The row's ⋯ menu, the one place a task's other acts live: the schedule editor, moving it to
 * another list, and deleting it. The focus button stays beside it, because starting a task is
 * the row's most frequent act. Items appear only for the namespaces the row declared and the
 * controls the page has on, so an older plugin build keeps plain rows.
 *
 * Deleting keeps its two-step door: the menu swaps to a confirmation, and only its own button
 * writes. A failed write closes the menu, keeps the row and reports through the row's error line,
 * like every other editor on this page. Escape, a click away, a window blur or the island
 * collapsing close it; Escape and a failed write hand the keyboard back to the trigger.
 */
export function PluginTaskMenu({ pluginId, session, controls, moveTargets, onError, onPendingChange }: {
  pluginId: string;
  session: PluginSession;
  controls: PluginTaskControls;
  moveTargets: PluginMoveTarget[];
  onError: (error: string | null) => void;
  onPendingChange: (pending: boolean) => void;
}) {
  const t = useTranslation().plugins;
  const actions = taskMenuActions(session, controls, moveTargets);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>("main");
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const { buttonRef, popoverRef, place } = usePopover(open, () => setOpen(false));
  const id = useId();
  const targets = moveTargets.filter((target) => target.id !== session.listId);
  const prefix = deletePrefix(session);

  const closeMenu = useCallback((refocus: boolean) => {
    setOpen(false);
    setView("main");
    if (refocus) buttonRef.current?.focus({ preventScroll: true });
  }, [buttonRef]);

  // Escape closes the menu and hands the keyboard back to its trigger; stopping it here keeps
  // the island's own Escape handling from firing underneath.
  useEffect(() => {
    if (!open) return;
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      closeMenu(true);
    };
    document.addEventListener("keydown", key, true);
    return () => document.removeEventListener("keydown", key, true);
  }, [open, closeMenu]);

  // Focus follows the menu's first control once it is placed; a hidden panel cannot take it.
  useLayoutEffect(() => {
    if (!open || !place) return;
    popoverRef.current?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
  }, [open, view, place, popoverRef]);

  const write = async (action: string) => {
    if (pending) return;
    setPending(true);
    onPendingChange(true);
    onError(null);
    try {
      await runPluginAction(pluginId, action);
      // A confirmed move or delete republishes without this row; the menu has nothing left to show.
      closeMenu(false);
    } catch (error) {
      onError(pluginFailureDetail(error, t) ?? String(error));
      closeMenu(true);
    } finally {
      setPending(false);
      onPendingChange(false);
    }
  };
  const openSchedule = () => {
    setOpen(false);
    setView("main");
    setScheduleOpen(true);
  };
  const trigger = (
    <button
      ref={buttonRef}
      className="plugin-tasks__more"
      type="button"
      aria-expanded={open}
      aria-controls={open ? id : undefined}
      aria-label={t.moreActions(session.title)}
      data-tip={t.moreActions(session.title)}
      onClick={() => {
        if (open) { closeMenu(false); return; }
        // One floating panel at a time: reopening the menu puts the schedule editor away.
        setScheduleOpen(false);
        setView("main");
        setOpen(true);
      }}
    >
      <MoreHorizontal size={16} strokeWidth={2.2} aria-hidden="true" />
    </button>
  );
  return (
    <>
      {trigger}
      {open && createPortal(
        <div
          ref={popoverRef}
          id={id}
          className="plugin-task-menu"
          role="group"
          aria-label={t.moreActions(session.title)}
          style={{ top: place?.top ?? 0, left: place?.left ?? 0, visibility: place ? undefined : "hidden" }}
        >
          {view === "main" && <>
            {actions.schedule && (
              <button className="plugin-task-menu__item" type="button" data-menu-item="schedule" onClick={openSchedule}>
                <CalendarClock size={14} strokeWidth={2.2} aria-hidden="true" />
                <span>{t.menuSchedule}</span>
              </button>
            )}
            {actions.move && (
              <button className="plugin-task-menu__item" type="button" data-menu-item="move" onClick={() => setView("move")}>
                <FolderInput size={14} strokeWidth={2.2} aria-hidden="true" />
                <span>{t.menuMove}</span>
                <ChevronRight className="plugin-task-menu__chevron" size={13} strokeWidth={2.2} aria-hidden="true" />
              </button>
            )}
            {actions.remove && (
              <button className="plugin-task-menu__item plugin-task-menu__item--danger" type="button" data-menu-item="delete" onClick={() => setView("delete")}>
                <Trash2 size={14} strokeWidth={2.2} aria-hidden="true" />
                <span>{t.menuDelete}</span>
              </button>
            )}
          </>}
          {view === "move" && <>
            <button className="plugin-task-menu__item plugin-task-menu__header" type="button" aria-label={t.menuBack} onClick={() => setView("main")}>
              <ArrowLeft size={14} strokeWidth={2.2} aria-hidden="true" />
              <span>{t.menuMove}</span>
            </button>
            <div className="plugin-task-menu__lists">
              {targets.map((target) => (
                <button
                  key={target.id}
                  className="plugin-task-menu__item plugin-task-menu__list"
                  type="button"
                  disabled={pending}
                  data-menu-target={target.id}
                  onClick={() => { if (actions.movePrefix) void write(`${actions.movePrefix}${target.id}`); }}
                >
                  <span>{target.name}</span>
                </button>
              ))}
            </div>
          </>}
          {view === "delete" && (
            <div className="plugin-task-menu__confirm" role="alertdialog" aria-label={t.confirmDeleteTask(session.title)}>
              <p className="plugin-task-menu__hint">{t.confirmDeleteTask(session.title)}</p>
              <p className="plugin-task-menu__note">{t.confirmDeleteHint}</p>
              <div className="plugin-task-menu__confirm-actions">
                <button type="button" disabled={pending} onClick={() => setView("main")}>{t.deleteConfirmCancel}</button>
                <button className="plugin-task-menu__ok" type="button" disabled={pending} onClick={() => { if (prefix) void write(`${prefix}remove`); }}>
                  {t.deleteConfirmAction}
                </button>
              </div>
            </div>
          )}
        </div>,
        document.body,
      )}
      {scheduleOpen && (
        <PluginScheduleEditor
          pluginId={pluginId}
          session={session}
          menu={{
            anchor: buttonRef,
            open: scheduleOpen,
            onClose: () => {
              setScheduleOpen(false);
              buttonRef.current?.focus({ preventScroll: true });
            },
          }}
          onPendingChange={onPendingChange}
          onError={onError}
        />
      )}
    </>
  );
}
