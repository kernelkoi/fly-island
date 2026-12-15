import { useCallback, useEffect, useMemo, useState } from "react";
import { getLocalDateString } from "../../utils/date";
import { createTodoId, loadCurrentTodoDate, loadDailyNote, saveDailyNote, subscribeTodoStorage, TODO_DATE_STORAGE_KEY, updateTodoStorage } from "./storage";
import type { TodoItem, TodoPageMode } from "./types";
import type { TodoTimer } from "./timer";
import { useTodoArchives } from "./useTodoArchives";
import { useTodoList } from "./useTodoList";
import { useScheduledTodos } from "./useScheduledTodos";
import { useTodoRollover } from "./useTodoRollover";
import { useTodoSaving } from "./useTodoSaving";
import { normalizeReminderAt, reminderAt } from "./scheduledReminder";
import { useScheduledReminders } from "./useScheduledReminders";
import type { TodoRepeat } from "./recurrence";

type TodosOptions = {
  carryOverIncompleteTodos: boolean;
  todoTimerEnabled?: boolean;
  rotateTodos?: boolean;
  /** Called after a todo becomes the active one shown on the collapsed island. */
  onStartTodo: () => void;
  onTimerExpired?: () => void;
  /** Starting a round may ask for a reminder before its end (todoTimerReminder); called when it is due. */
  timerReminder?: boolean;
  onTimerReminder?: (round: TodoTimer) => void;
  scheduledReminders?: boolean;
  onScheduledReminder?: () => void;
  /** Called when a manual save has no directory to write to. */
  onMissingSaveDirectory: () => void;
};

