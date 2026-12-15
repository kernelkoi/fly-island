import { en as calendarMarksEn, zhCN as calendarMarksZh, type CalendarMarksText } from "./calendarMarks.ts";

export type NotebookText = {
  calendarMarks: CalendarMarksText;
  sectionLabel: string;
  backToToday: string;
  saveTodayMarkdown: string;
  reviewSaved: string;
  tasksTab: string;
  dailyTab: string;
  openDailyNote: string;
  backToTasks: string;
  progress: string;
  addTaskFor: (date: string) => string;
  addTaskHint: string;
  dailyPlaceholder: string;
  dailyNoteLabel: string;
  pickDate: string;
  clearDate: string;
  dateToday: string;
  dateTomorrow: string;
  scheduleSaved: (when: string) => string;
  viewSchedule: string;
  editScheduled: (title: string) => string;
  saveScheduleEdit: string;
  cancelScheduleEdit: string;
  reminderTime: string;
  reminderDue: (titles: string) => string;
  repeatKind: string;
  repeatOff: string;
  repeatDaily: string;
  repeatWeekly: string;
  repeatMonthly: string;
  repeatEvery: string;
  repeatDays: string;
  repeatWeeks: string;
  repeatMonths: string;
  repeatMonthDay: string;
  repeatWeekdayGroup: string;
  repeatWeekdays: string[];
  repeatSummaryDaily: (interval: number) => string;
  repeatSummaryWeekly: (interval: number, days: string) => string;
  repeatSummaryMonthly: (interval: number, day: number) => string;
  /** The next occurrence label, e.g. "下次 明天" / "next tomorrow". */
  repeatNext: (when: string) => string;
  /** The picker's confirm button for turning a plain todo into a recurring one. */
  repeatApply: string;
  /** The first day a series starts; edited from the compact Today picker. */
  repeatStart: string;
  /** Shown when the start date in the compact Today picker is invalid. */
  repeatStartInvalid: string;
  /** The compact picker's link to the full interval/weekday controls. */
  repeatMoreOptions: string;
  /** The picker's cancel button: discard the draft and close. */
  repeatCancel: string;
  /** Shown when stopping a series keeps the next one-off, e.g. "Kept as a one-off: Mon, Dec 7". */
  repeatStopRetained: (when: string) => string;
  upcomingTab: string;
  showUpcoming: (count: number) => string;
  scheduledCount: (count: number) => string;
  noScheduled: string;
  deleteScheduled: (title: string) => string;
  /** Delete a whole recurring series from the calendar. */
  deleteSeries: (title: string) => string;
  /** Short visible label on the calendar's series delete button. */
  deleteSeriesLabel: string;
  /** Short visible label on the calendar's one-off delete button. */
  deleteScheduledLabel: string;
  dayToday: string;
  dayYesterday: string;
  dayTomorrow: string;
  /** A day as a short heading: 11月9日 周一 / Mon, Nov 9. */
  formatDay: (date: Date) => string;
  moveToToday: string;
  addTodo: string;
  doneOf: (done: number, total: number) => string;
  restoreTodo: (title: string) => string;
  alreadyToday: string;
  calendarTab: string;
  previousMonth: string;
  nextMonth: string;
  calendarGoToToday: string;
  dayTodos: (date: string, count: number) => string;
  noTodosOnDay: string;
  noteHistory: string;
  openNoteHistory: string;
  backToDailyNote: string;
  noNoteHistory: string;
  dayNoteLabel: string;
  copyNote: string;
  copiedNote: string;
  editNote: string;
  doneEditingNote: string;
};

const zhTaskCount = (count: number) => `${count} 项待办`;
const enTaskCount = (count: number) => `${count} ${count === 1 ? "task" : "tasks"}`;

export const zhCN: NotebookText = {
  calendarMarks: calendarMarksZh,
  sectionLabel: "任务清单",
  backToToday: "回到今天的待办",
  saveTodayMarkdown: "把今天的待办保存为 Markdown",
  reviewSaved: "查看保存过的待办",
  tasksTab: "待办",
  dailyTab: "笔记",
  openDailyNote: "打开今日笔记",
  backToTasks: "回到待办",
  progress: "待办进度",
  addTaskFor: (date) => `添加 ${date} 的待办`,
  addTaskHint: "添加待办，按 Enter 保存",
  dailyPlaceholder: "写下今天的笔记…",
  dailyNoteLabel: "今日笔记",
  pickDate: "选择日期",
  clearDate: "清除日期",
  dateToday: "今天",
  dateTomorrow: "明天",
  scheduleSaved: (when) => `已安排到 ${when}`,
  viewSchedule: "查看",
  editScheduled: (title) => `编辑安排：${title}`,
  saveScheduleEdit: "保存",
  cancelScheduleEdit: "取消",
  reminderTime: "提醒时间（可选）",
  reminderDue: (titles) => `待办提醒：${titles}`,
  repeatKind: "循环",
  repeatOff: "不循环",
  repeatDaily: "每天",
  repeatWeekly: "每周",
  repeatMonthly: "每月",
  repeatEvery: "每",
  repeatDays: "天",
  repeatWeeks: "周",
  repeatMonths: "个月",
  repeatMonthDay: "每月这一天",
  repeatWeekdayGroup: "重复的星期几",
  repeatWeekdays: ["日", "一", "二", "三", "四", "五", "六"],
  repeatSummaryDaily: (interval) => `每${interval}天`,
  repeatSummaryWeekly: (interval, days) => `每${interval}周（周${days}）`,
  repeatSummaryMonthly: (interval, day) => `每${interval}个月第${day}天`,
  repeatNext: (when) => `下次 ${when}`,
  repeatApply: "应用",
  repeatStart: "开始日期",
  repeatStartInvalid: "开始日期不能早于今天",
  repeatMoreOptions: "更多选项",
  repeatCancel: "取消",
  repeatStopRetained: (when) => `保留为一次性待办：${when}`,
  upcomingTab: "已安排",
  showUpcoming: (count) => `查看 ${count} 项已安排的待办`,
  scheduledCount: (count) => `${count} 项已安排`,
  noScheduled: "以后还没有安排",
  deleteScheduled: (title) => `删除已安排的待办：${title}`,
  deleteSeries: (title) => `删除整个循环：${title}`,
  deleteSeriesLabel: "删除整个循环",
  deleteScheduledLabel: "删除",
  dayToday: "今天",
  dayYesterday: "昨天",
  dayTomorrow: "明天",
  formatDay: (date) => `${date.getMonth() + 1}月${date.getDate()}日 ${"周日周一周二周三周四周五周六".slice(date.getDay() * 2, date.getDay() * 2 + 2)}`,
  moveToToday: "移到今天",
  addTodo: "添加待办",
  doneOf: (done, total) => `${done}/${total} 已完成`,
  restoreTodo: (title) => `把“${title}”加到今天`,
  alreadyToday: "已在今天的列表里",
  calendarTab: "日历",
  previousMonth: "上个月",
  nextMonth: "下个月",
  calendarGoToToday: "回到今天",
  dayTodos: (date, count) => (count > 0 ? `${date}，${zhTaskCount(count)}` : date),
  noTodosOnDay: "这天没有待办",
  noteHistory: "笔记历史",
  openNoteHistory: "查看笔记历史",
  backToDailyNote: "今日笔记",
  noNoteHistory: "还没有历史笔记",
  dayNoteLabel: "当日笔记",
  copyNote: "复制笔记",
  copiedNote: "已复制",
  editNote: "编辑笔记",
  doneEditingNote: "完成编辑",
};

