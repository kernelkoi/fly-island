import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { mockIPC } from "@tauri-apps/api/mocks";
import { I18nProvider, LOCALE_STORAGE_KEY, TRANSLATIONS } from "../../src/i18n";
import { ExternalPluginGroup } from "../../src/windows/settings/PluginSettingsGroup";
import { refreshPlugins } from "../../src/features/plugins/usePlugins";
import type { InstalledPlugin, PluginManifest } from "../../src/features/plugins/api";
import manifestJson from "../../plugins/dida365/fly-island-plugin.json";
import "../../src/styles/tokens.css";
import "../../src/styles/base.css";
import "../../src/windows/settings/LayoutEditor.css";

Object.assign(globalThis, { isTauri: true, IS_REACT_ACT_ENVIRONMENT: true });
const locale = new URLSearchParams(location.search).get("lang") === "en" ? "en" : "zh-CN";
localStorage.setItem(LOCALE_STORAGE_KEY, locale);
const t = TRANSLATIONS[locale].settings.plugins;
const manifest = { ...manifestJson, settings: manifestJson.settings.map((setting) => ({ ...setting, options: "options" in setting ? setting.options : [] })) } as PluginManifest;
const installed: InstalledPlugin = { manifest, enabled: true, development: true, directory: "", settings: { interval: "180" } };
let configured = true;
let tokenSaved = true;
const saves: { key: string; value: unknown }[] = [];
mockIPC((command, payload) => {
  const args = (payload ?? {}) as Record<string, unknown>;
  if (command === "get_plugins") return structuredClone({
    registry: { developerMode: true, indexUrl: "", installed: { dida365: installed } },
    live: { dida365: { status: "running", settingsConfigured: configured, settingsPreviews: configured ? { token: "abcd****1a2b" } : {}, quota: [], sessions: [], notifications: [] } },
  });
  if (command === "set_plugin_setting") {
    saves.push({ key: String(args.key), value: args.value });
    tokenSaved = args.key === "token" && args.value !== "";
    configured = tokenSaved;
    return null;
  }
  if (command === "run_plugin_action") return null;
  return null;
}, { shouldMockEvents: true });
const fixture = document.getElementById("fixture")!;
const root = createRoot(fixture);
const results: string[] = [];
const check = (condition: unknown, label: string) => { if (!condition) throw new Error(label); results.push(`PASS ${label}`); };
const buttons = () => [...fixture.querySelectorAll<HTMLButtonElement>("button")];
const button = (label: string) => buttons().find((item) => item.textContent === label || item.getAttribute("aria-label") === label);
const click = (element: HTMLElement) => act(async () => { element.click(); });
const render = () => act(async () => {
  await refreshPlugins();
  root.render(<StrictMode><I18nProvider><ExternalPluginGroup plugin={{ id: "dida365", category: "plugin:dida365", actionsCategory: "plugin:dida365", standalone: true, external: installed }} external={installed} page="plugin:dida365" /></I18nProvider></StrictMode>);
});
try {
  await render();
  check(!!button(t.removeSecret), "The saved TickTick token gets a visible delete action");
  await click(button(t.removeSecret)!);
  check(!button(t.removeSecret) && !!fixture.querySelector(".plugin-secret__confirm")?.textContent?.includes(t.confirmRemoveSecret)
    && tokenSaved, "Deleting asks for confirmation first and does not touch the credential yet");
  await click(button(t.cancelRemoveSecret)!);
  check(!!button(t.removeSecret) && tokenSaved, "Cancelling keeps the token");
  await click(button(t.removeSecret)!);
  await click(button(t.removeSecretConfirm)!);
  check(!tokenSaved && !configured && !button(t.removeSecret),
    "Confirming removes the token, hides the action and clears the preview");
  await render();
  check(!button(t.removeSecret) && saves.length === 1 && saves[0].key === "token" && saves[0].value === "",
    "The delete writes one empty token setting and stays absent after a refresh");
  await act(async () => { await Promise.resolve(); });
  document.getElementById("results")!.textContent = [...results, "ALL PASS"].join("\n");
  document.documentElement.dataset.testResult = "passed";
} catch (error) {
  await act(async () => { await Promise.resolve(); });
  document.getElementById("results")!.textContent = [...results, `FAIL ${String(error)}`].join("\n");
  document.documentElement.dataset.testResult = "failed";
}
