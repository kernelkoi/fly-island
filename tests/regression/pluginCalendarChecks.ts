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
  const editor = () => document.querySelector<HTMLElement>(".plugin-schedule-edit__inline");
  const pickDay = async (day: string) => {
    await act(async () => editor()?.querySelector<HTMLButtonElement>(".plugin-schedule-edit__pick")?.click());
    await selectDay(day);
  };
  const closeEditor = async () => {
    await act(async () => editor()?.querySelector<HTMLButtonElement>(".plugin-schedule-edit__cancel")?.click());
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

  // A draft date does not switch the right panel or write. Failed writes keep it for retry.
  await act(async () => scheduleOf("今天要做的活")!.click());
  await wait();
  check(document.querySelector(".plugin-calendar .plugin-schedule-edit__inline"), "日历日程编辑留在右栏");
  check(!document.querySelector(".plugin-schedule-edit__popover [data-date], .plugin-schedule-edit__inline [data-date]"), "日历日程编辑不显示第二个月历");
  if (!editor()) return;
  check(editor()?.querySelector("input[type=time]")?.getAttribute("value") === "18:30", "编辑器读回原到期时刻");
  check(editor()?.querySelector('[data-repeat-kind="none"]')?.getAttribute("aria-checked") === "true"
    && editor()?.querySelector('[data-repeat-kind="daily"]')?.getAttribute("aria-checked") === "false",
    "未设置重复时默认落在「不重复」，不预选每天");
  const beforePick = ran.length;
  await pickDay(dayFromNow(1));
  check(ran.length === beforePick && document.querySelector(".todo-day-detail")?.getAttribute("data-date") === dayFromNow(0),
    "左侧选目标日不写回、不切换右栏浏览日期");
  check(document.querySelector(`.todo-calendar__day[data-date="${dayFromNow(1)}"][data-schedule-target][aria-pressed="false"]`),
    "目标日期与浏览日期单独标记");
  await act(async () => editor()!.querySelector<HTMLButtonElement>(".plugin-schedule-edit__save")!.click());
  await wait();
  check(ran.includes(`dida365/time.p1.today.${dayFromNow(1)}.18:30`), "只改日期也保留原到期时刻");
  check(rowOf("今天要做的活").querySelector(".todo-day-row__error")?.textContent === "TickTick time update failed with status 500",
    "日历里改期失败在原行显示插件错误原文");
  check(editor() !== null, "失败后编辑区保持打开，便于重试");
  await act(async () => editor()!.querySelector<HTMLButtonElement>('[data-repeat-kind="daily"]')!.click());
  await wait();
  const beforeCombined = ran.length;
  await act(async () => editor()!.querySelector<HTMLButtonElement>(".plugin-schedule-edit__save")!.click());
  await wait();
  check(ran.length === beforeCombined + 1
    && ran[ran.length - 1] === `dida365/schedule.p1.today.${dayFromNow(1)}.18:30.0:RRULE:FREQ=DAILY`,
    "同时改日期与重复只发一个日程动作，并保留原时刻");
  check(editor() !== null && rowOf("今天要做的活").querySelector(".todo-day-row__error")?.textContent === "TickTick schedule update failed with status 401",
    "组合日程请求失败时保留原行、草稿和错误");
  await closeEditor();
  check(!editor(), "取消关闭日程编辑区");

  await selectDay(dayFromNow(1));
  check(document.querySelector(".todo-day-detail__summary")?.textContent === t.taskCount(2),
    "切到明天，右栏只列明天的两条未完成任务");
  await act(async () => scheduleOf("学习清单的活")!.click());
  await wait();
  await pickDay(dayFromNow(2));
  await act(async () => editor()!.querySelector<HTMLButtonElement>('[data-repeat-kind="daily"]')!.click());
  await wait();
  const beforeLegacySave = ran.length;
  const legacySave = editor()!.querySelector<HTMLButtonElement>(".plugin-schedule-edit__save")!;
  check(legacySave.disabled && editor()!.textContent?.includes(t.scheduleSplitUpdates),
    "旧插件不支持组合改期时保存不可点并说明原因");
  await act(async () => legacySave.click());
  await wait();
  check(ran.length === beforeLegacySave && editor(), "旧插件不支持组合改期时不执行部分写入");
  await closeEditor();
  await act(async () => scheduleOf("学习清单的活")!.click());
  await wait();
  await pickDay(dayFromNow(2));
  await act(async () => editor()!.querySelector<HTMLButtonElement>(".plugin-schedule-edit__save")!.click());
  await wait();
  check(ran.includes(`dida365/due.p2.study.${dayFromNow(2)}`), "确认是全天时改期走该行自己的日期命名空间");
  check(!editor() && document.querySelector(".todo-day-detail")?.getAttribute("data-date") === dayFromNow(1),
    "改期成功后关闭编辑区，仍留在原日期");
  await act(async () => document.querySelector<HTMLButtonElement>(".plugin-calendar__view-date")!.click());
  await wait();
  check(document.querySelector(".todo-day-detail")?.getAttribute("data-date") === dayFromNow(2), "可主动跳到新日期");
  await selectDay(dayFromNow(1));

  const ranBeforeOpen = ran.length;
  await act(async () => scheduleOf("收件箱的活")!.click());
  await wait();
  check(ran.slice(ranBeforeOpen).every((action) => action.endsWith(".fetch")), "打开编辑区只读取，不写回");
  check(!document.querySelector(".plugin-detail"), "打开日程编辑区不会同时打开详情框");
  check(scheduleOf("收件箱的活")?.getAttribute("aria-expanded") === "true", "按钮报告展开状态");
  await pickDay(dayFromNow(2));
  check(editor()?.querySelector<HTMLButtonElement>(".plugin-schedule-edit__save")?.disabled,
    "旧插件未提供时刻时，不允许改期隐式写成全天");
  const clearLink = [...editor()!.querySelectorAll<HTMLButtonElement>(".plugin-schedule-edit__clear")]
    .find((button) => button.textContent === clearDateText)!;
  await act(async () => clearLink.click());
  await wait();
  check(!ran.includes("dida365/due.inbox.quick.clear") && editor(), "清除日期只改草稿，不立刻发动作");
  await act(async () => editor()!.querySelector<HTMLButtonElement>(".plugin-schedule-edit__save")!.click());
  await wait();
  check(ran.includes("dida365/due.inbox.quick.clear"), "保存清除日期时把 clear 动作交给插件");
  check(!editor(), "清除保存成功后关闭编辑区");

  // Back to today, so the page's later checks read the same day they started on.
  await act(async () => document.querySelector<HTMLButtonElement>(".todo-calendar__today")!.click());
  await wait();
  check(document.querySelectorAll(".todo-day-row").length === 3, "回到今天，右栏仍是今天的三行");
}