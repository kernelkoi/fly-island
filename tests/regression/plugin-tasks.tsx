import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { I18nProvider } from "../../src/i18n";
import { PluginTasksPanel } from "../../src/features/plugins/PluginTasksPanel";
import { PluginFocusProvider } from "../../src/features/plugins/PluginFocusContext";
import { PLUGIN_RUNTIME_ENABLED } from "../../src/features/releaseFlags.ts";
import { dayFromNow, dayToday, locale, name, ran, setDidaStatus, t, todoText } from "./pluginTasksFixture.ts";
import { verifyTaskDetail } from "./pluginDetailChecks.ts";
import { verifyTaskEdit } from "./pluginEditChecks.ts";
import { verifyCalendarEdit } from "./pluginCalendarChecks.ts";
import { verifyListMenu } from "./pluginListChecks.ts";
import { verifyTaskControls } from "./pluginTaskControlChecks.ts";
import "../../src/styles/tokens.css";
import "../../src/styles/base.css";
import "../../src/features/plugins/PluginTasksPanel.css";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const messages: string[] = [];
function check(condition: unknown, label: string) {
  if (!condition) throw new Error(label);
  messages.push(`PASS ${label}`);
}
const wait = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
const root = createRoot(document.getElementById("fixture")!);
try {
  await act(async () => root.render(
    <StrictMode><I18nProvider><PluginFocusProvider><PluginTasksPanel /></PluginFocusProvider></I18nProvider></StrictMode>,
  ));
  await wait();
  if (!PLUGIN_RUNTIME_ENABLED) {
    check(!document.querySelector(".plugin-tasks__row"), "关闭时没有任务行");
  } else {
    const rows = [...document.querySelectorAll(".plugin-tasks__row")];
    const titles = () => [...document.querySelectorAll(".plugin-tasks__row .todo-title")].map((title) => title.textContent);
    check(rows.length === 9, "只有启用的、发布会话的插件出任务行（空会话且无状态的插件整块不显示）");
    check(titles().join("|") === "重复的活|逾期的活|今天要做的活|收件箱的活|学习清单的活|生活清单的活|刚完成的活|已完成的活|上次拉到的活",
      "未完成任务在上，已完成分组在列表底部，组内最近完成的在上");
    check(rows[0].querySelector(".plugin-tasks__detail")?.textContent === `重复 · ${t.repeatsOverdue(1)}`,
      "过去到期的重复任务显示逾期，而不是今天");
    check(rows[1].querySelector(".plugin-tasks__detail")?.textContent === `工作 · ${t.overdueDays(1)}`, "详情行显示清单和到期信息");
    check(!rows.some((row) => row.querySelector(".plugin-tasks__detail")?.textContent?.includes("进行中")), "任务行不显示 Agent 的状态词");
    check(rows[0].classList.contains("todo-item"), "任务行使用待办页的行样式");
    check(!document.querySelector(".plugin-tasks .plugin-icon"), "插件页不再显示插件标志");
    check(!document.querySelector(".agent-quota__values span")?.textContent, "插件块不再重复显示额度名");
    check((document.querySelector(".plugin-tasks__plugin") as HTMLElement | null)?.getAttribute("aria-label") === name[locale],
      "插件名只作为无障碍标签");
    check(!document.querySelector(".plugin-tasks__plugin-name"), "待办和日历上方不再显示插件名字样");
    check(document.querySelectorAll(".plugin-tasks__plugin").length === 4,
      "有内容、声明 composer、未配置和刷新失败的插件各占一块");
    const blocks = [...document.querySelectorAll<HTMLElement>(".plugin-tasks__plugin")];
    const unconfigured = blocks.find((block) => block.querySelector(".plugin-tasks__empty"));
    check(unconfigured?.querySelector(".plugin-tasks__empty")?.textContent === t.notConfigured,
      "未配置的插件引导去设置而不是被当成没有任务");
    check(!unconfigured?.querySelector("input"), "未配置的插件不显示快速添加");
    const staleBlock = blocks.find((block) => block.querySelector(".plugin-tasks__stale"));
    check(staleBlock?.querySelector(".plugin-tasks__stale")?.textContent === t.refreshFailed,
      "刷新失败给出一次失败提示");
    check(staleBlock?.querySelector(".plugin-tasks__row .todo-title")?.textContent === "上次拉到的活",
      "刷新失败保留上次的任务行");
    const emptyBlock = blocks.find((block) => block.querySelector(".plugin-tasks__none"));
    check(emptyBlock?.querySelector(".plugin-tasks__none")?.textContent === t.noTasks,
      "已配置但没有未完成任务时显示没有待办");
    check(document.querySelector(".plugin-tasks .agent-quota__agent"), "额度环用 Agent 页的原生组件");
    check(document.querySelector(".plugin-tasks__progress span")?.textContent === "2/8", "待办视图显示完成进度");
    const viewSwitch = document.querySelector(".plugin-tasks__toolbar .todo-view-switch");
    check(viewSwitch && viewSwitch.querySelectorAll(".todo-view-switch__segment").length === 2, "插件页有待办和日历两个视图");
    await act(async () => document.querySelector<HTMLButtonElement>('.todo-view-switch__segment[data-view="calendar"]')!.click()); await wait();
    check(document.querySelector(".plugin-calendar") && !document.querySelector(".plugin-tasks__dates"), "切到日历后显示月历，不显示日期标签");
    const dayRows = [...document.querySelectorAll(".todo-day-row")];
    check(dayRows.length === 3 && dayRows.map((row) => row.textContent).join("|").includes("今天要做的活"), "日历右栏只列选中那天的任务");
    check(dayRows.some((row) => row.classList.contains("todo-day-row--done")), "已完成任务在日历里划线");
    check(dayRows.every((row) => row.querySelector("button.todo-day-row__check")), "日历的行用左边的方框勾选");
    check(!document.querySelector(".todo-day-detail .todo-day-row__button"), "日历的行不再把勾选放在右边");
    check(document.querySelector('.todo-calendar__day[data-date="' + dayFromNow(0) + '"] .todo-calendar__dot--done'),
      "月历圆点也标出已完成的当天任务（灰色点）");
    const dayRowOf = (title: string) => dayRows.find((row) => row.textContent === title)!;
    const doneCheck = dayRowOf("已完成的活").querySelector<HTMLButtonElement>(".todo-day-row__check")!;
    check(doneCheck.getAttribute("aria-pressed") === "true" && doneCheck.getAttribute("aria-label") === t.reopenTask("已完成的活"),
      "已完成的方框表示已勾选，点它撤销完成");
    await act(async () => doneCheck.click()); await wait();
    check(ran.includes("dida365/reopen.p1.done"), "在日历里点方框撤销该任务");
    const openCheck = dayRowOf("今天要做的活").querySelector<HTMLButtonElement>(".todo-day-row__check")!;
    check(openCheck.getAttribute("aria-pressed") === "false" && openCheck.getAttribute("aria-label") === t.markComplete("今天要做的活"),
      "未完成的方框表示未勾选，点它完成任务");
    await act(async () => openCheck.click()); await wait();
    check(ran.includes("dida365/complete.p1.today"), "在日历里点方框完成该任务");
    await act(async () => dayRowOf("刚完成的活").querySelector<HTMLButtonElement>(".todo-day-row__check")!.click()); await wait();
    check(document.querySelector(".plugin-calendar__error")?.textContent === "TickTick reopen failed with status 404",
      "日历里撤销失败时行内说明原因");
    // 计数只算未完成：今天三行里只有一行还没做完。
    check(document.querySelector(".todo-day-detail__summary")?.textContent === t.taskCount(1), "日历的当天任务数不计已完成");
    const legendText = document.querySelector(".todo-date-overview__sidebar .plugin-calendar__legend")?.textContent ?? "";
    check(legendText.includes(`${t.legendOverdue} 2`) && legendText.includes(`${t.legendToday} 1`),
      "月历下方显示逾期和今天数量");
    check(legendText.includes(t.legendUndated(0)), "无日期任务在图例里注明不显示");
    check(!document.querySelector(".todo-day-detail .plugin-calendar__legend"), "图例不在右侧任务栏");
    // 日历右栏的行文字也是详情入口：点它开同一个详情弹框，动作仍发给插件的 detail 命名空间。
    check(dayRows.every((row) => row.querySelector("button.todo-day-row__title--button")), "日历的行文字都是详情入口");
    const dayDetailOf = (title: string) => dayRowOf(title).querySelector<HTMLButtonElement>(".todo-day-row__title--button")!;
    check(dayDetailOf("今天要做的活").getAttribute("aria-label") === t.taskDetail("今天要做的活"), "日历的详情入口有无障碍名称");
    await act(async () => dayDetailOf("今天要做的活").click()); await wait();
    check(document.querySelector('.plugin-detail-overlay[role="dialog"]')?.getAttribute("aria-label") === t.detailTitle, "在日历里点行文字弹出详情框");
    check(ran.includes("dida365/detail.p1.today.fetch"), "日历里的详情同样向插件发 fetch 动作");
    check((document.querySelector(".plugin-detail__input") as HTMLTextAreaElement | null)?.value === "p1:today 的正文",
      "日历里的详情显示任务正文");
    await act(async () => document.querySelector<HTMLButtonElement>(".plugin-detail__close")!.click()); await wait();
    check(!document.querySelector(".plugin-detail"), "关掉详情框后日历回到没有弹框的状态");
    check(document.activeElement === dayDetailOf("今天要做的活"), "关掉详情框后键盘焦点回到日历的详情入口");
    const addInput = document.querySelector<HTMLInputElement>(".plugin-quick-add--calendar input");
    check(addInput?.placeholder === t.addTaskFor(dayToday), "右栏底部有快速添加输入框");
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      setter.call(addInput, "p:5.买牛奶");
      addInput!.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await wait();
    await act(async () => {
      addInput!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    await wait();
    check(ran.includes(`dida365/create.${dayFromNow(0)}.p:0.list:inbox.p:5.买牛奶`), "回车把标题和选中日期交给插件");
    check(addInput?.value === "", "添加成功后清空输入框");
    // R35: the priority picker inside the input row. One flag button opens a four-level menu;
    // a pick rides the action as p:5 between the day and the title, and resets to "none" once
    // the add succeeds.
    const priorityButton = document.querySelector<HTMLButtonElement>(".plugin-quick-add--calendar .plugin-quick-add__priority-button")!;
    const priorityMenu = () => document.querySelector<HTMLElement>(".plugin-quick-add__priority-menu")!;
    const priorityItem = (label: string) =>
      [...priorityMenu().querySelectorAll<HTMLButtonElement>(".plugin-sort-menu__item")]
        .find((button) => button.querySelector(".plugin-sort-menu__label")?.textContent === label)!;
    check(priorityButton.getAttribute("aria-label") === t.pickPriority(t.priorities.none)
      && priorityButton.getAttribute("aria-expanded") === "false" && !priorityMenu(),
      "快添优先级默认「无」，按钮带无障碍名，菜单收起");
    await act(async () => priorityButton.click()); await wait();
    check(priorityMenu()?.getAttribute("role") === "menu" && getComputedStyle(priorityMenu()).position === "fixed"
      && priorityItem(t.priorities.none).getAttribute("aria-checked") === "true"
      && priorityMenu().querySelectorAll(".plugin-sort-menu__item").length === 4,
      "点旗帜打开四档优先级菜单，fixed 定位不被列表裁掉");
    await act(async () => priorityItem(t.priorities.high).click()); await wait();
    check(!priorityMenu() && priorityButton.getAttribute("aria-label") === t.pickPriority(t.priorities.high)
      && priorityButton.classList.contains("plugin-quick-add__priority-button--set"),
      "选高后菜单收起，按钮点亮并报当前档位");
    await act(async () => {
      setter.call(addInput, "带优先级的活");
      addInput!.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await wait();
    await act(async () => {
      addInput!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    await wait();
    check(ran.includes(`dida365/create.${dayFromNow(0)}.p:5.list:inbox.带优先级的活`), "选了高优先级后动作带 p:5 段");
    check(priorityButton.getAttribute("aria-label") === t.pickPriority(t.priorities.none)
      && !priorityButton.classList.contains("plugin-quick-add__priority-button--set"), "添加成功后档位复位为「无」");
    // Escape closes the menu without changing the pick, and returns focus to the flag.
    await act(async () => priorityButton.click()); await wait();
    await act(async () => priorityMenu().dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    await wait();
    check(!priorityMenu() && document.activeElement === priorityButton, "Escape 收起菜单并把焦点还给旗帜按钮");
    // R36: the calendar's open rows carry the same schedule editor, so a task can move to
    // another day from the calendar's own list, with the list view's error line.
    await verifyCalendarEdit(check, t, ran, act, wait, dayFromNow);
    await act(async () => document.querySelector<HTMLButtonElement>('.todo-view-switch__segment[data-view="today"]')!.click()); await wait();
    const listAdd = document.querySelector<HTMLInputElement>(".plugin-tasks__add input");
    check(document.querySelectorAll(".plugin-tasks__add input").length === 2,
      "没有任务但声明 composer 的插件也显示添加框");
    check(!document.querySelector('[aria-label="emptyTodo"] .plugin-quick-add__priority-button'),
      "旧 composer 插件没有优先级控件");
    check(listAdd?.placeholder === t.addTaskFor(dayToday), "待办视图也有快速添加输入框");
    check(getComputedStyle(document.querySelector(".plugin-tasks__add")!).position !== "sticky",
      "快速添加不再固定在页面底部，不遮挡任务行");
    await act(async () => {
      setter.call(listAdd, "写周报");
      listAdd!.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await wait();
    await act(async () => {
      listAdd!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    await wait();
    check(ran.includes(`dida365/create.${dayFromNow(0)}.p:0.list:inbox.写周报`), "待办页回车把标题和今天交给插件");
    check(listAdd?.value === "", "待办页添加成功后清空输入框");
    // The list view's box has the same picker; a picked level rides the action there too.
    const listPriorityButton = document.querySelector<HTMLButtonElement>(".plugin-tasks__add .plugin-quick-add__priority-button")!;
    await act(async () => listPriorityButton.click()); await wait();
    const listPriorityItem = (label: string) =>
      [...document.querySelectorAll<HTMLElement>(".plugin-quick-add__priority-menu .plugin-sort-menu__item")]
        .find((button) => button.querySelector(".plugin-sort-menu__label")?.textContent === label)!;
    await act(async () => listPriorityItem(t.priorities.low).click()); await wait();
    await act(async () => {
      setter.call(listAdd, "低优先级快添");
      listAdd!.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await wait();
    await act(async () => {
      listAdd!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    await wait();
    check(ran.includes(`dida365/create.${dayFromNow(0)}.p:1.list:inbox.低优先级快添`), "待办页快添动作带选中的低优先级段");
    check(listPriorityButton.getAttribute("aria-label") === t.pickPriority(t.priorities.none)
      && !listPriorityButton.classList.contains("plugin-quick-add__priority-button--set"), "待办页添加成功后档位复位");
    // The list filter's button and multi-select menu: the checks (and the pickList helper the
    // sort section reuses) live in pluginListChecks.ts to keep this page under the line cap.
    const pickList = await verifyListMenu(check, t, ran, act, wait, {
      titles,
      type: (input, text) => {
        setter.call(input, text);
        input!.dispatchEvent(new Event("input", { bubbles: true }));
      },
      dayFromNow,
    });
    // The inbox and repeat rows get their wording from the UI's own language, not the plugin.
    const inboxRow = [...document.querySelectorAll(".plugin-tasks__row")]
      .find((row) => row.querySelector(".todo-title")?.textContent === "收件箱的活")!;
    check(inboxRow.querySelector(".plugin-tasks__detail")?.textContent === `${t.inbox} · ${t.dueOn(dayFromNow(1))}`,
      "收集箱行用前端文案命名清单和到期");
    const loopRow = [...document.querySelectorAll(".plugin-tasks__row")]
      .find((row) => row.querySelector(".todo-title")?.textContent === "重复的活")!;
    check(loopRow.querySelector(".plugin-tasks__detail")?.textContent === `重复 · ${t.repeatsOverdue(1)}`,
      "重复任务的过去到期日显示逾期，而不是今天的重复文案");
    // A rejected quick add keeps the text and shows the host's error as-is.
    const failAdd = document.querySelector<HTMLInputElement>(".plugin-tasks__add input");
    await act(async () => {
      setter.call(failAdd, "失败添加");
      failAdd!.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await wait();
    await act(async () => {
      failAdd!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    await wait();
    check(ran.includes(`dida365/create.${dayFromNow(0)}.p:0.list:inbox.失败添加`), "失败的动作也送到了插件");
    check(failAdd?.value === "失败添加", "添加失败后输入保留");
    check(document.querySelector(".plugin-tasks__add .plugin-quick-add__error")?.textContent === "TickTick create failed with status 500",
      "添加失败在输入框下显示行内错误");
    for (const [draft, message] of [["未确认", t.actionUnconfirmed], ["排队过期", t.actionExpired]]) {
      await act(async () => {
        setter.call(failAdd, draft);
        failAdd!.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await act(async () => failAdd!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
      await wait();
      check(failAdd?.value === draft && document.querySelector('.plugin-tasks__add [role="alert"]')?.textContent === message,
        "新建未确认与未执行的提示不同，且都保留输入");
      check(ran.filter((id) => id.endsWith(`.${draft}`)).length === 1, "不自动重试新建");
    }
    // Losing the reply to a worker restart must not take the box, the text or the advice with it.
    const restartDraft = "重启未确认";
    await act(async () => {
      setter.call(failAdd, restartDraft);
      failAdd!.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => failAdd!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    await wait();
    const restartInput = () => document.querySelector<HTMLInputElement>(".plugin-tasks__add input");
    check(restartInput()?.value === restartDraft && document.querySelector('.plugin-tasks__add [role="alert"]')?.textContent === t.actionUnconfirmed,
      "插件重启时草稿和「先核对」提示都保留");
    check(restartInput()?.disabled === true, "重启期间不能再提交");
    await act(async () => setDidaStatus("running", false));
    await wait();
    check(restartInput()?.disabled === false && restartInput()?.value === restartDraft, "插件恢复后仍是同一份草稿");
    await act(async () => {
      setter.call(restartInput(), "");
      restartInput()!.dispatchEvent(new Event("input", { bubbles: true }));
    });
    // Titles past the shared 200-character cap are rejected before the action runs.
    await act(async () => {
      setter.call(failAdd, "测".repeat(201));
      failAdd!.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await wait();
    await act(async () => {
      failAdd!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    await wait();
    check(document.querySelector(".plugin-tasks__add .plugin-quick-add__error")?.textContent === t.titleTooLong, "超长标题被前端拦下并提示");
    const buttons = [...document.querySelectorAll<HTMLButtonElement>(".plugin-tasks__row .todo-check")];
    check(buttons.length === 9 && buttons.every((button) => !button.disabled), "未完成和已完成的勾选都可以点（后者是撤销）");
    // Today's finished rows sit in their own group at the bottom, newest completion first.
    const doneGroup = document.querySelector(".plugin-tasks__done");
    check(doneGroup?.querySelector(".plugin-tasks__done-head")?.textContent === t.completedGroup(2), "待办页底部有已完成分组");
    check([...(doneGroup?.querySelectorAll(".todo-title") ?? [])].map((title) => title.textContent).join("|") === "刚完成的活|已完成的活", "已完成分组里最近完成的在上");
    check(document.querySelector(".plugin-tasks__plugin")?.lastElementChild?.classList.contains("plugin-tasks__done"), "已完成分组排在列表最下方");
    const rowOf = (title: string) => [...document.querySelectorAll(".plugin-tasks__row")].find((row) => row.querySelector(".todo-title")?.textContent === title)!;
    const checkOf = (title: string) => rowOf(title).querySelector<HTMLButtonElement>(".todo-check")!;
    // Starting a task is this side's own act: it runs no plugin action and writes nothing back.
    const startOf = (title: string) => rowOf(title).querySelector<HTMLButtonElement>(".plugin-tasks__focus")!;
    check(document.querySelectorAll(".plugin-tasks__focus").length === 7, "只有未完成的行有开始按钮，已完成的行没有");
    check(startOf("逾期的活").getAttribute("aria-label") === todoText.actionOnTask(todoText.start, "逾期的活"), "开始按钮有无障碍名称");
    const ranBeforeStart = ran.length;
    await act(async () => startOf("逾期的活").click()); await wait();
    check(ran.length === ranBeforeStart, "开始任务不调用插件动作，不改滴答里的数据");
    check(startOf("逾期的活").getAttribute("aria-pressed") === "true" && rowOf("逾期的活").classList.contains("todo-item--active") && !startOf("逾期的活").querySelector(".todo-countdown"), "开始后这一行标为正在做，不自动开计时");
    check(startOf("今天要做的活").getAttribute("aria-pressed") === "false", "别的行没有同时被标为正在做");
    await act(async () => startOf("今天要做的活").click()); await wait();
    check(startOf("今天要做的活").getAttribute("aria-pressed") === "true" && startOf("逾期的活").getAttribute("aria-pressed") === "false", "同一时间只有一条正在做，点另一条就切过去");
    await act(async () => startOf("今天要做的活").click()); await wait();
    check(startOf("今天要做的活").getAttribute("aria-pressed") === "false", "再点一次停止");
    const watchOf = (title: string) => rowOf(title).querySelector<HTMLButtonElement>(".todo-timer-button")!;
    check(watchOf("今天要做的活").getAttribute("aria-label") === todoText.changeDuration(15), "开始按钮旁的怀表默认 15 分钟");
    // The watch's own setter is what starts a round: click it, then the little start in the card.
    await act(async () => watchOf("今天要做的活").click()); await wait();
    const picker = document.querySelector<HTMLFormElement>(".todo-duration-picker");
    check(picker !== null && picker.querySelector("input")?.value === "15", "点怀表打开小时间设置，默认 15 分钟");
    await act(async () => picker!.querySelector<HTMLButtonElement>(".todo-duration-picker__start")!.click()); await wait();
    check(!document.querySelector(".todo-duration-picker"), "小时间设置里的开始关闭卡片");
    check(startOf("今天要做的活").getAttribute("aria-pressed") === "true", "小时间设置里的开始把这条标为正在做");
    check(!!startOf("今天要做的活").querySelector(".todo-countdown"), "开始一轮后按钮里出现倒计时");
    check(JSON.parse(localStorage.getItem("fly-island-plugin-focus") ?? "null")?.focus?.timer?.durationMinutes === 15, "这一轮的时长写进本地焦点");
    await act(async () => startOf("今天要做的活").click()); await wait();
    check(startOf("今天要做的活").getAttribute("aria-pressed") === "false" && !startOf("今天要做的活").querySelector(".todo-countdown"), "再点一次停止，倒计时一起消失");
    check(checkOf("已完成的活").getAttribute("aria-label") === t.reopenTask("已完成的活"), "已完成行的勾选读作撤销完成");
    await act(async () => checkOf("刚完成的活").click()); await wait();
    check(ran.includes("dida365/reopen.p2.done2"), "点已完成行的勾运行撤销动作");
    check(rowOf("刚完成的活").querySelector(".plugin-tasks__error")?.textContent === "TickTick reopen failed with status 404", "撤销失败在行内显示错误");
    await act(async () => checkOf("已完成的活").click()); await wait();
    check(ran.includes("dida365/reopen.p1.done") && !rowOf("已完成的活").querySelector(".plugin-tasks__error"), "撤销成功不留行内错误");
    await act(async () => checkOf("逾期的活").click()); await wait();
    check(ran.includes("dida365/complete.p1.late"), "点勾运行该会话的动作");
    check(rowOf("逾期的活").querySelector(".plugin-tasks__error")?.textContent === "TickTick completion failed with status 401", "勾选失败在行内显示错误");
    check(checkOf("逾期的活").getAttribute("aria-label") === t.markComplete("逾期的活"), "勾选按钮有无障碍名称");
    // The detail popup: the row's text opens it, the plugin's own fetch answers it.
    await verifyTaskDetail(check, t, ran, rowOf, act, wait);
    // The schedule editor writes through the row's day / time / repeat namespaces (R29 / R30).
    await verifyTaskEdit(check, t, ran, rowOf, act, wait, dayFromNow);
    // The toolbar's manual refresh: one click runs a full sync through the plugin's sync action.
    const syncButton = document.querySelector<HTMLButtonElement>(".plugin-tasks__aside .plugin-tasks__sync");
    check(syncButton?.getAttribute("aria-label") === t.syncNow, "工具栏有立即同步按钮");
    check(syncButton?.disabled !== true, "同步按钮在插件运行时可用");
    check(document.querySelectorAll(".plugin-tasks__sync").length === 3,
      "已配置的插件块都有同步按钮（未配置的块不显示）");
    await act(async () => syncButton!.click());
    await wait();
    check(ran.includes("dida365/sync"), "点同步发出插件的 sync 动作");
    // The sort picker names the mode in force, and each option says what it does to the order.
    const sortButton = document.querySelector<HTMLButtonElement>(".plugin-tasks__aside .plugin-tasks__sort");
    check(sortButton?.getAttribute("aria-label") === `${t.sortMode}: ${t.sortModes.due.label}` && sortButton?.querySelector(".plugin-tasks__sort-name")?.textContent === t.sortModes.due.label, "排序按钮显示当前规则名，无障碍名里也带着它");
    check(getComputedStyle(sortButton!).height === "24px" && sortButton?.nextElementSibling?.classList.contains("plugin-tasks__progress"), "排序按钮与工具栏其他按钮同高，排在进度条左侧");
    check(document.querySelectorAll(".plugin-tasks__sort").length === 2, "有待办行的插件块才有排序按钮");
    // 476px is the island at its narrowest (560 x the 0.85 scale): the row must still fit.
    const toolbar = document.querySelector<HTMLElement>(".plugin-tasks__toolbar")!;
    check(toolbar.scrollWidth <= toolbar.clientWidth, "工具栏在窄页里不溢出");
    await act(async () => sortButton!.click()); await wait();
    const sortMenu = document.querySelector(".plugin-sort-menu");
    check(sortMenu?.getAttribute("role") === "menu" && getComputedStyle(sortMenu).position === "fixed", "点排序按钮打开菜单，fixed 定位不被列表裁掉");
    const sortOptions = [...document.querySelectorAll<HTMLButtonElement>(".plugin-sort-menu__item")];
    check(sortOptions.length === 4 && sortOptions[0].getAttribute("aria-checked") === "true", "默认按到期日并打勾");
    check(sortOptions.map((item) => item.querySelector(".plugin-sort-menu__label")?.textContent).join("|")
      === [t.sortModes.due.label, t.sortModes.updated.label, t.sortModes.list.label, t.sortModes.priority.label].join("|")
      && sortOptions.every((item) => (item.querySelector(".plugin-sort-menu__hint")?.textContent ?? "").length > 0),
      "菜单列出到期日 / 最近改动 / 按清单 / 优先级，每种带一句说明");
    await act(async () => sortButton!.click()); await wait();
    const openSort = async () => {
      await act(async () => sortButton!.click()); await wait();
      return [...document.querySelectorAll<HTMLButtonElement>(".plugin-sort-menu__item")];
    };
    const pickSort = async (label: string) => {
      const option = (await openSort())
        .find((item) => item.querySelector(".plugin-sort-menu__label")?.textContent === label)!;
      await act(async () => option.click()); await wait();
    };
    await pickSort(t.sortModes.updated.label);
    check(titles().slice(0, 6).join("|") === "重复的活|逾期的活|收件箱的活|学习清单的活|今天要做的活|生活清单的活",
      "最近改动把刚改的放前面，逾期仍在最前");
    await pickSort(t.sortModes.list.label);
    // List names collate differently per language, so assert the order is sorted rather than a fixed string.
    const listNameOf: Record<string, string> = { "今天要做的活": "工作", "学习清单的活": "学习",
      "生活清单的活": "生活", "重复的活": "重复", "收件箱的活": t.inbox };
    const overdueRows = titles().slice(0, 2);
    const shownLists = titles().slice(2, 6)
      .map((title) => (title ? listNameOf[title] : undefined))
      .filter((name): name is string => Boolean(name));
    check(overdueRows.includes("逾期的活") && overdueRows.includes("重复的活") && shownLists.length === 4
      && shownLists.every((name, index) => index === 0 || shownLists[index - 1].localeCompare(name, locale) <= 0),
      "按清单排序先按清单名再按到期，逾期组恒置顶");
    // These rows carry no priority, so the priority mode falls back to the due order.
    await pickSort(t.sortModes.priority.label);
    check(titles().slice(0, 6).join("|") === "重复的活|逾期的活|今天要做的活|收件箱的活|学习清单的活|生活清单的活", "没有优先级时按优先级排序仍按到期日");
    await pickSort(t.sortModes.due.label);
    // 已完成的活 was deleted from the popup during the detail checks, so it no longer lines up here.
    check(titles().join("|") === "重复的活|逾期的活|今天要做的活|收件箱的活|学习清单的活|生活清单的活|刚完成的活|上次拉到的活",
      "切回按到期日恢复默认顺序（不含已删除的行）");
    // One list in view means grouping by list would reorder nothing, so the option is not offered.
    await pickList("工作");
    check((await openSort()).length === 3, "筛选到单个清单后菜单不再有按清单这一项");
    await act(async () => sortButton!.click()); await wait();
    await pickList(t.allLists);
    check((await openSort()).length === 4, "回到全部后按清单又出现了");
    await act(async () => sortButton!.click()); await wait();
    await verifyTaskControls(check, pickList, wait);
  }
  await act(async () => root.unmount());
  document.documentElement.dataset.testResult = "passed";
} catch (error) {
  messages.push(`FAIL ${String(error)}`);
  document.documentElement.dataset.testResult = "failed";
}
document.getElementById("results")!.textContent = messages.join("\n");
