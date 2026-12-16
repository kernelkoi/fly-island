// The schedule row-editor checks (R29 / R30, merged into one popover), split out of
// plugin-tasks.tsx to keep that page under the 400-line cap, like the detail and search checks
// before them. The mock answers live in pluginTasksFixture.ts.
import { TRANSLATIONS } from "../../src/i18n";
import type { PluginPageText } from "../../src/i18n/sections/plugins";
import { locale } from "./pluginTasksFixture.ts";

type Check = (condition: unknown, label: string) => void;

const clearDateText = TRANSLATIONS[locale].notebook.clearDate;

const typeInto = async (act: (fn: () => unknown) => Promise<void>, input: HTMLInputElement, value: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

export async function verifyTaskEdit(
  check: Check,
  t: PluginPageText,
  ran: string[],
  rowOf: (title: string) => Element,
  act: (fn: () => unknown) => Promise<void>,
  wait: () => Promise<void>,
  dayFromNow: (offset: number) => string,
) {
  const moreOf = (title: string) => rowOf(title).querySelector<HTMLButtonElement>(".plugin-tasks__more")!;
  const menu = () => document.querySelector<HTMLElement>(".plugin-task-menu")!;
  const openMenu = async (title: string) => {
    await act(async () => moreOf(title).click());
    await wait();
  };
  const openSchedule = async (title: string) => {
    await openMenu(title);
    await act(async () => menu().querySelector<HTMLButtonElement>('[data-menu-item="schedule"]')!.click());
    await wait();
  };
  const popover = () => document.querySelector(".plugin-schedule-edit__popover")!;
  const pickDay = async (day: string) => {
    // The month is portaled out of the row (and the island's scaled panel) while open.
    await act(async () => document.querySelector<HTMLButtonElement>(`.plugin-schedule-edit__popover [data-date="${day}"]`)!.click());
    await wait();
  };
  check([...document.querySelectorAll(".plugin-tasks__row")].every((row) => row.querySelector(".plugin-tasks__more")),
    "每个行（含已完成）都有 ⋯ 菜单");
  check(moreOf("逾期的活").getAttribute("aria-label") === t.moreActions("逾期的活")
    && moreOf("逾期的活").dataset.tip === t.moreActions("逾期的活"), "更多按钮有无障碍名称和悬停说明");
  // Hints are the page's own (`data-tip` drawn at once), not the browser's delayed title bubble.
  await act(async () => {
    moreOf("逾期的活").dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
  const hint = document.querySelector<HTMLElement>(".plugin-tooltip");
  check(hint !== null && hint.textContent === t.moreActions("逾期的活") && getComputedStyle(hint).visibility === "visible",
    "悬停更多按钮立即显示说明");
  await act(async () => {
    moreOf("逾期的活").dispatchEvent(new PointerEvent("pointerout", { bubbles: true, relatedTarget: document.body }));
  });
  check(!document.querySelector(".plugin-tooltip"), "鼠标移开后提示收起");
  // A completed row keeps only the delete item: its schedule and move doors are gone.
  await openMenu("刚完成的活");
  check(menu().querySelector('[data-menu-item="delete"]') !== null
    && menu().querySelector('[data-menu-item="schedule"], [data-menu-item="move"]') === null,
    "已完成的行菜单只保留删除");
  await act(async () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  await wait();
  // The month opens on the row's day; a past day stays pickable, and a pick is only local until
  // the save — unlike the day's own editor before, nothing is written on the click itself.
  await openSchedule("逾期的活");
  check(popover().getAttribute("role") === "group" && getComputedStyle(popover()).position === "fixed",
    "点菜单里的日期项打开浮层，fixed 定位不被列表裁掉");
  check(popover().querySelector(".todo-month-grid") !== null, "浮层里有月历");
  check(!popover().querySelector<HTMLButtonElement>(`[data-date="${dayFromNow(-3)}"]`)?.disabled,
    "改到期日允许选择过去的日期");
  const ranBeforePick = ran.length;
  await pickDay(dayFromNow(1));
  check(ran.length === ranBeforePick, "选月历上的日期只改本地，不立刻发动作");
  await act(async () => popover().querySelector<HTMLButtonElement>(".plugin-schedule-edit__save")!.click());
  await wait();
  check(ran.includes(`dida365/due.p1.late.${dayFromNow(1)}`), "保存把纯日期改动走日期命名空间交给插件");
  check(!document.querySelector(".plugin-schedule-edit__popover"), "保存成功后浮层收起");
  // A day picked together with a time of day goes through the time namespace as one action.
  await openSchedule("逾期的活");
  await pickDay(dayFromNow(2));
  const allDay = popover().querySelector<HTMLInputElement>('input[type="checkbox"]')!;
  check(allDay.checked, "默认是全天");
  await act(async () => allDay.click());
  await wait();
  check(popover().querySelector('input[type="time"]') !== null, "取消全天后出现时刻输入");
  const save = popover().querySelector<HTMLButtonElement>(".plugin-schedule-edit__save")!;
  check(save.disabled, "没选时刻时保存不可点");
  await typeInto(act, popover().querySelector<HTMLInputElement>('input[type="time"]')!, "09:30");
  check(!save.disabled, "选了时刻后保存可以点");
  await act(async () => save.click());
  await wait();
  check(ran.includes(`dida365/time.p1.late.${dayFromNow(2)}.09:30`), "日期加时刻合并成一条时间动作");
  check(!ran.includes(`dida365/due.p1.late.${dayFromNow(2)}`), "设了时刻就不再另发一条纯日期动作");
  check(!document.querySelector(".plugin-schedule-edit__popover"), "时间保存成功后浮层收起");
  // A failed write reports through the row and the popover stays open until clicked away.
  await openSchedule("今天要做的活");
  await act(async () => popover().querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
  await wait();
  await typeInto(act, popover().querySelector<HTMLInputElement>('input[type="time"]')!, "10:00");
  await act(async () => popover().querySelector<HTMLButtonElement>(".plugin-schedule-edit__save")!.click());
  await wait();
  check(rowOf("今天要做的活").querySelector(".plugin-tasks__error")?.textContent === "TickTick time update failed with status 500",
    "时间保存失败在行内显示原因");
  await act(async () => document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })));
  await wait();
  check(!document.querySelector(".plugin-schedule-edit__popover"), "点浮层外自动收起");
  // Clearing the day goes out on its own click, like the repeat clear does.
  await openSchedule("学习清单的活");
  await act(async () => [...popover().querySelectorAll<HTMLButtonElement>(".plugin-schedule-edit__clear")]
    .find((button) => button.textContent === clearDateText)!.click());
  await wait();
  check(ran.includes("dida365/due.p2.study.clear"), "清除日期把 clear 动作发给插件");
  check(!document.querySelector(".plugin-schedule-edit__popover"), "清除成功后浮层收起");
  // A save with nothing changed sends nothing: the save itself is disabled until an edit.
  await openSchedule("逾期的活");
  const ranBeforeIdle = ran.length;
  const idleSave = popover().querySelector<HTMLButtonElement>(".plugin-schedule-edit__save")!;
  check(idleSave.disabled, "没有改动时保存不可点");
  await act(async () => idleSave.click());
  await wait();
  check(ran.length === ranBeforeIdle, "没有改动时保存什么都不发");
  await act(async () => document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })));
  await wait();
  // The repeat section: presets seeded from the row's rule, weekly days, and the anchor choice.
  await openSchedule("重复的活");
  const kinds = [...popover().querySelectorAll<HTMLButtonElement>('.plugin-schedule-edit__kinds[role="radiogroup"]')][0]
    .querySelectorAll<HTMLButtonElement>('[role="radio"]');
  check(kinds.length === 3 && kinds[0].getAttribute("aria-checked") === "true", "重复的活按规则落在「每天」预设上");
  const anchors = [...popover().querySelectorAll<HTMLButtonElement>('.plugin-schedule-edit__kinds[role="radiogroup"]')][1]
    .querySelectorAll<HTMLButtonElement>('[role="radio"]');
  check(anchors.length === 2 && anchors[0].getAttribute("aria-checked") === "true", "默认重复起点是按到期日");
  await act(async () => kinds[1].click());
  await wait();
  check(popover().getBoundingClientRect().bottom <= window.innerHeight,
    "最高的每周视图也在窗口内，底部按钮不被裁掉");
  const dayButtons = () => [...popover().querySelectorAll<HTMLButtonElement>(".plugin-schedule-edit__day")];
  check(dayButtons().length === 7 && dayButtons()[0].getAttribute("aria-pressed") === "true", "每周预设给出七个星期按钮，默认周一");
  await act(async () => dayButtons()[2].click());
  await wait();
  check(dayButtons()[2].getAttribute("aria-pressed") === "true" && dayButtons()[1].getAttribute("aria-pressed") === "false",
    "点星期三打勾且不影响其他天");
  await act(async () => popover().querySelector<HTMLButtonElement>(".plugin-schedule-edit__save")!.click());
  await wait();
  check(ran.includes("dida365/repeat.p4.loop.0:RRULE:FREQ=WEEKLY;BYDAY=MO,WE"), "保存把锚点和规则字符串交给插件");
  check(!document.querySelector(".plugin-schedule-edit__popover"), "重复保存成功后浮层收起");
  // A row without a rule has nothing to clear; a rule-bearing row offers the clear, and the
  // plugin receives it as its own action.
  await openSchedule("逾期的活");
  check([...popover().querySelectorAll<HTMLButtonElement>(".plugin-schedule-edit__clear")]
    .some((button) => button.textContent === t.repeatClear) === false, "没有重复的行没有清除按钮");
  await act(async () => document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })));
  await wait();
  await openSchedule("重复的活");
  await act(async () => [...popover().querySelectorAll<HTMLButtonElement>(".plugin-schedule-edit__clear")]
    .find((button) => button.textContent === t.repeatClear)!.click());
  await wait();
  check(ran.includes("dida365/repeat.p4.loop.clear"), "清除重复把 clear 动作交给插件");
  // A failed repeat write reports through the row, like every write on this page. Touching a
  // preset again marks the section changed, so the save has something to send.
  await openSchedule("今天要做的活");
  await act(async () => popover().querySelector<HTMLButtonElement>('.plugin-schedule-edit__kinds [role="radio"]')!.click());
  await wait();
  await act(async () => popover().querySelector<HTMLButtonElement>(".plugin-schedule-edit__save")!.click());
  await wait();
  check(rowOf("今天要做的活").querySelector(".plugin-tasks__error")?.textContent === "TickTick repeat update failed with status 500",
    "重复保存失败在行内显示原因");
  await act(async () => document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })));
  await wait();
  // Moving to another list folds into the same menu (R41): the item opens a list picker without
  // the row's own list, and a pick sends `move.<from>.<task>.<to>` as one action.
  await openMenu("逾期的活");
  await act(async () => menu().querySelector<HTMLButtonElement>('[data-menu-item="move"]')!.click());
  await wait();
  const targets = [...menu().querySelectorAll<HTMLButtonElement>("[data-menu-target]")];
  check(targets.some((target) => target.dataset.menuTarget === "p2") && targets.some((target) => target.dataset.menuTarget === "inbox")
    && !targets.some((target) => target.dataset.menuTarget === "p1"), "移动到清单列出其他清单与收集箱，不含当前清单");
  await act(async () => menu().querySelector<HTMLButtonElement>('[data-menu-target="p2"]')!.click());
  await wait();
  check(ran.includes("dida365/move.p1.late.p2") && !document.querySelector(".plugin-task-menu"), "选中清单后把移动动作交给插件并收起菜单");
  // A failed move closes the menu and reports through the row, like every write here.
  await openMenu("重复的活");
  await act(async () => menu().querySelector<HTMLButtonElement>('[data-menu-item="move"]')!.click());
  await wait();
  await act(async () => menu().querySelector<HTMLButtonElement>('[data-menu-target="p2"]')!.click());
  await wait();
  check(rowOf("重复的活").querySelector(".plugin-tasks__error")?.textContent === "TickTick move failed with status 500"
    && !document.querySelector(".plugin-task-menu"), "移动失败在行内说明原因，菜单收起");
}
