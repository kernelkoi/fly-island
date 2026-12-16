export type PluginPageText = {
  /** The plugins page: its header button label and empty state. */
  title: string;
  waiting: string;
  running: string;
  completed: string;
  empty: string;
  /** The plugin's secret settings are unset: the page becomes a short guide — which fields are
   *  missing, then the step and its button — instead of an empty task list. */
  setupTitle: (name: string) => string;
  setupHint: string;
  setupOpen: string;
  /** The refresh failed; the rows shown are the last good snapshot, kept with a note. */
  refreshFailed: string;
  actionExpired: string;
  actionUnconfirmed: string;
  /** Configured but nothing unfinished: a third state, distinct from both lines above. */
  noTasks: string;
  noTasksForDate: (date: string, list: string | null) => string;
  clearDateFilter: string;
  addToList: (list: string) => string;
  /** The provider's default inbox list: rows from it carry no name, the UI names it. */
  inbox: string;
  /** The detail line under a task title, composed from the day, repeat flag and bucket the
   *  plugin sends. A timed task can be overdue on its own day once its clock has passed. */
  repeatsToday: string;
  repeatsSince: (date: string) => string;
  /** A repeating task whose occurrence has passed without being completed; `days` is positive. */
  repeatsOverdue: (days: number) => string;
  /** A timed task whose clock passed today: `overdueDays` needs at least one whole day. */
  overdueToday: string;
  overdueDays: (days: number) => string;
  dueToday: string;
  dueOn: (date: string) => string;
  /** The list filter above a plugin's rows: "All lists" and its accessible group label. */
  allLists: string;
  filterLists: string;
  /** The date chips above a plugin's task list: the group's accessible name and each window. */
  filterDates: string;
  dateFilters: Record<"all" | "today" | "tomorrow" | "week" | "overdue", string>;
  /** The priority chips beside them, and the toolbar's word for several lists in view at once. */
  filterPriorities: string;
  listsSelected: (count: number) => string;
  /** The toolbar's bookmark: returns the page to the default view set in Settings, and the
   *  wording while the page already shows it. */
  viewDefault: string;
  atViewDefault: string;
  /** The calendar's day count and the legend below the month grid. */
  taskCount: (total: number) => string;
  legendOverdue: string;
  legendToday: string;
  legendUndated: (total: number) => string;
  /** The quick-add input's placeholder and accessible name, e.g. "Add task · Today". */
  addTaskFor: (day: string) => string;
  /** The quick-add input's placeholder when the new task has no day: "Add task". */
  addTask: string;
  /** The quick-add's date button before a day is picked: the task is saved without a due date. */
  noDate: string;
  /** The quick-add rejection when the title is over the shared 200-character cap. */
  titleTooLong: string;
  /** The quick-add's priority picker: the flag button's name, naming the level in force. */
  pickPriority: (level: string) => string;
  /** The check button that runs a session's action. */
  markComplete: (title: string) => string;
  /** A row finished today: its check undoes the completion instead of redoing it. */
  reopenTask: (title: string) => string;
  /** The group at the bottom of the todo view that holds today's finished rows. */
  completedGroup: (total: number) => string;
  /** The sort menu in the todo view: its button name, then each mode's name and one line saying
   *  what that mode does to the order, so the menu never asks the reader to guess. */
  sortMode: string;
  sortModes: Record<"due" | "updated" | "list" | "priority", { label: string; hint: string }>;
  /** The task's own importance, as a short word on the row. The chips also offer "none". */
  priorities: Record<"none" | "low" | "medium" | "high", string>;
  /** The priority mark on a row, named for anyone who cannot see the colour. */
  priorityLabel: (level: string, title: string) => string;
  /** The row's schedule editor: its accessible name, the hover hint that says what the button
   *  covers, and the popover's save button. */
  scheduleEdit: (title: string) => string;
  scheduleHint: string;
  scheduleSave: string;
  scheduleChangeDate: string;
  schedulePickHint: string;
  scheduleViewDate: string;
  scheduleCancel: string;
  scheduleNoRepeat: string;
  scheduleSetRepeat: string;
  scheduleTimeUnknown: string;
  scheduleSpecificTime: string;
  scheduleTimeRequired: string;
  scheduleCannotKeepTime: string;
  scheduleSplitUpdates: string;
  scheduleSectionDue: string;
  scheduleSectionRepeat: string;
  scheduleNoDate: string;
  scheduleQuickToday: string;
  scheduleQuickTomorrow: string;
  scheduleQuickNextWeek: string;
  scheduleTimeLoading: string;
  /** One readable line for the draft: when it is due, then how it repeats. */
  scheduleSummary: (when: string, repeat: string) => string;
  scheduleUnchanged: string;
  /** The repeat section's short labels and readable rule summaries (row detail and editor). */
  repeatNone: string;
  repeatCustomKind: string;
  repeatAnchorHint: string;
  repeatAnchorSummary: (anchor: string) => string;
  repeatNeedsDay: string;
  repeatWeekdaySeparator: string;
  repeatSummaryDaily: (every: number) => string;
  repeatSummaryWeekly: (every: number, days: string) => string;
  repeatSummaryMonthly: (every: number, day: number) => string;
  /** The schedule popover's repeat section: the common presets, the anchor choice, and the
   *  read-only note for rules the editor cannot spell (provider custom-date rules included). */
  repeatKind: string;
  repeatKinds: Record<"daily" | "weekly" | "monthly", string>;
  repeatEvery: string;
  repeatDays: string;
  repeatWeeks: string;
  repeatWeekdayGroup: string;
  repeatWeekdays: Record<"MO" | "TU" | "WE" | "TH" | "FR" | "SA" | "SU", string>;
  repeatMonthDay: string;
  repeatAnchor: string;
  repeatAnchorDue: string;
  repeatAnchorDone: string;
  repeatCustom: string;
  repeatClear: string;
  /** The schedule popover's time-of-day fields. */
  timeAllDay: string;
  timeAt: string;
  /** The task detail popup: the row button's accessible name, the dialog's name, the loading
   *  line, the fallback when the plugin's answer is unusable, the close button, the checklist
   *  section, and the "nothing to show" line for a task without body or steps. */
  taskDetail: (title: string) => string;
  /** The row title's own button: the hint the row shows before it is used, the line that
   *  confirms a copy, and the failure line. */
  copyTitleHint: string;
  titleCopied: string;
  copyFailed: string;
  detailTitle: string;
  detailLoading: string;
  detailUnavailable: string;
  detailClose: string;
  /** The task title's edit button above the detail popup: its accessible name, the button beside
   *  the old name once it turns into an input, and the lines for a failed rename and a saved one. */
  renameTask: string;
  renamePlaceholder: (title: string) => string;
  renameFailed: string;
  renameSaved: string;
  renameEmpty: string;
  checklistItems: string;
  detailEmpty: string;
  /** The todo view's search: the toolbar's toggle button, the input's placeholder and accessible
   *  name, the clear button, and the line for a keyword nothing matches — titles, plus bodies
   *  the plugin has cached. */
  searchToggle: string;
  searchTasks: string;
  clearTaskSearch: string;
  noTaskMatch: string;
  /** The search scope switch beside the input: where the keyword runs. "Current filters" keeps the
   *  on-screen filters in the chain; "All lists" searches every list the plugin holds. */
  searchScope: string;
  searchScopeFiltered: string;
  searchScopeAll: string;
  /** The empty-result offer to widen the scope: the filters on screen may be hiding matches. */
  searchInAllLists: string;
  /** The detail popup's editable body: the textarea's accessible name, the save / cancel buttons,
   *  the saving status and the saved confirmation. */
  editDetail: (title: string) => string;
  saveDetail: string;
  detailSaving: string;
  detailSaved: string;
  cancelDetailEdit: string;
  /** Deleting a task outright, unlike completing it: the trash button's accessible name, the
   *  confirmation panel that opens on the first click, and its two actions. */
  deleteTask: (title: string) => string;
  confirmDeleteTask: (title: string) => string;
  confirmDeleteHint: string;
  deleteConfirmAction: string;
  deleteConfirmCancel: string;
  /** The row's ⋯ menu: its trigger, and the row actions folded into it. */
  moreActions: (title: string) => string;
  menuSchedule: string;
  menuMove: string;
  menuDelete: string;
  menuBack: string;
  /** The task row's focus control: the menu that picks a round's length, and its two items that
   *  mean no countdown and a length of the user's own. */
  focusMenu: (title: string) => string;
  focusNoTimer: string;
  focusCustom: string;
  /** The list filter's footer and the list manager: create, rename and delete task lists. */
  newList: string;
  newListPlaceholder: string;
  createList: string;
  listNameTooLong: string;
  manageLists: string;
  noLists: string;
  renameList: (name: string) => string;
  saveListName: string;
  cancelListEdit: string;
  closeListManager: string;
  confirmDeleteList: (name: string, count: number) => string;
  deleteListHint: string;
  deleteList: (name: string) => string;
  /** Folders in the list manager: they group lists, and dissolve without taking the lists. */
  newFolder: string;
  folderNamePlaceholder: string;
  folderNameTooLong: string;
  createFolder: string;
  renameFolder: (name: string) => string;
  deleteFolder: (name: string) => string;
  confirmDeleteFolder: (name: string) => string;
  deleteFolderHint: string;
  folderConfirmAction: string;
  moveListToFolder: (name: string) => string;
  moveToFolder: string;
  ungroupedLists: string;
  moveOutHint: string;
  /** The toolbar's manual refresh: pull the provider's latest right now, and the wording while
   *  that full poll is in flight. */
  syncNow: string;
  syncingNow: string;
};

