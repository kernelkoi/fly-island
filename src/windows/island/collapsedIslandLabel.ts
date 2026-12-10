import type { AgentSession } from "../../features/agent-status/session";
import type { CollapsedItem } from "../../features/appearance/types";
import type { TodoTimer } from "../../features/todos/timer";
import { useTranslation } from "../../i18n";

type Translation = ReturnType<typeof useTranslation>;

/** The collapsed island's accessible name: what its text currently shows, else the app name. */
export function collapsedIslandLabel({ showCollapsedText, collapsedItem, todoTimer, collapsedTaskTitle, collapsedTodoCount, agentSession, t }: {
  showCollapsedText: boolean;
  collapsedItem: CollapsedItem | null;
  todoTimer: TodoTimer | null | undefined;
  collapsedTaskTitle: string | null;
  collapsedTodoCount: number | null;
  agentSession: AgentSession | null;
  t: Translation;
}) {
  if (showCollapsedText && collapsedItem === "todo") {
    if (todoTimer) return t.todo.actionOnTask(todoTimer.notified ? t.todo.timeUp : t.todo.countdown, collapsedTaskTitle ?? "");
    if (collapsedTaskTitle) return t.messages.collapsedTask(collapsedTaskTitle);
    if (collapsedTodoCount !== null) return collapsedTodoCount === 0 ? t.island.allTodosDone : t.island.pendingTodos(collapsedTodoCount);
  } else if (showCollapsedText && collapsedItem === "agent" && agentSession) {
    return t.island.agentSession(agentSession.label, agentSession.title);
  } else if (showCollapsedText && collapsedItem === "lyrics") {
    return t.island.collapsedLyricsLabel;
  }
  return t.island.appName;
}
