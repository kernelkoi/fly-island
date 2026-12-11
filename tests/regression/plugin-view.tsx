// The default view (R28, unified with the collapsed-island slot) and the page's own last view:
// the Settings default seeds a first launch and the toolbar bookmark restores it, while every
// later open continues from the combination the page was left in.
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { I18nProvider } from "../../src/i18n";
import { PluginTasksPanel } from "../../src/features/plugins/PluginTasksPanel";
import { PluginFocusProvider } from "../../src/features/plugins/PluginFocusContext";
import { PLUGIN_RUNTIME_ENABLED } from "../../src/features/releaseFlags.ts";
import { LEGACY_ISLAND_SLOT_KEY, PLUGIN_VIEW_STORAGE_KEY } from "../../src/features/plugins/pluginViewDefault.ts";
import { PLUGIN_LAST_VIEW_STORAGE_KEY } from "../../src/features/plugins/pluginLastView.ts";
import { t } from "./pluginTasksFixture.ts";
import "../../src/styles/tokens.css";
import "../../src/styles/base.css";
import "../../src/features/plugins/PluginTasksPanel.css";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
localStorage.removeItem(PLUGIN_VIEW_STORAGE_KEY);
localStorage.removeItem(LEGACY_ISLAND_SLOT_KEY);
localStorage.removeItem(PLUGIN_LAST_VIEW_STORAGE_KEY);
const messages: string[] = [];
function check(condition: unknown, label: string) {
  if (!condition) throw new Error(label);
  messages.push(`PASS ${label}`);
}
const wait = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
// Every render is a fresh mount, and both the default and the last view are read at mount time —
// this is also how a freshly opened island reads them.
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
const lastView = () => JSON.parse(localStorage.getItem(PLUGIN_LAST_VIEW_STORAGE_KEY) ?? "{}").dida365;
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
    // First launch, nothing stored: the factory view is the default, so the bookmark reports "at default".
    check(pressed() && bookmark().getAttribute("aria-label") === t.atViewDefault, "出厂视图下书签读作已在默认");
    check(titles().length === 8, "出厂视图列出全部八行");
    check(dateChip(t.dateFilters.all).getAttribute("aria-pressed") === "true", "日期窗口默认不限");
    check(lastView() === undefined, "没动过的页面不写上次视图，首次打开仍听默认视图");
    // Moving away from the default un-presses the bookmark and keeps the page as the last view.
    await act(async () => dateChip(t.dateFilters.today).click()); await wait();
    check(!pressed() && bookmark().getAttribute("aria-label") === t.viewDefault, "改筛选后书签读作回到默认");
    check(titles().join("|") === "今天要做的活|刚完成的活|已完成的活", "日期窗口「今天」先正常生效（今天到期的行都在，逾期的重复任务不在）");
    check(localStorage.getItem(PLUGIN_VIEW_STORAGE_KEY) === null, "页面只改筛选，不写默认视图");
    check(lastView()?.dateFilters.join("|") === "today", "改筛选后记下上次视图");
    // The bookmark restores the default (the factory view here), not the filters on screen.
    await act(async () => bookmark().click()); await wait();
    check(pressed() && titles().length === 8 && dateChip(t.dateFilters.all).getAttribute("aria-pressed") === "true",
      "点书签回到默认：出厂视图下恢复全部行和不限日期");
    check(localStorage.getItem(PLUGIN_VIEW_STORAGE_KEY) === null, "回到默认也不写默认视图");
    check(lastView()?.dateFilters.length === 0, "回到默认后上次视图同步为默认");
    // Set the combination the way Settings does: today, the 工作 list only.
    storeDefault({ view: "today", show: true, dateFilters: ["today"], lists: [{ id: "p1", name: "工作" }], priorities: [] });
    await act(async () => root.unmount());
    const remounted = await renderPanel();
    check(titles().length === 8 && !pressed(), "默认视图改了也不影响页面：重开仍接着上次的视图");
    // The bookmark is the manual way back to the Settings default.
    await act(async () => bookmark().click()); await wait();
    check(pressed() && titles().join("|") === "今天要做的活|已完成的活", "点书签回到默认的今天加工作");
    check(dateChip(t.dateFilters.today).getAttribute("aria-pressed") === "true", "书签恢复默认的日期窗口");
    // Change the filters away from the default; the stored default must stay untouched.
    await act(async () => dateChip(t.dateFilters.all).click()); await wait();
    check(!pressed() && stored().dida365.dateFilters[0] === "today", "改筛选后书签回到未处于默认，默认视图存储不变");
    // A list pick keeps the menu open; Escape closes it without touching the picks.
    await act(async () => block().querySelector<HTMLButtonElement>(".plugin-tasks__list")!.click()); await wait();
    await act(async () => listItem("生活").click()); await wait();
    await act(async () => document.querySelector(".plugin-list-menu")!
      .dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    await wait();
    check(titles().length > 0 && !pressed(), "换到另一个清单后仍未处于默认");
    // The page picks up exactly what it was left with: the 工作 and 生活 lists, every date.
    const leftTitles = titles().join("|");
    await act(async () => remounted.unmount());
    const reopened = await renderPanel();
    check(!pressed() && titles().join("|") === leftTitles && lastView()?.lists.length === 2,
      "重开页面接着上次的清单和日期");
    await act(async () => bookmark().click()); await wait();
    check(pressed() && titles().join("|") === "今天要做的活|已完成的活"
      && dateChip(t.dateFilters.today).getAttribute("aria-pressed") === "true", "书签恢复默认的日期与清单");
    // One default can hold several date windows; a first launch restores them all.
    await act(async () => reopened.unmount());
    localStorage.removeItem(PLUGIN_LAST_VIEW_STORAGE_KEY);
    storeDefault({ view: "today", show: true, dateFilters: ["tomorrow", "today"], lists: [], priorities: [] });
    const multi = await renderPanel();
    check(dateChip(t.dateFilters.today).getAttribute("aria-pressed") === "true"
      && dateChip(t.dateFilters.tomorrow).getAttribute("aria-pressed") === "true"
      && dateChip(t.dateFilters.all).getAttribute("aria-pressed") === "false", "首次打开套用默认，可以同时包含多个日期窗口");
    // The old island-slot filters still apply until the shared view is written once.
    await act(async () => multi.unmount());
    localStorage.removeItem(PLUGIN_VIEW_STORAGE_KEY);
    localStorage.removeItem(PLUGIN_LAST_VIEW_STORAGE_KEY);
    // The default order seeds every open; a change made on the page stays on that page.
    storeDefault({ view: "today", show: true, dateFilters: [], lists: [], priorities: [], sort: "updated" });
    lastRoot = await renderPanel();
    const sortButton = () => block().querySelector<HTMLButtonElement>(".plugin-tasks__sort")!;
    const sortItem = (label: string) => [...document.querySelectorAll<HTMLButtonElement>(".plugin-sort-menu__item")]
      .find((item) => item.querySelector(".plugin-sort-menu__label")?.textContent === label)!;
    check(sortButton().getAttribute("aria-label") === `${t.sortMode}: ${t.sortModes.updated.label}`
      && titles()[1] === "收件箱的活",
    `首次打开按保存的默认排序排列（${sortButton().getAttribute("aria-label")}；${titles().join("/")}）`);
    await act(async () => sortButton().click()); await wait();
    await act(async () => sortItem(t.sortModes.due.label).click()); await wait();
    check(titles()[1] === "逾期的活" && stored().dida365.sort === "updated", "页面内切换排序只改变当前页面，不写默认值");
    // An edit to the default sort in Settings re-seeds the page that is already open, without a remount.
    const pickDefault = async (sort: string) => {
      await act(async () => {
        storeDefault({ view: "today", show: true, dateFilters: [], lists: [], priorities: [], sort });
        document.documentElement.dispatchEvent(new Event("pointerenter"));
      });
      await wait();
    };
    await pickDefault("priority");
    check(sortButton().getAttribute("aria-label") === `${t.sortMode}: ${t.sortModes.priority.label}`,
      "设置里改了默认排序，已打开的页面立即跟着变");
    await pickDefault("updated");
    check(sortButton().getAttribute("aria-label") === `${t.sortMode}: ${t.sortModes.updated.label}`,
      "再改回默认排序，已打开的页面同步恢复");
    await act(async () => lastRoot.unmount());
    lastRoot = await renderPanel();
    check(sortButton().getAttribute("aria-label") === `${t.sortMode}: ${t.sortModes.updated.label}`,
      "重开页面仍按保存的默认排序");
    // Grouping by list falls back to due with one list in view and returns once several are.
    await act(async () => lastRoot.unmount());
    storeDefault({ view: "today", show: true, dateFilters: [], lists: [{ id: "p1", name: "工作" }], priorities: [], sort: "list" });
    lastRoot = await renderPanel();
    check(sortButton().getAttribute("aria-label") === `${t.sortMode}: ${t.sortModes.due.label}`,
      "只有一个清单时，按清单排序临时回退到期日");
    await act(async () => block().querySelector<HTMLButtonElement>(".plugin-tasks__list")!.click()); await wait();
    await act(async () => listItem(t.allLists).click()); await wait();
    check(sortButton().getAttribute("aria-label") === `${t.sortMode}: ${t.sortModes.list.label}`,
      "清单范围放宽后恢复保存的按清单排序");
    await act(async () => lastRoot.unmount());
    localStorage.removeItem(PLUGIN_VIEW_STORAGE_KEY);
    localStorage.removeItem(PLUGIN_LAST_VIEW_STORAGE_KEY);
    localStorage.setItem(LEGACY_ISLAND_SLOT_KEY, JSON.stringify({
      dida365: { show: false, lists: [{ id: "p1", name: "工作" }], dateFilters: ["today"] },
    }));
    lastRoot = await renderPanel();
    check(titles().join("|") === "今天要做的活|已完成的活" && pressed(), "旧版岛上筛选继续作为默认视图生效");
  }
  await act(async () => lastRoot.unmount());
  // Pages in one worker share localStorage; leave no view behind, or a later page opens with it.
  localStorage.removeItem(PLUGIN_VIEW_STORAGE_KEY);
  localStorage.removeItem(LEGACY_ISLAND_SLOT_KEY);
  localStorage.removeItem(PLUGIN_LAST_VIEW_STORAGE_KEY);
  document.documentElement.dataset.testResult = "passed";
} catch (error) {
  messages.push(`FAIL ${String(error)}`);
  document.documentElement.dataset.testResult = "failed";
}
document.getElementById("results")!.textContent = messages.join("\n");