/** The todo notebook: today's list and daily note, archives, markdown saving and the daily rollover. */
export function useTodos({
  carryOverIncompleteTodos,
  todoTimerEnabled = false,
  rotateTodos = false,
  onStartTodo,
  onTimerExpired,
  timerReminder = false,
  onTimerReminder,
  scheduledReminders = false,
  onScheduledReminder,
  onMissingSaveDirectory,
}: TodosOptions) {
  const [todoPageMode, setTodoPageMode] = useState<TodoPageMode>("today");
  const handleTimerExpired = useCallback(() => {
    setTodoPageMode("today");
    onTimerExpired?.();
  }, [onTimerExpired]);
  const list = useTodoList(onStartTodo, handleTimerExpired, todoTimerEnabled, rotateTodos, onTimerReminder, timerReminder);
  const timerTodoIds = useMemo(() => list.timers.map((timer) => timer.todoId), [list.timers]);
  const { todos, setTodos, setDraftTodo, activeTodoId, setActiveTodoIds, deleteTodo: deleteListTodo } = list;
  const [reminderTitles, setReminderTitles] = useState<string[]>([]);
  const notifyScheduled = useCallback((titles: string[]) => {
    setReminderTitles(titles);
    setTodoPageMode("today");
    onScheduledReminder?.();
  }, [onScheduledReminder]);
  useScheduledReminders(todos, scheduledReminders, notifyScheduled);
  useEffect(() => {
    if (reminderTitles.length === 0) return;
    const timer = window.setTimeout(() => setReminderTitles([]), 12_000);
    return () => window.clearTimeout(timer);
  }, [reminderTitles]);
  const [dailyNote, setDailyNote] = useState(loadDailyNote);
  const [currentTodoDate, setCurrentTodoDate] =
    useState<string>(loadCurrentTodoDate);
  const { archives, upsertArchive, updateArchiveNote } = useTodoArchives();
  const { scheduledTodos, scheduleTodo, deleteScheduledTodo, setTodoRepeat, updateScheduledTodo, advanceAfterDelete } =
    useScheduledTodos(currentTodoDate, todos);
  // Day the next added todo is for; null is the list's own day.
  const [draftDate, setDraftDate] = useState<string | null>(null);
  const draftTodo = list.draftTodo;
  const addListTodo = list.addTodo;

  const addTodo = useCallback((time?: string, repeat?: TodoRepeat | null) => {
    const title = draftTodo.trim();
    if (!title) return;
    const today = getLocalDateString();
    const date = draftDate && draftDate > today ? draftDate : today;
    const reminderTime = scheduledReminders ? time : undefined;
    const alarm = reminderAt(date, reminderTime);

    setDraftDate(null);
    if (repeat || date > currentTodoDate) {
      setDraftTodo("");
      return scheduleTodo(title, date, reminderTime, repeat);
    }
    addListTodo(alarm);
  }, [addListTodo, currentTodoDate, draftDate, draftTodo, scheduleTodo, scheduledReminders, setDraftTodo]);
  const importMarkdown = useCallback((document: { todos: TodoItem[]; dailyNote: string }) => {
    setTodos(document.todos);
    setDailyNote(document.dailyNote);
  }, [setTodos]);
  const { saveDirectory, saveState, saveTodosToDisk, saveTodayTodos, fileSyncEnabled } =
    useTodoSaving({
      currentTodoDate,
      todos,
      dailyNote,
      upsertArchive,
      onMissingSaveDirectory,
      onImport: importMarkdown,
    });

  const showToday = useCallback(() => {
    setTodoPageMode("today");
    setDraftTodo("");
  }, [setDraftTodo]);

  const showDaily = useCallback(() => {
    setTodoPageMode("daily");
    setDraftTodo("");
  }, [setDraftTodo]);

  const showNoteHistory = useCallback(() => {
    setTodoPageMode("noteHistory");
    setDraftTodo("");
  }, [setDraftTodo]);

  const showUpcoming = useCallback(() => setTodoPageMode("upcoming"), []);
  const showCalendar = useCallback(() => setTodoPageMode("calendar"), []);

  // From the calendar: today's list gets it at the top, a later day schedules it.
  const addTodoForDay = useCallback(
    (title: string, date: string, time?: string, repeat?: TodoRepeat | null) => {
      const trimmed = title.trim();
      if (!trimmed || date < getLocalDateString()) return;
      const reminderTime = scheduledReminders ? time : undefined;
      const alarm = reminderAt(date, reminderTime);
      if (repeat || date > currentTodoDate) return scheduleTodo(trimmed, date, reminderTime, repeat);
      setTodos((current) => [{ id: createTodoId(), title: trimmed, completed: false, createdAt: Date.now(), ...normalizeReminderAt(alarm) }, ...current]);
    },
    [currentTodoDate, scheduleTodo, scheduledReminders, setTodos],
  );

  const deleteTodo = useCallback((id: string) => {
    const todo = todos.find((item) => item.id === id);
    if (todo?.recurrence) advanceAfterDelete(todo.recurrence.id, todo.recurrence.date);
    deleteListTodo(id);
  }, [advanceAfterDelete, deleteListTodo, todos]);

  const startDay = useCallback(
    async (nextDate: string, carry: (todos: TodoItem[]) => TodoItem[]) => {
      let carried: TodoItem[] = [];
      const started = updateTodoStorage(({ date, todos }) => {
        if (date !== currentTodoDate) return;
        carried = carry(todos);
        return { date: nextDate, todos: carried };
      });
      if (!started) return;
      setDailyNote("");
      setActiveTodoIds((ids) => ids.filter((id) => list.timers.some((timer) => timer.todoId === id) && carried.some((todo) => todo.id === id)));
      setTodoPageMode("today");
      return carried;
    },
    [currentTodoDate, list.timers, setActiveTodoIds],
  );

  useTodoRollover({
    currentTodoDate,
    todos,
    dailyNote,
    carryOverIncompleteTodos,
    timerTodoIds,
    saveDirectory,
    saveTodosToDisk,
    fileSyncEnabled,
    upsertArchive,
    onStartDay: startDay,
  });

  useEffect(() => {
    saveDailyNote(dailyNote);
  }, [dailyNote]);

  useEffect(() => subscribeTodoStorage(TODO_DATE_STORAGE_KEY, () => {
    setCurrentTodoDate(loadCurrentTodoDate());
  }), []);

  return {
    todos,
    activeTodoId,
    activeTodoIds: list.activeTodoIds,
    timer: list.timer,
    timers: list.timers,
    todoPageMode,
    notebookProps: {
      todos,
      dailyNote,
      draft: list.draftTodo,
      activeTodoId,
      activeTodoIds: list.activeTodoIds,
      timer: list.timer,
      timers: list.timers,
      durations: list.durations,
      onDurationChange: list.chooseDuration,
      todoTimerEnabled,
      timerReminder,
      scheduledReminders,
      reminderTitles,
      currentDate: currentTodoDate,
      pageMode: todoPageMode,
      archives,
      saveState,
      draftDate,
      scheduledTodos,
      onDraftChange: setDraftTodo,
      onDraftDateChange: setDraftDate,
      onAddTodo: addTodo,
      onShowUpcoming: showUpcoming,
      onShowCalendar: showCalendar,
      onAddTodoForDay: addTodoForDay,
      onDeleteScheduledTodo: deleteScheduledTodo,
      onUpdateScheduledTodo: updateScheduledTodo,
      onSetTodoRepeat: setTodoRepeat,
      onToggleTodo: list.toggleTodo,
      onUpdateTodo: list.updateTodoTitle,
      onStartTodo: list.startTodo,
      onDeleteTodo: deleteTodo,
      onReorderTodo: list.moveTodoToIndex,
      onSaveToday: saveTodayTodos,
      onShowDaily: showDaily,
      onShowNoteHistory: showNoteHistory,
      onShowToday: showToday,
      onDailyNoteChange: setDailyNote,
      onUpdateArchivedNote: updateArchiveNote,
    },
  };
}
