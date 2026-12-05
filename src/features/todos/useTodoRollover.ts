import { useCallback, useEffect, useRef } from "react";
import { getLocalDateString } from "../../utils/date";
import { getTodoSignature } from "./markdown";
import { isGeneratedOccurrence } from "./schedule";
import { clearLastSavedSignature, createTodoId, loadLastSavedSignature, loadScheduledTodos, saveLastSavedSignature } from "./storage";
import type { TodoItem } from "./types";

type TodoRolloverOptions = {
  currentTodoDate: string;
  todos: TodoItem[];
  dailyNote: string;
  carryOverIncompleteTodos: boolean;
  /** An explicitly running or expired round stays available across midnight until handled. */
  timerTodoIds?: string[];
  saveDirectory: string;
  fileSyncEnabled?: boolean;
  saveTodosToDisk: (date: string, todoList: TodoItem[], nextDailyNote: string) => Promise<unknown>;
  upsertArchive: (date: string, todoList: TodoItem[], nextDailyNote: string, savedToDisk: boolean) => void;
  /** Resets the day's state to the new date with the carried-over todos. */
  onStartDay: (nextDate: string, carry: (todos: TodoItem[]) => TodoItem[]) => Promise<TodoItem[] | undefined>;
};

/**
 * Starts a new day when the local date changes (checked on load and every
 * 30s): archives unsaved work, then carries incomplete todos over if enabled.
 */
export function useTodoRollover({
  currentTodoDate,
  todos,
  dailyNote,
  carryOverIncompleteTodos,
  timerTodoIds = [],
  saveDirectory,
  fileSyncEnabled = false,
  saveTodosToDisk,
  upsertArchive,
  onStartDay,
}: TodoRolloverOptions) {
  const didCheckDate = useRef(false);

  const rolloverToToday = useCallback(
    async (nextDate: string) => {
      const signature = getTodoSignature(currentTodoDate, todos, dailyNote);
      const lastSavedSignature = loadLastSavedSignature();
      if (
        fileSyncEnabled || ((todos.length > 0 || dailyNote.trim()) && signature !== lastSavedSignature)
      ) {
        if (saveDirectory.trim()) {
          try {
            const result = await saveTodosToDisk(currentTodoDate, todos, dailyNote);
            // Finish a pending stable-file sample/title edit before archiving this day.
            if (result && typeof result === "object" && "blocked" in result && result.blocked) {
              upsertArchive(currentTodoDate, todos, dailyNote, false);
            } else if (result && typeof result === "object" && "deferred" in result && result.deferred) return;
          } catch (error) {
            console.error("Failed to auto-save todo markdown", error);
            upsertArchive(currentTodoDate, todos, dailyNote, false);
          }
        } else {
          upsertArchive(currentTodoDate, todos, dailyNote, false);
        }
      }

      const carriedTodos = await onStartDay(nextDate, (latest) => {
        const createdAt = Date.now();
        const activeSeries = new Set(loadScheduledTodos().filter((todo) => todo.repeat).map((todo) => todo.id));
        return latest
          .filter((todo) => !todo.completed && (timerTodoIds.includes(todo.id) || (
            carryOverIncompleteTodos && !isGeneratedOccurrence(todo) && !activeSeries.has(todo.recurrence?.id ?? "")
          )))
          .map((todo, index) => ({
            ...todo,
            id: timerTodoIds.includes(todo.id) ? todo.id : createTodoId(),
            completed: false,
            createdAt: createdAt + index,
          }));
      });
      if (!carriedTodos) return;

      if (carriedTodos.length > 0) {
        clearLastSavedSignature();
      } else {
        saveLastSavedSignature(getTodoSignature(nextDate, [], ""));
      }
    },
    [
      carryOverIncompleteTodos,
      timerTodoIds,
      currentTodoDate,
      dailyNote,
      onStartDay,
      saveDirectory,
      fileSyncEnabled,
      saveTodosToDisk,
      todos,
      upsertArchive,
    ],
  );

  useEffect(() => {
    if (didCheckDate.current) {
      return;
    }

    didCheckDate.current = true;
    const today = getLocalDateString();

    if (currentTodoDate !== today) {
      void rolloverToToday(today);
    }
  }, [currentTodoDate, rolloverToToday]);

  useEffect(() => {
    const checkForNewDay = () => {
      const today = getLocalDateString();

      if (currentTodoDate !== today) {
        void rolloverToToday(today);
      }
    };

    const interval = window.setInterval(checkForNewDay, 30_000);
    return () => window.clearInterval(interval);
  }, [currentTodoDate, rolloverToToday]);
}
