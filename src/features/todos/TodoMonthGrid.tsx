import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslation } from "../../i18n";
import { monthOf, shiftMonth } from "./calendar";
import { movePickerFocus, pickerMonthGrid, pickerWeekStart, shiftPickerMonth } from "./datePickerCalendar";
import "./TodoMonthGrid.css";

/**
 * The month of the todo date picker — navigation, the day grid and its keyboard focus — without
 * the popover chrome around it. Picking a day only reports it: the host decides what a pick
 * means, so the plugin task editor's combined popover can keep its other fields open.
 */
export function TodoMonthGrid({ value, today, allowPast = false, onPick }: {
  /** The selected day (YYYY-MM-DD), or null for nothing picked yet. */
  value: string | null;
  today: string;
  allowPast?: boolean;
  onPick: (date: string) => void;
}) {
  const t = useTranslation();
  const initial = allowPast && value ? value : value && value >= today ? value : today;
  const [month, setMonth] = useState(monthOf(initial));
  const [focused, setFocused] = useState(initial);
  const rootRef = useRef<HTMLDivElement>(null);
  const focusRequested = useRef(true);
  const weekStart = pickerWeekStart(t.localeTag);
  const dates = useMemo(() => pickerMonthGrid(month, weekStart), [month, weekStart]);
  const formats = useMemo(() => ({
    month: new Intl.DateTimeFormat(t.localeTag, { month: "short", year: "numeric" }),
    weekday: new Intl.DateTimeFormat(t.localeTag, { weekday: "narrow" }),
    day: new Intl.DateTimeFormat(t.localeTag, { dateStyle: "full" }),
  }), [t.localeTag]);
  const toDate = (date: string) => new Date(`${date}T00:00:00`);

  useLayoutEffect(() => {
    if (!focusRequested.current) return;
    rootRef.current?.querySelector<HTMLButtonElement>(`[data-date="${focused}"]`)?.focus({ preventScroll: true });
    focusRequested.current = false;
  }, [focused, month]);

  const moveMonth = (delta: number) => {
    setMonth(shiftMonth(month, delta));
    setFocused(shiftPickerMonth(focused, delta));
  };

  return (
    <div ref={rootRef} className="todo-month-grid">
      <div className="todo-date-popover__nav">
        <button type="button" aria-label={t.notebook.previousMonth} onClick={() => moveMonth(-1)}>
          <ChevronLeft size={15} strokeWidth={2.2} aria-hidden="true" />
        </button>
        <span aria-live="polite">{formats.month.format(toDate(`${month}-01`))}</span>
        <button type="button" aria-label={t.notebook.nextMonth} onClick={() => moveMonth(1)}>
          <ChevronRight size={15} strokeWidth={2.2} aria-hidden="true" />
        </button>
      </div>
      <div className="todo-date-popover__grid" role="grid" aria-label={formats.month.format(toDate(`${month}-01`))}
        onKeyDown={(event) => {
          const date = (event.target as HTMLElement).closest<HTMLElement>("[data-date]")?.dataset.date;
          if (!date) return;
          const next = movePickerFocus(date, event.key, weekStart, allowPast ? null : today);
          if (next === null) return;
          event.preventDefault();
          event.stopPropagation();
          focusRequested.current = true;
          setFocused(next);
          setMonth(monthOf(next));
        }}>
        <div className="todo-date-popover__week" role="row">
          {dates.slice(0, 7).map(date => <span role="columnheader" key={date}>{formats.weekday.format(toDate(date))}</span>)}
        </div>
        {Array.from({ length: dates.length / 7 }, (_, week) => (
          <div className="todo-date-popover__week" role="row" key={week}>
            {dates.slice(week * 7, week * 7 + 7).map(date => (
              <div role="gridcell" key={date} aria-selected={date === initial}>
                <button type="button" data-date={date} tabIndex={date === focused ? 0 : -1}
                  disabled={!allowPast && date < today} aria-label={formats.day.format(toDate(date))}
                  aria-current={date === today ? "date" : undefined} aria-pressed={date === initial}
                  className={`todo-date-popover__day${monthOf(date) !== month ? " todo-date-popover__day--outside" : ""}`}
                  onFocus={() => setFocused(date)} onClick={() => onPick(date)}>
                  {Number(date.slice(8))}
                </button>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
