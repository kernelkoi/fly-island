import { useId, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarClock } from "lucide-react";
import { useTranslation } from "../../i18n";
import { getLocalDateString } from "../../utils/date";
import { TodoMonthGrid } from "../todos/index.ts";
import { runPluginAction, type PluginSession } from "./api";
import { pluginFailureDetail } from "./errors";
import { usePopover } from "./usePluginPopover";
import type { CalendarScheduleEntry } from "./usePluginCalendarSchedule";
import { usePluginScheduleTime } from "./usePluginScheduleTime";
import { buildRule, parseRule } from "./pluginRepeatRule";
import { PluginRepeatFields } from "./PluginRepeatFields";
import "./PluginScheduleEditor.css";

/** The namespaces a row declared for its schedule editors. The page is generic, so a section
 *  only appears for a row that published it; the plugin still validates what it receives. */
function declaredPrefixes(session: PluginSession) {
  const prefixes = session.actionPrefixes ?? [];
  const id = session.id.replace(":", ".");
  const find = (kind: string) => prefixes.find((prefix) => prefix === `${kind}.${id}.`) ?? null;
  return { due: find("due"), time: find("time"), repeat: find("repeat"), schedule: find("schedule") };
}

/** The actions one save writes, in order: the day (with its time, once touched), then the
 *  rule. A day picked without touching the time controls goes through the day-only namespace,
 *  an all-day write (R24): a task that had a time of day becomes all-day, because the snapshot
 *  does not publish the time and so cannot re-send it — keeping it means writing day and time
 *  together through the time namespace. An all-day box unticked without a time picked writes
 *  nothing: the user is mid-way through picking a moment, and a surprise day-only save would
 *  say the wrong thing. */
function collectActions(
  prefixes: ReturnType<typeof declaredPrefixes>,
  state: { date: string | null; allDay: boolean; time: string; timeTouched: boolean; repeatTouched: boolean; anchor: string; rule: string | null; due: string | null },
) {
  const repeat = state.repeatTouched && state.rule ? `${state.anchor}:${state.rule}` : null;
  const changesTime = Boolean(prefixes.time && state.timeTouched);
  if (changesTime && (!state.date || (!state.allDay && !state.time))) return [];
  if (prefixes.schedule && repeat && state.date && (state.date !== state.due || changesTime)) {
    const time = changesTime && !state.allDay ? state.time : "allday";
    return [`${prefixes.schedule}${state.date}.${time}.${repeat}`];
  }
  const actions: string[] = [];
  if (prefixes.time && state.timeTouched) {
    actions.push(`${prefixes.time}${state.date}.${state.allDay ? "allday" : state.time}`);
  } else if (state.date !== state.due && state.date !== null) {
    if (prefixes.due) actions.push(`${prefixes.due}${state.date}`);
    else if (prefixes.time) actions.push(`${prefixes.time}${state.date}.allday`);
  } else if (state.date !== state.due && state.date === null && prefixes.due) {
    actions.push(`${prefixes.due}clear`);
  }
  if (prefixes.repeat && repeat) actions.push(`${prefixes.repeat}${repeat}`);
  return actions;
}

/**
 * The list gets a full picker; the calendar supplies its existing date grid and right-hand slot.
 * Both presentations use the same form and the action namespaces declared on the task.
 */
