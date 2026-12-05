import { useRef, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { Check, GripVertical, Trash2 } from "lucide-react";
import { useTranslation } from "../../i18n";
import { getTodoTitleLineCount } from "../../utils/text";
import type { TodoItem } from "./types";
import { isUpdateTodo } from "./updateTodo";
import { UpdateTodoAction } from "./UpdateTodoAction";
import { TodoTitleEditor } from "./TodoTitleEditor";
import { TodoStartControl } from "./TodoStartControl";
import { TodoTimerActions } from "./TodoTimerActions";
import { TodoRepeatButton } from "./TodoRepeatButton";
import { nextScheduledDate, stoppedSeriesDate } from "./schedule";
import { dayHeading } from "./calendar";
import { getLocalDateString } from "../../utils/date";
import { isTodoTimerEndingSoon, todoMinutes, type TodoDuration, type TodoDurations, type TodoTimer } from "./timer";
import type { ScheduledTodo, SetTodayTodoRepeat } from "./types";
import "./TodoListItem.css";

export function TodoListItem({
  todo,
  isTodayMode,
  isActive,
  timer = null,
  durations = {},
  onDurationChange = () => {},
  todoTimerEnabled = false,
  timerReminder = false,
  canReorder,
  isDragging,
  isEditing,
  titleDraft,
  onTitleDraftChange,
  onCommitEdit,
  onCancelEdit,
  onStartEdit,
  onToggle,
  onStart,
  onDelete,
  onDragStart,
  schedule,
  onSetTodoRepeat,
}: {
  todo: TodoItem;
  isTodayMode: boolean;
  isActive: boolean;
  timer?: TodoTimer | null;
  durations?: TodoDurations;
  onDurationChange?: (id: string, minutes: number) => void;
  todoTimerEnabled?: boolean;
  /** The setter also asks how long before the end to remind (todoTimerReminder). */
  timerReminder?: boolean;
  canReorder: boolean;
  isDragging: boolean;
  isEditing: boolean;
  titleDraft: string;
  onTitleDraftChange: (value: string) => void;
  onCommitEdit: () => void;
  onCancelEdit: () => void;
  onStartEdit: (todo: TodoItem) => void;
  onToggle: (id: string) => void;
  onStart: (id: string, duration?: TodoDuration, remindMinutes?: number) => void;
  onDelete: (id: string) => void;
  onDragStart: (event: ReactPointerEvent<HTMLButtonElement>, todoId: string) => void;
  schedule?: ScheduledTodo;
  onSetTodoRepeat?: SetTodayTodoRepeat;
}) {
  const t = useTranslation();
  const titleLineCount = getTodoTitleLineCount(todo.title);
  const startButton = useRef<HTMLButtonElement>(null);
  const activeTimer = todoTimerEnabled && isActive ? timer : null;
  const repeat = schedule?.repeat ?? null;
  const today = getLocalDateString();
  const nextHint = schedule && todo.completed && repeat
    ? t.notebook.repeatNext(dayHeading(nextScheduledDate(schedule), today, t.notebook))
    : null;
  const stopDate = schedule ? stoppedSeriesDate(schedule, today) : undefined;
  const showsRepeat = Boolean(isTodayMode && onSetTodoRepeat && !isUpdateTodo(todo));

  return (
    <div
      className={[
        "todo-item",
        todo.completed ? "todo-item--done" : "",
        isActive ? "todo-item--active" : "",
        activeTimer && isTodoTimerEndingSoon(activeTimer) ? "todo-item--ending" : "",
        canReorder ? "todo-item--reorderable" : "",
        isDragging ? "todo-item--dragging" : "",
        !isTodayMode ? "todo-item--readonly" : "",
        showsRepeat ? "todo-item--recurring" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      role="listitem"
      data-todo-id={todo.id}
      style={
        {
          "--todo-title-min-height": `${titleLineCount * 19}px`,
        } as CSSProperties
      }
    >
      <button
        className="todo-check"
        type="button"
        aria-pressed={todo.completed}
        disabled={!isTodayMode}
        aria-label={t.todo.actionOnTask(
          todo.completed ? t.todo.markIncomplete : t.todo.complete,
          todo.title,
        )}
        onClick={() => onToggle(todo.id)}
      >
        {todo.completed && <Check size={14} strokeWidth={2.5} />}
      </button>
      <div className="todo-item__title-cell">
        {isTodayMode && isEditing ? (
          <TodoTitleEditor
            value={titleDraft}
            label={t.todo.editTitle}
            onChange={onTitleDraftChange}
            onCommit={onCommitEdit}
            onCancel={onCancelEdit}
          />
        ) : isTodayMode ? (
          <button
            className="todo-title todo-title--editable"
            type="button"
            onClick={() => onStartEdit(todo)}
          >
            {todo.title}
          </button>
        ) : (
          <span className="todo-title">{todo.title}</span>
        )}
        {nextHint && <span className="todo-item__next" role="status">{nextHint}</span>}
      </div>
      {isTodayMode && (
        <>
          {isUpdateTodo(todo) ? <UpdateTodoAction /> : <TodoStartControl
            todo={todo}
            isActive={isActive}
            activeTimer={activeTimer}
            timerEnabled={todoTimerEnabled}
            timerReminder={timerReminder}
            minutes={todoMinutes(durations, todo.id)}
            startRef={startButton}
            onStart={onStart}
            onDurationChange={(minutes) => onDurationChange(todo.id, minutes)}
          />}
          {showsRepeat && onSetTodoRepeat && (
            <TodoRepeatButton
              compact
              repeat={repeat}
              schedule={schedule}
              defaultDate={today}
              stopDate={stopDate}
              onChange={(rule, startDate) => onSetTodoRepeat(todo.id, rule, startDate)}
            />
          )}
          <button
            className="todo-delete"
            type="button"
            aria-label={t.todo.deleteTask(todo.title)}
            onClick={() => onDelete(todo.id)}
          >
            <Trash2 size={14} strokeWidth={2.2} />
          </button>
          {canReorder && (
            <button
              className="todo-drag-handle"
              type="button"
              aria-label={t.todo.reorderTask(todo.title)}
              disabled={isEditing}
              onPointerDown={(event) => onDragStart(event, todo.id)}
            >
              <GripVertical size={15} strokeWidth={2.4} />
            </button>
          )}
          {activeTimer?.notified && (
            <TodoTimerActions onComplete={() => onToggle(todo.id)}
              onRepeat={() => onStart(todo.id, activeTimer.durationMinutes, activeTimer.remindMinutes ?? 0)} />
          )}
        </>
      )}
    </div>
  );
}
