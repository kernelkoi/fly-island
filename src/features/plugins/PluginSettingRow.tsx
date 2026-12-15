import { useState } from "react";
import { Eye, EyeOff, Trash2 } from "lucide-react";
import { SettingsRow } from "../../components/settings/SettingsRow";
import { SettingsToggleRow } from "../../components/settings/SettingsToggleRow";
import { SettingsInput } from "../../components/settings/SettingsInput";
import { SettingsSelect } from "../../components/settings/SettingsSelect";
import { SettingsChoice } from "../../components/settings/SettingsChoice";
import { SettingsLinkButton } from "../../components/settings/SettingsLinkButton";
import { useLocale, useTranslation } from "../../i18n";
import type { PluginSetting } from "./api";
import { secretFieldHint } from "./pluginSettings";
import { PluginNumberSettingRow } from "./PluginNumberSettingRow";
import "./PluginSettingRow.css";

export function PluginSettingRow({ setting, value, configured = false, preview, disabled, onSave }: {
  setting: PluginSetting;
  value: boolean | string;
  /** Every secret of this plugin is stored; the host never sends the values themselves. */
  configured?: boolean;
  /** The stored secret with its middle hidden, for the field's placeholder. */
  preview?: string;
  disabled: boolean;
  onSave: (value: boolean | string) => void;
}) {
  const { locale } = useLocale();
  const pluginLocale = locale === "zh-CN" ? "zh-CN" : "en";
  const t = useTranslation().settings.plugins;
  const [draft, setDraft] = useState(String(value));
  const title = setting.label[pluginLocale];
  // The manifest explains its own settings; the host reads that line instead of a per-plugin string.
  const description = setting.description?.[pluginLocale];
  if (setting.type === "number") return <PluginNumberSettingRow title={title} description={description} value={String(value)} min={setting.min ?? 0} max={setting.max ?? 0} disabled={disabled} onSave={onSave} />;
  if (setting.type === "toggle") return <SettingsToggleRow title={title} description={description} checked={value === true} disabled={disabled} onChange={onSave} />;
  if (setting.type === "select") return <SettingsRow title={title} description={description} control={<SettingsSelect value={String(value)} options={setting.options.map((o) => ({ value: o.value, label: o.label[pluginLocale] }))} ariaLabel={title} disabled={disabled} onChange={onSave} />} />;
  // Two or three options side by side, the same control as General → how the island opens.
  if (setting.type === "choice") return <SettingsRow title={title} description={description} control={<SettingsChoice value={String(value)} options={setting.options.map((o) => ({ value: o.value, label: o.label[pluginLocale] }))} ariaLabel={title} disabled={disabled} onChange={onSave} />} />;
  if (setting.type === "secret") return <PluginSecretRow title={title} description={description} configured={configured} preview={preview} disabled={disabled} onSave={onSave} />;
  return <SettingsRow title={title} description={description} control={<SettingsLinkButton disabled={disabled || draft === String(value)} onClick={() => onSave(draft)}>{t.save}</SettingsLinkButton>}>
    <SettingsInput aria-label={title} type="text" autoComplete="off" value={draft} disabled={disabled} onChange={(event) => setDraft(event.target.value)} />
  </SettingsRow>;
}

/**
 * A secret field. The host keeps the value in the OS credential store and only tells us whether
 * every secret of the plugin is set, so a stored value can never be written back here: a saved
 * row shows the host's mask (or a neutral "Saved" when it has none), and the eye only reveals
 * what is being typed. Saving an empty draft stores nothing, so removing a stored secret is the
 * explicit Clear button.
 */
function PluginSecretRow({ title, description, configured, preview, disabled, onSave }: {
  title: string;
  description?: string;
  configured: boolean;
  preview?: string;
  disabled: boolean;
  onSave: (value: boolean | string) => void;
}) {
  const t = useTranslation().settings.plugins;
  const [draft, setDraft] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const saved = configured && draft === "";
  const hint = secretFieldHint(configured, preview, { saved: t.saved, prompt: t.secret });
  const reset = () => { setDraft(""); setRevealed(false); setConfirmRemove(false); };
  const remove = () => { onSave(""); reset(); };
  const control = configured
    ? confirmRemove
      ? <span className="plugin-secret__confirm" role="alert">{t.confirmRemoveSecret}{" "}
        <button type="button" className="plugin-secret__confirm-yes" disabled={disabled} onClick={remove}>{t.removeSecretConfirm}</button>
        <button type="button" className="plugin-secret__confirm-no" disabled={disabled} onClick={() => setConfirmRemove(false)}>{t.cancelRemoveSecret}</button>
      </span>
      : <>
        <button type="button" className="plugin-secret__remove" disabled={disabled} aria-label={t.removeSecret} title={t.removeSecret} onClick={() => setConfirmRemove(true)}><Trash2 size={14} aria-hidden="true" />{t.removeSecret}</button>
        <SettingsLinkButton disabled={disabled || draft.trim() === ""} onClick={() => { onSave(draft); reset(); }}>{t.save}</SettingsLinkButton>
      </>
    : <SettingsLinkButton disabled={disabled || draft.trim() === ""} onClick={() => { onSave(draft); reset(); }}>{t.save}</SettingsLinkButton>;
  return <SettingsRow title={title} description={description} control={control}>
    <div className="plugin-secret__field">
      <SettingsInput
        aria-label={title}
        type={revealed ? "text" : "password"}
        autoComplete="off"
        title={saved ? hint : undefined}
        value={draft}
        disabled={disabled}
        placeholder={saved ? hint : t.secret}
        onChange={(event) => setDraft(event.target.value)}
      />
      <button
        type="button"
        className="plugin-secret__visibility"
        disabled={disabled}
        aria-label={revealed ? t.hide : t.show}
        title={revealed ? t.hide : t.show}
        onClick={() => setRevealed((current) => !current)}
      >
        {revealed ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
      </button>
    </div>
  </SettingsRow>;
}
