import { Bell, Clipboard, CloudSun, FolderInput, History, Languages, LayoutGrid, ListChecks, Music2, Puzzle, Timer, type LucideIcon } from "lucide-react";
import { NotebookBatteryIcon } from "../battery/NotebookBatteryIcon";
import { PLUGIN_PANEL_ICONS } from "../plugins/panel";
import type { LocaleCode, Translations } from "../../i18n";
import { isPluginBarPage, type BarPluginPage } from "./barRegistry";
import type { BuiltinPageDot, HeaderPage } from "./types";

export const PAGE_ICONS: Record<BuiltinPageDot, LucideIcon> = {
  todo: ListChecks,
  music: Music2,
  clipboard: Clipboard,
  shelf: FolderInput,
  translation: Languages,
  // The notebook battery keeps the mark its card and its settings entry use; the plain cell
  // outline belongs to "设备电量与音频".
  battery: NotebookBatteryIcon,
  offWorkCountdown: Timer,
  history: History,
  forecast: CloudSun,
  qq: Bell,
};

export const DRAWER_ICON = LayoutGrid;
type PluginVisual = Pick<BarPluginPage, "page" | "name" | "icon">;

export function barPageClass(page: HeaderPage) {
  return page === "qq" ? "messages" : page === "plugins" ? "plugins" : isPluginBarPage(page) ? "plugin" : page;
}

/** The shared plugin tasks page wears a plugin's own mark when one plugin publishes it. */
export function barPageVisual(page: HeaderPage, plugins: readonly PluginVisual[], t: Translations, locale: LocaleCode) {
  if (page === "plugins") return { Icon: Puzzle, label: t.plugins.title };
  if (isPluginBarPage(page)) {
    const plugin = plugins.find((item) => item.page === page);
    return { Icon: plugin ? PLUGIN_PANEL_ICONS[plugin.icon] : Puzzle, label: plugin?.name[locale === "zh-CN" ? "zh-CN" : "en"] ?? page.slice("plugin:".length) };
  }
  return { Icon: PAGE_ICONS[page], label: page === "qq" ? t.messages.title : t.island.pageNames[page] };
}
