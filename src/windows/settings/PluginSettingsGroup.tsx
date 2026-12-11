import { Fragment, useState, type ReactNode } from "react";
import { ShieldCheck } from "lucide-react";
import { SettingsGroup } from "../../components/settings/SettingsGroup";
import { SettingsLinkButton } from "../../components/settings/SettingsLinkButton";
import { SettingsRow } from "../../components/settings/SettingsRow";
import { PluginIcon } from "../../features/plugins/PluginIcon";
import { PluginSettingRow } from "../../features/plugins/PluginSettingRow";
import { PluginAudioOutputSettings } from "../../features/plugins/PluginAudioOutputSettings";
import { AUDIO_SETTING_KEYS, hasAudioOutputSettings } from "../../features/plugins/audioOutputs";
import { runPluginAction, setPluginSetting, type InstalledPlugin, type Localized, type PluginManifest } from "../../features/plugins/api";
import { pluginFailureCode, pluginFailureDetail } from "../../features/plugins/errors";
import { visiblePluginSettings } from "../../features/plugins/pluginSettings";
import { hasPluginDefaultViewPreferences, hasPluginIslandSlotPreferences, hasPluginTaskControlPreferences, type NativePluginId } from "../../features/plugins/native/catalog";
import { pluginsOnPage, type PlacedPlugin, type PluginPageCategory } from "../../features/plugins/placement.ts";
import { refreshPlugins, usePlugins } from "../../features/plugins/usePlugins";
import { usePlacedPlugins, usePluginName } from "../../features/plugins/usePlacedPlugins";
import { useLocale, useTranslation } from "../../i18n";
import { PluginDefaultViewSettings } from "./PluginDefaultViewSettings";
import { PluginFilterSortSettings } from "./PluginFilterSortSettings";
import { PluginIslandSlotSettings } from "./PluginIslandSlotSettings";
import { PluginTaskControlsSettings } from "./PluginTaskControlsSettings";
import "./PluginSettingsGroup.css";

/** Where a group's own message belongs once settings and actions are shown as cards. */
type Feedback = { scope: string; error: boolean; text: string };
/** Rows a manifest sorted onto one card: settings first, then the actions that belong beside them. */
type SettingsCard = { key: string; title?: Localized; settings: PluginManifest["settings"]; actions: PluginManifest["actions"] };

/** Who a standalone page belongs to: its mark, what it does, and whether it is running. */
function PluginIntro({ manifest, name, status, anchor }: { manifest: PluginManifest; name: string; status: string; anchor: string }) {
  const t = useTranslation().settings.plugins;
  const { locale } = useLocale();
  const pluginLocale = locale === "zh-CN" ? "zh-CN" : "en";
  return <section className="plugin-group__intro" data-plugin-group={anchor}>
    <span className="plugin-group__intro-icon" aria-hidden="true"><PluginIcon id={manifest.id} icon={manifest.icon} size={30} /></span>
    <div className="plugin-group__intro-text">
      <span className="plugin-group__intro-name">{name}</span>
      <p className="plugin-group__intro-description">{manifest.description[pluginLocale]}</p>
    </div>
    <div className="plugin-group__intro-meta">
      <span className={`plugin-group__status plugin-group__status--${status}`}>
        <span className="plugin-group__status-dot" aria-hidden="true" />{t.status[status] ?? status}
      </span>
      <span className="plugin-group__version">v{manifest.version}</span>
    </div>
  </section>;
}

/** Permissions say what a plugin can reach; on the plugin's own page they stay out of the way. */
function PluginPermissions({ permissions }: { permissions: string[] }) {
  const t = useTranslation().settings.plugins;
  return <details className="plugin-group__permission-details">
    <summary><ShieldCheck size={14} aria-hidden="true" />{t.permissions}</summary>
    <div className="plugin-group__permissions">{permissions.map((permission) =>
      <span key={permission} className="plugin-group__permission">{t.permission[permission] ?? permission}</span>)}</div>
  </details>;
}