export function PluginScheduleEditor({ pluginId, session, calendar, onPendingChange, onError }: {
  pluginId: string;
  session: PluginSession;
  calendar?: CalendarScheduleEntry;
  onPendingChange: (pending: boolean) => void;
  onError: (error: string | null) => void;
}) {
  const t = useTranslation();
  const [popoverOpen, setOpen] = useState(false);
  const open = calendar?.active ?? popoverOpen;
  const [pending, setPending] = useState(false);
  const { buttonRef, popoverRef, place } = usePopover(popoverOpen, () => setOpen(false));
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
      else setOpen(false);
    } catch (error) {
      onError(pluginFailureDetail(error, t.plugins) ?? String(error));
    } finally {
      setPending(false);
      onPendingChange(false);
      calendar?.setPending(false);
    }
  };
  if (!prefixes.due && !prefixes.time && !prefixes.repeat) return null;
  const target = calendar ? calendar.target : document.body;
  return (
    <span className="plugin-schedule-edit">
      <button
        ref={buttonRef}
        className="plugin-schedule-edit__button"
        type="button"
        data-tip={t.plugins.scheduleHint}
        aria-label={t.plugins.scheduleEdit(session.title)}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        disabled={pending || calendar?.disabled}
        onClick={(event) => {
          if (!calendar) setOpen((current) => !current);
          else if (open) calendar.close();
          else calendar.open(event.currentTarget);
        }}
      >
        <CalendarClock size={13} strokeWidth={2.2} aria-hidden="true" />
      </button>
      {open && target && createPortal(
        <div
          ref={calendar ? undefined : popoverRef}
          id={id}
          className={calendar ? "plugin-schedule-edit__inline" : "plugin-schedule-edit__popover"}
          role="group"
          tabIndex={calendar ? -1 : undefined}
          aria-label={t.plugins.scheduleEdit(session.title)}
          style={calendar ? undefined : { top: place?.top ?? 0, left: place?.left ?? 0, visibility: place ? undefined : "hidden" }}
        >
          <ScheduleFields pluginId={pluginId} session={session} prefixes={prefixes} pending={pending} run={run} calendar={calendar} />
        </div>,
        target,
      )}
    </span>
  );
}

