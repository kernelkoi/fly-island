import { useId, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarClock } from "lucide-react";
import { useTranslation } from "../../i18n";
import { runPluginAction, type PluginSession } from "./api";
import { pluginFailureDetail } from "./errors";
import { usePopover } from "./usePluginPopover";
import "./PluginTimeEditor.css";

/** The namespace a row declared for its time editor. The page is generic, so the editor only
 *  appears for a row that published one; the plugin still validates the day and the time. */
function timePrefix(session: PluginSession) {
  return session.actionPrefixes?.find((prefix) => prefix === `time.${session.id.replace(":", ".")}.`);
}

/**
 * Sets an existing task's due day together with a wall-clock time, or as all-day. The day is
 * the same field the due-day editor moves; a row's current time of day is not published, so
 * the time input starts empty and saving waits until the user picks one. The plugin receives
 * `<prefix><day>.<HH:mm|allday>` — one action either way, like the other row editors.
 */
export function PluginTimeEditor({ pluginId, session, onPendingChange, onError }: {
  pluginId: string;
  session: PluginSession;
  onPendingChange: (pending: boolean) => void;
  onError: (error: string | null) => void;
}) {
  const t = useTranslation().plugins;
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [allDay, setAllDay] = useState(true);
  const [date, setDate] = useState(session.due ?? "");
  const [time, setTime] = useState("");
  const { buttonRef, popoverRef, place } = usePopover(open, () => setOpen(false));
  const id = useId();
  const prefix = timePrefix(session);
  const save = async () => {
    if (!prefix || pending || !date || (!allDay && !time)) return;
    setPending(true);
    onPendingChange(true);
    onError(null);
    try {
      await runPluginAction(pluginId, `${prefix}${date}.${allDay ? "allday" : time}`);
      setOpen(false);
    } catch (error) {
      onError(pluginFailureDetail(error, t) ?? String(error));
    } finally {
      setPending(false);
      onPendingChange(false);
    }
  };
  if (!prefix) return null;
  const ready = Boolean(date) && (allDay || Boolean(time));
  return (
    <span className="plugin-time-edit">
      <button
        ref={buttonRef}
        className="plugin-time-edit__button"
        type="button"
        aria-label={t.setTime(session.title)}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        disabled={pending}
        onClick={() => setOpen(!open)}
      >
        <CalendarClock size={13} strokeWidth={2.2} aria-hidden="true" />
      </button>
      {open && createPortal(
        <div
          ref={popoverRef}
          id={id}
          className="plugin-time-edit__popover"
          role="group"
          aria-label={t.timeTitle}
          style={{ top: place?.top ?? 0, left: place?.left ?? 0, visibility: place ? undefined : "hidden" }}
        >
          <label className="plugin-time-edit__row">
            <span>{t.timeDate}</span>
            <input type="date" value={date} disabled={pending} onChange={(event) => setDate(event.target.value)} />
          </label>
          <label className="plugin-time-edit__row plugin-time-edit__row--check">
            <input type="checkbox" checked={allDay} disabled={pending} onChange={(event) => setAllDay(event.target.checked)} />
            <span>{t.timeAllDay}</span>
          </label>
          {!allDay && (
            <label className="plugin-time-edit__row">
              <span>{t.timeAt}</span>
              <input type="time" value={time} disabled={pending} onChange={(event) => setTime(event.target.value)} />
            </label>
          )}
          <button
            className="plugin-time-edit__save"
            type="button"
            disabled={pending || !ready}
            onClick={() => { void save(); }}
          >
            {t.timeSave}
          </button>
        </div>,
        document.body,
      )}
    </span>
  );
}