// "2026-11-20" → "11月20日"; string math so node tests and browsers agree.
const monthDayZh = (date: string) => `${Number(date.slice(5, 7))}月${Number(date.slice(8, 10))}日`;
const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
// "2026-11-20" → "Nov 20".
const monthDayEn = (date: string) => `${MONTHS_EN[Number(date.slice(5, 7)) - 1] ?? date.slice(5)} ${Number(date.slice(8, 10))}`;

export const zhCN: PluginPageText = {
  title: "插件",
  waiting: "待处理",
  running: "进行中",
  completed: "已完成",
  empty: "启用的插件还没有发布任务",
  setupTitle: (name) => `${name} 还没有连接，先导入 API 口令`,
  setupHint: "打开设置，把口令填进对应字段并保存，再回到这里即可看到任务。",
  setupOpen: "去设置里填写",
  refreshFailed: "刷新失败，显示的是上次的数据",
  actionExpired: "操作排队超时，尚未执行。请重试。",
  actionUnconfirmed: "操作结果未确认。请先到原应用核对，再决定是否重试。",
  noTasks: "没有待办",
  noTasksForDate: (date, list) => list ? `「${list}」没有符合「${date}」的任务` : `没有符合「${date}」的任务`,
  clearDateFilter: "清除日期筛选",
  addToList: (list) => `添加到「${list}」`,
  inbox: "收集箱",
  repeatsToday: "重复任务 · 今天",
  repeatsSince: (date) => `重复任务 · ${monthDayZh(date)}起`,
  repeatsOverdue: (days) => days > 0 ? `重复任务 · 逾期 ${days} 天` : "重复任务 · 今天已逾期",
  overdueToday: "今天已逾期",
  overdueDays: (days) => `逾期 ${days} 天`,
  dueToday: "今天到期",
  dueOn: (date) => `${monthDayZh(date)}到期`,
  allLists: "全部清单",
  filterLists: "按清单筛选",
  filterDates: "按日期筛选",
  dateFilters: { all: "不限日期", today: "今天", tomorrow: "明天", week: "未来7天", overdue: "逾期" },
  filterPriorities: "按优先级筛选",
  listsSelected: (count) => `已选 ${count} 个清单`,
  viewDefault: "回到默认视图",
  atViewDefault: "已在默认视图",
  taskCount: (total) => `${total} 条待办`,
  legendOverdue: "逾期",
  legendToday: "今天",
  legendUndated: (total) => `无日期 ${total} 不显示`,
  addTaskFor: (day) => `添加待办 · ${day}`,
  addTask: "添加待办",
  noDate: "无日期",
  titleTooLong: "标题最多 200 字",
  pickPriority: (level) => `新任务优先级：${level}`,
  markComplete: (title) => `完成：${title}`,
  reopenTask: (title) => `撤销完成：${title}`,
  completedGroup: (total) => `已完成 ${total}`,
  sortMode: "排序方式",
  sortModes: {
    due: { label: "到期日", hint: "逾期的在前，没日期的在最后" },
    updated: { label: "最近改动", hint: "刚改过的在前" },
    list: { label: "按清单", hint: "同一清单挨在一起，组内按到期日" },
    priority: { label: "优先级", hint: "重要的在前，组内按到期日" },
  },
  priorities: { none: "无", low: "低", medium: "中", high: "高" },
  priorityLabel: (level, title) => `${title} · 优先级${level}`,
  scheduleEdit: (title) => `设置日期与重复：${title}`,
  scheduleHint: "到期日、时刻与重复规则",
  scheduleSave: "保存",
  scheduleChangeDate: "更改日期",
  schedulePickHint: "请在左侧日历选择新日期",
  scheduleViewDate: "查看新日期",
  scheduleCancel: "取消",
  scheduleNoRepeat: "不重复",
  scheduleSetRepeat: "设置重复",
  scheduleTimeUnknown: "未读取到时刻",
  scheduleSpecificTime: "指定时刻",
  scheduleTimeRequired: "请选择全天或填写到期时刻，再保存新日期。",
  scheduleCannotKeepTime: "此插件版本无法保留原到期时刻。请更新插件后再改期。",
  scheduleSplitUpdates: "此插件版本不支持同时保存日期、时刻与重复规则。请分开修改。",
  scheduleSectionDue: "到期",
  scheduleSectionRepeat: "重复",
  scheduleNoDate: "无日期",
  scheduleQuickToday: "今天",
  scheduleQuickTomorrow: "明天",
  scheduleQuickNextWeek: "下周一",
  scheduleTimeLoading: "读取中…",
  scheduleSummary: (when, repeat) => `${when} · ${repeat}`,
  scheduleUnchanged: "未修改",
  repeatNone: "不重复",
  repeatCustomKind: "自定义",
  repeatAnchorHint: "按完成时间：完成后从完成当天重新计算下一次",
  repeatAnchorSummary: (anchor) => `（${anchor}）`,
  repeatNeedsDay: "每周至少选择一天",
  repeatWeekdaySeparator: "、",
  repeatSummaryDaily: (every) => every === 1 ? "每天" : `每 ${every} 天`,
  repeatSummaryWeekly: (every, days) => every === 1 ? `每周${days}` : `每 ${every} 周 ${days}`,
  repeatSummaryMonthly: (every, day) => every === 1 ? `每月 ${day} 号` : `每 ${every} 个月 ${day} 号`,
  repeatKind: "重复频率",
  repeatKinds: { daily: "每天", weekly: "每周", monthly: "每月" },
  repeatEvery: "每",
  repeatDays: "天一次",
  repeatWeeks: "周一次",
  repeatWeekdayGroup: "重复的星期",
  repeatWeekdays: { MO: "一", TU: "二", WE: "三", TH: "四", FR: "五", SA: "六", SU: "日" },
  repeatMonthDay: "每月几号",
  repeatAnchor: "重复起点",
  repeatAnchorDue: "按到期日",
  repeatAnchorDone: "按完成时间",
  repeatCustom: "自定义规则（只读，可清除）",
  repeatClear: "清除重复",
  timeAllDay: "全天",
  timeAt: "时刻",
  taskDetail: (title) => `查看详情：${title}`,
  copyTitleHint: "右键复制标题，Shift+Enter 也可以",
  titleCopied: "已复制",
  copyFailed: "复制失败，请重试",
  detailTitle: "任务详情",
  detailLoading: "正在获取详情…",
  detailUnavailable: "无法获取任务详情",
  detailClose: "关闭详情",
  renameTask: "重命名任务",
  renamePlaceholder: (title) => `新名称（原：${title}）`,
  renameFailed: "重命名失败，请重试",
  renameSaved: "已重命名",
  renameEmpty: "名称不能为空",
  checklistItems: "子任务",
  detailEmpty: "这条任务还没有内容",
  searchToggle: "搜索任务",
  searchTasks: "搜索标题或详情…",
  clearTaskSearch: "清除搜索",
  noTaskMatch: "没有匹配的任务",
  searchScope: "搜索范围",
  searchScopeFiltered: "当前筛选",
  searchScopeAll: "全部清单",
  searchInAllLists: "在全部清单中搜索",
  editDetail: (title) => `编辑任务内容：${title}`,
  saveDetail: "保存",
  detailSaving: "保存中…",
  detailSaved: "已保存",
  cancelDetailEdit: "取消",
  deleteTask: (title) => `删除：${title}`,
  confirmDeleteTask: (title) => `确认删除：${title}`,
  confirmDeleteHint: "删除后无法撤销",
  deleteConfirmAction: "确认删除",
  deleteConfirmCancel: "取消",
  moreActions: (title) => `更多操作：${title}`,
  menuSchedule: "日期与重复",
  menuMove: "移动到清单",
  menuDelete: "删除任务",
  menuBack: "返回",
  focusMenu: (title) => `专注时长：${title}`,
  focusNoTimer: "不计时",
  focusCustom: "自定义时长",
  newList: "新建清单",
  newListPlaceholder: "清单名称",
  createList: "创建清单",
  listNameTooLong: "清单名称最多 100 个字符",
  manageLists: "管理清单",
  noLists: "还没有清单",
  renameList: (name) => `重命名：${name}`,
  saveListName: "保存名称",
  cancelListEdit: "取消",
  closeListManager: "关闭清单管理",
  confirmDeleteList: (name, count) => count > 0 ? `删除「${name}」和其中的 ${count} 条任务？` : `删除清单「${name}」？`,
  deleteListHint: "删除清单会同时删除其中的任务，无法撤销",
  deleteList: (name) => `删除清单：${name}`,
  newFolder: "新建文件夹",
  folderNamePlaceholder: "文件夹名称",
  folderNameTooLong: "文件夹名称最多 64 个字符",
  createFolder: "创建文件夹",
  renameFolder: (name) => `重命名文件夹：${name}`,
  deleteFolder: (name) => `删除文件夹：${name}`,
  confirmDeleteFolder: (name) => `解散文件夹「${name}」？`,
  deleteFolderHint: "文件夹里的清单会保留，变为未分组",
  folderConfirmAction: "解散文件夹",
  moveListToFolder: (name) => `移动清单：${name}`,
  moveToFolder: "移动到文件夹",
  ungroupedLists: "未分组",
  moveOutHint: "要移出文件夹，请在滴答客户端把清单的「文件夹」设为「无」",
  syncNow: "立即同步",
  syncingNow: "同步中…",
};

