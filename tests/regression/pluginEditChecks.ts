// Time (R29) and repeat (R30) row-editor checks, split out of plugin-tasks.tsx to keep that
// page under the 400-line cap, like the detail and search checks before them. The mock answers
// live in pluginTasksFixture.ts.
import type { PluginPageText } from "../../src/i18n/sections/plugins";

type Check = (condition: unknown, label: string) => void;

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
  const timeButtonOf = (title: string) => rowOf(title).querySelector<HTMLButtonElement>(".plugin-time-edit__button")!;
  const repeatButtonOf = (title: string) => rowOf(title).querySelector<HTMLButtonElement>(".plugin-repeat-edit__button")!;  check(document.querySelectorAll(".plugin-time-edit").length === 7 && document.querySelectorAll(".plugin-repeat-edit").length === 7,
    "每个未完成行都有时间与重复编辑按钮");
  check(!rowOf("已完成的活").querySelector(".plugin-time-edit") && !rowOf("已完成的活").querySelector(".plugin-repeat-edit"),
    "已完成行不提供时间与重复编辑");
  check(timeButtonOf("逾期的活").getAttribute("aria-label") === t.setTime("逾期的活")
    && repeatButtonOf("逾期的活").getAttribute("aria-label") === t.setRepeat("逾期的活"), "两个编辑按钮有无障碍名称");
  // The time editor: a prefilled day, an all-day default, and a time that must be picked first.
  await act(async () => timeButtonOf("逾期的活").click());
  await wait();
  const timePopover = document.querySelector(".plugin-time-edit__popover");
  check(timePopover?.getAttribute("role") === "group" && getComputedStyle(timePopover!).position === "fixed",
    "点时间按钮打开浮层，fixed 定位不被列表裁掉");
  const dateInput = timePopover!.querySelector<HTMLInputElement>('input[type="date"]')!;
  check(Boolean(dateInput.value), "日期默认当前到期日");
  const allDay = timePopover!.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
  check(allDay.checked, "默认是全天");
  await act(async () => allDay.click());
  await wait();
  check(timePopover!.querySelector('input[type="time"]') !== null, "取消全天后出现时刻输入");
  const save = timePopover!.querySelector<HTMLButtonElement>(".plugin-time-edit__save")!;
  check(save.disabled, "没选时刻时保存不可点");
  await typeInto(act, timePopover!.querySelector<HTMLInputElement>('input[type="time"]')!, "09:30");
  check(!save.disabled, "选了时刻后保存可以点");
  await act(async () => save.click());
  await wait();
  check(ran.includes(`dida365/time.p1.late.${dayFromNow(-1)}.09:30`), "保存把日期和时刻交给插件");
  check(!document.querySelector(".plugin-time-edit__popover"), "保存成功后浮层收起");
  await act(async () => timeButtonOf("今天要做的活").click());
  await wait();
  await act(async () => document.querySelector(".plugin-time-edit__popover")!.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
  await wait();
  await typeInto(act, document.querySelector(".plugin-time-edit__popover")!.querySelector<HTMLInputElement>('input[type="time"]')!, "10:00");
  await act(async () => document.querySelector<HTMLButtonElement>(".plugin-time-edit__popover .plugin-time-edit__save")!.click());
  await wait();
  check(rowOf("今天要做的活").querySelector(".plugin-tasks__error")?.textContent === "TickTick time update failed with status 500",
    "时间保存失败在行内显示原因");
  await act(async () => document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })));
  await wait();
  check(!document.querySelector(".plugin-time-edit__popover"), "点浮层外自动收起");
  // The repeat editor: presets seeded from the row's rule, weekly days, and the anchor choice.
  await act(async () => repeatButtonOf("重复的活").click());
  await wait();
  const popover = () => document.querySelector(".plugin-repeat-edit__popover")!;
  check(popover().getAttribute("role") === "group" && getComputedStyle(popover()).position === "fixed",
    "点重复按钮打开浮层，fixed 定位不被列表裁掉");
  const kinds = [...popover().querySelectorAll<HTMLButtonElement>('.plugin-repeat-edit__kinds[role="radiogroup"]')][0]
    .querySelectorAll<HTMLButtonElement>('[role="radio"]');
  check(kinds.length === 3 && kinds[0].getAttribute("aria-checked") === "true", "重复的活按规则落在「每天」预设上");  const anchors = [...popover().querySelectorAll<HTMLButtonElement>('.plugin-repeat-edit__kinds[role="radiogroup"]')][1]
    .querySelectorAll<HTMLButtonElement>('[role="radio"]');
  check(anchors.length === 2 && anchors[0].getAttribute("aria-checked") === "true", "默认重复起点是按到期日");
  await act(async () => kinds[1].click());
  await wait();
  const dayButtons = () => [...popover().querySelectorAll<HTMLButtonElement>(".plugin-repeat-edit__day")];
  check(dayButtons().length === 7 && dayButtons()[0].getAttribute("aria-pressed") === "true", "每周预设给出七个星期按钮，默认周一");
  await act(async () => dayButtons()[2].click());
  await wait();
  check(dayButtons()[2].getAttribute("aria-pressed") === "true" && dayButtons()[1].getAttribute("aria-pressed") === "false",
    "点星期三打勾且不影响其他天");
  const repeatSave = popover().querySelector<HTMLButtonElement>(".plugin-repeat-edit__save")!;
  await act(async () => repeatSave.click());
  await wait();
  check(ran.includes("dida365/repeat.p4.loop.0:RRULE:FREQ=WEEKLY;BYDAY=MO,WE"), "保存把锚点和规则字符串交给插件");
  check(!document.querySelector(".plugin-repeat-edit__popover"), "重复保存成功后浮层收起");
  // A row without a rule has nothing to clear; a rule-bearing row offers the clear, and the
  // plugin receives it as its own action.
  await act(async () => repeatButtonOf("逾期的活").click());
  await wait();
  check(document.querySelector(".plugin-repeat-edit__popover .plugin-repeat-edit__clear") === null, "没有重复的行没有清除按钮");
  await act(async () => document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })));
  await wait();
  await act(async () => repeatButtonOf("重复的活").click());
  await wait();
  await act(async () => popover().querySelector<HTMLButtonElement>(".plugin-repeat-edit__clear")!.click());
  await wait();
  check(ran.includes("dida365/repeat.p4.loop.clear"), "清除重复把 clear 动作交给插件");
  // A failed repeat write reports through the row, like every write on this page.
  await act(async () => repeatButtonOf("今天要做的活").click());
  await wait();
  await act(async () => document.querySelector<HTMLButtonElement>(".plugin-repeat-edit__popover .plugin-repeat-edit__save")!.click());
  await wait();
  check(rowOf("今天要做的活").querySelector(".plugin-tasks__error")?.textContent === "TickTick repeat update failed with status 500",
    "重复保存失败在行内显示原因");
  await act(async () => document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })));
  await wait();
}