export const en: NotebookText = {
  calendarMarks: calendarMarksEn,
  sectionLabel: "Tasks",
  backToToday: "Back to today's todo list",
  saveTodayMarkdown: "Save today's todo list as markdown",
  reviewSaved: "Review saved todo lists",
  tasksTab: "Tasks",
  dailyTab: "Notes",
  openDailyNote: "Open daily note",
  backToTasks: "Back to tasks",
  progress: "Task progress",
  addTaskFor: (date) => `Add a task for ${date}`,
  addTaskHint: "Add a task, press Enter to save",
  dailyPlaceholder: "Write today's notes...",
  dailyNoteLabel: "Daily note",
  pickDate: "Pick a date",
  clearDate: "Clear date",
  dateToday: "Today",
  dateTomorrow: "Tomorrow",
  scheduleSaved: (when) => `Scheduled for ${when}`,
  viewSchedule: "View",
  editScheduled: (title) => `Edit schedule for ${title}`,
  saveScheduleEdit: "Save",
  cancelScheduleEdit: "Cancel",
  reminderTime: "Reminder time (optional)",
  reminderDue: (titles) => `Task reminder: ${titles}`,
  repeatKind: "Repeat",
  repeatOff: "Never",
  repeatDaily: "Daily",
  repeatWeekly: "Weekly",
  repeatMonthly: "Monthly",
  repeatEvery: "Every",
  repeatDays: "days",
  repeatWeeks: "weeks",
  repeatMonths: "months",
  repeatMonthDay: "day of the month",
  repeatWeekdayGroup: "Repeat on weekdays",
  repeatWeekdays: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  repeatSummaryDaily: (interval) => `every ${interval} ${interval === 1 ? "day" : "days"}`,
  repeatSummaryWeekly: (interval, days) => `every ${interval} ${interval === 1 ? "week" : "weeks"} on ${days}`,
  repeatSummaryMonthly: (interval, day) => `every ${interval} ${interval === 1 ? "month" : "months"} on day ${day}`,
  repeatNext: (when) => `next ${when}`,
  repeatApply: "Apply",
  repeatStart: "Start date",
  repeatStartInvalid: "Start date must be today or later",
  repeatMoreOptions: "More options",
  repeatCancel: "Cancel",
  repeatStopRetained: (when) => `Kept as a one-off: ${when}`,
  upcomingTab: "Upcoming",
  showUpcoming: (count) => `Show ${count} scheduled ${count === 1 ? "task" : "tasks"}`,
  scheduledCount: (count) => `${count} scheduled`,
  noScheduled: "Nothing scheduled for later",
  deleteScheduled: (title) => `Delete scheduled task: ${title}`,
  deleteSeries: (title) => `Delete repeating series: ${title}`,
  deleteSeriesLabel: "Delete series",
  deleteScheduledLabel: "Delete",
  dayToday: "Today",
  dayYesterday: "Yesterday",
  dayTomorrow: "Tomorrow",
  formatDay: (date) => new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric" }).format(date),
  moveToToday: "Move to today",
  addTodo: "Add todo",
  doneOf: (done, total) => `${done}/${total} done`,
  restoreTodo: (title) => `Add "${title}" to today`,
  alreadyToday: "Already on today's list",
  calendarTab: "Calendar",
  previousMonth: "Previous month",
  nextMonth: "Next month",
  calendarGoToToday: "Back to today",
  dayTodos: (date, count) => (count > 0 ? `${date}, ${enTaskCount(count)}` : date),
  noTodosOnDay: "No tasks on this day",
  noteHistory: "History",
  openNoteHistory: "View note history",
  backToDailyNote: "Today's note",
  noNoteHistory: "No past notes yet",
  dayNoteLabel: "Daily note",
  copyNote: "Copy note",
  copiedNote: "Copied",
  editNote: "Edit note",
  doneEditingNote: "Done editing",
};