/**
 * A packaged plugin's group on the page its settings were declared for: the settings and the
 * action buttons that belong on this page, then its version, state and permissions. A standalone
 * page leads with the plugin's identity; its manifest may pair related settings and actions on
 * named cards, and everything left over keeps the separate actions card.
 */
export function ExternalPluginGroup({ plugin, external, page, onPreview }: { plugin: PlacedPlugin; external: InstalledPlugin; page: PluginPageCategory; onPreview?: () => void }) {
  const t = useTranslation().settings.plugins;
  const { locale } = useLocale();
  const pluginLocale = locale === "zh-CN" ? "zh-CN" : "en";
  const { live } = usePlugins();
  const name = usePluginName()(plugin);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const { manifest } = external;
  const home = plugin.category === page;
  // A plugin with its own island page offers its actions there.
  const actions = plugin.actionsCategory === page && !manifest.contributes.includes("panel") ? manifest.actions : [];
  const audioOutputs = home && hasAudioOutputSettings(plugin.id, manifest);
  const settings = home ? visiblePluginSettings(manifest.settings, external.settings).filter((setting) =>
    !audioOutputs || !AUDIO_SETTING_KEYS.some((key) => key === setting.key)) : [];
  // A group that would only repeat the version belongs to the plugin's main page.
  if (!home && actions.length === 0) return null;
  const status = live[plugin.id]?.status ?? "stopped";
  const perform = async (action: () => Promise<unknown>, block: boolean, scope: Feedback["scope"], done?: string, failed?: string) => {
    if (block) setBusy(true);
    setFeedback(null);
    try { await action(); await refreshPlugins(); if (done) setFeedback({ scope, error: false, text: done }); }
    catch (failure) {
      const code = pluginFailureCode(failure);
      const detail = code ? t.market.failure[code] : pluginFailureDetail(failure) ?? t.market.operationFailed(name);
      // An action with a name of its own says what failed; the provider's detail follows it.
      setFeedback({ scope, error: true, text: failed ? `${failed} · ${detail}` : detail });
    }
    finally { if (block) setBusy(false); }
  };
  const feedbackNode = (scope?: Feedback["scope"]) => feedback && (scope === undefined || feedback.scope === scope)
    ? <span className="plugins-settings__error" role={feedback.error ? "alert" : "status"}>{feedback.text}</span>
    : undefined;
  // Wireless battery's speaker / headset bindings are a host control, not a manifest setting row.
  const audioOutputsNode = audioOutputs && <PluginAudioOutputSettings plugin={external} active={external.enabled && live[plugin.id]?.status === "running"} disabled={busy}
    onSave={(key, value) => { void perform(() => setPluginSetting(plugin.id, key, value), true, "settings"); }} />;
  const previews = live[plugin.id]?.settingsPreviews;
  const settingRow = (setting: PluginManifest["settings"][number], scope: string) => {
    // A secret never travels through the settings snapshot: its row gets the host's mask only, so
    // no stored, default or developer-written value can appear in the field.
    const secret = setting.type === "secret";
    const value = secret ? "" : external.settings[setting.key] ?? setting.default;
    const keyPart = secret ? "secret" : setting.type === "number" ? "number" : JSON.stringify(external.settings[setting.key]);
    return <PluginSettingRow
      key={`${plugin.id}/${setting.key}/${keyPart}`}
      setting={setting} value={value} preview={previews?.[setting.key]}
      configured={live[plugin.id]?.settingsConfigured === true} disabled={busy}
      onSave={(next) => { void perform(() => setPluginSetting(plugin.id, setting.key, next), setting.type !== "number", scope); }} />;
  };
  const actionRow = (action: PluginManifest["actions"][number], scope: string) => <SettingsRow key={action.id} title={action.label[pluginLocale]} control={
    <SettingsLinkButton disabled={busy} ariaLabel={action.label[pluginLocale]}
      onClick={() => { void perform(() => runPluginAction(plugin.id, action.id), true, scope, action.done?.[pluginLocale] ?? t.actionDone, action.failed?.[pluginLocale]); }}>{t.runAction}</SettingsLinkButton>} />;
  const settingsRows = settings.map((setting) => settingRow(setting, "settings"));
  // A manifest may sort related settings and actions onto named cards; actions without one keep
  // the separate actions card below.
  const cards: SettingsCard[] = [];
  const cardFor = (title?: Localized) => {
    const key = title ? `${title["zh-CN"]}\u0000${title.en}` : "";
    let card = cards.find((entry) => entry.key === key);
    if (!card) { card = { key, title, settings: [], actions: [] }; cards.push(card); }
    return card;
  };
  for (const setting of settings) cardFor(setting.card).settings.push(setting);
  for (const action of actions) if (action.card) cardFor(action.card).actions.push(action);
  const looseActions = actions.filter((action) => !action.card);
  const actionRows = looseActions.map((action) => actionRow(action, "actions"));
  const canFilterSort = home && hasPluginTaskControlPreferences(plugin.id) && hasPluginDefaultViewPreferences(plugin.id);
  const taskControls = home && hasPluginTaskControlPreferences(plugin.id) && <PluginTaskControlsSettings pluginId={plugin.id} hideFilterSort={canFilterSort} />;
  const defaultView = home && hasPluginDefaultViewPreferences(plugin.id) && <PluginDefaultViewSettings pluginId={plugin.id} onPreview={onPreview} />;
  const filterSort = canFilterSort && <PluginFilterSortSettings pluginId={plugin.id} />;
  const islandSlot = home && hasPluginIslandSlotPreferences(plugin.id) && <PluginIslandSlotSettings pluginId={plugin.id} onPreview={onPreview} />;
  // The page title already names a standalone plugin, so it opens with the plugin's identity
  // instead of repeating the name, and its actions sit in a card of their own.
  if (plugin.standalone) return <>
    <PluginIntro manifest={manifest} name={name} status={status} anchor={plugin.id} />
    {cards.map((card) => {
      const scope = card.key || "settings";
      return <SettingsGroup key={card.key} title={card.title?.[pluginLocale]} footer={feedbackNode(scope)}>
        {card.settings.map((setting) => settingRow(setting, scope))}
        {card.actions.map((action) => actionRow(action, scope))}
      </SettingsGroup>;
    })}
    {actionRows.length > 0 && <SettingsGroup title={t.actions} footer={feedbackNode("actions")}>{actionRows}</SettingsGroup>}
    {audioOutputsNode}
    {defaultView}
    {filterSort}
    {islandSlot}
    {taskControls}
    {manifest.permissions.length > 0 && <PluginPermissions permissions={manifest.permissions} />}
  </>;
  return <>
    <SettingsGroup anchor={plugin.id} title={name}
      icon={<PluginIcon id={plugin.id} size={16} panelIcon={manifest.panel?.icon} />} footer={feedbackNode()}>
      {settingsRows}
      {audioOutputsNode}
      {actions.map((action) => actionRow(action, "actions"))}
      {home && <SettingsRow description={`${manifest.version} · ${t.status[status] ?? ""}`}
        title={<span className="plugin-group__permissions"><ShieldCheck size={14} aria-hidden="true" />{t.permissions}</span>}>
        <div className="plugin-group__permissions">{manifest.permissions.map((permission) =>
          <span key={permission} className="plugin-group__permission">{t.permission[permission] ?? permission}</span>)}</div>
      </SettingsRow>}
    </SettingsGroup>
    {taskControls}
    {defaultView}
    {filterSort}
    {islandSlot}
  </>;
}

/**
 * The groups of the plugins that declared this page, in catalog order and after the page's own
 * groups. Built-in plugins have no manifest, so the page that hosts them draws their group.
 */
export function PluginPageGroups({ page, renderNative, onPreview }: {
  page: PluginPageCategory;
  renderNative?: (id: NativePluginId) => ReactNode;
  onPreview?: () => void;
}) {
  const placed = usePlacedPlugins();
  return <>{pluginsOnPage(placed, page).map((plugin) => plugin.external
    ? <ExternalPluginGroup key={plugin.id} plugin={plugin} external={plugin.external} page={page} onPreview={onPreview} />
    : <Fragment key={plugin.id}>{renderNative?.(plugin.native)}</Fragment>)}</>;
}
