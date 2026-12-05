import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import "../../src/styles/tokens.css";
import "../../src/styles/base.css";
import { I18nProvider, LOCALE_STORAGE_KEY } from "../../src/i18n";
import { IslandApp } from "../../src/windows/island/IslandApp";
import { DEFAULT_MEDIA_STATE } from "../../src/features/media/mediaState";
import { getLocalDateString } from "../../src/utils/date";
import { addDays } from "../../src/features/todos/schedule";

const query = new URLSearchParams(location.search);
const manual = query.has("manual");
Object.assign(globalThis, { isTauri: true, IS_REACT_ACT_ENVIRONMENT: !manual });
const original = new Map(Object.entries(localStorage).filter(([key]) => key.startsWith("fly-island-")));
const restore = () => {
  for (const key of Object.keys(localStorage).filter(key => key.startsWith("fly-island-"))) localStorage.removeItem(key);
  for (const [key, value] of original) localStorage.setItem(key, value);
};
window.addEventListener("beforeunload", restore);
for (const key of original.keys()) localStorage.removeItem(key);

const today = getLocalDateString();
// A series whose reminder time is the next local minute still has to wait;
// one that already passed (just after midnight) is due at once.
const nextMinute = new Date(Date.now() + 60_000);
const crossesMidnight = getLocalDateString(nextMinute) !== today;
const reminderTime = crossesMidnight
  ? "00:00"
  : `${String(nextMinute.getHours()).padStart(2, "0")}:${String(nextMinute.getMinutes()).padStart(2, "0")}`;
const seriesId = "s-repeat";
const instanceId = `recurring:${seriesId}:${today}`;
const series = { id: seriesId, title: "每周备份照片", date: today, createdAt: Date.now(),
  repeat: { kind: "daily", interval: 1 }, repeatTime: reminderTime };
const alarm = new Date(`${today}T${reminderTime}:00`).getTime();

localStorage.setItem(LOCALE_STORAGE_KEY, "zh-CN");
const yesterday = addDays(today, -1);
const stoppedSeriesId = "stopped-series";
localStorage.setItem("fly-island-current-date", yesterday);
localStorage.setItem("fly-island-last-page", "todo");
localStorage.setItem("fly-island-todos", JSON.stringify([
  { id: "original", title: "普通待办", completed: false, createdAt: 1, recurrence: { id: stoppedSeriesId, date: yesterday } },
  { id: `recurring:${stoppedSeriesId}:${yesterday}`, title: "生成实例", completed: false, createdAt: 2, recurrence: { id: stoppedSeriesId, date: yesterday } },
]));
localStorage.setItem("fly-island-scheduled-todos", JSON.stringify([
  series,
  { id: stoppedSeriesId, title: "保留的单次计划", createdAt: 1, date: addDays(today, 2) },
]));
const settings = { agentStatusEnabled: false, musicEnabled: false, shelfEnabled: false, autoTuck: false,
  autoCollapseSeconds: 1, expandTrigger: "hover", carryOverIncompleteTodos: true,
  scheduledTodoReminders: true, colorScheme: "dark", expandedScale: 1, islandFontPercent: 120 };
localStorage.setItem("fly-island-settings", JSON.stringify(settings));

let revision = 0;
mockIPC((command) => {
  switch (command) {
    case "get_clipboard_history": return { settings: { enabled: false, captureImages: true, maxItems: 100, shortcut: "Ctrl+Shift+V", shortcutEnabled: false }, items: [] };
    case "get_file_shelf": return { items: [] };
    case "get_agent_sessions": case "agent_approval_pending": case "get_qq_mail_state": return [];
    case "get_agent_status": return { codex: { phase: "idle", updatedAt: 0 }, claudeCode: { phase: "idle", updatedAt: 0 }, updatedAt: 0, statusPath: "" };
    case "get_media_state": return DEFAULT_MEDIA_STATE;
    case "get_foreground_fullscreen": return { active: false, onIslandMonitor: false };
    case "set_island_interaction": return "disabled";
    case "get_island_top_attachment": return true;
    case "take_island_hover_focus": case "release_island_hover_focus": return true;
    case "set_qq_notifications_enabled": return { revision: ++revision, enabled: false, status: "disabled", items: [], error: null };
    case "set_wechat_reminders_enabled": return { revision: ++revision, enabled: false, status: "disabled", pending: false, lastAttentionAt: null, error: null, previewEnabled: false, previewStatus: "off", hideMinimizedTaskbar: false, messages: [] };
    case "set_translation_shortcut": return "";
    case "updater_configured": case "has_translation_secret": return false;
    default: return null;
  }
}, { shouldMockEvents: true });
mockWindows("main");

