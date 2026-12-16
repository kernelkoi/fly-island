import { memo, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLocale, useTranslation } from "../../i18n";
import { getLocalDateString } from "../../utils/date";
import { dayDots, dayHeading, getMonthGrid, monthOf, shiftMonth, type CalendarTodo } from "../todos/calendar";
import { calendarMarkOn } from "../todos/calendar-marks";
import { TodoDayDetail } from "../todos/TodoDayDetail";
import { useNativePlugins } from "../plugins/native";
import { PluginQuickAdd, type PluginQuickAddTarget } from "./PluginQuickAdd";
import { PluginCalendarRow } from "./PluginCalendarRow";
import { runPluginAction, type PluginSession } from "./api";
import { pluginFailureDetail } from "./errors";
import { usePluginCalendarSchedule } from "./usePluginCalendarSchedule";
import "../todos/TodoNotebook.css";
import "../todos/TodoCalendar.css";
import "../todos/calendar-marks/calendar-marks.css";

type CalendarItem = CalendarTodo & { session: PluginSession };

/** The month beside the chosen day's tasks, using the todo page's own calendar parts. */
export const PluginCalendar = memo(function PluginCalendar({ pluginId, sessions, composer, composerPriority, composerUndated, addTarget, available, allowQuickAddPriority, allowSchedule, onOpenDetail }: {
  pluginId: string;
  sessions: PluginSession[];
  /** Whether the plugin accepts `create.<day>.<title>` actions for new tasks. */
  composer: boolean;
  composerPriority: boolean;
  composerUndated: boolean;
  addTarget: PluginQuickAddTarget;
  /** False while the worker is restarting: the box stays, but sends nothing until it is back. */
  available: boolean;
  /** Opens a day's task in the plugin's own detail popup; rows without one stay plain text. */
  onOpenDetail?: (session: PluginSession, opener: HTMLButtonElement) => void;
  allowQuickAddPriority: boolean;
  allowSchedule: boolean;
}) {
  const t = useTranslation();
  const { locale } = useLocale();
  const today = getLocalDateString();
  const marksEnabled = useNativePlugins().calendarMarks && locale === "zh-CN";
  const [month, setMonth] = useState(() => monthOf(today));
  const [selected, setSelected] = useState(today);
  const schedule = usePluginCalendarSchedule(month, setMonth);
  const calendarLocked = Boolean(schedule.draft && (!schedule.draft.picking || schedule.draft.pending));
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const grid = useMemo(() => getMonthGrid(month), [month]);
  const formats = useMemo(() => ({
    month: new Intl.DateTimeFormat(t.localeTag, { year: "numeric", month: "short" }),
    weekday: new Intl.DateTimeFormat(t.localeTag, { weekday: "narrow" }),
  }), [t.localeTag]);
  const toDate = (date: string) => new Date(`${date}T00:00:00`);

  const dayItems = useMemo(() => {
    const days = new Map<string, CalendarItem[]>();
    for (const session of sessions) {
      if (!session.due) continue;
      const date = session.due.slice(0, 10);
      const items = days.get(date) ?? [];
      items.push({ id: session.id, title: session.title, completed: session.status === "completed", scheduled: false, session });
      days.set(date, items);
    }
    return days;
  }, [sessions]);

  const selectedItems = dayItems.get(selected) ?? [];
  const { abandon, draft } = schedule;
  const editDisappeared = Boolean(draft && !draft.pending && (!allowSchedule || !selectedItems.some((item) => item.id === draft.id && !item.completed)));
  useEffect(() => { if (editDisappeared) abandon(); }, [abandon, editDisappeared]);
  const selectedMark = marksEnabled ? calendarMarkOn(selected, t.notebook.calendarMarks) : null;
  const openSelected = selectedItems.filter((item) => !item.completed).length;
  // Today's finished rows show up struck through, but the numbers stay about work left: how many
  // are late, due today, and hidden from the calendar because they have no date at all. The
  // plugin's bucket knows a timed task's clock; the day is the fallback for an old snapshot.
  const counts = useMemo(() => {
    const counts = { overdue: 0, today: 0, undated: 0 };
    for (const session of sessions) {
      if (session.status === "completed") continue;
      const due = session.due?.slice(0, 10);
      if (!due) counts.undated += 1;
      else if (session.bucket === "overdue" || (session.bucket == null && due < today)) counts.overdue += 1;
      else if (due === today) counts.today += 1;
    }
    return counts;
  }, [sessions, today]);
  const select = (date: string) => {
    if (schedule.draft) {
      if (!calendarLocked) {
        schedule.pick(date);
        setMonth(monthOf(date));
      }
      return;
    }
    schedule.clearDestination();
    setMonth(monthOf(date));
    if (date !== selected) setSelected(date);
  };

  return (
    <div className="todo-date-overview todo-calendar plugin-calendar">
      <nav className="todo-date-overview__sidebar" aria-label={t.notebook.pickDate}>
        <div className="todo-calendar__nav">
          <button type="button" aria-label={t.notebook.previousMonth} data-tip={t.notebook.previousMonth} disabled={calendarLocked} onClick={() => setMonth(shiftMonth(month, -1))}>
            <ChevronLeft size={15} strokeWidth={2.2} aria-hidden="true" />
          </button>
          <span className="todo-calendar__title" aria-live="polite">{formats.month.format(toDate(`${month}-01`))}</span>
          <button type="button" aria-label={t.notebook.nextMonth} data-tip={t.notebook.nextMonth} disabled={calendarLocked} onClick={() => setMonth(shiftMonth(month, 1))}>
            <ChevronRight size={15} strokeWidth={2.2} aria-hidden="true" />
          </button>
          <button
            className="todo-calendar__today"
            type="button"
            aria-label={t.notebook.calendarGoToToday}
            disabled={calendarLocked || (!schedule.draft && month === monthOf(today) && selected === today)}
            onClick={() => select(today)}
          >
            {t.notebook.dateToday}
          </button>
        </div>
        <div className={marksEnabled ? "todo-calendar__grid todo-calendar__grid--marks" : "todo-calendar__grid"}>
          {grid.slice(0, 7).map((date) => (
            <span key={`w${date}`} className="todo-calendar__weekday" aria-hidden="true">{formats.weekday.format(toDate(date))}</span>
          ))}
          {grid.map((date) => {
            const items = dayItems.get(date) ?? [];
            const openItems = items.filter((item) => !item.completed);
            const mark = marksEnabled ? calendarMarkOn(date, t.notebook.calendarMarks) : null;
            const outside = monthOf(date) !== month;
            const dayLabel = t.notebook.dayTodos(dayHeading(date, today, t.notebook), openItems.length);
            const className = [
              "todo-calendar__day",
              outside ? "todo-calendar__day--outside" : "",
              date === today ? "todo-calendar__day--today" : "",
              mark?.rest ? "todo-calendar__day--rest" : "",
            ].filter(Boolean).join(" ");
            return (
              <button
                key={date}
                className={className}
                type="button"
                aria-pressed={date === selected}
                aria-current={date === today ? "date" : undefined}
                aria-label={mark?.spoken ? `${dayLabel}${t.notebook.calendarMarks.separator}${mark.spoken}` : dayLabel}
                title={mark?.spoken || dayLabel}
                data-date={date}
                data-schedule-target={draft?.date === date && date !== selected ? true : undefined}
                disabled={calendarLocked}
                onClick={(event) => {
                  select(date);
                  if (draft?.picking && event.detail === 0) {
                    schedule.target?.querySelector<HTMLButtonElement>(".plugin-schedule-edit__pick")?.focus({ preventScroll: true });
                  }
                }}
              >
                <span className="todo-calendar__number">{Number(date.slice(8))}</span>
                {!outside && mark?.caption ? (
                  <span className="todo-calendar__caption-text" data-tone={mark.tone} aria-hidden="true">{mark.caption}</span>
                ) : null}
                <span className="todo-calendar__dots" aria-hidden="true">
                  {dayDots(items).map((dot, index) => <span key={index} className={`todo-calendar__dot todo-calendar__dot--${dot}`} />)}
                </span>
              </button>
            );
          })}
        </div>
        {/* The legend belongs under the month grid, not in the day panel. */}
        <div className="plugin-calendar__legend" aria-live={schedule.draft?.picking ? "polite" : undefined}>
          {schedule.draft?.picking ? t.plugins.schedulePickHint : <>
            <span className="plugin-calendar__legend-item">
              <i className="plugin-calendar__legend-dot plugin-calendar__legend-dot--overdue" aria-hidden="true" />
              {t.plugins.legendOverdue} <b>{counts.overdue}</b>
            </span>
            <span className="plugin-calendar__legend-item">
              <i className="plugin-calendar__legend-dot plugin-calendar__legend-dot--today" aria-hidden="true" />
              {t.plugins.legendToday} <b>{counts.today}</b>
            </span>
            <span className="plugin-calendar__legend-item">
              <i className="plugin-calendar__legend-dot plugin-calendar__legend-dot--undated" aria-hidden="true" />
              {t.plugins.legendUndated(counts.undated)}
            </span>
          </>}
        </div>
      </nav>
      <TodoDayDetail
        date={selected}
        today={today}
        calendarNote={selectedMark?.detail}
        summary={openSelected > 0 ? t.plugins.taskCount(openSelected) : undefined}
        footer={<>
          <div ref={schedule.setTarget} className="plugin-calendar__schedule-host" />
          {schedule.destination && (
            <button ref={schedule.jump} type="button" className="plugin-calendar__view-date todo-day-row__button"
              aria-label={`${t.plugins.scheduleViewDate}: ${dayHeading(schedule.destination, today, t.notebook)}`}
              onClick={() => { if (schedule.destination) select(schedule.destination); }}>
              {t.plugins.scheduleViewDate}
            </button>
          )}
          {composer && <div hidden={Boolean(draft)}>
            <PluginQuickAdd
              pluginId={pluginId}
              date={selected}
              target={addTarget}
              // The day is always fixed here, so the undated handshake only affects the metadata form.
              explicitMetadata={composerPriority}
              undated={composerUndated}
              allowDate={false}
              allowPriority={allowQuickAddPriority}
              placeholder={t.plugins.addTaskFor(dayHeading(selected, today, t.notebook))}
              className="plugin-quick-add--calendar"
              disabled={!available}
            />
          </div>}
        </>}
      >
        {selectedItems.map((item) => {
          const action = item.session.action;
          return (
            <PluginCalendarRow
              key={item.id}
              pluginId={pluginId}
              session={item.session}
              completed={item.completed}
              checkPending={action !== null && pendingAction === action}
              onCheck={() => {
                if (!action || pendingAction === action) return;
                setPendingAction(action);
                setError(null);
                // Like the todo rows: success republishes and the row changes side; failure stays
                // where it is and says why.
                void runPluginAction(pluginId, action)
                  .catch((actionError) => setError(pluginFailureDetail(actionError, t.plugins) ?? String(actionError)))
                  .finally(() => setPendingAction(null));
              }}
              onOpenDetail={onOpenDetail}
              allowSchedule={allowSchedule}
              schedule={schedule.entry(item.id, selected)}
            />
          );
        })}
        {error && <p className="plugin-calendar__error" role="alert">{error}</p>}
      </TodoDayDetail>
    </div>
  );
});
