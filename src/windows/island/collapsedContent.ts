import type { QuotaAlert } from "../../features/agent-status/quotaAlerts";
import { quotaAlertText } from "../../features/agent-status/QuotaAlertPopup";
import type { RunningAgent } from "../../features/agent-status/session";
import type { BatteryAlert } from "../../features/device-battery/lowBattery";
import type { LyricLine } from "../../features/media/lyrics/lrc";
import { collapsedMessageText, type MessagePreview } from "../../features/messages/messagePreview";
import type { PluginFocusController } from "../../features/plugins/pluginFocus";
import type { TodoTimer } from "../../features/todos/timer";
import { useTranslation } from "../../i18n";
import { rainAlertText, type RainAlert } from "../../features/weather";
import type { CollapsedContent } from "./useCollapsedTodo";

type Translation = ReturnType<typeof useTranslation>;

/**
 * What decides the collapsed island's text and its width, assembled from the island's own state:
 * the lyric line, the running agents, the todo timers, and the alert or message notice that takes
 * the text's place. The alerts come in the order they were added: usage quota, low battery, rain.
 * `realPreview` is false for the settings sample preview, which has no close button to make room for.
 */
export function collapsedContent({ lyricsPlaying, collapsedLyrics, lyricsPreview, todoIconPreview, widthPreview, centeredClockPreview,
  agentActive, runningAgents, agentPeekAllowed, coverWanted, timer, activeIds, timers, pluginFocus,
  quotaAlert, batteryAlert, rainAlert, preview, realPreview, collapsed, t }: {
  lyricsPlaying: boolean;
  collapsedLyrics: LyricLine[] | null | undefined;
  lyricsPreview: boolean;
  todoIconPreview: boolean;
  widthPreview: number | undefined;
  centeredClockPreview: boolean;
  agentActive: boolean;
  runningAgents: readonly RunningAgent[];
  agentPeekAllowed: boolean;
  coverWanted: boolean;
  timer: TodoTimer | null;
  activeIds: string[];
  timers: TodoTimer[];
  pluginFocus: PluginFocusController | null;
  quotaAlert: QuotaAlert | null;
  batteryAlert: BatteryAlert | null;
  rainAlert: RainAlert | null;
  preview: MessagePreview | null;
  realPreview: boolean;
  /** False while the island is expanded or tucked, where no preview shows. */
  collapsed: boolean;
  t: Translation;
}): CollapsedContent {
  return {
    lyricsPlaying,
    lyricsAvailable: Boolean(collapsedLyrics?.some((line) => line.text.trim())),
    lyricsPreview,
    todoIconPreview,
    widthPreview,
    centeredClockPreview,
    agentActive,
    runningAgents,
    agentPeekAllowed,
    coverWanted,
    timer,
    activeIds,
    timers,
    pluginFocus,
    // The extra is the source icon and the spacing round the sender's dot, the code's button
    // and, for a real preview, the close button beside it.
    notice: collapsed && preview ? {
      text: collapsedMessageText(preview, t.messages),
      extraWidth: (preview.otpCode ? 140 : 30) + (realPreview ? 30 : 0),
    } : null,
    alertText: quotaAlert ? quotaAlertText(quotaAlert, t.agent.quota)
      : batteryAlert ? t.deviceBattery.lowAlert(batteryAlert.name, batteryAlert.percent)
        : rainAlert ? rainAlertText(rainAlert, t.forecast, t.settings.plugins.clockWeather.conditions) : null,
  };
}
