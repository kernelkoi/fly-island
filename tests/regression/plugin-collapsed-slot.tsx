// The TickTick (dida365) slot on the collapsed island: the plugin's own open-task count, its place
// in the arrangement, and its own show/hide switch — separate from installing and enabling it.
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import "../../src/styles/tokens.css";
import "../../src/styles/base.css";
import { I18nProvider, LOCALE_STORAGE_KEY } from "../../src/i18n";
import { IslandApp } from "../../src/windows/island/IslandApp";
import { PluginDefaultViewSettings } from "../../src/windows/settings/PluginDefaultViewSettings";
import { LEGACY_ISLAND_SLOT_KEY, PLUGIN_VIEW_STORAGE_KEY } from "../../src/features/plugins/pluginViewDefault";
import { PluginFocusProvider } from "../../src/features/plugins/PluginFocusContext";
import { refreshPlugins } from "../../src/features/plugins/usePlugins";
import { getLocalDateString } from "../../src/utils/date";
import { DEFAULT_MEDIA_STATE } from "../../src/features/media/mediaState";

Object.assign(globalThis, { isTauri: true, IS_REACT_ACT_ENVIRONMENT: true });
const original = new Map(Object.entries(localStorage).filter(([key]) => key.startsWith("fly-island-")));
for (const key of original.keys()) localStorage.removeItem(key);
localStorage.setItem(LOCALE_STORAGE_KEY, "zh-CN");
localStorage.setItem("fly-island-current-date", getLocalDateString());
localStorage.setItem("fly-island-settings", JSON.stringify({
  agentStatusEnabled: false, musicEnabled: false, shelfEnabled: false, mailEnabled: false,
  rotateTodos: false, todoRotationSeconds: 3, autoCollapseSeconds: 0, autoTuck: false,
  expandedScale: 1, carryOverIncompleteTodos: false, todoTimerEnabled: true, todoEnabled: true,
  showCollapsedText: true, collapsedAutoWidth: true,
}));
localStorage.setItem("fly-island-save-directory", "");

const dayFromNow = (offset: number) => {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + offset);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
const manifest = {
  manifest: { id: "dida365", name: { "zh-CN": "滴答清单", en: "TickTick" }, description: { "zh-CN": "滴答清单", en: "TickTick" },
    icon: "ticktick", version: "0.2.7", apiVersion: 1, runtime: { command: "dida365.exe" },
    permissions: ["network", "quota", "sessions"], contributes: ["sessions"], settings: [], actions: [] },
  enabled: true, directory: "plugins/dida365", development: true, settings: {},
};
const task = (id: string, title: string, status: "running" | "completed", listId = "p1", cwd = "工作",
  due = dayFromNow(0), priority = 0) => ({
  id, title, detail: null, kind: "task", due, listId, priority,
  repeat: false, cwd, status, updatedAt: 20, action: `complete.${id}`,
});
// The mock's published rows; the checks change them between the rounds.
let rows = [task("p1:a", "今天要做的活", "running"), task("p1:b", "另一条活", "running"), task("p1:c", "做完的活", "completed")];
const snapshot = {
  registry: { developerMode: true, indexUrl: "", installed: { dida365: manifest } },
  live: { dida365: { status: "running", quota: [], composer: true, notifications: [], sessions: rows } },
};

