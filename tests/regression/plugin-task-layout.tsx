import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { I18nProvider } from "../../src/i18n";
import { PluginTasksPanel } from "../../src/features/plugins/PluginTasksPanel";
import { PLUGIN_RUNTIME_ENABLED } from "../../src/features/releaseFlags.ts";
import { PLUGIN_TASK_CONTROLS_KEY } from "../../src/features/plugins/task-controls/storage";
import { PLUGIN_LAST_VIEW_STORAGE_KEY } from "../../src/features/plugins/pluginLastView.ts";
import { setPluginTaskControl, type PluginTaskControls } from "../../src/features/plugins/usePluginTaskControls";
import { dayFromNow, name, locale, setDidaLayoutRows, setOnlyDidaLayoutPlugin, t } from "./pluginTasksFixture.ts";
import "../../src/styles/tokens.css";
import "../../src/styles/base.css";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
localStorage.removeItem(PLUGIN_TASK_CONTROLS_KEY);
// Pages in one worker share localStorage; the page keeps its own last view, so start clean.
localStorage.removeItem(PLUGIN_LAST_VIEW_STORAGE_KEY);
const fixture = document.getElementById("fixture")!;
const root = createRoot(fixture);
const messages: string[] = [];
const check = (condition: unknown, label: string) => {
  if (!condition) throw new Error(label);
  messages.push(`PASS ${label}`);
};
const block = () => fixture.querySelector<HTMLElement>(`section[aria-label="${name[locale]}"]`)!;
const get = (selector: string) => block().querySelector<HTMLElement>(selector);
const rect = (selector: string) => get(selector)!.getBoundingClientRect();
const visible = (selector: string) => get(selector)?.checkVisibility() === true && rect(selector).height > 0;
const sameRow = (a: string, b: string) => Math.abs(
  (rect(a).top + rect(a).bottom) / 2 - (rect(b).top + rect(b).bottom) / 2,
) <= 1;
const apart = (a: string, b: string) => {
  const first = rect(a), second = rect(b);
  return first.right <= second.left + 1 || second.right <= first.left + 1
    || first.bottom <= second.top + 1 || second.bottom <= first.top + 1;
};
const withinBlock = (selector: string) => {
  const bounds = block().getBoundingClientRect();
  return [...block().querySelectorAll<HTMLElement>(selector)].every((element) => {
    const box = element.getBoundingClientRect();
    return box.left >= bounds.left - 1 && box.right <= bounds.right + 1 && element.scrollWidth <= element.clientWidth + 1;
  });
};
const setControls = (enabled: boolean, ...keys: (keyof PluginTaskControls)[]) => act(async () => {
  for (const key of keys) setPluginTaskControl("dida365", key, enabled);
});
const click = (selector: string) => act(async () => get(selector)!.click());
const date = `[aria-label="${t.filterDates}"]`;
const priority = `[aria-label="${t.filterPriorities}"]`;
const list = ".plugin-tasks__list";
const add = ".plugin-quick-add__target";
const search = ".plugin-tasks__search";
const toolbar = ".plugin-tasks__toolbar";
const today = dayFromNow(0);
const longList = "LongProjectNameWithoutSpaces".repeat(3);
const rows = [{ list: "Work", due: today, priority: 5 }, { list: longList, due: today }];

