import type { TodoRepeat } from "./recurrence.ts";

export type TodoPageMode = "today" | "daily" | "noteHistory" | "upcoming" | "calendar";
export type SetTodayTodoRepeat = (todoId: string, repeat: TodoRepeat | null, startDate?: string) => void;

export type TodoItem = {
  id: string;
  title: string;
  completed: boolean;
  remindAt?: number;
  createdAt: number;
  recurrence?: { id: string; date: string };
  /** The update reminder, derived from the updater state and never stored. */
  kind?: "update";
};

/** A todo planned for a later day; it joins that day's list when the day arrives. */
export type ScheduledTodo = {
  id: string;
  title: string;
  /** Local date, YYYY-MM-DD. */
  date: string;
  createdAt: number;
  remindAt?: number;
  /** A repeat rule that keeps the todo recurring; absent for a one-off. */
  repeat?: TodoRepeat;
  /** Local wall-clock time, HH:mm. */
  repeatTime?: string;
  /** The occurrence already placed in a daily list. */
  generatedDate?: string;
  /** A retained one-off was edited and must stay independent when the series restarts. */
  editedOneOff?: true;
};

export type ScheduledTodoEdit = {
  title: string;
  date: string;
  /** Undefined keeps the stored reminder time; an empty string clears it. */
  time?: string;
  repeat: TodoRepeat | null;
};

export type TodoArchive = {
  date: string;
  todos: TodoItem[];
  dailyNote: string;
  savedAt: number;
  savedToDisk: boolean;
  filePath?: string;
};

export type SaveState = "idle" | "saving" | "saved" | "needs-path" | "error";
export type SavePathState = "idle" | "saved";
