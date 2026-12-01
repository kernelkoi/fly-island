import { useId, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarClock } from "lucide-react";
import { useTranslation } from "../../i18n";
import { getLocalDateString } from "../../utils/date";
import { TodoMonthGrid } from "../todos/index.ts";
import { runPluginAction, type PluginSession } from "./api";
import { pluginFailureDetail } from "./errors";
import { usePopover } from "./usePluginPopover";
import { buildRule, parseRule, type RepeatFields, type Weekday } from "./pluginRepeatRule";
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
 * The row's schedule editor: one button opening one popover with the month, the time of day
 * and the repeat rule, writing through the namespaces the row declared (day, day+time, rule).
 * The button's tooltip says what it is for, since the icon alone covers three fields.
 */
export function PluginScheduleEditor({ pluginId, session, onPendingChange, onError }: {
  pluginId: string;
  session: PluginSession;
  onPendingChange: (pending: boolean) => void;
  onError: (error: string | null) => void;
}) {
  const t = useTranslation();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [date, setDate] = useState<string | null>(session.due ?? null);
  const [allDay, setAllDay] = useState(true);
  const [time, setTime] = useState("");
  // The time controls only mean something once touched: a bare date change is a day-only write,
  // which lands as all-day (R24) — the task's time of day is not published by the snapshot and
  // so is not re-sent. A time picked goes out with the day as one time-namespace write.
  const [timeTouched, setTimeTouched] = useState(false);
  const [repeat, setRepeat] = useState<RepeatFields>({ kind: "daily", interval: 1, day: 1, days: ["MO"] });
  const [repeatTouched, setRepeatTouched] = useState(false);
  const [anchor, setAnchor] = useState<"0" | "1">("0");
  const { buttonRef, popoverRef, place } = usePopover(open, () => setOpen(false));
  const id = useId();
  const prefixes = declaredPrefixes(session);
  const current = parseRule(session.repeatRule);

  // Seeded from the row each time the popover opens, so an edit abandoned mid-way is not
  // remembered for the next task the user opens this editor on.
  const openEditor = () => {
    setDate(session.due ?? null);
    setAllDay(true);
    setTime("");
    setTimeTouched(false);
    setRepeat(current.fields);
    setRepeatTouched(false);
    setAnchor(session.repeatFrom === "1" ? "1" : "0");
    setOpen(true);
  };

  const run = async (actions: string[]) => {
    if (pending || !actions.length) return;
    setPending(true);
    onPendingChange(true);
    onError(null);
    try {
      // The day goes first, then the rule: a failure leaves the rest unsent and the row says why.
      for (const action of actions) await runPluginAction(pluginId, action);
      setOpen(false);
    } catch (error) {
      onError(pluginFailureDetail(error, t.plugins) ?? String(error));
    } finally {
      setPending(false);
      onPendingChange(false);
    }
  };
  const actions = collectActions(prefixes, {
    date, allDay, time, timeTouched, repeatTouched, anchor,
    rule: buildRule(repeat), due: session.due ?? null,
  });

  if (!prefixes.due && !prefixes.time && !prefixes.repeat) return null;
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
        disabled={pending}
        onClick={() => (open ? setOpen(false) : openEditor())}
      >
        <CalendarClock size={13} strokeWidth={2.2} aria-hidden="true" />
      </button>
      {open && createPortal(
        <div
          ref={popoverRef}
          id={id}
          className="plugin-schedule-edit__popover"
          role="group"
          aria-label={t.plugins.scheduleEdit(session.title)}
          style={{ top: place?.top ?? 0, left: place?.left ?? 0, visibility: place ? undefined : "hidden" }}
        >
          {/* The fields scroll when the week view makes the panel taller than the island; the
              actions below stay in place so Save is always reachable. */}
          <div className="plugin-schedule-edit__body">
          {(prefixes.due || prefixes.time) && (
            <TodoMonthGrid value={date} today={getLocalDateString()} allowPast onPick={setDate} />
          )}
          {prefixes.time && (
            <>
              <label className="plugin-schedule-edit__row plugin-schedule-edit__row--check">
                <input type="checkbox" checked={allDay} disabled={pending}
                  onChange={(event) => { setAllDay(event.target.checked); setTimeTouched(true); }} />
                <span>{t.plugins.timeAllDay}</span>
              </label>
              {!allDay && (
                <label className="plugin-schedule-edit__row">
                  <span>{t.plugins.timeAt}</span>
                  <input type="time" value={time} disabled={pending}
                    onChange={(event) => { setTime(event.target.value); setTimeTouched(true); }} />
                </label>
              )}
            </>
          )}
          {prefixes.repeat && (
            <>
              <div className="plugin-schedule-edit__kinds" role="radiogroup" aria-label={t.plugins.repeatKind}>
                {(["daily", "weekly", "monthly"] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    role="radio"
                    aria-checked={repeat.kind === option}
                    className="plugin-schedule-edit__kind"
                    disabled={pending}
                    onClick={() => { setRepeat({ ...repeat, kind: option }); setRepeatTouched(true); }}
                  >
                    {t.plugins.repeatKinds[option]}
                  </button>
                ))}
              </div>
              {repeat.kind === "daily" && (
                <label className="plugin-schedule-edit__row">
                  <span>{t.plugins.repeatEvery}</span>
                  <input type="number" min={1} max={365} value={repeat.interval} disabled={pending}
                    onChange={(event) => {
                      setRepeat({ ...repeat, interval: Math.max(1, Math.floor(Number(event.target.value)) || 1) });
                      setRepeatTouched(true);
                    }} />
                  <span>{t.plugins.repeatDays}</span>
                </label>
              )}
              {repeat.kind === "weekly" && (
                <>
                  <label className="plugin-schedule-edit__row">
                    <span>{t.plugins.repeatEvery}</span>
                    <input type="number" min={1} max={52} value={repeat.interval} disabled={pending}
                      onChange={(event) => {
                        setRepeat({ ...repeat, interval: Math.max(1, Math.floor(Number(event.target.value)) || 1) });
                        setRepeatTouched(true);
                      }} />
                    <span>{t.plugins.repeatWeeks}</span>
                  </label>
                  <div className="plugin-schedule-edit__days" role="group" aria-label={t.plugins.repeatWeekdayGroup}>
                    {(["MO", "TU", "WE", "TH", "FR", "SA", "SU"] as Weekday[]).map((weekday) => (
                      <button
                        key={weekday}
                        type="button"
                        className="plugin-schedule-edit__day"
                        aria-pressed={repeat.days.includes(weekday)}
                        disabled={pending}
                        onClick={() => {
                          setRepeat({
                            ...repeat,
                            days: repeat.days.includes(weekday)
                              ? repeat.days.filter((picked) => picked !== weekday)
                              : [...repeat.days, weekday],
                          });
                          setRepeatTouched(true);
                        }}
                      >
                        {t.plugins.repeatWeekdays[weekday]}
                      </button>
                    ))}
                  </div>
                </>
              )}
              {repeat.kind === "monthly" && (
                <label className="plugin-schedule-edit__row">
                  <span>{t.plugins.repeatMonthDay}</span>
                  <input type="number" min={1} max={31} value={repeat.day} disabled={pending}
                    onChange={(event) => {
                      setRepeat({ ...repeat, day: Math.max(1, Math.min(31, Math.floor(Number(event.target.value)) || 1)) });
                      setRepeatTouched(true);
                    }} />
                </label>
              )}
              <div className="plugin-schedule-edit__kinds" role="radiogroup" aria-label={t.plugins.repeatAnchor}>
                {(["0", "1"] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    role="radio"
                    aria-checked={anchor === option}
                    className="plugin-schedule-edit__kind"
                    disabled={pending}
                    onClick={() => { setAnchor(option); setRepeatTouched(true); }}
                  >
                    {option === "0" ? t.plugins.repeatAnchorDue : t.plugins.repeatAnchorDone}
                  </button>
                ))}
              </div>
              {/* A rule the presets cannot spell (ERULE, YEARLY, …) shows its raw text so the user
                  can see the editor is not describing the current rule before saving over it. */}
              {current.custom !== null && (
                <p className="plugin-schedule-edit__custom" title={current.custom ?? undefined}>{t.plugins.repeatCustom}</p>
              )}
            </>
          )}
          </div>
          <div className="plugin-schedule-edit__actions">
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
            <button type="button" className="plugin-schedule-edit__save" disabled={pending || actions.length === 0}
              onClick={() => void run(actions)}>
              {t.plugins.scheduleSave}
            </button>
          </div>
        </div>,
        document.body,
      )}
    </span>
  );
}
