import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { useTranslation } from "../../i18n";
import { describeTodoRepeat } from "./repeatSummary";
import { getScheduledTodoReminderTime, nextScheduledDate } from "./schedule";
import { reminderAt } from "./scheduledReminder";
import { ScheduledTodoEditor } from "./ScheduledTodoEditor";
import type { ScheduledTodo, ScheduledTodoEdit, TodoItem } from "./types";
import "./ScheduledTodoList.css";

export function ScheduledTodoList({ todos, today, todayItems, onDelete, onUpdate, showReminders = false }: {
  todos: ScheduledTodo[];
  today: string;
  todayItems: TodoItem[];
  onDelete: (id: string) => void;
  onUpdate: (id: string, edit: ScheduledTodoEdit) => void;
  showReminders?: boolean;
}) {
  const t = useTranslation();
  const [editingId, setEditingId] = useState<string | null>(null);
  const editing = todos.find((todo) => todo.id === editingId);

  if (todos.length === 0) return <div className="todo-empty">{t.notebook.noScheduled}</div>;

  const format = new Intl.DateTimeFormat(t.localeTag, { month: "long", day: "numeric", weekday: "short" });
  const timeFormat = new Intl.DateTimeFormat(t.localeTag, { hour: "numeric", minute: "2-digit" });
  const joiner = /^(zh|ja)/.test(t.localeTag) ? "、" : ", ";
  const groups = new Map<string, ScheduledTodo[]>();
  for (const todo of todos) {
    const date = nextScheduledDate(todo);
    groups.set(date, [...(groups.get(date) ?? []), todo]);
  }

  return (
    <div className="scheduled-list-panel">
      {editing && <ScheduledTodoEditor key={editing.id} todo={editing} today={today} showReminders={showReminders} todayItems={todayItems}
        onCancel={() => setEditingId(null)} onSave={(edit) => {
          onUpdate(editing.id, edit);
          setEditingId(null);
        }} />}
      <div className="todo-list scheduled-list" role="list">
        {[...groups].sort(([a], [b]) => a.localeCompare(b)).map(([date, items]) => {
          const label = format.format(new Date(`${date}T00:00:00`));
          return (
            <div key={date} className="scheduled-list__group" role="group" aria-label={label}>
              <div className="scheduled-list__date">{label}</div>
              {items.map((todo) => {
                const alarm = date === todo.date ? todo.remindAt : reminderAt(date, getScheduledTodoReminderTime(todo));
                return (
                  <div key={todo.id} className="scheduled-list__item" role="listitem">
                    <button type="button" className="scheduled-list__edit" aria-label={t.notebook.editScheduled(todo.title)}
                      aria-expanded={editingId === todo.id} title={t.notebook.editScheduled(todo.title)}
                      onClick={() => setEditingId(todo.id)}>
                      <span>{todo.title}</span>
                      <Pencil size={12} aria-hidden="true" />
                    </button>
                    {showReminders && alarm !== undefined && <time dateTime={new Date(alarm).toISOString()}
                      title={t.notebook.reminderTime}>{timeFormat.format(alarm)}</time>}
                    {todo.repeat && <span className="scheduled-list__repeat">{describeTodoRepeat(todo.repeat, t.notebook, joiner)}</span>}
                    <button className="scheduled-list__delete" type="button" aria-label={t.notebook.deleteScheduled(todo.title)}
                      onClick={() => onDelete(todo.id)}>
                      <Trash2 size={13} strokeWidth={2.2} />
                    </button>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
