import { getExpandedIslandHeight, type ExpandedHeightInput } from "./expandedHeight";
import { TODO_DATE_PICKER_EXPANDED_ISLAND_HEIGHT } from "./layout";
import type { PluginPageInfo } from "./features";

type PanelHeightInput = Omit<ExpandedHeightInput, "pluginPanel" | "forecastDays"> & {
  /** True while the todo date picker is open on the todo page. */
  pickerOpen: boolean;
  /** The plugin page open, if any; its page fits the entries and buttons the plugin reports. */
  pluginPage?: PluginPageInfo;
  forecastDays: number;
};

/** The island's expanded height: the taller of the todo date picker and the open page's panel. */
export function getIslandExpandedHeight({ pickerOpen, pluginPage, ...input }: PanelHeightInput) {
  return Math.max(pickerOpen && input.page === "todo" ? TODO_DATE_PICKER_EXPANDED_ISLAND_HEIGHT : 0, getExpandedIslandHeight({
    ...input,
    pluginPanel: pluginPage
      ? { rows: pluginPage.rows, actions: pluginPage.actions, note: pluginPage.note, snooze: pluginPage.snooze, home: pluginPage.home, icons: pluginPage.icons, editing: pluginPage.editing, editorHeight: pluginPage.editorHeight }
      : undefined,
  }));
}