function ScheduleFields({ pluginId, session, prefixes, pending, run, calendar }: {
  pluginId: string;
  session: PluginSession;
  prefixes: ReturnType<typeof declaredPrefixes>;
  pending: boolean;
  run: (actions: string[], next?: string | null) => Promise<void>;
  calendar?: CalendarScheduleEntry;
}) {
  const t = useTranslation();
  const [current] = useState(() => parseRule(session.repeatRule));
  const [pickedDate, setDate] = useState(session.due ?? null);
  const date = calendar?.date ?? pickedDate;
  const { time: originalTime, loading } = usePluginScheduleTime(pluginId, session, Boolean(calendar && (prefixes.due || prefixes.time)));
  // null means untouched; an empty string is an explicit choice to enter a time.
  const [chosenTime, setTime] = useState<string | null>(null);
  const [lastClock, setLastClock] = useState<string | null>(null);
  const time = chosenTime ?? (calendar ? originalTime : "allday");
  const allDay = time === "allday";
  const [repeat, setRepeat] = useState(current.fields);
  const [repeatTouched, setRepeatTouched] = useState(false);
  const [showRepeat, setShowRepeat] = useState(!calendar || Boolean(session.repeatRule));
  const [anchor, setAnchor] = useState(session.repeatFrom === "1" ? "1" : "0");
  const changesDate = date !== (session.due ?? null);
  const needsTime = Boolean(calendar && prefixes.time && changesDate && !time);
  const unsafeLegacyMove = Boolean(calendar && prefixes.due && !prefixes.time && changesDate && !allDay);
  const actions = needsTime || unsafeLegacyMove ? [] : collectActions(prefixes, {
    date, allDay, time: time ?? "", repeatTouched, anchor,
    // A date-only action is an all-day write. Carry the known time on a move instead.
    timeTouched: chosenTime !== null || Boolean(calendar && changesDate && time && !allDay),
    rule: buildRule(repeat), due: session.due ?? null,
  });
  // Without a combined action, saving the date first could unmount the task before a
  // subsequent repeat failure can be shown in this calendar. The list keeps its old behavior.
  const splitRequired = Boolean(calendar && actions.length > 1);
  const dateLabel = calendar && date && new Intl.DateTimeFormat(t.localeTag, { dateStyle: "medium" }).format(new Date(`${date}T00:00:00`));

  return <>
    {/* The fields scroll when the week view makes the panel taller than the island; the
        actions below stay in place so Save is always reachable. */}
    <div className="plugin-schedule-edit__body">
      {calendar && <strong className="plugin-schedule-edit__title">{session.title}</strong>}
      {(prefixes.due || prefixes.time) && (calendar ? (
        <div className="plugin-schedule-edit__row plugin-schedule-edit__date">
          <output>{dateLabel}</output>
          <button type="button" className="plugin-schedule-edit__clear plugin-schedule-edit__pick"
            disabled={pending} aria-pressed={calendar.picking} onClick={calendar.startPicking}>
            {t.plugins.scheduleChangeDate}
          </button>
        </div>
      ) : <TodoMonthGrid value={date} today={getLocalDateString()} allowPast onPick={setDate} />)}
      {prefixes.time && (
        <>
          {calendar ? (
            <label className="plugin-schedule-edit__row">
              <span>{t.plugins.timeAt}</span>
              <select value={time === null ? "unknown" : allDay ? "allday" : "timed"} disabled={pending}
                onChange={(event) => setTime(event.target.value === "allday" ? "allday" : lastClock ?? (originalTime === "allday" ? "" : originalTime ?? ""))}>
                <option value="unknown" disabled>{loading ? t.plugins.detailLoading : t.plugins.scheduleTimeUnknown}</option>
                <option value="allday">{t.plugins.timeAllDay}</option>
                <option value="timed">{t.plugins.scheduleSpecificTime}</option>
              </select>
            </label>
          ) : (
            <label className="plugin-schedule-edit__row plugin-schedule-edit__row--check">
              <input type="checkbox" checked={allDay} disabled={pending}
                onChange={(event) => setTime(event.target.checked ? "allday" : lastClock ?? "")} />
              <span>{t.plugins.timeAllDay}</span>
            </label>
          )}
          {!allDay && time !== null && (
            <label className="plugin-schedule-edit__row">
              <span>{t.plugins.timeAt}</span>
              <input type="time" value={time} disabled={pending} onChange={(event) => { setTime(event.target.value); setLastClock(event.target.value); }} />
            </label>
          )}
          {needsTime && time === null && !loading && <p className="plugin-schedule-edit__note" role="status">{t.plugins.scheduleTimeRequired}</p>}
        </>
      )}
      {unsafeLegacyMove && !loading && <p className="plugin-schedule-edit__note" role="status">{t.plugins.scheduleCannotKeepTime}</p>}
      {splitRequired && <p className="plugin-schedule-edit__note" role="status">{t.plugins.scheduleSplitUpdates}</p>}
      {prefixes.repeat && !showRepeat && (
        <div className="plugin-schedule-edit__row plugin-schedule-edit__date">
          <span>{t.plugins.scheduleNoRepeat}</span>
          <button type="button" className="plugin-schedule-edit__clear plugin-schedule-edit__repeat-enable"
            disabled={pending} onClick={() => { setShowRepeat(true); setRepeatTouched(true); }}>{t.plugins.scheduleSetRepeat}</button>
        </div>
      )}
      {prefixes.repeat && showRepeat && (
        <PluginRepeatFields repeat={repeat} anchor={anchor} custom={current.custom} pending={pending}
          setRepeat={(fields) => { setRepeat(fields); setRepeatTouched(true); }}
          setAnchor={(next) => { setAnchor(next); setRepeatTouched(true); }} />
      )}
    </div>
    <div className="plugin-schedule-edit__actions">
      {calendar && <button type="button" className="plugin-schedule-edit__clear plugin-schedule-edit__cancel"
        disabled={pending} onClick={calendar.close}>{t.plugins.scheduleCancel}</button>}
      {prefixes.due && session.due && (
        <button type="button" className="plugin-schedule-edit__clear" disabled={pending}
          onClick={() => { if (prefixes.due) void run([`${prefixes.due}clear`]); }}>
          {t.notebook.clearDate}
        </button>
      )}
      {prefixes.repeat && session.repeatRule && (
        <button type="button" className="plugin-schedule-edit__clear" disabled={pending}
          onClick={() => { if (prefixes.repeat) void run([`${prefixes.repeat}clear`]); }}>
          {t.plugins.repeatClear}
        </button>
      )}
      <button type="button" className="plugin-schedule-edit__save" disabled={pending || splitRequired || actions.length === 0}
        onClick={() => void run(actions, changesDate ? date : null)}>
        {t.plugins.scheduleSave}
      </button>
    </div>
  </>;
}
