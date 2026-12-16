import { useState } from "react";
import { useTranslation } from "../../i18n";
import { getLocalDateString } from "../../utils/date";
import { TodoMonthGrid } from "../todos/TodoMonthGrid";
import type { PluginSession } from "./api";
import { usePluginScheduleTime } from "./usePluginScheduleTime";
import type { CalendarScheduleEntry } from "./usePluginCalendarSchedule";
import { parseRule, repeatSummary } from "./pluginRepeatRule";
import { nextMonday, planSchedule, shiftDate, type SchedulePrefixes } from "./pluginScheduleActions";
import { PluginRepeatFields } from "./PluginRepeatFields";

/**
 * The one schedule form behind both the row's ⋯ popover and the calendar's inline editor:
 * due date + time, then repeat. Every edit stays a draft until Save; clearing the date or
 * picking "does not repeat" is part of the draft too, so one Save writes the whole change.
 */
export function PluginScheduleFields({ pluginId, session, prefixes, pending, calendar, onSave, onCancel }: {
  pluginId: string;
  session: PluginSession;
  prefixes: SchedulePrefixes;
  pending: boolean;
  calendar?: CalendarScheduleEntry;
  onSave: (actions: string[], next: string | null) => void;
  onCancel: () => void;
}) {
  const t = useTranslation();
  const originalDue = session.due ?? null;
  const originalRule = session.repeatRule ?? null;
  const originalAnchor = session.repeatFrom === "1" ? "1" : "0";
  const [pickedDate, setPickedDate] = useState<string | null>(originalDue);
  const date = calendar ? calendar.date : pickedDate;
  const setDate = calendar ? calendar.setDate : setPickedDate;
  const { time: originalTime, loading } = usePluginScheduleTime(pluginId, session, Boolean(prefixes.due || prefixes.time));
  // null means untouched; an empty string is an explicit choice to enter a time.
  const [chosenTime, setChosenTime] = useState<string | null>(null);
  const [lastClock, setLastClock] = useState<string | null>(null);
  const time = chosenTime ?? originalTime;
  const allDay = time === "allday";
  const [current] = useState(() => parseRule(originalRule, originalDue));
  const [repeat, setRepeat] = useState(current.fields);
  const [anchor, setAnchor] = useState(originalAnchor);
  const plan = planSchedule(prefixes, {
    date, time, originalTime, timeChosen: chosenTime !== null,
    repeat, anchor, originalRule, originalAnchor, originalDue,
  });
  // Without a combined action, saving the date first could unmount the task before a
  // subsequent repeat failure can be shown in this calendar. The list keeps its own order.
  const splitRequired = Boolean(calendar && plan.actions.length > 1);
  const canSave = !pending && !plan.blocked && !splitRequired && plan.actions.length > 0;
  const today = getLocalDateString();
  const dateLabel = date && new Intl.DateTimeFormat(t.localeTag, { dateStyle: "medium" }).format(new Date(`${date}T00:00:00`));
  const timeText = !date || !prefixes.time ? "" : time === "allday" ? t.plugins.timeAllDay : time ?? "";
  const repeatText = repeat.choice === "custom"
    ? t.plugins.repeatCustomKind
    : repeatSummary(repeat, t.plugins) ?? t.plugins.scheduleNoRepeat;
  const repeatWithAnchor = repeat.choice === "none" || repeat.choice === "custom"
    ? repeatText
    : repeatText + t.plugins.repeatAnchorSummary(anchor === "0" ? t.plugins.repeatAnchorDue : t.plugins.repeatAnchorDone);
  const summary = t.plugins.scheduleSummary(
    timeText ? `${dateLabel ?? t.plugins.scheduleNoDate} ${timeText}` : dateLabel ?? t.plugins.scheduleNoDate,
    repeatWithAnchor,
  );
  const chooseClock = (value: string) => {
    setChosenTime(value);
    if (value) setLastClock(value);
  };
  const quickDates: { key: string; label: string; date: string }[] = [
    { key: "today", label: t.plugins.scheduleQuickToday, date: today },
    { key: "tomorrow", label: t.plugins.scheduleQuickTomorrow, date: shiftDate(today, 1) },
    { key: "next-week", label: t.plugins.scheduleQuickNextWeek, date: nextMonday(today) },
  ];
  return <>
    {/* The fields scroll when the week view makes the panel taller than the island; the
        actions below stay in place so Save is always reachable. */}
    <div className="plugin-schedule-edit__body">
      {calendar && <strong className="plugin-schedule-edit__title">{session.title}</strong>}
      <p className="plugin-schedule-edit__summary" aria-live="polite">{summary}</p>
      {(prefixes.due || prefixes.time) && (
        <section className="plugin-schedule-edit__section" aria-label={t.plugins.scheduleSectionDue}>
          <h4 className="plugin-schedule-edit__heading">{t.plugins.scheduleSectionDue}</h4>
          {calendar ? (
            <div className="plugin-schedule-edit__row plugin-schedule-edit__date">
              <output>{dateLabel ?? t.plugins.scheduleNoDate}</output>
              <button type="button" className="plugin-schedule-edit__clear plugin-schedule-edit__pick"
                disabled={pending} aria-pressed={calendar.picking} onClick={calendar.startPicking}>
                {t.plugins.scheduleChangeDate}
              </button>
            </div>
          ) : <TodoMonthGrid value={date} today={today} allowPast onPick={setDate} />}
          <div className="plugin-schedule-edit__row plugin-schedule-edit__quick-row">
            {quickDates.map((quick) => (
              <button key={quick.key} type="button" data-quick={quick.key}
                className="plugin-schedule-edit__quick" aria-pressed={date === quick.date}
                disabled={pending} onClick={() => setDate(quick.date)}>
                {quick.label}
              </button>
            ))}
            {prefixes.due && date !== null && (
              <button type="button" className="plugin-schedule-edit__link" disabled={pending}
                onClick={() => setDate(null)}>
                {t.notebook.clearDate}
              </button>
            )}
          </div>
          {prefixes.time && date !== null && (loading ? (
            <p className="plugin-schedule-edit__note" role="status">{t.plugins.scheduleTimeLoading}</p>
          ) : time === null ? (
            <label className="plugin-schedule-edit__row">
              <span>{t.plugins.timeAt}</span>
              <select value="unknown" disabled={pending}
                onChange={(event) => chooseClock(event.target.value === "allday" ? "allday" : lastClock ?? "")}>
                <option value="unknown" disabled>{t.plugins.scheduleTimeUnknown}</option>
                <option value="allday">{t.plugins.timeAllDay}</option>
                <option value="timed">{t.plugins.scheduleSpecificTime}</option>
              </select>
            </label>
          ) : (
            <>
              <label className="plugin-schedule-edit__row plugin-schedule-edit__row--check">
                <input type="checkbox" checked={allDay} disabled={pending}
                  onChange={(event) => chooseClock(event.target.checked ? "allday" : lastClock ?? (originalTime && originalTime !== "allday" ? originalTime : ""))} />
                <span>{t.plugins.timeAllDay}</span>
              </label>
              {!allDay && (
                <label className="plugin-schedule-edit__row">
                  <span>{t.plugins.timeAt}</span>
                  <input type="time" value={time} disabled={pending} onChange={(event) => chooseClock(event.target.value)} />
                </label>
              )}
            </>
          ))}
          {plan.needsTime && !loading && (
            <p className="plugin-schedule-edit__note" role="status">{t.plugins.scheduleTimeRequired}</p>
          )}
          {plan.cannotKeepTime && !loading && (
            <p className="plugin-schedule-edit__note" role="status">{t.plugins.scheduleCannotKeepTime}</p>
          )}
        </section>
      )}
      {prefixes.repeat && (
        <section className="plugin-schedule-edit__section" aria-label={t.plugins.scheduleSectionRepeat}>
          <h4 className="plugin-schedule-edit__heading">{t.plugins.scheduleSectionRepeat}</h4>
          <PluginRepeatFields repeat={repeat} setRepeat={setRepeat} anchor={anchor} setAnchor={setAnchor}
            custom={current.custom} pending={pending} date={date} />
        </section>
      )}
      {splitRequired && <p className="plugin-schedule-edit__note" role="status">{t.plugins.scheduleSplitUpdates}</p>}
    </div>
    <div className="plugin-schedule-edit__actions">
      <button type="button" className="plugin-schedule-edit__clear plugin-schedule-edit__cancel"
        disabled={pending} onClick={onCancel}>{t.plugins.scheduleCancel}</button>
      <button type="button" className="plugin-schedule-edit__save"
        disabled={!canSave}
        title={!pending && plan.actions.length === 0 && !plan.blocked && !splitRequired ? t.plugins.scheduleUnchanged : undefined}
        onClick={() => onSave(plan.actions, date !== originalDue ? date : null)}>
        {t.plugins.scheduleSave}
      </button>
    </div>
  </>;
}
