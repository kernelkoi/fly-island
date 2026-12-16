import { useId, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { CalendarClock } from "lucide-react";
import { useTranslation } from "../../i18n";
import { runPluginAction, type PluginSession } from "./api";
import { pluginFailureDetail } from "./errors";
import { usePopover } from "./usePluginPopover";
import type { CalendarScheduleEntry } from "./usePluginCalendarSchedule";
import type { SchedulePrefixes } from "./pluginScheduleActions";
import { PluginScheduleFields } from "./PluginScheduleFields";
import "./PluginScheduleEditor.css";

/** The namespaces a row declared for its schedule editors. The page is generic, so a section
 *  only appears for a row that published it; the plugin still validates what it receives. */
function declaredPrefixes(session: PluginSession): SchedulePrefixes {
  const prefixes = session.actionPrefixes ?? [];
  const id = session.id.replace(":", ".");
  const find = (kind: string) => prefixes.find((prefix) => prefix === `${kind}.${id}.`) ?? null;
  return { due: find("due"), time: find("time"), repeat: find("repeat"), schedule: find("schedule") };
}

/**
 * The calendar supplies its existing date grid and right-hand slot; a list row opens the same
 * form from its ⋯ menu, anchored to the menu button. Both presentations share the form and the
 * action namespaces declared on the task.
 */
export function PluginScheduleEditor({ pluginId, session, calendar, menu, onPendingChange, onError }: {
  pluginId: string;
  session: PluginSession;
  calendar?: CalendarScheduleEntry;
  /** Row-menu presentation: no trigger of its own, the popover borrows the menu button. */
  menu?: { anchor: RefObject<HTMLButtonElement | null>; open: boolean; onClose: () => void };
  onPendingChange: (pending: boolean) => void;
  onError: (error: string | null) => void;
}) {
  const t = useTranslation();
  const [pending, setPending] = useState(false);
  const id = useId();
  const prefixes = declaredPrefixes(session);

  const run = async (actions: string[], next: string | null = null) => {
    if (pending || !actions.length) return;
    setPending(true);
    onPendingChange(true);
    calendar?.setPending(true);
    onError(null);
    try {
      // On an older worker the day goes first; failure leaves subsequent writes unsent.
      for (const action of actions) await runPluginAction(pluginId, action);
      if (calendar) calendar.saved(next);
      else menu?.onClose();
    } catch (error) {
      onError(pluginFailureDetail(error, t.plugins) ?? String(error));
    } finally {
      setPending(false);
      onPendingChange(false);
      calendar?.setPending(false);
    }
  };
  if (!prefixes.due && !prefixes.time && !prefixes.repeat) return null;
  if (menu) {
    return <SchedulePopover menu={menu} pluginId={pluginId} session={session} prefixes={prefixes} pending={pending} run={run} />;
  }
  if (!calendar) return null;
  const target = calendar.target;
  return (
    <span className="plugin-schedule-edit">
      <button
        className="plugin-schedule-edit__button"
        type="button"
        data-tip={t.plugins.scheduleHint}
        aria-label={t.plugins.scheduleEdit(session.title)}
        aria-expanded={calendar.active}
        aria-controls={calendar.active ? id : undefined}
        disabled={pending || calendar.disabled}
        onClick={(event) => (calendar.active ? calendar.close() : calendar.open(event.currentTarget))}
      >
        <CalendarClock size={13} strokeWidth={2.2} aria-hidden="true" />
      </button>
      {calendar.active && target && createPortal(
        <div
          id={id}
          className="plugin-schedule-edit__inline"
          role="group"
          tabIndex={-1}
          aria-label={t.plugins.scheduleEdit(session.title)}
        >
          <PluginScheduleFields pluginId={pluginId} session={session} prefixes={prefixes} pending={pending}
            calendar={calendar} onSave={(actions, next) => void run(actions, next)} onCancel={calendar.close} />
        </div>,
        target,
      )}
    </span>
  );
}

/** The row-menu popover: fixed beside the ⋯ button, inside the island shape. */
function SchedulePopover({ menu, pluginId, session, prefixes, pending, run }: {
  menu: { anchor: RefObject<HTMLButtonElement | null>; open: boolean; onClose: () => void };
  pluginId: string;
  session: PluginSession;
  prefixes: SchedulePrefixes;
  pending: boolean;
  run: (actions: string[], next?: string | null) => Promise<void>;
}) {
  const t = useTranslation();
  const { popoverRef, place } = usePopover(menu.open, menu.onClose, menu.anchor);
  if (!menu.open) return null;
  return createPortal(
    <div
      ref={popoverRef}
      className="plugin-schedule-edit__popover"
      role="group"
      tabIndex={-1}
      aria-label={t.plugins.scheduleEdit(session.title)}
      style={{ top: place?.top ?? 0, left: place?.left ?? 0, visibility: place ? undefined : "hidden" }}
    >
      <PluginScheduleFields pluginId={pluginId} session={session} prefixes={prefixes} pending={pending}
        onSave={(actions, next) => void run(actions, next)} onCancel={menu.onClose} />
    </div>,
    document.body,
  );
}
