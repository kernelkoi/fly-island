import { SettingsGroup } from "../../components/settings/SettingsGroup";
import { SettingsRow } from "../../components/settings/SettingsRow";
import { SettingsSelect } from "../../components/settings/SettingsSelect";
import { SettingsToggleRow } from "../../components/settings/SettingsToggleRow";
import { PLUGIN_SORT_MODES, type PluginSortMode } from "../../features/plugins/pluginSort";
import { PLUGIN_FILTER_SORT_CONTROLS } from "../../features/plugins/task-controls/storage";
import { setPluginTaskControl, usePluginTaskControls } from "../../features/plugins/usePluginTaskControls";
import { setPluginViewDefault, usePluginViewDefault } from "../../features/plugins/usePluginViewDefault";
import { useTranslation } from "../../i18n";

/**
 * The page's filter and sort controls, kept in one compact group: the switches that decide which
 * of them the island's task page shows, and — under the sort switch — the order every open of the
 * page starts from. Turning a switch off only hides that control; the saved default sort stays,
 * so turning sort back on shows the same choice again.
 */
export function PluginFilterSortSettings({ pluginId }: { pluginId: string }) {
  const translation = useTranslation();
  const t = translation.settings.plugins.filtersSort;
  const labels = translation.settings.plugins.taskControls.labels;
  const sortModes = translation.plugins.sortModes;
  const controls = usePluginTaskControls(pluginId);
  const view = usePluginViewDefault(pluginId);
  return <SettingsGroup title={t.title} footer={t.hint}>
    {PLUGIN_FILTER_SORT_CONTROLS.map((control) =>
      <SettingsToggleRow key={control} title={labels[control]} checked={controls[control]}
        onChange={(enabled) => setPluginTaskControl(pluginId, control, enabled)} />)}
    {controls.sort && <SettingsRow indent title={t.defaultSort} description={t.defaultSortHint} control={
      <SettingsSelect value={view.sort} ariaLabel={t.defaultSort}
        options={PLUGIN_SORT_MODES.map((mode) => ({ value: mode, label: sortModes[mode].label }))}
        onChange={(sort: PluginSortMode) => setPluginViewDefault(pluginId, { ...view, sort })} />
    } />}
  </SettingsGroup>;
}
