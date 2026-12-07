// The default view (R28, unified with the collapsed-island slot): the page opens with the
// combination edited in Settings, and the toolbar bookmark returns to it. The page itself never
// writes the default, so the bookmark and Settings cannot drift into different combinations.
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { I18nProvider } from "../../src/i18n";
import { PluginTasksPanel } from "../../src/features/plugins/PluginTasksPanel";
import { PluginFocusProvider } from "../../src/features/plugins/PluginFocusContext";
import { PLUGIN_RUNTIME_ENABLED } from "../../src/features/releaseFlags.ts";
import { LEGACY_ISLAND_SLOT_KEY, PLUGIN_VIEW_STORAGE_KEY } from "../../src/features/plugins/pluginViewDefault.ts";
import { t } from "./pluginTasksFixture.ts";
import "../../src/styles/tokens.css";
import "../../src/styles/base.css";
import "../../src/features/plugins/PluginTasksPanel.css";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
localStorage.removeItem(PLUGIN_VIEW_STORAGE_KEY);
localStorage.removeItem(LEGACY_ISLAND_SLOT_KEY);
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
const storeDefault = (entry: unknown) => localStorage.setItem(PLUGIN_VIEW_STORAGE_KEY, JSON.stringify({ dida365: entry }));
const stored = () => JSON.parse(localStorage.getItem(PLUGIN_VIEW_STORAGE_KEY)!);
// The dida365 block is first in the DOM; its rows, toolbar buttons and chips live inside it.
const block = () => document.querySelector(".plugin-tasks__plugin")!;
const titles = () => [...block().querySelectorAll(".plugin-tasks__row .todo-title")].map((title) => title.textContent);
const bookmark = () => block().querySelector<HTMLButtonElement>(".plugin-tasks__view-default")!;
const pressed = () => bookmark().getAttribute("aria-pressed") === "true";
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
    // Nothing stored yet: the factory view is the default, so the bookmark reports "at default".
    check(pressed() && bookmark().getAttribute("aria-label") === t.atViewDefault, "出厂视图下书签读作已在默认");
    check(titles().length === 8, "出厂视图列出全部八行");
    check(dateChip(t.dateFilters.all).getAttribute("aria-pressed") === "true", "日期窗口默认不限");
    // Moving away from the default un-presses the bookmark, without writing anything.
    await act(async () => dateChip(t.dateFilters.today).click()); await wait();
    check(!pressed() && bookmark().getAttribute("aria-label") === t.viewDefault, "改筛选后书签读作回到默认");
    check(titles().join("|") === "今天要做的活|刚完成的活|已完成的活", "日期窗口「今天」先正常生效（今天到期的行都在，逾期的重复任务不在）");
    check(localStorage.getItem(PLUGIN_VIEW_STORAGE_KEY) === null, "页面只改筛选，不写默认视图");
    // The bookmark restores the default (the factory view here), not the filters on screen.
    await act(async () => bookmark().click()); await wait();
    check(pressed() && titles().length === 8 && dateChip(t.dateFilters.all).getAttribute("aria-pressed") === "true",
      "点书签回到默认：出厂视图下恢复全部行和不限日期");
    check(localStorage.getItem(PLUGIN_VIEW_STORAGE_KEY) === null, "回到默认也不写存储");
    // Set the combination the way Settings does: today, the 工作 list only.
    storeDefault({ view: "today", show: true, dateFilters: ["today"], lists: [{ id: "p1", name: "工作" }], priorities: [] });
    await act(async () => root.unmount());
    const remounted = await renderPanel();
    check(pressed(), "重开页面后书签读作已在默认");
    check(titles().join("|") === "今天要做的活|已完成的活", "重开页面自动回到默认的今天加工作");
    check(dateChip(t.dateFilters.today).getAttribute("aria-pressed") === "true"
      && dateChip(t.dateFilters.all).getAttribute("aria-pressed") === "false", "重开页面日期窗口自动选中今天");
    // Change the filters away from the default; the stored default must stay untouched.
    await act(async () => dateChip(t.dateFilters.all).click()); await wait();
    check(!pressed() && stored().dida365.dateFilters[0] === "today", "改筛选后书签回到未处于默认，存储不变");
    // A list pick keeps the menu open; Escape closes it without touching the picks.
    await act(async () => block().querySelector<HTMLButtonElement>(".plugin-tasks__list")!.click()); await wait();
    await act(async () => listItem("生活").click()); await wait();
    await act(async () => document.querySelector(".plugin-list-menu")!
      .dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    await wait();
    check(titles().length > 0 && !pressed(), "换到另一个清单后仍未处于默认");
    await act(async () => bookmark().click()); await wait();
    check(pressed() && titles().join("|") === "今天要做的活|已完成的活"
      && dateChip(t.dateFilters.today).getAttribute("aria-pressed") === "true", "书签恢复默认的日期与清单");
    // One default can hold several date windows; the page restores them all.
    await act(async () => remounted.unmount());
    storeDefault({ view: "today", show: true, dateFilters: ["tomorrow", "today"], lists: [], priorities: [] });
    const multi = await renderPanel();
    check(dateChip(t.dateFilters.today).getAttribute("aria-pressed") === "true"
      && dateChip(t.dateFilters.tomorrow).getAttribute("aria-pressed") === "true"
      && dateChip(t.dateFilters.all).getAttribute("aria-pressed") === "false", "默认可以同时包含多个日期窗口");
    // The old island-slot filters still apply until the shared view is written once.
    await act(async () => multi.unmount());
    localStorage.removeItem(PLUGIN_VIEW_STORAGE_KEY);
    localStorage.setItem(LEGACY_ISLAND_SLOT_KEY, JSON.stringify({
      dida365: { show: false, lists: [{ id: "p1", name: "工作" }], dateFilters: ["today"] },
    }));
    lastRoot = await renderPanel();
    check(titles().join("|") === "今天要做的活|已完成的活" && pressed(), "旧版岛上筛选继续作为默认视图生效");
  }
  await act(async () => lastRoot.unmount());
  // Pages in one worker share localStorage; leave no default behind, or a later page opens with it.
  localStorage.removeItem(PLUGIN_VIEW_STORAGE_KEY);
  localStorage.removeItem(LEGACY_ISLAND_SLOT_KEY);
  document.documentElement.dataset.testResult = "passed";
} catch (error) {
  messages.push(`FAIL ${String(error)}`);
  document.documentElement.dataset.testResult = "failed";
}
document.getElementById("results")!.textContent = messages.join("\n");
