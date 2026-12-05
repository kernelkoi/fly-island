import { getLocalDateString } from "../../utils/date.ts";
import type { ScheduledTodo, ScheduledTodoEdit, TodoItem } from "./types";
import { normalizeReminderAt, reminderAt } from "./scheduledReminder.ts";
import { firstOccurrence, nextOccurrence, nextUpcomingOccurrence, normalizeTodoRepeat, type TodoRepeat } from "./recurrence.ts";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
/** Whether `value` is a real calendar day written as YYYY-MM-DD. */
export function isDateString(value: unknown): value is string {
  if (typeof value !== "string" || !DATE_PATTERN.test(value)) return false;
  const date = new Date(`${value}T00:00:00`);
  return !Number.isNaN(date.getTime()) && getLocalDateString(date) === value;
}

export { addDays } from "../../utils/date.ts";

/** Scheduled todos by date, then in the order they were added. */
export function sortScheduledTodos(todos: ScheduledTodo[]) {
  return [...todos].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
}

/** Splits scheduled todos into those due on or before `date` and those still ahead. */
export function splitDueTodos(todos: ScheduledTodo[], date: string) {
  const sorted = sortScheduledTodos(todos);
  return {
    due: sorted.filter((todo) => todo.date <= date),
    later: sorted.filter((todo) => todo.date > date),
  };
}

/** Due scheduled todos as list items, earliest first at the top of the list. */
export function toTodoItems(todos: ScheduledTodo[]): TodoItem[] {
  return todos.map(({ id, title, createdAt, remindAt }) => ({ id, title, completed: false, createdAt, ...normalizeReminderAt(remindAt) }));
}

const OCCURRENCE_ID_PREFIX = "recurring:";

function occurrenceId(id: string, date: string) {
  return `${OCCURRENCE_ID_PREFIX}${id}:${date}`;
}

export function isGeneratedOccurrence(todo: TodoItem) {
  // The link can change when an occurrence starts a different series, but its ID stays stable.
  return Boolean(todo.recurrence && todo.id.startsWith(OCCURRENCE_ID_PREFIX));
}

export function nextScheduledDate(todo: ScheduledTodo) {
  return todo.repeat && todo.generatedDate === todo.date ? nextOccurrence(todo.date, todo.repeat) : todo.date;
}

export function moveSeriesToDate(todo: ScheduledTodo, date: string): ScheduledTodo {
  return { ...todo, date, remindAt: reminderAt(date, todo.repeatTime) };
}