export const en: PluginPageText = {
  title: "Plugins",
  waiting: "Waiting",
  running: "Running",
  completed: "Completed",
  empty: "No enabled plugin has published tasks yet",
  setupTitle: (name) => `${name} is not connected yet — add its API token`,
  setupHint: "Open Settings, paste the token into the field below, save, then come back here.",
  setupOpen: "Open settings",
  refreshFailed: "Refresh failed; showing the last snapshot",
  actionExpired: "The action timed out before it started. Try again.",
  actionUnconfirmed: "Result not confirmed. Check the original app before retrying.",
  noTasks: "No tasks",
  noTasksForDate: (date, list) => list ? `No tasks in “${list}” matching “${date}”` : `No tasks matching “${date}”`,
  clearDateFilter: "Clear date filter",
  addToList: (list) => `Add to ${list}`,
  inbox: "Inbox",
  repeatsToday: "Repeats today",
  repeatsSince: (date) => `Repeats · since ${monthDayEn(date)}`,
  repeatsOverdue: (days) => days > 0
    ? `Repeats · ${days === 1 ? "overdue 1 day" : `overdue ${days} days`}`
    : "Repeats · overdue today",
  overdueToday: "Overdue today",
  overdueDays: (days) => (days === 1 ? "Overdue 1 day" : `Overdue ${days} days`),
  dueToday: "Today",
  dueOn: monthDayEn,
  allLists: "All lists",
  filterLists: "Filter by list",
  filterDates: "Filter by date",
  dateFilters: { all: "Any date", today: "Today", tomorrow: "Tomorrow", week: "Next 7 days", overdue: "Overdue" },
  filterPriorities: "Filter by priority",
  listsSelected: (count) => `${count} lists`,
  viewDefault: "Back to default view",
  atViewDefault: "At default view",
  taskCount: (total) => `${total} tasks`,
  legendOverdue: "Overdue",
  legendToday: "Today",
  legendUndated: (total) => `No date ${total} hidden`,
  addTaskFor: (day) => `Add task · ${day}`,
  addTask: "Add task",
  noDate: "No date",
  titleTooLong: "Title can be at most 200 characters",
  pickPriority: (level) => `New task priority: ${level}`,
  markComplete: (title) => `Complete: ${title}`,
  reopenTask: (title) => `Undo complete: ${title}`,
  completedGroup: (total) => `Completed ${total}`,
  sortMode: "Sort by",
  sortModes: {
    due: { label: "Due date", hint: "Overdue first, undated last" },
    updated: { label: "Last updated", hint: "Most recently edited first" },
    list: { label: "List", hint: "Same list together, due date inside" },
    priority: { label: "Priority", hint: "Most important first, due date inside" },
  },
  priorities: { none: "None", low: "Low", medium: "Med", high: "High" },
  priorityLabel: (level, title) => `${title} · Priority ${level}`,
  scheduleEdit: (title) => `Edit schedule: ${title}`,
  scheduleHint: "Due date, time and repeat",
  scheduleSave: "Save",
  scheduleChangeDate: "Change date",
  schedulePickHint: "Pick a new date on the calendar",
  scheduleViewDate: "View new date",
  scheduleCancel: "Cancel",
  scheduleNoRepeat: "Does not repeat",
  scheduleSetRepeat: "Set repeat",
  scheduleTimeUnknown: "Time unavailable",
  scheduleSpecificTime: "Specific time",
  scheduleTimeRequired: "Choose All day or enter a due time before saving the new date.",
  scheduleCannotKeepTime: "This plugin version cannot preserve the original due time. Update it before changing the date.",
  scheduleSplitUpdates: "This plugin version cannot save the date, time and repeat rule together. Edit them separately.",
  scheduleSectionDue: "Due",
  scheduleSectionRepeat: "Repeat",
  scheduleNoDate: "No date",
  scheduleQuickToday: "Today",
  scheduleQuickTomorrow: "Tomorrow",
  scheduleQuickNextWeek: "Next Monday",
  scheduleTimeLoading: "Loading…",
  scheduleSummary: (when, repeat) => `${when} · ${repeat}`,
  scheduleUnchanged: "No changes",
  repeatNone: "Never",
  repeatCustomKind: "Custom",
  repeatAnchorHint: "By completion: the next one counts from the day you finish it",
  repeatAnchorSummary: (anchor) => ` (${anchor})`,
  repeatNeedsDay: "Pick at least one weekday",
  repeatWeekdaySeparator: ", ",
  repeatSummaryDaily: (every) => every === 1 ? "Daily" : `Every ${every} days`,
  repeatSummaryWeekly: (every, days) => every === 1 ? `Weekly on ${days}` : `Every ${every} weeks on ${days}`,
  repeatSummaryMonthly: (every, day) => every === 1 ? `Monthly on day ${day}` : `Every ${every} months on day ${day}`,
  repeatKind: "Frequency",
  repeatKinds: { daily: "Daily", weekly: "Weekly", monthly: "Monthly" },
  repeatEvery: "Every",
  repeatDays: "day(s)",
  repeatWeeks: "week(s)",
  repeatWeekdayGroup: "Weekdays to repeat on",
  repeatWeekdays: { MO: "Mo", TU: "Tu", WE: "We", TH: "Th", FR: "Fr", SA: "Sa", SU: "Su" },
  repeatMonthDay: "Day of month",
  repeatAnchor: "Repeat from",
  repeatAnchorDue: "Due date",
  repeatAnchorDone: "Completion time",
  repeatCustom: "Custom rule (read-only, can be cleared)",
  repeatClear: "Clear repeat",
  timeAllDay: "All day",
  timeAt: "Time",
  taskDetail: (title) => `View details: ${title}`,
  copyTitleHint: "Right-click to copy the title; Shift+Enter works too",
  titleCopied: "Copied",
  copyFailed: "Copy failed, try again",
  detailTitle: "Task details",
  detailLoading: "Loading details…",
  detailUnavailable: "Details unavailable",
  detailClose: "Close details",
  renameTask: "Rename task",
  renamePlaceholder: (title) => `New name (was: ${title})`,
  renameFailed: "Rename failed, please retry",
  renameSaved: "Renamed",
  renameEmpty: "Name cannot be empty",
  checklistItems: "Checklist",
  detailEmpty: "This task has no content yet",
  searchToggle: "Search tasks",
  searchTasks: "Search titles or details…",
  clearTaskSearch: "Clear search",
  noTaskMatch: "No matching tasks",
  searchScope: "Search scope",
  searchScopeFiltered: "Current filters",
  searchScopeAll: "All lists",
  searchInAllLists: "Search all lists",
  editDetail: (title) => `Edit task content: ${title}`,
  saveDetail: "Save",
  detailSaving: "Saving…",
  detailSaved: "Saved",
  cancelDetailEdit: "Cancel",
  deleteTask: (title) => `Delete: ${title}`,
  confirmDeleteTask: (title) => `Delete ${title}?`,
  confirmDeleteHint: "This cannot be undone",
  deleteConfirmAction: "Delete",
  deleteConfirmCancel: "Cancel",
  moreActions: (title) => `More actions: ${title}`,
  menuSchedule: "Date & repeat",
  menuMove: "Move to list",
  menuDelete: "Delete task",
  menuBack: "Back",
  focusMenu: (title) => `Focus length: ${title}`,
  focusNoTimer: "No timer",
  focusCustom: "Custom length",
  newList: "New list",
  newListPlaceholder: "List name",
  createList: "Create list",
  listNameTooLong: "List names are at most 100 characters",
  manageLists: "Manage lists",
  noLists: "No lists yet",
  renameList: (name) => `Rename ${name}`,
  saveListName: "Save name",
  cancelListEdit: "Cancel",
  closeListManager: "Close list manager",
  confirmDeleteList: (name, count) => count > 0 ? `Delete “${name}” and its ${count} tasks?` : `Delete the list “${name}”?`,
  deleteListHint: "Deleting a list also deletes its tasks. This cannot be undone",
  deleteList: (name) => `Delete list ${name}`,
  newFolder: "New folder",
  folderNamePlaceholder: "Folder name",
  folderNameTooLong: "Folder names are at most 64 characters",
  createFolder: "Create folder",
  renameFolder: (name) => `Rename folder ${name}`,
  deleteFolder: (name) => `Delete folder ${name}`,
  confirmDeleteFolder: (name) => `Dissolve the folder “${name}”?`,
  deleteFolderHint: "Its lists stay and become ungrouped",
  folderConfirmAction: "Dissolve folder",
  moveListToFolder: (name) => `Move list ${name}`,
  moveToFolder: "Move to folder",
  ungroupedLists: "Ungrouped",
  moveOutHint: "To move a list out, set its folder to None in the TickTick client",
  syncNow: "Sync now",
  syncingNow: "Syncing…",
};
