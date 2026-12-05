import { useCallback, useEffect, useState } from "react";
import { getLocalDateString } from "../../utils/date";
import { firstOccurrence, nextOccurrence, normalizeTodoRepeat, type TodoRepeat } from "./recurrence";
import { changeTodayTodoRepeat, editScheduledTodo, planScheduledTodos, sortScheduledTodos } from "./schedule";
import { createTodoId, loadScheduledTodos, SCHEDULED_TODOS_STORAGE_KEY, subscribeTodoStorage, updateTodoStorage } from "./storage";
import type { ScheduledTodo, ScheduledTodoEdit, TodoItem } from "./types";
import { reminderAt } from "./scheduledReminder";

/** Reconcile the schedule after rollover has installed the current day's list. */
export function useScheduledTodos(
  currentTodoDate: string,
  todos: TodoItem[],
) {
  const [scheduledTodos, setScheduledTodos] = useState<ScheduledTodo[]>(loadScheduledTodos);

  useEffect(() => subscribeTodoStorage(SCHEDULED_TODOS_STORAGE_KEY, () => {
    setScheduledTodos(loadScheduledTodos());
  }), []);

  useEffect(() => {
    if (scheduledTodos.length === 0) return;
    let timer: number | undefined;
    let disposed = false;
    const check = () => {
      void updateTodoStorage(({ scheduled, todos: latest, date }) => {
        if (disposed) return;
        window.clearTimeout(timer);
        if (date !== getLocalDateString()) return;
        const now = Date.now();
        const plan = planScheduledTodos(scheduled, latest, date, now);
        if (Number.isFinite(plan.nextWake)) {
          timer = window.setTimeout(check, Math.min(60_000, plan.nextWake - now));
        }
        return {
          todos: plan.items.length ? [...plan.items, ...latest] : undefined,
          scheduled: plan.scheduled !== scheduled ? plan.scheduled : undefined,
        };
      });
    };
    check();
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [currentTodoDate, scheduledTodos, todos]);

  const scheduleTodo = useCallback((title: string, date: string, time?: string, rule?: TodoRepeat | null) => {
    const repeat = normalizeTodoRepeat(rule);
    const first = repeat ? firstOccurrence(date, repeat) : date;
    const remindAt = reminderAt(first, time);
    const todo: ScheduledTodo = { id: createTodoId(), title, date: first, createdAt: Date.now(), remindAt };
    if (repeat) {
      todo.repeat = repeat;
      if (remindAt !== undefined) todo.repeatTime = time;
    }
    void updateTodoStorage(({ scheduled }) => ({ scheduled: sortScheduledTodos([...scheduled, todo]) }));
    return todo;
  }, []);

  const deleteScheduledTodo = useCallback((id: string) => {
    void updateTodoStorage(({ scheduled }) => ({ scheduled: scheduled.filter((todo) => todo.id !== id) }));
  }, []);

  const updateScheduledTodo = useCallback((id: string, edit: ScheduledTodoEdit) => {
    void updateTodoStorage(({ scheduled, todos }) => ({ scheduled: sortScheduledTodos(scheduled.map((todo) => (
      todo.id === id ? editScheduledTodo(todo, edit, todos) : todo
    ))) }));
  }, []);

  const setTodoRepeat = useCallback((id: string, rule: TodoRepeat | null, startDate?: string) => {
    void updateTodoStorage(({ scheduled, todos, date }) => {
      const now = Date.now();
      const next = changeTodayTodoRepeat(scheduled, todos, id, rule, date, getLocalDateString(new Date(now)), now, startDate);
      return {
        todos: next.items !== todos ? next.items : undefined,
        scheduled: next.scheduled !== scheduled ? next.scheduled : undefined,
      };
    });
  }, []);

  /** Deleting a generated occurrence skips it: advance to the next one and drop the "already generated" mark. */
  const advanceAfterDelete = useCallback((seriesId: string, instanceDate: string) => {
    void updateTodoStorage(({ scheduled }) => ({ scheduled: sortScheduledTodos(scheduled.map((todo) => {
      if (todo.id !== seriesId || !todo.repeat || todo.date > instanceDate) return todo;
      return { ...todo, date: nextOccurrence(instanceDate, todo.repeat), generatedDate: undefined };
    })) }));
  }, []);

  return { scheduledTodos, scheduleTodo, deleteScheduledTodo, updateScheduledTodo, setTodoRepeat, advanceAfterDelete };
}
