import { KeyRound } from "lucide-react";
import { useLocale, useTranslation } from "../../i18n";
import type { PluginSetting } from "./api";
import "./PluginSetupNotice.css";

/**
 * The unconfigured state of a plugin's page: the secret fields the host is waiting for, where
 * each one comes from (the manifest's own description), and the way into this plugin's settings —
 * instead of a bare "no tasks" line that leaves the reader without a next step.
 */
export function PluginSetupNotice({ name, fields, onOpenSettings }: {
  name: { "zh-CN": string; en: string };
  fields: readonly PluginSetting[];
  onOpenSettings?: () => void;
}) {
  const { locale } = useLocale();
  const pluginLocale = locale === "zh-CN" ? "zh-CN" : "en";
  const t = useTranslation().plugins;
  return (
    <div className="plugin-setup" role="note">
      <p className="plugin-setup__title">
        <KeyRound size={14} strokeWidth={2.2} aria-hidden="true" />
        {t.setupTitle(name[pluginLocale])}
      </p>
      {fields.length > 0 && (
        <ul className="plugin-setup__fields">
          {fields.map((field) => (
            <li key={field.key} className="plugin-setup__field">
              <span className="plugin-setup__label">{field.label[pluginLocale]}</span>
              {field.description && <span className="plugin-setup__hint">{field.description[pluginLocale]}</span>}
            </li>
          ))}
        </ul>
      )}
      <p className="plugin-setup__hint">{t.setupHint}</p>
      {onOpenSettings && (
        <button className="plugin-setup__open" type="button" onClick={onOpenSettings}>{t.setupOpen}</button>
      )}
    </div>
  );
}
