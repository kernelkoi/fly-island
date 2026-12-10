import { isUpdateTodo } from "../../features/todos/updateTodo";
import { useMemo, useState } from "react";
import { useClockWeather, useCurrentWeather } from "../../features/weather";
import { useCollapsedChrome } from "./useCollapsedChrome";
import { fitClockWeather } from "../../features/weather";
import { idleTextDisplay } from "../../features/appearance/idleText";
import { isCenteredClockPosition } from "../../features/appearance/collapsedLayout";
import type { CollapsedItem, IslandSettings } from "../../features/appearance/types";
import type { TodoItem } from "../../features/todos/types";
import { formatTodoCountdown, type TodoTimer } from "../../features/todos/timer";
import type { PluginFocusController } from "../../features/plugins/pluginFocus";
import { useLocale, useTranslation } from "../../i18n";
import { formatCenteredClock, useCenteredClock } from "../../features/centered-clock";
import { useTodoRotation } from "./useIslandAutomation";
import { getCollapsedTextUnits } from "../../utils/text";
import { clamp } from "../../utils/number";
import { collapsedWidthTarget, type CollapsedWidthContent } from "./collapsedWidth";
import { nextCollapsedItem, resolveCollapsedItem } from "./collapsedItem";
import { selectRotatingTodos } from "../../features/todos/todoRotation";
import type { RunningAgent } from "../../features/agent-status/session";
import { useAgentPeek } from "./useAgentPeek";
import type { TodoRotationDisplay } from "./CollapsedTodoContent";

// Stands in for the agent icon (16px plus gap) when sizing the island for a session title.
const AGENT_ICON_TEXT = "MM";
// The default reserves a stable text area while letting status slots add their own width.
const LYRICS_WIDTH_TEXT = "♪".repeat(24);
const NO_RUNNING_AGENTS: readonly RunningAgent[] = [];
// The 20px cover and the gap after it.
const ARTWORK_WIDTH = 28;
// An alert's icon and the spacing round its parts.
const ALERT_CHROME = 30;
// A countdown pill beside the todo title: gap, padding and about 7px a digit (12px a CJK glyph).
function timerPillWidth(text: string, fontScale: number) {
  return 20 + fontScale * [...text].reduce((width, char) => width + (/[⺀-￿]/.test(char) ? 12 : 7), 0);
}

/**
 * What the collapsed island shows: a running agent's session title (`agentTitle`), the lyric
 * line while a song plays (`lyricsPlaying`), or for todos the active (or rotating) todo title,
 * otherwise the pending count; whichever comes first in Settings → Appearance → Collapsed island
 * of those that have something to show (`collapsedItem`); a todo only claims its rank once one is
 * started (pickCollapsedItem). The wheel can choose another; an agent task that starts then shows
 * for a moment over that choice (`peekedAgent`, useAgentPeek). Also the width that needs, with room
 * for the artwork beside a lyric line or a todo.
 */
/** What decides the collapsed island's text and the width it needs (useCollapsedTodo's options). */
export type CollapsedContent = {
  lyricsPlaying?: boolean; coverWanted?: boolean; timer?: TodoTimer | null; activeIds?: string[]; timers?: TodoTimer[];
  lyricsAvailable?: boolean; lyricsPreview?: boolean; todoIconPreview?: boolean; agentActive?: boolean;
  centeredClockPreview?: boolean; widthPreview?: number;
  notice?: CollapsedWidthContent | null; alertText?: string | null;
  runningAgents?: readonly RunningAgent[]; agentPeekAllowed?: boolean;
  pluginFocus?: PluginFocusController | null;
};