mockIPC((command) => {
  switch (command) {
    case "show_ready_island": return null;
    case "plugin:window|is_visible": return true;
    case "get_plugins": return { ...snapshot, live: { dida365: { ...snapshot.live.dida365, sessions: rows } } };
    case "get_clipboard_history": return {
      settings: { enabled: false, captureImages: true, maxItems: 100, shortcut: "Ctrl+Shift+V", shortcutEnabled: false }, items: [],
    };
    case "get_file_shelf": return { items: [] };
    case "list_agent_sessions":
    case "agent_sessions_in_front":
    case "agent_approval_pending":
    case "get_qq_mail_state": return [];
    case "get_agent_status": return { codex: { phase: "idle", updatedAt: 0 }, claudeCode: { phase: "idle", updatedAt: 0 }, updatedAt: 0, statusPath: "" };
    case "get_media_state": return DEFAULT_MEDIA_STATE;
    case "get_foreground_fullscreen": return { active: false, onIslandMonitor: false };
    case "set_island_interaction": return "disabled";
    case "get_island_top_attachment": return true;
    case "set_qq_notifications_enabled":
    case "get_qq_notification_state": return { revision: 1, enabled: false, status: "disabled", sessions: [], items: [], error: null };
    case "set_wechat_reminders_enabled":
    case "get_wechat_reminder_state": return { revision: 1, enabled: false, status: "disabled", pending: false, lastAttentionAt: null, messages: [], error: null };
    case "set_translation_shortcut": return "";
    case "updater_configured":
    case "has_translation_secret": return false;
    default: return null;
  }
}, { shouldMockEvents: true });
mockWindows("main");

const root = createRoot(document.getElementById("root")!);
const results = document.getElementById("results")!;
const messages: string[] = [];
function check(condition: unknown, label: string) {
  if (condition) { messages.push(`PASS ${label}`); return; }
  throw new Error(label);
}
const settle = async () => {
  const deadline = performance.now() + 5000;
  while (performance.now() < deadline) {
    await act(async () => { await new Promise<void>((resolve) => requestAnimationFrame(() => resolve())); });
  }
};
const slot = () => document.querySelector<HTMLElement>(".dida365-slot");
const slotText = () => slot()?.querySelector("span")?.textContent ?? "";
const bar = () => document.querySelector<HTMLElement>(".island__collapsed")!;
// The bar's children are the clock-side lanes; the slots sit inside them.
const barOrder = () => [...bar().querySelectorAll<HTMLElement>(".island__status-slot")]
  .filter((node) => node.dataset.collapsedPresence !== "leaving")
  .map((node) => node.firstElementChild?.classList[0]).join();

