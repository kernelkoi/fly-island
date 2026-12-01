// The calendar view's in-row reschedule checks (R36): the calendar reuses the list view's
// schedule editor on each open row, so these verify the wiring, the error line and the popover's
// place on the page. Split out of plugin-tasks.tsx to keep that page under the 400-line cap.
import { TRANSLATIONS } from "../../src/i18n";
import type { PluginPageText } from "../../src/i18n/sections/plugins";
import { locale } from "./pluginTasksFixture.ts";

type Check = (condition: unknown, label: string) => void;

const clearDateText = TRANSLATIONS[locale].notebook.clearDate;

export async function verifyCalendarEdit(
  check: Check,
  t: PluginPageText,
  ran: string[],
  act: (fn: () => unknown) => Promise<void>,
  wait: () => Promise<void>,
  dayFromNow: (offset: number) => string,
) {
  // Row text may carry the row's error under the title, so match on the opening words.
  const rowOf = (title: string) =>
    [...document.querySelectorAll<HTMLElement>(".todo-day-row")].find((row) => row.textContent?.startsWith(title))!;
  const scheduleOf = (title: string) => rowOf(title).querySelector<HTMLButtonElement>(".plugin-schedule-edit__button");
  const popover = () => document.querySelector<HTMLElement>(".plugin-schedule-edit__popover");
  const pickDay = async (day: string) => {
    await act(async () => document.querySelector<HTMLButtonElement>(`.plugin-schedule-edit__popover [data-date="${day}"]`)!.click());
    await wait();
  };
  const closePopover = async () => {
    await act(async () => document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })));
    await wait();
  };
  // Tomorrow is in the month grid as a trailing day in most months; a month that ends on a
  // Saturday hides it, so walk to the next month first when the button is not drawn.
  const selectDay = async (day: string) => {
    const buttonOf = () => document.querySelector<HTMLButtonElement>(`.todo-calendar__day[data-date="${day}"]`);
    if (!buttonOf()) {
      const nextMonth = TRANSLATIONS[locale].notebook.nextMonth;
      await act(async () => [...document.querySelectorAll<HTMLButtonElement>(".todo-calendar__nav > button")]
        .find((button) => button.getAttribute("aria-label") === nextMonth)!.click());
      await wait();
    }
    await act(async () => buttonOf()!.click());
    await wait();
  };

  // Only the open rows offer the entry; the finished ones are reopened, not rescheduled.
  check(scheduleOf("今天要做的活") !== null, "日历的未完成行有改期按钮");
  check(!scheduleOf("已完成的活") && !scheduleOf("刚完成的活"), "日历的已完成行不提供改期");
  check(scheduleOf("今天要做的活")?.getAttribute("aria-label") === t.scheduleEdit("今天要做的活")
    && scheduleOf("今天要做的活")?.dataset.tip === t.scheduleHint,
    "日历的改期按钮与待办视图共用名称和说明");

  // A failed write stays on the row and quotes the plugin, while the popover waits for a retry.
  await act(async () => scheduleOf("今天要做的活")!.click());
  await wait();
  check(popover()?.getAttribute("role") === "group", "日历里点改期按钮打开同一个浮层");
  await pickDay(dayFromNow(1));
  await act(async () => popover()!.querySelector<HTMLButtonElement>(".plugin-schedule-edit__save")!.click());
  await wait();
  check(ran.includes(`dida365/due.p1.today.${dayFromNow(1)}`), "日历里保存把日期动作交给该行的日期命名空间");
  check(rowOf("今天要做的活").querySelector(".todo-day-row__error")?.textContent === "TickTick due date update failed with status 500",
    "日历里改期失败在原行显示插件错误原文");
  check(popover() !== null, "失败后浮层保持打开，便于重试");
  await act(async () => popover()!.querySelector<HTMLButtonElement>(".plugin-schedule-edit__kind")!.click());
  await wait();
  const beforeCombined = ran.length;
  await act(async () => popover()!.querySelector<HTMLButtonElement>(".plugin-schedule-edit__save")!.click());
  await wait();
  check(ran.length === beforeCombined + 1 && ran[ran.length - 1]?.startsWith(`dida365/schedule.p1.today.${dayFromNow(1)}.allday.0:RRULE:`),
    "同时改日期与重复只发一个日程动作");
  check(popover() !== null && rowOf("今天要做的活").querySelector(".todo-day-row__error")?.textContent === "TickTick schedule update failed with status 401",
    "组合日程请求失败时保留原行、浮层和错误");
  await closePopover();
  check(!popover(), "点浮层外收起");

  // Another day's open rows: the same editor writes through that row's own namespace.
  await selectDay(dayFromNow(1));
  check(document.querySelector(".todo-day-detail__summary")?.textContent === t.taskCount(2),
    "切到明天，右栏只列明天的两条未完成任务");
  await act(async () => scheduleOf("学习清单的活")!.click());
  await wait();
  await pickDay(dayFromNow(2));
  await act(async () => popover()!.querySelector<HTMLButtonElement>(".plugin-schedule-edit__save")!.click());
  await wait();
  check(ran.includes(`dida365/due.p2.study.${dayFromNow(2)}`), "日历里改期走该行自己的日期命名空间");
  check(!popover(), "改期成功后浮层收起");
  check(!rowOf("学习清单的活").querySelector(".todo-day-row__error"), "成功的改期不在行内留下错误");

  // Clearing the day is the same one-click write it is in the list view.
  await act(async () => scheduleOf("收件箱的活")!.click());
  await wait();
  await act(async () => [...popover()!.querySelectorAll<HTMLButtonElement>(".plugin-schedule-edit__clear")]
    .find((button) => button.textContent === clearDateText)!.click());
  await wait();
  check(ran.includes("dida365/due.inbox.quick.clear"), "日历里清除日期把 clear 动作交给插件");
  check(!popover(), "清除成功后浮层收起");

  // Opening the editor writes nothing and opens no other popup; the button stays visible while
  // its popover (portaled outside the row) is open, so the row does not lose its own control.
  const ranBeforeOpen = ran.length;
  await act(async () => scheduleOf("学习清单的活")!.click());
  await wait();
  check(ran.length === ranBeforeOpen, "打开改期浮层不发出任何动作");
  check(!document.querySelector(".plugin-detail"), "打开改期浮层不会同时打开详情框");
  check(scheduleOf("学习清单的活")?.getAttribute("aria-expanded") === "true", "浮层打开时按钮报展开状态");
  check(getComputedStyle(rowOf("学习清单的活").querySelector(".todo-day-row__action")!).opacity === "1",
    "浮层打开时改动按钮仍可见");
  await closePopover();

  // Back to today, so the page's later checks read the same day they started on.
  await act(async () => document.querySelector<HTMLButtonElement>(".todo-calendar__today")!.click());
  await wait();
  check(document.querySelectorAll(".todo-day-row").length === 3, "回到今天，右栏仍是今天的三行");
}