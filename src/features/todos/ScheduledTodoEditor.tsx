import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "../../i18n";
import { getScheduledTodoReminderTime, nextScheduledDate, resolveEditedSeries } from "./schedule";
import { TodoDatePicker } from "./TodoDatePicker";
import { TodoRepeatButton } from "./TodoRepeatButton";
import type { ScheduledTodo, ScheduledTodoEdit, TodoItem } from "./types";
import "./ScheduledTodoEditor.css";

export function ScheduledTodoEditor({ todo, today, showReminders, todayItems, onSave, onCancel }: {
  todo: ScheduledTodo;
  today: string;
  showReminders: boolean;
  todayItems: TodoItem[];
  onSave: (edit: ScheduledTodoEdit) => void;
  onCancel: () => void;
}) {
  const t = useTranslation();
  const titleInput = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState(todo.title);
  const [date, setDate] = useState(() => nextScheduledDate(todo));
  const [repeat, setRepeat] = useState(todo.repeat ?? null);
  const [time, setTime] = useState(() => getScheduledTodoReminderTime(todo) ?? "");
  useLayoutEffect(() => { titleInput.current?.focus(); }, []);
  const previewDate = repeat ? resolveEditedSeries(todo, date, repeat, todayItems).date : undefined;
  const stopDate = !repeat && todo.repeat ? resolveEditedSeries(todo, date, null, todayItems).date : undefined;

  return (
    <form className="scheduled-todo-editor" aria-label={t.notebook.editScheduled(todo.title)}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.nativeEvent.isComposing) {
          event.stopPropagation();
          onCancel();
        }
      }}
      onSubmit={(event) => {
        event.preventDefault();
        if (title.trim()) onSave({ title: title.trim(), date, repeat, time: showReminders ? time : undefined });
      }}>
      <div className="scheduled-todo-editor__fields">
        <input ref={titleInput} className="scheduled-todo-editor__title" aria-label={t.todo.editTitle}
          value={title} onChange={(event) => setTitle(event.currentTarget.value)} />
        <TodoDatePicker value={date} today={today} disabled={false} onChange={(next) => setDate(next ?? today)} />
      </div>
      <div className="scheduled-todo-editor__actions">
        <TodoRepeatButton repeat={repeat} defaultDate={date} onChange={setRepeat} previewDate={previewDate} stopDate={stopDate} />
        {showReminders && <input type="time" className="todo-reminder-time"
          aria-label={t.notebook.reminderTime} title={t.notebook.reminderTime}
          value={time} onChange={(event) => setTime(event.currentTarget.value)} />}
        <button type="button" className="scheduled-todo-editor__cancel" onClick={onCancel}>{t.notebook.cancelScheduleEdit}</button>
        <button type="submit" className="scheduled-todo-editor__save" disabled={!title.trim()}>{t.notebook.saveScheduleEdit}</button>
      </div>
    </form>
  );
}