try {
  await act(async () => root.render(
    <StrictMode><I18nProvider><PluginFocusProvider><IslandApp /></PluginFocusProvider></I18nProvider></StrictMode>,
  ));
  await settle();
  // The plugin publishes three rows, one of them done: the slot shows the two open ones.
  check(slot() !== null && slotText() === "2", `收起岛显示滴答清单的未完成数（${slotText()}）`);
  check(barOrder().includes("dida365-slot"), `滴答清单的位在收起岛上（${barOrder()}）`);
  // It is a real position in the arrangement: the slot sits in its own status box.
  const holder = slot()?.closest<HTMLElement>(".island__status-slot");
  check(holder !== null && holder !== null, "未完成数在自己的状态位里");
  // The width it takes is the island's: it is measured with the rest.
  const island = document.querySelector<HTMLElement>(".island")!;
  const box = island.getBoundingClientRect();
  check([...bar().children].every((child) => {
    const rect = child.getBoundingClientRect();
    return rect.width === 0 || (rect.left >= box.left + 8 && rect.right <= box.right - 8);
  }), "滴答清单的位在岛内");
  // Only the open rows count.
  rows = [task("p1:a", "今天要做的活", "running"), task("p1:c", "做完的活", "completed")];
  await act(async () => { await refreshPlugins(); });
  await settle();
  check(slotText() === "1", `只有一条未完成时显示 1（${slotText()}）`);
  // Nothing open: the slot takes no room at all.
  rows = [task("p1:c", "做完的活", "completed")];
  await act(async () => { await refreshPlugins(); });
  await settle();
  check(slot() === null, "没有未完成任务时不占位");
  // A chosen list counts only that list's open rows, and the slot names it.
  const slotKey = PLUGIN_VIEW_STORAGE_KEY;
  rows = [task("p1:a", "工作一", "running"), task("p2:a", "生活一", "running", "p2", "生活"), task("p2:b", "生活二", "completed", "p2", "生活")];
  localStorage.setItem(slotKey, JSON.stringify({ dida365: { lists: [{ id: "p2", name: "生活" }] } }));
  window.dispatchEvent(new StorageEvent("storage", { key: slotKey }));
  await act(async () => { await refreshPlugins(); });
  await settle();
  check(slotText() === "1", `只统计所选清单的未完成数（${slotText()}）`);
  check(slot()?.getAttribute("title") === "生活", `悬停提示所选清单名（${slot()?.getAttribute("title")}）`);
  // The date and priority filters stack with the list; "today" keeps only today's tasks.
  rows = [
    task("p1:a", "今天的高优先", "running", "p1", "工作", dayFromNow(0), 5),
    task("p1:b", "明天的高优先", "running", "p1", "工作", dayFromNow(1), 5),
    task("p1:c", "明天的低优先", "running", "p1", "工作", dayFromNow(1), 1),
    task("p2:a", "今天的高优先", "running", "p2", "生活", dayFromNow(0), 5),
  ];
  localStorage.setItem(slotKey, JSON.stringify({ dida365: { lists: [{ id: "p1", name: "工作" }], dateFilters: ["today"], priorities: ["high"] } }));
  window.dispatchEvent(new StorageEvent("storage", { key: slotKey }));
  await act(async () => { await refreshPlugins(); });
  await settle();
  check(slotText() === "1", `日期和优先级与清单叠加（${slotText()}）`);
  localStorage.setItem(slotKey, JSON.stringify({ dida365: { lists: [{ id: "p1", name: "工作" }], dateFilters: ["tomorrow"], priorities: [] } }));
  window.dispatchEvent(new StorageEvent("storage", { key: slotKey }));
  await act(async () => { await refreshPlugins(); });
  await settle();
  check(slotText() === "2", `明天的窗口只算明天的任务（${slotText()}）`);
  // Several lists and dates OR their rows; the priority group still ANDs with them.
  localStorage.setItem(slotKey, JSON.stringify({ dida365: {
    lists: [{ id: "p1", name: "工作" }, { id: "p2", name: "生活" }],
    dateFilters: ["today", "tomorrow"], priorities: ["high"],
  } }));
  window.dispatchEvent(new StorageEvent("storage", { key: slotKey }));
  await act(async () => { await refreshPlugins(); });
  await settle();
  check(slotText() === "3", `多个清单与多个日期取并集、再与优先级取交集（${slotText()}）`);
  check(slot()?.getAttribute("title") === "工作, 生活", `悬停提示多个清单名（${slot()?.getAttribute("title")}）`);
  // Old single-list/single-date preferences still read as one pick each.
  localStorage.removeItem(slotKey);
  localStorage.setItem(LEGACY_ISLAND_SLOT_KEY, JSON.stringify({ dida365: { listId: "p2", listName: "生活", dateFilter: "today" } }));
  window.dispatchEvent(new StorageEvent("storage", { key: LEGACY_ISLAND_SLOT_KEY }));
  await act(async () => { await refreshPlugins(); });
  await settle();
  check(slotText() === "1", `旧版单选偏好继续生效（${slotText()}）`);
  // The slot's own switch hides it without switching the plugin off.
  localStorage.removeItem(LEGACY_ISLAND_SLOT_KEY);
  localStorage.setItem(slotKey, JSON.stringify({ dida365: { show: false, lists: [{ id: "p2", name: "生活" }] } }));
  window.dispatchEvent(new StorageEvent("storage", { key: slotKey }));
  await act(async () => { await refreshPlugins(); });
  await settle();
  check(slot() === null, "关闭开关后岛上不再显示图标");
  const settings = document.body.appendChild(document.createElement("div"));
  const settingsRoot = createRoot(settings);
  await act(async () => {
    localStorage.removeItem(slotKey);
    window.dispatchEvent(new StorageEvent("storage", { key: slotKey }));
    settingsRoot.render(<I18nProvider><PluginDefaultViewSettings pluginId="dida365" /></I18nProvider>);
  });
  const buttons = [...settings.querySelectorAll<HTMLButtonElement>(".plugin-default-view-filters__bar button")];
  check(buttons.map((button) => button.textContent).join("/") === "日期/优先级/清单", "三个筛选入口从左到右排列");
  check(buttons.every((button) => getComputedStyle(button).backgroundColor === "rgba(0, 0, 0, 0)"), "筛选入口默认背景透明，不使用系统白色按钮");
  check(!settings.querySelector('.plugin-default-view-filters__choices input[type="checkbox"]'), "初始折叠全部筛选选项");
  await act(async () => buttons[2].click());
  const boxes = [...settings.querySelectorAll<HTMLInputElement>('.plugin-default-view-filters__choices input[type="checkbox"]')];
  check(boxes.length >= 2, "展开清单可选择多个清单");
  await act(async () => boxes[0].click());
  await act(async () => boxes[1].click());
  check(boxes[0].checked && boxes[1].checked && buttons[2].getAttribute("aria-expanded") === "true", "连续勾选保留菜单和已有选择");
  await act(async () => buttons[0].click());
  check(buttons[2].getAttribute("aria-expanded") === "false" && buttons[0].getAttribute("aria-expanded") === "true", "切换到日期时收起清单");
  await act(async () => buttons[0].dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  check(!settings.querySelector('.plugin-default-view-filters__choices input[type="checkbox"]'), "Escape 收起筛选选项");
  // The expanded options follow the light scheme like a settings dropdown, and the mark is the
  // island menu's check rather than a native checkbox.
  document.documentElement.dataset.theme = "light";
  await act(async () => buttons[0].click());
  const menu = settings.querySelector<HTMLElement>(".plugin-default-view-filters__choices")!;
  const dateBoxes = [...menu.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
  check(dateBoxes.length === 5 && dateBoxes[0].checked
    && dateBoxes[0].closest("label")?.textContent === "不限日期", "日期筛选含默认选中的「不限日期」");
  await act(async () => dateBoxes[1].click());
  const pickedBox = [...menu.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')][1];
  check(pickedBox.checked && !menu.querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked,
    "选择具体日期窗口后取消「不限日期」");
  const pickedLabel = pickedBox.closest("label")!;
  const checkMark = pickedLabel.querySelector<HTMLElement>(".plugin-default-view-filters__check");
  check(getComputedStyle(menu).backgroundColor === "rgb(255, 255, 255)", "浅色主题下展开选项使用浅色菜单底色");
  check(getComputedStyle(buttons[0]).color === "rgb(26, 26, 32)", "浅色主题下筛选入口使用深色文字");
  check(getComputedStyle(pickedLabel).color === "rgb(26, 26, 32)" && checkMark !== null && checkMark.querySelector("svg") !== null,
    "勾选项变成深色文字并显示菜单式对勾");
  await act(async () => settingsRoot.unmount());
  settings.remove();
  // The page shares one browser profile with the other regression pages; leave no default view
  // behind, or a later page opens filtered.
  await act(async () => {
    localStorage.removeItem(PLUGIN_VIEW_STORAGE_KEY);
    localStorage.removeItem(LEGACY_ISLAND_SLOT_KEY);
    window.dispatchEvent(new StorageEvent("storage", { key: PLUGIN_VIEW_STORAGE_KEY }));
  });
  results.textContent = `${messages.join("\n")}\n\n全部 ${messages.length} 项检查通过。`;
  results.dataset.result = "passed";
} catch (error) {
  results.textContent = `${messages.join("\n")}\nFAIL ${String(error)}`;
  results.dataset.result = "failed";
  console.error(error);
}