export function useCollapsedTodo(
  todos: TodoItem[],
  activeTodoId: string | null,
  settings: IslandSettings,
  isRotationPaused: boolean,
  agentTitle: string | null = null,
  { lyricsPlaying = false, lyricsAvailable = false, lyricsPreview = false, todoIconPreview = false, centeredClockPreview = false, widthPreview,
    agentActive = false, coverWanted = false, timer = null, activeIds, timers, notice = null, alertText = null, runningAgents = NO_RUNNING_AGENTS, agentPeekAllowed = false, pluginFocus = null }: CollapsedContent = {},
) {
  const t = useTranslation();
  const { locale } = useLocale();
  const clockWeather = useClockWeather();
  const centeredClock = useCenteredClock();
  // Dragged off the island in Settings → Appearance, they take no room and fetch nothing.
  const centeredClockOn = centeredClock.installed && !settings.collapsedHidden.includes("centeredClock")
    && (centeredClock.settings.showTime || centeredClock.settings.showDate);
  const centerClock = isCenteredClockPosition(settings.collapsedLayout);
  const clockOn = clockWeather.installed && clockWeather.settings.showClock && !centeredClockOn
    && !settings.collapsedHidden.includes("clock");
  const weather = useCurrentWeather(clockWeather.installed && clockWeather.settings.showWeather && !settings.collapsedHidden.includes("weather"),
    clockWeather.settings.location);
  // Measure chrome for automatic width, and also while lyrics are active so a newly visible
  // file-shelf badge can expand fixed-width lyrics without squeezing the lyric text.
  const chrome = useCollapsedChrome(settings.collapsedAutoWidth || lyricsPlaying || lyricsPreview, settings.islandFontPercent / 100,
    `${settings.fontFamily}:${settings.localFontFamily}`);
  const regularTodos = useMemo(() => todos.filter((todo) => !isUpdateTodo(todo)), [todos]);
  const pendingTodoIds = useMemo(() => regularTodos.filter((todo) => !todo.completed).map((todo) => todo.id), [regularTodos]);
  const rotationTodos = useMemo(() => selectRotatingTodos(todos, activeIds ?? (activeTodoId ? [activeTodoId] : [])), [todos, activeIds, activeTodoId]);
  const rotationIds = useMemo(() => rotationTodos.map((todo) => todo.id), [rotationTodos]);
  const rotating = settings.rotateTodos && rotationTodos.length > 0;
  const rotatingTodoId = useTodoRotation(
    rotationIds,
    activeTodoId,
    rotating,
    settings.todoRotationSeconds,
    isRotationPaused || settings.todoRotationMode === "scroll",
  );
  const displayedTodoId = rotating && settings.todoRotationMode === "scroll" ? rotationIds[0] : rotatingTodoId;
  const collapsedTimer = timers?.find((round) => round.todoId === displayedTodoId)
    ?? (timer?.todoId === displayedTodoId ? timer : null);
  const todoRotation: TodoRotationDisplay | null = rotating ? {
    ids: rotationIds,
    titles: rotationTodos.map((todo) => todo.title), mode: settings.todoRotationMode,
    timers: rotationTodos.map((todo) => timers?.find((round) => round.todoId === todo.id)
      ?? (timer?.todoId === todo.id ? timer : null)),
    selectedIndex: Math.max(0, rotationIds.indexOf(displayedTodoId ?? "")),
    speed: settings.todoScrollSpeed, paused: isRotationPaused,
  } : null;
  const collapsedTaskTitle = useMemo(() => {
    const activeTodo = todos.find(
      (todo) => todo.id === displayedTodoId && !todo.completed,
    );
    return activeTodo?.title ?? null;
  }, [displayedTodoId, todos]);
  // A plugin task the user started takes the todo slot: the island names the work in hand, and
  // the provider's task is left untouched. It also takes the face from rotation and from a
  // built-in round, so two titles (or two countdowns) never mix on one line.
  const pluginFocusTitle = pluginFocus?.title ?? null;
  const pluginFocusTimer = pluginFocus?.timer ?? null;
  const focusTitle = pluginFocusTitle ?? collapsedTaskTitle;
  const shownTimer = pluginFocusTitle === null ? collapsedTimer : null;
  const shownRotation = pluginFocusTitle === null ? todoRotation : null;
  const pendingTodoCount = pendingTodoIds.length;
  const idleTodoCount = settings.showIdleTodoCount && !focusTitle && regularTodos.length > 0
    ? pendingTodoCount
    : null;
  const previewTodoCount = regularTodos.length > 0 ? pendingTodoCount : 3;
  const collapsedTodoCount = todoIconPreview && !focusTitle ? previewTodoCount : idleTodoCount;
  const available = {
    centeredClock: centeredClockOn,
    agent: agentTitle !== null,
    lyrics: lyricsPlaying,
    todo: focusTitle !== null || collapsedTodoCount !== null,
  };
  const canSwitchTo = { ...available, agent: available.agent && agentActive, lyrics: lyricsPlaying && lyricsAvailable };
  const [choice, setChoice] = useState<CollapsedItem | null>(null);
  const selection = resolveCollapsedItem(settings.collapsedPriority, available, canSwitchTo, choice,
    activeTodoId !== null && pendingTodoIds.includes(activeTodoId), Boolean(timers?.length || timer || pluginFocusTimer));
  if (choice !== selection.choice) setChoice(selection.choice);
  const contentPreview = lyricsPreview ? "lyrics" : todoIconPreview ? "todo" : centeredClockPreview && centeredClockOn ? "centeredClock" : null;
  const { peekedAgent, cancelAgentPeek } = useAgentPeek(runningAgents, {
    allowed: agentPeekAllowed && settings.showCollapsedText && alertText === null && contentPreview === null,
    overChoice: selection.choice !== null && selection.choice !== "agent",
  });
  // A plugin task the user started claims the todo slot outright: an agent session or a lyric
  // line must not push its title (or its countdown) off the face.
  const collapsedItem = pluginFocusTitle !== null || pluginFocusTimer ? "todo" : contentPreview ?? (peekedAgent ? "agent" : selection.item ?? (idleTodoCount === 0 ? "todo" : null));
  const todoBadge = collapsedItem === "todo" ? {
    settings: { style: settings.todoIconStyle, svg: settings.customTodoIconSvg }, count: todoIconPreview ? previewTodoCount : pendingTodoCount,
  } : null;
  const shownAgentTitle = peekedAgent?.title ?? agentTitle;
  const switchCollapsedItem = (direction: 1 | -1) => {
    if (!settings.showCollapsedText) return;
    // The wheel ends a peek and goes on from the user's own choice.
    cancelAgentPeek();
    const next = nextCollapsedItem(settings.collapsedPriority, canSwitchTo, selection.item, direction);
    if (next !== null) setChoice(next);
  };
  const idleDisplay = idleTextDisplay(settings, {
    itemShown: collapsedItem !== null,
    pendingLine: collapsedItem === "todo" && !focusTitle && collapsedTodoCount !== null,
  });
  const fontScale = settings.islandFontPercent / 100;
  const content = useMemo(() => {
    // A fixed width for the whole round; ticking digits never resize the native window. A plugin
    // focus owns the line, so the built-in rounds and rotation are not measured.
    const visibleTimers = pluginFocusTitle !== null ? [] : rotating && timers ? timers : collapsedTimer ? [collapsedTimer] : [];
    const widestTimer = visibleTimers.reduce<string | null>((widest, round) => {
      const text = round.notified ? t.todo.timeUp : formatTodoCountdown(round.durationMinutes * 60);
      return !widest || text.length > widest.length ? text : widest;
    }, null);
    const restingTodoText = collapsedTodoCount === 0 ? t.island.allTodosDone
      : collapsedTodoCount === null ? null : idleDisplay.pending ?? t.island.pendingTodos(collapsedTodoCount);
    const todoText = rotating && rotationTodos.length && pluginFocusTitle === null
      ? rotationTodos.reduce((widest, todo) => getCollapsedTextUnits(todo.title) > getCollapsedTextUnits(widest) ? todo.title : widest, "")
      : focusTitle ?? restingTodoText;
    const centerText = formatCenteredClock(new Date(2026, 0, 2, 12, 34, 56), centeredClock.settings, locale);
    const showingLyrics = collapsedItem === "lyrics" && (settings.showCollapsedText || lyricsPreview);
    const itemText = collapsedItem === "agent"
      ? AGENT_ICON_TEXT + shownAgentTitle : showingLyrics ? LYRICS_WIDTH_TEXT
      : collapsedItem === "todo" ? todoText : collapsedItem === "centeredClock" ? centerText : null;
    // A focus round's pill is fixed for the round too, so ticks never resize the window.
    const focusPill = pluginFocusTimer && collapsedItem === "todo" && settings.showCollapsedText
      ? timerPillWidth(pluginFocusTimer.notified ? t.todo.timeUp : formatTodoCountdown(pluginFocusTimer.durationMinutes * 60), fontScale)
      : 0;
    return {
      text: collapsedItem === "centeredClock" ? (centerClock ? centerText : "") : settings.showCollapsedText || showingLyrics ? itemText ?? "" : "",
      brand: settings.showCollapsedText ? idleDisplay.brand : null,
      fixedText: showingLyrics,
      preferredWidth: showingLyrics ? settings.collapsedLyricsWidth ?? undefined : undefined,
      extraWidth: (widestTimer && collapsedItem === "todo" && settings.showCollapsedText ? timerPillWidth(widestTimer, fontScale) : 0) + focusPill,
    };
  }, [centerClock, centeredClock.settings, locale, shownAgentTitle, collapsedItem, collapsedTodoCount,
    focusTitle, pluginFocusTitle, pluginFocusTimer, fontScale, settings.showCollapsedText,
    idleDisplay.brand, idleDisplay.pending, t, collapsedTimer, timers, rotating, rotationTodos,
    lyricsPreview, settings.collapsedLyricsWidth]);

  const autoWidth = content.preferredWidth === undefined ? settings.collapsedAutoWidthMax
    : clamp(content.preferredWidth, settings.collapsedAutoWidthMin, settings.collapsedAutoWidthMax);
  const statusFit = fitClockWeather(widthPreview ?? (settings.collapsedAutoWidth ? autoWidth : settings.collapsedWidth),
    clockOn, weather !== null, fontScale);
  const showingLyrics = collapsedItem === "lyrics" && (settings.showCollapsedText || lyricsPreview);
  const coverWidth = coverWanted && showingLyrics ? ARTWORK_WIDTH : 0;
  const uncountedWidth = widthPreview === undefined && showingLyrics ? chrome.shelfWidth : 0;
  const replacement = notice ?? (alertText === null ? null : { text: alertText, extraWidth: ALERT_CHROME });
  const collapsedIslandWidth = collapsedWidthTarget({
    manual: widthPreview ?? settings.collapsedWidth,
    range: widthPreview === undefined && settings.collapsedAutoWidth ? { min: settings.collapsedAutoWidthMin, max: settings.collapsedAutoWidthMax } : null,
    content: { ...content, extraWidth: content.extraWidth + coverWidth, uncountedWidth },
    preview: replacement,
    fontScale, chrome: chrome.width, measure: chrome.measure,
    stageWidth: window.innerWidth, devicePixelRatio: window.devicePixelRatio,
  });
  return {
    collapsedTaskTitle: focusTitle, collapsedTodoCount, todoBadge, collapsedItem, peekedAgent, switchCollapsedItem,
    collapsedIslandWidth, statusFit, idleDisplay, todoRotation: shownRotation, collapsedTimer: shownTimer,
    /** The countdown of the focused plugin task, shown beside its title. */
    pluginFocusTimer,
  };
}