const root = createRoot(document.getElementById("root")!);
const update = async (action: () => void | Promise<void>) => { if (manual) await action(); else await act(action); };
const click = async (selector: string) => update(() => {
  const button = document.querySelector<HTMLElement>(selector);
  if (!button) throw new Error(`Missing ${selector}`);
  button.click();
});
const checks: string[] = [];
const check = (value: unknown, text: string) => { if (!value) throw new Error(text); checks.push(`PASS ${text}`); };
const tick = (ms: number) => update(() => new Promise<void>(resolve => setTimeout(resolve, ms)));
async function waitFor(predicate: () => boolean, text: string, timeout = 4000) {
  const deadline = performance.now() + timeout;
  while (!predicate()) {
    if (performance.now() > deadline) throw new Error(text);
    await tick(40);
  }
  checks.push(`PASS ${text}`);
}
const readTodos = () => JSON.parse(localStorage.getItem("fly-island-todos") ?? "[]") as {
  id: string; title: string; completed: boolean; remindAt?: number; recurrence?: { id: string; date: string };
}[];
const readSeries = () => (JSON.parse(localStorage.getItem("fly-island-scheduled-todos") ?? "[]") as {
  id: string; date: string; repeat?: { kind: string }; repeatTime?: string; generatedDate?: string;
}[]).find((todo) => todo.id === seriesId);
const instance = () => document.querySelector<HTMLElement>(`[data-todo-id="${instanceId}"]`);
const banner = () => document.querySelector<HTMLElement>(".todo-reminder-banner")?.textContent ?? "";
async function settle() {
  const deadline = performance.now() + 5000;
  while (document.querySelector(".island")!.getAnimations().some(a => a.playState === "running") && performance.now() < deadline) {
    await update(async () => { await new Promise<void>(resolve => requestAnimationFrame(() => resolve())); });
  }
}
try {
  await update(() => { root.render(<StrictMode><I18nProvider><IslandApp /></I18nProvider></StrictMode>); });
  await click(".island__open-button");
  await settle();
  check(document.querySelector(".todo-notebook"), "the todo notebook is open");
  await tick(200);
  await waitFor(() => localStorage.getItem("fly-island-current-date") === today, "the island rolls over to today");
  const carriedOriginal = readTodos().some((item) => item.title === "普通待办" && item.recurrence?.id === stoppedSeriesId);
  check(!readTodos().some((item) => item.title === "生成实例"), "a generated occurrence stays in yesterday's archive");
  if (!crossesMidnight) {
    check(!instance(), "a repeating todo due at the next minute does not appear early");
    const realNow = Date.now;
    Date.now = () => alarm + 1000;
    await update(() => { window.dispatchEvent(new Event("focus")); });
    await waitFor(() => Boolean(instance()), "the repeating todo appears once its reminder time arrives");
    await waitFor(() => banner().includes("每周备份照片"), "the reminder banner names the repeating todo");
    Date.now = realNow;
    const todo = readTodos().find((item) => item.id === instanceId);
    check(todo?.recurrence?.id === seriesId, "the generated todo links back to its series");
    check(todo?.remindAt === undefined, "the reminder is cleared after it fires");
    check(readSeries()?.generatedDate === today, "the series records the generated occurrence");
  } else {
    checks.push("SKIP the next minute is tomorrow, so only the due path runs");
    await update(() => { window.dispatchEvent(new Event("focus")); });
    await waitFor(() => Boolean(instance()), "a repeating todo whose time already passed appears");
  }
  await settle();
  const repeatButton = instance()?.querySelector(".todo-repeat-button");
  check(repeatButton, "the generated todo shows its repeat rule button");
  await update(() => { window.dispatchEvent(new Event("focus")); });
  await tick(200);
  check(readTodos().filter((item) => item.id === instanceId).length === 1, "checking again does not duplicate the occurrence");
  await click(".todo-page-toggle--count");
  const upcomingLabel = [...document.querySelectorAll(".scheduled-list__group")].find((group) =>
    group.textContent?.includes(series.title))?.getAttribute("aria-label");
  const tomorrowLabel = new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric", weekday: "short" })
    .format(new Date(`${addDays(today, 1)}T00:00:00`));
  await click(".todo-page-toggle--count");
  await click(`[data-todo-id="${instanceId}"] .todo-check`);
  await waitFor(() => readSeries()?.date === addDays(today, 1), "completing the occurrence schedules the next day");
  check(readTodos().some((item) => item.id === instanceId && item.completed), "the completed occurrence stays in today's list");
  const rowRepeatButton = `[data-todo-id="${instanceId}"] .todo-repeat-button`;
  const repeatKind = ".todo-repeat-fields__kind";
  await click(rowRepeatButton);
  check(document.querySelectorAll(repeatKind).length === 4, "the Today row offers four repeat choices");
  // Selecting "off" is a draft until applied; cancelling must discard it.
  await click(`${repeatKind}:first-child`);
  check(readSeries()?.repeat?.kind === "daily", "selecting off is only a draft until applied");
  check(document.querySelector(".todo-repeat-fields__preview")?.textContent?.includes("保留为一次性待办"),
    "stopping previews the retained one-off date");
  await click(".todo-repeat-picker__cancel");
  await waitFor(() => readSeries()?.repeat?.kind === "daily", "cancelling discards the draft and keeps the series");
  // Apply the stop for real.
  await click(rowRepeatButton);
  await click(`${repeatKind}:first-child`);
  await click(".todo-repeat-picker__apply");
  await waitFor(() => readSeries()?.id === seriesId && !readSeries()?.repeat, "applying off retains the next one-off");
  await waitFor(() => Boolean(instance()?.querySelector(".todo-repeat-button:not(.todo-repeat-button--on)")), "the off button remains on the same row");
  await click(rowRepeatButton);
  check(document.querySelector(`${repeatKind}:first-child`)?.getAttribute("aria-pressed") === "true", "the off choice is selected");
  await click(`${repeatKind}:nth-child(3)`);
  await click(".todo-repeat-picker__apply");
  await waitFor(() => readSeries()?.id === seriesId && readSeries()?.repeat?.kind === "weekly" &&
    readSeries()?.date === addDays(today, 7), "the completed row restarts its retained series as weekly");
  check(readTodos().filter((item) => item.id === instanceId && item.completed).length === 1, "restarting preserves one completed occurrence");
  await update(() => {
    const key = "fly-island-scheduled-todos";
    const scheduled = JSON.parse(localStorage.getItem(key) ?? "[]") as { id: string }[];
    localStorage.setItem(key, JSON.stringify(scheduled.map((todo) => todo.id === seriesId
      ? { ...todo, date: addDays(today, 1), repeat: { kind: "daily", interval: 3 } } : todo)));
    window.dispatchEvent(new StorageEvent("storage", { key }));
  });
  await click(rowRepeatButton);
  const anchoredPreview = document.querySelector(".todo-repeat-fields__preview")?.textContent;
  await click(".todo-repeat-picker__apply");
  check(readSeries()?.date === addDays(today, 1), "confirming an unchanged rule keeps its anchored date");
  const regressions = [
    [carriedOriginal, "a regular todo still rolls over after its repeat is stopped"],
    [upcomingLabel === tomorrowLabel, "Upcoming shows tomorrow as soon as today's occurrence is generated"],
    [anchoredPreview?.includes("明天"), "the unchanged three-day rule previews its actual next date"],
  ] as const;
  for (const [passed, label] of regressions) checks.push(`${passed ? "PASS" : "FAIL"} ${label}`);
  await update(() => root.unmount());
  document.documentElement.dataset.testResult = regressions.every(([passed]) => passed) ? "passed" : "failed";
} catch (error) {
  checks.push(`FAIL ${String(error)}`);
  document.documentElement.dataset.testResult = "failed";
}
document.getElementById("results")!.textContent = checks.join("\n");
