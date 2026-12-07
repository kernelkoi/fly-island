// The saved default view (R28): a bookmark in the toolbar turns the filters on screen into what
// the page opens with, and clicking it again clears the default and restores the factory view.
// The shared plugin fixture answers every action, so this page only drives the filters.
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { I18nProvider } from "../../src/i18n";
import { PluginTasksPanel } from "../../src/features/plugins/PluginTasksPanel";
import { PluginFocusProvider } from "../../src/features/plugins/PluginFocusContext";
import { PLUGIN_RUNTIME_ENABLED } from "../../src/features/releaseFlags.ts";
import { PLUGIN_VIEW_STORAGE_KEY } from "../../src/features/plugins/pluginViewDefault.ts";
import { t } from "./pluginTasksFixture.ts";
import "../../src/styles/tokens.css";
import "../../src/styles/base.css";
import "../../src/features/plugins/PluginTasksPanel.css";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
localStorage.removeItem(PLUGIN_VIEW_STORAGE_KEY);
const messages: string[] = [];
function check(condition: unknown, label: string) {
  if (!condition) throw new Error(label);
  messages.push(`PASS ${label}`);
}
const wait = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
// Every render is a fresh mount, and the default is read from storage at mount time — this is
// also how a freshly opened island reads it.
const renderPanel = async () => {
  const root = createRoot(document.getElementById("fixture")!);
  await act(async () => root.render(
    <StrictMode><I18nProvider><PluginFocusProvider><PluginTasksPanel /></PluginFocusProvider></I18nProvider></StrictMode>,
  ));
  await wait();
  return root;
};
// The dida365 block is first in the DOM; its rows, toolbar buttons and chips live inside it.
const block = () => document.querySelector(".plugin-tasks__plugin")!;
const titles = () => [...block().querySelectorAll(".plugin-tasks__row .todo-title")].map((title) => title.textContent);
const bookmark = () => block().querySelector<HTMLButtonElement>(".plugin-tasks__view-default")!;
const dateChip = (label: string) => [...block().querySelectorAll<HTMLButtonElement>(".plugin-tasks__date")]
  .find((chip) => chip.textContent === label)!;
const listItem = (label: string) => [...document.querySelectorAll<HTMLButtonElement>(".plugin-list-menu__item")]
  .find((item) => item.querySelector(".plugin-list-menu__name")?.textContent === label)!;

const root = await renderPanel();
try {
  let lastRoot = root;
  if (!PLUGIN_RUNTIME_ENABLED) {
    check(!document.querySelector(".plugin-tasks__row"), "关闭时没有任务行");
  } else {
    check(bookmark().getAttribute("aria-pressed") === "false"
      && bookmark().getAttribute("aria-label") === t.saveViewDefault, "没有默认时书签读作保存");
    check(titles().length === 8, "出厂视图列出全部八行");
    check(dateChip(t.dateFilters.today).getAttribute("aria-pressed") === "false", "日期窗口默认不限");
    // Set the combination to remember: today, the 工作 list only.
    await act(async () => dateChip(t.dateFilters.today).click()); await wait();
    check(titles().join("|") === "今天要做的活|刚完成的活|已完成的活", "日期窗口「今天」先正常生效（今天到期的行都在，逾期的重复任务不在）");
    await act(async () => block().querySelector<HTMLButtonElement>(".plugin-tasks__list")!.click()); await wait();
    await act(async () => listItem("工作").click()); await wait();
    // A list pick keeps the menu open; Escape closes it without touching the picks.
    await act(async () => document.querySelector(".plugin-list-menu")!
      .dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    await wait();
    check(titles().join("|") === "今天要做的活|已完成的活", "筛选到工作的今天，只剩这两行");
    // Save it as the default and read back what landed in storage.
    await act(async () => bookmark().click()); await wait();
    check(bookmark().getAttribute("aria-pressed") === "true"
      && bookmark().getAttribute("aria-label") === t.savedViewDefault, "保存后书签读作已保存");
    const saved = JSON.parse(localStorage.getItem(PLUGIN_VIEW_STORAGE_KEY)!);
    check(saved.dida365?.view === "today" && saved.dida365?.dateFilter === "today" && saved.dida365?.lists[0] === "id:p1"
      && Array.isArray(saved.dida365?.priorities) && saved.dida365.priorities.length === 0,
      "默认视图按插件 id 存进本地存储");
    // Change the filters away from the default; the bookmark must un-press without clearing it.
    await act(async () => dateChip(t.dateFilters.all).click()); await wait();
    check(bookmark().getAttribute("aria-pressed") === "false"
      && JSON.parse(localStorage.getItem(PLUGIN_VIEW_STORAGE_KEY)!).dida365.dateFilter === "today",
      "改筛选后书签回到未保存，默认仍在存储里");
    // A fresh mount reads the default: the saved combination comes back.
    await act(async () => root.unmount());
    const remounted = await renderPanel();
    check(bookmark().getAttribute("aria-pressed") === "true", "重开页面后书签读作已保存");
    check(titles().join("|") === "今天要做的活|已完成的活", "重开页面自动回到保存的今天加工作");
    check(dateChip(t.dateFilters.today).getAttribute("aria-pressed") === "true", "重开页面日期窗口自动选中今天");
    // Clicking the bookmark again clears the default and restores the factory view on the next
    // opening.
    await act(async () => bookmark().click()); await wait();
    check(bookmark().getAttribute("aria-pressed") === "false"
      && localStorage.getItem(PLUGIN_VIEW_STORAGE_KEY) === null, "再点书签清除默认并删掉存储");
    await act(async () => remounted.unmount());
    lastRoot = await renderPanel();
    check(titles().length === 8, "清除后重开回到出厂视图");
    check(dateChip(t.dateFilters.today).getAttribute("aria-pressed") === "false", "清除后日期窗口回到不限");
  }
  await act(async () => lastRoot.unmount());
  document.documentElement.dataset.testResult = "passed";
} catch (error) {
  messages.push(`FAIL ${String(error)}`);
  document.documentElement.dataset.testResult = "failed";
}
document.getElementById("results")!.textContent = messages.join("\n");

