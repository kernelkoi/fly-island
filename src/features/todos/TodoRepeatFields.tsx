import { useTranslation } from "../../i18n";
import { Check } from "lucide-react";
import { NumberStepper } from "../../components/NumberStepper";
import { WEEKDAYS, type TodoRepeat } from "./recurrence.ts";
import { describeTodoRepeat } from "./repeatSummary.ts";
import { dayHeading } from "./calendar.ts";
import { getLocalDateString } from "../../utils/date.ts";
import { isDateString } from "./schedule.ts";
import "./TodoRepeatFields.css";

const defaultDaily = (): TodoRepeat => ({ kind: "daily", interval: 1 });
const defaultWeekly = (date?: string): TodoRepeat => {
  const weekday = date ? new Date(`${date}T12:00:00`).getDay() : 1;
  return { kind: "weekly", interval: 1, weekdays: [Number.isFinite(weekday) ? weekday : 1] };
};
const defaultMonthly = (date?: string): TodoRepeat => {
  const day = date ? Number(date.slice(8, 10)) : 1;
  return { kind: "monthly", interval: 1, day: Number.isInteger(day) && day >= 1 && day <= 31 ? day : 1 };
};

/** The repeat controls inside the picker card: off, daily, weekly days, monthly day. */
export function TodoRepeatFields({ repeat, defaultDate, onChange, startDate = getLocalDateString(), onStartDateChange, compact = false, expanded = false, onExpand, previewDate, stopDate }: {
  repeat: TodoRepeat | null;
  /** The day the todo is for; the weekly weekday and monthly day-of-month start from it. */
  defaultDate?: string;
  onChange: (repeat: TodoRepeat | null) => void;
  /** The first day the series runs; edited from the compact Today picker. */
  startDate?: string;
  onStartDateChange?: (date: string) => void;
  compact?: boolean;
  /** Reveals the interval / weekday / month controls beside the compact start date. */
  expanded?: boolean;
  onExpand?: () => void;
  /** Overrides the next-occurrence preview; the caller resolves it with the save logic. */
  previewDate?: string;
  /** The one-off date kept when stopping a series; shown instead of the rule preview. */
  stopDate?: string;
}) {
  const t = useTranslation();
  const today = getLocalDateString();
  const setKind = (kind: TodoRepeat["kind"]) => {
    // Clicking the already-active kind keeps the rule the user is editing, so
    // the interval and day picks are not reset back to their defaults.
    if (repeat?.kind === kind) { onChange(repeat); return; }
    const date = compact ? startDate : defaultDate;
    if (kind === "weekly") onChange(defaultWeekly(date));
    else if (kind === "monthly") onChange(defaultMonthly(date));
    else onChange(defaultDaily());
  };
  const weekdays = repeat?.kind === "weekly" ? repeat.weekdays : [];
  const toggleWeekday = (weekday: number) => {
    if (repeat?.kind !== "weekly") return;
    const picked = weekdays.includes(weekday);
    const next = picked ? weekdays.filter((day) => day !== weekday) : [...weekdays, weekday];
    onChange(next.length ? { ...repeat, weekdays: next } : repeat);
  };
  const joiner = t.localeTag.startsWith("zh") || t.localeTag.startsWith("ja") ? "、" : ", ";
  const startValid = isDateString(startDate) && startDate >= today && startDate <= "2100-12-31";
  const invalidStart = compact && !startValid;
  const showDetails = !compact || expanded;
  let preview: string | null = null;
  if (repeat) {
    const next = previewDate;
    if (next) preview = `${describeTodoRepeat(repeat, t.notebook, joiner)} · ${t.notebook.repeatNext(dayHeading(next, today, t.notebook))}`;
  } else if (stopDate) {
    preview = t.notebook.repeatStopRetained(dayHeading(stopDate, today, t.notebook));
  }

  return (
    <div className="todo-repeat-fields">
      <div className="todo-repeat-fields__kinds" role="group" aria-label={t.notebook.repeatKind}>
        {(["off", "daily", "weekly", "monthly"] as const).map((option) => {
          const selected = option === "off" ? repeat === null : repeat?.kind === option;
          return (
            <button
              key={option}
              type="button"
              aria-pressed={selected}
              disabled={compact && option !== "off" && invalidStart}
              className={`todo-repeat-fields__kind${selected ? " todo-repeat-fields__kind--on" : ""}`}
              onClick={() => (option === "off" ? onChange(null) : setKind(option))}
            >
              {option === "off" ? t.notebook.repeatOff
                : option === "daily" ? t.notebook.repeatDaily
                : option === "weekly" ? t.notebook.repeatWeekly
                : t.notebook.repeatMonthly}
              {compact && selected && <Check size={12} aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      {compact && (
        <div className="todo-repeat-fields__row">
          <span>{t.notebook.repeatStart}</span>
          <button type="button" className="todo-repeat-fields__today" disabled={startDate === today}
            onClick={() => onStartDateChange?.(today)}>
            {t.notebook.dateToday}
          </button>
          <input type="date" className="todo-repeat-start" value={startDate} min={today} max="2100-12-31" required
            aria-label={t.notebook.repeatStart}
            aria-invalid={invalidStart}
            onChange={(event) => onStartDateChange?.(event.currentTarget.value)} />
        </div>
      )}
      {invalidStart && (
        <div className="todo-repeat-fields__error" role="alert">{t.notebook.repeatStartInvalid}</div>
      )}
      {showDetails && repeat?.kind === "daily" && (
        <div className="todo-repeat-fields__row">
          <span>{t.notebook.repeatEvery}</span>
          <NumberStepper variant="island" min={1} max={365} value={repeat.interval}
            ariaLabel={t.notebook.repeatEvery}
            onChange={(interval) => onChange({ ...repeat, interval })} />
          <span>{t.notebook.repeatDays}</span>
        </div>
      )}

      {showDetails && repeat?.kind === "weekly" && (
        <>
          <div className="todo-repeat-fields__row">
            <span>{t.notebook.repeatEvery}</span>
            <NumberStepper variant="island" min={1} max={52} value={repeat.interval}
              ariaLabel={t.notebook.repeatEvery}
              onChange={(interval) => onChange({ ...repeat, interval })} />
            <span>{t.notebook.repeatWeeks}</span>
          </div>
          <div className="todo-repeat-fields__days" role="group" aria-label={t.notebook.repeatWeekdayGroup}>
            {WEEKDAYS.map((weekday) => (
              <button
                key={weekday}
                type="button"
                className={`todo-repeat-fields__day${weekdays.includes(weekday) ? " todo-repeat-fields__day--on" : ""}`}
                aria-pressed={weekdays.includes(weekday)}
                onClick={() => toggleWeekday(weekday)}
              >
                {t.notebook.repeatWeekdays[weekday]}
              </button>
            ))}
          </div>
        </>
      )}

      {showDetails && repeat?.kind === "monthly" && (
        <>
          <div className="todo-repeat-fields__row">
            <span>{t.notebook.repeatEvery}</span>
            <NumberStepper variant="island" min={1} max={12} value={repeat.interval}
              ariaLabel={t.notebook.repeatEvery}
              onChange={(interval) => onChange({ ...repeat, interval })} />
            <span>{t.notebook.repeatMonths}</span>
          </div>
          <div className="todo-repeat-fields__row">
            <span>{t.notebook.repeatMonthDay}</span>
            <NumberStepper variant="island" min={1} max={31} value={repeat.day}
              ariaLabel={t.notebook.repeatMonthDay}
              onChange={(day) => onChange({ ...repeat, day })} />
          </div>
        </>
      )}
      {compact && !expanded && repeat !== null && (
        <button type="button" className="todo-repeat-fields__more" onClick={onExpand}>
          {t.notebook.repeatMoreOptions}
        </button>
      )}
      {preview && (
        <div className="todo-repeat-fields__preview" aria-live="polite">{preview}</div>
      )}
    </div>
  );
}
