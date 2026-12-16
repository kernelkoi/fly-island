import { act } from "react";
import { PLUGIN_TASK_CONTROL_KEYS } from "../../src/features/plugins/task-controls/storage.ts";
import { setPluginTaskControl, type PluginTaskControls } from "../../src/features/plugins/usePluginTaskControls";
import { dayFromNow, ran, t } from "./pluginTasksFixture.ts";

export async function verifyTaskControls(check: (condition: unknown, label: string) => void, pickList: (name: string) => Promise<void>, wait: () => Promise<void>) {
  const block = document.querySelector<HTMLElement>(".plugin-tasks__plugin")!;
  const query = <T extends HTMLElement>(selector: string) => block.querySelector<T>(selector)!;
  const switchControls = (enabled: boolean, ...controls: (keyof PluginTaskControls)[]) => act(async () => {
    for (const control of controls) setPluginTaskControl("dida365", control, enabled);
  });
  const click = (selector: string) => act(async () => query<HTMLButtonElement>(selector).click());
  const rows = () => block.querySelectorAll(".plugin-tasks__row");
  const initialRows = rows().length;

  try {
    await pickList("工作");
    check(rows().length < initialRows, "选中的清单会收窄任务列表");
    await switchControls(false, "listFilter", "sort", "dateFilter", "priorityFilter", "sync", "bookmark");
    check(rows().length === initialRows && !query(".plugin-tasks__list, .plugin-tasks__sort, .plugin-tasks__windows, .plugin-tasks__sync, .plugin-tasks__view-default"),
      "关闭筛选解除对应条件，并立即移除工具入口");
    check(document.querySelector(".plugin-tasks__plugin + .plugin-tasks__plugin .plugin-tasks__sync"), "滴答开关不影响其他插件");

    if (!query(".plugin-tasks__search input")) await click(".plugin-tasks__search-toggle");
    const searchInput = query<HTMLInputElement>(".plugin-tasks__search input");
    const changeInput = (input: HTMLInputElement, text: string) => act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await changeInput(searchInput, "生活");
    check(rows().length === 1, "关闭前搜索词确实缩小了任务范围");
    await switchControls(false, "search");
    check(rows().length === initialRows && !query(".plugin-tasks__search, .plugin-tasks__search-toggle"), "关闭搜索移除界面和关键词筛选");

    // A click on the row's text opens the detail popup.
    await click(".plugin-tasks__open");
    await wait();
    await switchControls(false, "editBody", "deleteTask");
    check(document.querySelector(".plugin-detail__text") && !document.querySelector(".plugin-detail__input, .plugin-detail__head .plugin-tasks__delete"),
      "正文与删除开关即时让详情变为只读且隐藏垃圾桶");
    await switchControls(false, "details");
    check(!document.querySelector(".plugin-detail") && !query(".plugin-tasks__open"), "关闭详情后收起浮层，任务标题恢复纯文字（不再能打开详情）");
    await click(".plugin-focus__more");
    await act(async () => document.querySelector<HTMLButtonElement>('[data-focus-minutes="15"]')!.click());
    check(query(".todo-countdown"), "关闭专注前计时已经启动");
    await switchControls(false, "focus", "schedule");
    check(!query(".plugin-tasks__focus, .plugin-focus__more, .todo-countdown, .plugin-schedule-edit")
      && !document.querySelector(".plugin-focus-menu")
      && query(".plugin-tasks__more")
      && !JSON.parse(localStorage.getItem("fly-island-plugin-focus") ?? "null")?.focus,
      "关闭专注和日程会结束计时，任务行只留 ⋯ 菜单");
    check(query(".todo-check"), "完成勾选仍保留");

    // A peer that announced the undated form gets `none` until the user picks a day; picking
    // today from the month's footer is the only way back to a dated create.
    const datePicker = query<HTMLButtonElement>(".plugin-quick-add__form .todo-date-picker__button");
    check(datePicker.textContent === t.noDate, "无日期插件的新建按钮默认显示「无日期」");
    await click(".plugin-quick-add__form .todo-date-picker__button");
    await act(async () => document.querySelector<HTMLButtonElement>(".todo-date-popover__footer button")!.click());
    check(query(".plugin-quick-add__form .todo-date-picker__button").textContent !== t.noDate, "从月份页脚选今天后按钮显示日期");
    const datedForm = query<HTMLFormElement>(".plugin-quick-add__form");
    await changeInput(datedForm.querySelector("input")!, "选了今天");
    await act(async () => datedForm.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    check(ran.includes(`dida365/create.${dayFromNow(0)}.p:0.list:inbox.选了今天`), "选过今天后按选中日期提交");
    check(query(".plugin-quick-add__form .todo-date-picker__button").textContent === t.noDate, "提交成功后日期复位为无日期");

    await switchControls(false, "quickAddDate", "quickAddPriority");
    const form = query<HTMLFormElement>(".plugin-quick-add__form");
    check(!form.matches(".todo-form--dated, .plugin-quick-add__form--priority") && !form.querySelector("button"), "快添可以只保留输入框");
    await changeInput(form.querySelector("input")!, "极简快添");
    await act(async () => form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    check(ran.includes("dida365/create.none.p:0.list:inbox.极简快添"), "极简快添默认无日期、无优先级、收集箱提交");

    await click('[data-view="calendar"]');
    check(query(".plugin-calendar") && !query(".todo-day-row__title--button, .plugin-schedule-edit, .plugin-quick-add__priority-button"),
      "日历同步应用详情、日程和快添优先级的偏好");
    await switchControls(false, "quickAdd", "calendar");
    check(rows().length === initialRows && !query(".plugin-calendar, .todo-view-switch, .plugin-quick-add__form"), "关闭日历回到待办，关闭快添移除表单");
    await switchControls(true, ...PLUGIN_TASK_CONTROL_KEYS);
    await click(".plugin-tasks__search-toggle");
    check(query<HTMLInputElement>(".plugin-tasks__search input").value === ""
      && query('[data-view="today"]').getAttribute("aria-selected") === "true" && query(".plugin-quick-add__priority-button"),
      "恢复开关时从待办与空关键词开始，快添控件重新可用");
    check(query(".plugin-tasks__list")?.getAttribute("aria-label")?.includes(t.allLists), "重开清单筛选不会恢复此前选中的清单");
  } finally {
    await switchControls(true, ...PLUGIN_TASK_CONTROL_KEYS);
  }
}
