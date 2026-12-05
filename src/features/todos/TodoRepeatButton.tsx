import { useRef, useState } from "react";
import { Repeat } from "lucide-react";
import { useTranslation } from "../../i18n";
import { getLocalDateString } from "../../utils/date.ts";
import { normalizeTodoRepeat, type TodoRepeat } from "./recurrence.ts";
import { isDateString, nextTodayRepeatDate } from "./schedule.ts";
import type { ScheduledTodo } from "./types";
import { describeTodoRepeat } from "./repeatSummary.ts";
import { TodoRepeatPicker } from "./TodoRepeatPicker.tsx";
import "./TodoRepeatButton.css";

/** One shared toggle that shows the current rule and opens the repeat picker to set or clear it. */
export function TodoRepeatButton({ repeat, defaultDate, onChange, onClose, onApply, showTime = false, time = "", onTimeChange, compact = false, previewDate, stopDate, schedule }: {
  repeat: TodoRepeat | null;
  /** The day the todo is for; seeds a weekly weekday and the monthly day-of-month. */
  defaultDate?: string;
  onChange: (repeat: TodoRepeat | null, startDate?: string) => void;
  /** Called when the picker closes, so a buffered caller can commit the final value. */
  onClose?: () => void;
  /** When provided, the picker shows a confirm button and closing cancels instead. */
  onApply?: () => void;
  /** Show a reminder-time field inside the picker so repeat and time are set together. */
  showTime?: boolean;
  time?: string;
  onTimeChange?: (time: string) => void;
  compact?: boolean;
  /** Resolved next-occurrence preview from the save logic (full editor). */
  previewDate?: string;
  /** The one-off date kept when stopping a series (Today). */
  stopDate?: string;
  schedule?: ScheduledTodo;
}) {
  const t = useTranslation();
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  // The compact Today picker edits a draft and only commits on apply, so an
  // expanded rule can be tweaked and then cancelled without touching storage.
  const [draft, setDraft] = useState<TodoRepeat | null>(repeat);
  const [startDate, setStartDate] = useState(defaultDate ?? getLocalDateString());
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  // CJK locales read naturally with a corner-bracket joiner, like the reminder banner.
  const joiner = t.localeTag.startsWith("zh") || t.localeTag.startsWith("ja") ? "、" : ", ";
  const summary = repeat ? describeTodoRepeat(repeat, t.notebook, joiner) : null;
  const live = compact ? draft : repeat;
  const today = getLocalDateString();
  const rule = compact ? normalizeTodoRepeat(live) : null;
  const nextDate = rule && isDateString(startDate) && startDate >= today && startDate <= "2100-12-31"
    ? nextTodayRepeatDate(rule, today, startDate, schedule) : previewDate;

  const openPicker = () => {
    setDraft(repeat);
    setStartDate(defaultDate ?? getLocalDateString());
    setExpanded(false);
    setOpen(true);
  };
  const closePicker = (refocus: boolean) => {
    setOpen(false);
    setExpanded(false);
    if (refocus) button.current?.focus();
    onCloseRef.current?.();
  };
  const apply = () => {
    if (compact) onChange(draft, startDate);
    else onApply?.();
    closePicker(false);
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        className={`todo-repeat-button${repeat ? " todo-repeat-button--on" : ""}`}
        aria-label={summary ? `${t.notebook.repeatKind}: ${summary}` : t.notebook.repeatKind}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => (open ? closePicker(false) : openPicker())}
      >
        <Repeat size={14} strokeWidth={2.2} aria-hidden="true" />
        {summary && <span className="todo-repeat-button__summary">{summary}</span>}
      </button>
      {open && (
        <TodoRepeatPicker
          anchor={button}
          repeat={live}
          defaultDate={defaultDate}
          compact={compact}
          expanded={expanded}
          onExpand={() => setExpanded(true)}
          startDate={startDate}
          onStartDateChange={setStartDate}
          onChange={(rule) => (compact ? setDraft(rule) : onChange(rule, startDate))}
          onApply={compact ? apply : (onApply ? apply : undefined)}
          showTime={showTime}
          time={time}
          onTimeChange={onTimeChange}
          previewDate={nextDate}
          stopDate={stopDate}
          onClose={closePicker}
        />
      )}
    </>
  );
}