/** The reminder's stored local wall-clock time, for editing or rescheduling. */
export function getScheduledTodoReminderTime(todo: ScheduledTodo): string | undefined {
  if (todo.repeatTime !== undefined || todo.remindAt === undefined) return todo.repeatTime;
  const date = new Date(todo.remindAt);
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/** The generated occurrences of a series: its own mark plus today's linked rows. */
function seriesGeneratedContext(todo: ScheduledTodo, todayItems: TodoItem[]) {
  const generated = new Set<string>();
  let generatedDate = todo.generatedDate;
  if (generatedDate) generated.add(generatedDate);
  for (const { recurrence } of todayItems) {
    if (recurrence?.id !== todo.id) continue;
    generated.add(recurrence.date);
    if (!generatedDate || recurrence.date > generatedDate) generatedDate = recurrence.date;
  }
  return { generated, generatedDate };
}

/** The date and latest generated occurrence `editScheduledTodo` will save; shared by save and previews. */
export function resolveEditedSeries(todo: ScheduledTodo, editDate: string, repeat: TodoRepeat | null, todayItems: TodoItem[]): { date: string; generatedDate?: string } {
  const { generated, generatedDate } = seriesGeneratedContext(todo, todayItems);
  const sameDate = editDate === todo.date;
  const sameRule = JSON.stringify(repeat) === JSON.stringify(todo.repeat ?? null);
  let date = editDate;
  if (repeat && !(sameDate && sameRule)) {
    // Rescheduling may land on a generated date but must not reopen older history.
    const start = generatedDate && date < generatedDate ? generatedDate : date;
    date = firstOccurrence(start, repeat);
    while (generated.has(date)) date = nextOccurrence(date, repeat);
  } else if (!repeat && todo.repeat) {
    // Keep the next ungenerated occurrence as a one-off, not the one already in Today.
    while (generated.has(date)) date = nextOccurrence(date, todo.repeat);
  }
  return { date, generatedDate };
}

/** The one-off date kept when a series is stopped from Today (mirrors the save path). */
export function stoppedSeriesDate(todo: ScheduledTodo, today: string): string | undefined {
  if (!todo.repeat) return undefined;
  let date = todo.date;
  while (date <= today) date = nextOccurrence(date, todo.repeat);
  return date;
}

/** Edit the schedule without rewriting any already-generated list items. */
export function editScheduledTodo(todo: ScheduledTodo, edit: ScheduledTodoEdit, todayItems: TodoItem[]): ScheduledTodo {
  const title = edit.title.trim();
  const repeat = normalizeTodoRepeat(edit.repeat);
  if (!title || !isDateString(edit.date) || (edit.repeat !== null && !repeat)) return todo;

  const { date, generatedDate } = resolveEditedSeries(todo, edit.date, repeat, todayItems);
  const time = edit.time ?? getScheduledTodoReminderTime(todo);
  const remindAt = reminderAt(date, time);
  if (title === todo.title && edit.date === todo.date
    && JSON.stringify(repeat) === JSON.stringify(todo.repeat ?? null)
    && time === getScheduledTodoReminderTime(todo)) return todo;
  return {
    id: todo.id, title, date, createdAt: todo.createdAt, ...normalizeReminderAt(remindAt),
    ...(repeat
      ? { repeat, generatedDate, repeatTime: remindAt === undefined ? undefined : time }
      : !todo.repeat ? { editedOneOff: true } : {}),
  };
}

function keepsTodayRepeat(schedule: ScheduledTodo | undefined, repeat: TodoRepeat | null, today: string, startDate: string) {
  return startDate === today && JSON.stringify(schedule?.repeat ?? null) === JSON.stringify(repeat);
}

export function nextTodayRepeatDate(repeat: TodoRepeat, today: string, startDate: string, linked?: ScheduledTodo) {
  if (linked && keepsTodayRepeat(linked, repeat, today, startDate)) return nextScheduledDate(linked);
  return nextUpcomingOccurrence(startDate, repeat, today);
}

/** Change the rule from Today without replacing the row already on the list. */
export function changeTodayTodoRepeat(
  scheduled: ScheduledTodo[], items: TodoItem[], id: string, rule: TodoRepeat | null, listDate: string, today: string, now: number, startDate = today,
) {
  const unchanged = { scheduled, items };
  const item = items.find((todo) => todo.id === id && todo.kind !== "update");
  const repeat = normalizeTodoRepeat(rule);
  if (!item || (rule !== null && (!repeat || !isDateString(startDate) || startDate < today || startDate > "2100-12-31"))) return unchanged;
  const linked = scheduled.find((todo) => todo.id === item.recurrence?.id);
  // A start date is only meaningful when it differs from today; otherwise a rule
  // that already matches means there is nothing to re-anchor.
  if (keepsTodayRepeat(linked, repeat, today, startDate)) return unchanged;

  if (!repeat) {
    if (!linked?.repeat) return unchanged;
    let date = linked.date;
    while (date <= today) date = nextOccurrence(date, linked.repeat);
    const once = editScheduledTodo(linked, { title: linked.title, date, repeat: null }, items);
    return { scheduled: sortScheduledTodos(scheduled.map((todo) => todo === linked ? once : todo)), items };
  }

  const reusable = linked && (linked.repeat || (linked.date > today && !linked.editedOneOff)) ? linked : undefined;
  // Derive a stable ID for retries if the schedule write and row write are interrupted.
  const seriesId = reusable?.id ?? (linked ? `repeat:${linked.id}` : item.recurrence?.id ?? `repeat:${item.id}`);
  const previous = reusable ?? scheduled.find((todo) => todo.id === seriesId);
  const time = getScheduledTodoReminderTime(previous ?? { ...item, date: listDate });
  const date = nextTodayRepeatDate(repeat, today, startDate, linked);
  if (!isDateString(date) || date > "2100-12-31") return unchanged;
  const series: ScheduledTodo = {
    id: seriesId, title: previous?.title ?? item.title, date, createdAt: previous?.createdAt ?? now,
    repeat, ...normalizeReminderAt(reminderAt(date, time)),
    ...(time ? { repeatTime: time } : {}),
  };
  return {
    scheduled: sortScheduledTodos([...scheduled.filter((todo) => todo.id !== seriesId), series]),
    items: item.recurrence?.id === seriesId ? items : items.map((todo) => todo === item
      ? { ...todo, recurrence: { id: seriesId, date: item.recurrence?.date ?? listDate } } : todo),
  };
}

/** Reconcile the schedule after rollover, at a reminder time, or after completing a todo. */
export function planScheduledTodos(scheduled: ScheduledTodo[], todayItems: TodoItem[], today: string, now: number) {
  const next: ScheduledTodo[] = [];
  const items: TodoItem[] = [];
  const existing = new Map(todayItems.map((item) => [item.id, item]));
  let nextWake = Infinity;
  let changed = false;

  for (const todo of scheduled) {
    const repeat = todo.repeat;
    if (todo.date > today) {
      next.push(todo);
      continue;
    }
    if (!repeat) {
      if (!existing.has(todo.id)) items.push(...toTodoItems([todo]));
      changed = true;
      continue;
    }

    // Find the latest occurrence whose reminder time has actually arrived.
    let date = todo.date;
    let following = nextOccurrence(date, repeat);
    while (following <= today) {
      const nextAlarm = reminderAt(following, todo.repeatTime);
      if (nextAlarm !== undefined && nextAlarm > now) break;
      date = following;
      following = nextOccurrence(date, repeat);
    }
    const id = occurrenceId(todo.id, date);
    const item = existing.get(id);
    const alarm = reminderAt(date, todo.repeatTime);
    const alreadyGenerated = Boolean(item) || todo.generatedDate === date;
    const nextDate = item?.completed || date < today ? following : date;
    const ready = alarm === undefined || alarm <= now;
    const generatedDate = alreadyGenerated || ready ? date : todo.generatedDate;
    if (nextDate !== todo.date || generatedDate !== todo.generatedDate) {
      next.push({ ...moveSeriesToDate(todo, nextDate), generatedDate });
      changed = true;
    } else {
      next.push(todo);
    }
    if (alreadyGenerated) continue;
    if (!ready) {
      nextWake = Math.min(nextWake, alarm);
      continue;
    }
    items.push({
      id, title: todo.title, completed: false, createdAt: now,
      recurrence: { id: todo.id, date }, ...normalizeReminderAt(alarm),
    });
  }
  return { scheduled: changed ? sortScheduledTodos(next) : scheduled, items, nextWake };
}

export function normalizeScheduledTodo(value: Partial<ScheduledTodo>): ScheduledTodo | null {
  const title = typeof value.title === "string" ? value.title.trim() : "";
  if (!title || !isDateString(value.date) || typeof value.id !== "string" || !value.id) return null;
  const repeat = value.repeat === undefined ? undefined : normalizeTodoRepeat(value.repeat) ?? undefined;
  return {
    id: value.id,
    title,
    date: value.date,
    ...normalizeReminderAt(value.remindAt),
    createdAt: typeof value.createdAt === "number" ? value.createdAt : 0,
    ...(repeat ? { repeat } : {}),
    ...(repeat && isDateString(value.generatedDate) ? { generatedDate: value.generatedDate } : {}),
    ...(repeat && typeof value.repeatTime === "string" && reminderAt(value.date, value.repeatTime) !== undefined
      ? { repeatTime: value.repeatTime } : {}),
    ...(!repeat && value.editedOneOff === true ? { editedOneOff: true } : {}),
  };
}
