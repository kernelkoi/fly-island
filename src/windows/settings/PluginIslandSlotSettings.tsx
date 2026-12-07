import { SettingsGroup } from "../../components/settings/SettingsGroup";
import { SettingsToggleRow } from "../../components/settings/SettingsToggleRow";
import { setPluginViewDefault, usePluginViewDefault } from "../../features/plugins/usePluginViewDefault";
import { useTranslation } from "../../i18n";

/**
 * A plugin's card for its collapsed-island slot: only whether the icon shows. What it counts is
 * the default view on the card above, so the two never drift into different filters.
 */
export function PluginIslandSlotSettings({ pluginId, onPreview }: { pluginId: string; onPreview?: () => void }) {
  const t = useTranslation().settings.plugins.islandSlot;
  const view = usePluginViewDefault(pluginId);
  return <SettingsGroup title={t.title} footer={t.hint}>
    <SettingsToggleRow title={t.show} description={t.description} checked={view.show}
      onChange={(show) => { setPluginViewDefault(pluginId, { ...view, show }); onPreview?.(); }} />
  </SettingsGroup>;
}