try {
  await setOnlyDidaLayoutPlugin();
  await setDidaLayoutRows(rows);
  await setControls(false, "calendar", "sync", "search", "bookmark", "sort", "priorityFilter");
  await act(async () => root.render(<StrictMode><I18nProvider><PluginTasksPanel /></I18nProvider></StrictMode>));
  if (!PLUGIN_RUNTIME_ENABLED) {
    check(!fixture.querySelector(".plugin-tasks__row"), "Runtime disabled hides plugin rows");
  } else {
    check(visible(date) && visible(list) && sameRow(date, list), "Dates and list share one row when they fit");
    check(rect(date).left === block().getBoundingClientRect().left && Math.abs(rect(list).right - block().getBoundingClientRect().right) <= 1,
      "Dates align left and the list aligns right");

    await setControls(false, "listFilter");
    check(visible(date) && !visible(list) && !visible(toolbar), "Date-only layout uses just one filter row");
    await setControls(false, "dateFilter");
    check(!visible(date) && !visible(list) && !visible(priority) && !visible(toolbar), "All filters off removes the header controls");
    const addWithoutHeader = rect(add).top;
    await setControls(true, "listFilter");
    check(visible(list) && !visible(date) && rect(add).top - addWithoutHeader < 40, "List-only layout adds just one row");
    await setControls(true, "calendar");
    check(visible(".todo-view-switch") && visible(list) && sameRow(list, ".todo-view-switch")
      && Math.abs(rect(list).right - block().getBoundingClientRect().right) <= 1,
      "List-only filters join the operations row instead of taking a new one");
    await setControls(false, "calendar");

    await setControls(true, "dateFilter", "priorityFilter", "calendar", "search", "sync", "bookmark", "sort");
    check([".todo-view-switch", ".plugin-tasks__sync", ".plugin-tasks__view-default", ".plugin-tasks__sort", ".plugin-tasks__search-toggle", priority, date, list].every(visible)
      && withinBlock(`${toolbar}, ${date}, ${priority}, ${list}`)
      && apart(toolbar, date) && apart(date, list), "All controls pack into rows without overlap or overflow");

    await click(`${date} button:nth-child(2)`);
    fixture.style.setProperty("--island-font-scale", "1.5");
    fixture.style.width = "1200px";
    check(sameRow(".todo-view-switch", date) && sameRow(date, priority) && sameRow(priority, list),
      "All controls share a row if there is room for their content");
    // Give the toolbar's right side less space than the date group needs, while an entire
    // row still has room for the date and priority groups together.
    fixture.style.width = `${Math.ceil(rect(toolbar).width + rect(date).width - 12)}px`;
    check(rect(date).top >= rect(toolbar).bottom && sameRow(date, priority)
      && [...get(date)!.querySelectorAll("button")].every((chip) => Math.abs(chip.getBoundingClientRect().top - rect(date).top) <= 1)
      && withinBlock(`${toolbar}, ${date}, ${priority}, ${list}`),
      "Filters move below operations before dates can split across rows");
    fixture.style.width = "460px";
    fixture.style.removeProperty("--island-font-scale");
    await click(`${date} button:first-child`);

    const closedTop = rect(add).top;
    await click(".plugin-tasks__search-toggle");
    check(visible(`${search} input`) && Math.abs(rect(search).width - block().getBoundingClientRect().width) <= 2
      && rect(search).bottom <= rect(date).top && rect(add).top > closedTop,
      "Opening search takes a full row above the filters");
    await click(".plugin-tasks__search-toggle");
    check(!visible(search) && Math.abs(rect(add).top - closedTop) <= 1, "Closing search recovers its space");
    fixture.style.width = "260px";
    check(rect(".plugin-tasks__header").height >= 48 && withinBlock(`${toolbar}, ${date}, ${priority}, ${list}`),
      "Narrow width wraps the packed controls onto another row");
    fixture.style.width = "460px";

    await click(".plugin-tasks__search-toggle");
    fixture.style.width = "260px";
    fixture.style.setProperty("--island-font-scale", "1.5");
    check(rect(".plugin-tasks__scope").top >= rect(`${search} input`).bottom
      && withinBlock(`${toolbar}, ${search}, .plugin-tasks__scope, ${date}, ${priority}, ${list}`),
      "Narrow search moves the scope below the input and all control groups fit");
    fixture.style.width = "460px";
    fixture.style.removeProperty("--island-font-scale");
    await click('[data-view="calendar"]');
    check(visible(".plugin-calendar") && visible(list) && visible(".plugin-tasks__sync") && sameRow(list, ".todo-view-switch")
      && [date, priority, search, ".plugin-tasks__sort"].every((selector) => !visible(selector)), "Calendar shares its top row with the list and omits todo-only controls");
    await click('[data-view="today"]');
    check(visible(search) && visible(date) && visible(priority), "Returning to todo restores its open search and filters");
    await click(".plugin-tasks__search-toggle");

    await setControls(false, "calendar", "sync", "search", "bookmark", "sort", "priorityFilter");
    fixture.style.setProperty("--island-font-scale", "1.5");
    fixture.style.width = "260px";
    check(visible(date) && visible(list) && rect(list).top >= rect(date).bottom && withinBlock(`${date}, ${date} button, ${list}`),
      "Narrow width with enlarged text wraps the filters within the panel");
    await click(list);
    const menu = document.querySelector<HTMLElement>(".plugin-list-menu")!;
    const item = [...menu.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.includes(longList))!;
    await act(async () => item.click());
    const listName = `${list} .plugin-tasks__list-name`;
    check(visible(listName) && get(listName)?.textContent === longList && rect(listName).height > 22
      && withinBlock(`${list}, ${listName}`), "A long list name wraps without clipping the label or count");
    await act(async () => menu.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    check(document.activeElement === get(list) && !menu.isConnected, "Escape returns keyboard focus to the list button");

    await setControls(false, "listFilter");
    await setControls(true, "listFilter", "priorityFilter");
    await act(async () => setDidaLayoutRows([{ list: "Work", due: null }]));
    check(!visible(list) && !visible(date) && !visible(priority) && Math.abs(rect(add).top - addWithoutHeader) <= 1,
      "Enabled filters leave no space when the snapshot gives them nothing to show");
  }
  document.documentElement.dataset.testResult = "passed";
} catch (error) {
  messages.push(`FAIL ${String(error)}`);
  document.documentElement.dataset.testResult = "failed";
} finally {
  await act(async () => root.unmount());
  localStorage.removeItem(PLUGIN_TASK_CONTROLS_KEY);
  localStorage.removeItem(PLUGIN_LAST_VIEW_STORAGE_KEY);
}
document.getElementById("results")!.textContent = messages.join("\n");
