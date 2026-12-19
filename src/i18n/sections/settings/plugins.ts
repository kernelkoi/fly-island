import type { MarketPluginId } from "../../../features/plugins/native/catalog";
import type { PluginFailure } from "../../../features/plugins/errors";
import type { PluginTaskControl } from "../../../features/plugins/task-controls/storage";

import { zhCN as clockWeatherZh, en as clockWeatherEn, type ClockWeatherText } from "./clockWeather.ts";
import { zhCN as centeredClockZh, en as centeredClockEn, type CenteredClockText } from "./centeredClock.ts";

export type SettingsPluginsText = {
  clockWeather: ClockWeatherText;
  centeredClock: CenteredClockText;
  taskControls: { title: string; hint: string; labels: Record<PluginTaskControl, string> };
  defaultView: {
    title: string; hint: string; view: string;
    views: { today: string; calendar: string };
    list: string; date: string; priority: string;
  };
  filtersSort: { title: string; hint: string; defaultSort: string; defaultSortHint: string };
  islandSlot: { title: string; show: string; description: string; hint: string };
  empty: string; installed: string; available: string; install: string; update: string;
  uninstall: string; enabled: string; permissions: string; retry: string; save: string;
  developer: string; developerMode: string; develop: string; unavailable: string; index: string; directory: string; load: string; secret: string;
  clear: string; show: string; hide: string; saved: string;
  removeSecret: string; confirmRemoveSecret: string; removeSecretConfirm: string; cancelRemoveSecret: string;
  status: Record<string, string>; permission: Record<string, string>;
  guide: string; checkUpdate: string;
  guideHint: string; readGuide: string; openGuideFailed: string; runAction: string; actionDone: string; actions: string; openSettings: string;
  market: SettingsPluginMarketText;
};

export type SettingsPluginMarketText = {
  title: string; hint: string; officeHint: (name: string) => string; install: string; uninstall: string; installed: string;
  inDevelopment: string; comingSoon: string;
  installNamed: (name: string) => string; uninstallNamed: (name: string) => string; enableNamed: (name: string) => string;
  cancel: string; cancelNamed: (name: string) => string;
  authors: string; operationFailed: (name: string) => string;
  installing: string; uninstalling: string; retry: string; connecting: string; verifying: string; unpacking: string;
  downloaded: (done: string, total: string) => string; progressNamed: (name: string) => string;
  openSettingsNamed: (name: string) => string; updateAvailable: (version: string) => string; updateNamed: (name: string) => string;
  upToDate: string;
  failure: Record<PluginFailure, string>;
  items: Record<MarketPluginId, { name: string; description: string }>;
};

export const zhCN: SettingsPluginsText = {
  clockWeather: clockWeatherZh,
  centeredClock: centeredClockZh,
  checkUpdate: "检查更新", runAction: "执行", actionDone: "操作成功", actions: "操作", openSettings: "打开设置", guide: "插件开发规范", guideHint: "插件是什么、怎么改造小岛源码、提交 PR 要附的演示和信息，以及审核上线流程。",
  readGuide: "查看规范",
  taskControls: {
    title: "岛上显示",
    hint: "选择岛上任务页显示的控件。关闭开关不会更改任务或清单。",
    labels: {
      calendar: "日历视图", sync: "立即同步", search: "搜索任务", bookmark: "回到默认视图",
      listFilter: "按清单筛选", dateFilter: "按日期筛选", priorityFilter: "按优先级筛选", sort: "排序方式",
      quickAdd: "快速添加任务", quickAddDate: "选择日期", quickAddPriority: "选择优先级",
      details: "任务详情", editBody: "编辑正文", schedule: "编辑日程", moveTask: "移动清单", focus: "专注", deleteTask: "删除任务",
    },
  },
  defaultView: {
    title: "默认视图",
    hint: "第一次打开任务页时套用这里的视图和筛选，之后打开继续上次离开的页面，工具栏的书签可随时回到这里；收起岛上的图标也按同一组清单、日期和优先级统计未完成数。同一组内选中多个时任一命中即可，三组条件需同时满足；一组都不选时统计该组的全部值。",
    view: "打开时",
    views: { today: "待办", calendar: "日历" },
    list: "清单",
    date: "日期",
    priority: "优先级",
  },
  filtersSort: {
    title: "筛选与排序",
    hint: "选择岛上任务页显示的筛选与排序控件。关闭开关不会更改任务或清单；默认排序只决定打开页面时的顺序，页面上临时切换不会改动这里。",
    defaultSort: "默认排序",
    defaultSortHint: "每次打开任务页按这个顺序排列；在页面上切换只影响当前页面。",
  },
  islandSlot: {
    title: "岛上图标",
    show: "在收起的岛上显示未完成数",
    description: "关闭后收起岛不再显示滴答清单图标；展开岛上的任务页不受影响。",
    hint: "未完成数按「默认视图」的清单、日期和优先级统计。",
  },
  openGuideFailed: "没能打开开发规范，请再试一次。",
  empty: "暂无插件", installed: "已安装", available: "可安装", install: "安装", update: "更新",
  uninstall: "卸载", enabled: "启用", permissions: "权限", retry: "刷新", save: "保存",
  developer: "开发者", developerMode: "开发者模式", develop: "开发插件", unavailable: "暂无可安装插件", index: "插件索引", directory: "本地插件目录", load: "加载", secret: "输入以替换凭据",
  clear: "清除", show: "显示凭据", hide: "隐藏凭据", saved: "已保存",
  removeSecret: "删除 API 口令", confirmRemoveSecret: "确认删除已保存的 API 口令？恢复需重新填写：", removeSecretConfirm: "确认删除", cancelRemoveSecret: "取消",
  status: { starting: "启动中", running: "运行中", restarting: "正在重启", stopped: "已停用", failed: "启动失败" },
  permission: { network: "联网", "read-home-files": "读取本地文件", "write-home-files": "配置本地钩子", notifications: "消息", quota: "额度", sessions: "会话", panel: "岛上页面", "system-devices": "设备与音频输出", "desktop-windows": "桌面窗口", "private-browser": "独立登录" },
  market: {
    title: "插件市场", officeHint: (name) => `${name}的任务栏图标闪动时在岛上提醒，看不到消息内容；点提醒回到${name}。`,
    hint: "装上后，插件会出现在对应的小岛功能里。卡片上的开关可随时停用插件并保留设置。",
    install: "安装", uninstall: "卸载", installed: "已安装", inDevelopment: "开发中", comingSoon: "即将上线",
    installNamed: (name) => `安装 ${name}`, uninstallNamed: (name) => `卸载 ${name}`, enableNamed: (name) => `启用 ${name}`,
    cancel: "取消", cancelNamed: (name) => `取消安装 ${name}`,
    authors: "作者", operationFailed: (name) => `未能完成 ${name} 的操作，请重试。`,
    installing: "安装中…", uninstalling: "卸载中…", retry: "重试", connecting: "正在准备下载…", verifying: "正在校验安装包…", unpacking: "正在安装…",
    downloaded: (done, total) => `已下载 ${done} / ${total} MB`, progressNamed: (name) => `${name} 的安装进度`,
    openSettingsNamed: (name) => `打开 ${name} 的设置`, updateAvailable: (version) => `有新版本 ${version}`, updateNamed: (name) => `更新 ${name}`,
    upToDate: "已是最新版本",
    failure: {
      plugin_index_unavailable: "插件目录尚未发布或暂时无法连接，请稍后重试。",
      plugin_index_incompatible: "插件目录格式不受支持，或插件需要更新版本的 Fly Island。",
      plugin_not_listed: "插件尚未上架，请稍后重试。",
      plugin_package_download_failed: "安装包下载失败，请检查网络后重试。",
      plugin_package_integrity_failed: "安装包校验失败，文件大小或校验和不匹配。",
      plugin_package_invalid: "无法解压安装包，或插件清单不匹配。",
      plugin_install_failed: "无法保存插件文件，请检查磁盘空间和写入权限。",
      plugin_start_failed: "插件未能启动。请尝试重新启用或安装。",
      plugin_download_timeout: "下载超时：很久没有收到数据，请检查网络后重试。",
      plugin_download_interrupted: "下载中途网络断开，请重试。",
      plugin_download_http_client: "下载地址拒绝了请求（HTTP 4xx），安装包可能已下架。",
      plugin_download_http_server: "下载服务器出错（HTTP 5xx），请稍后重试。",
      plugin_disk_full: "磁盘空间不足，请清理后重试。",
      plugin_install_in_progress: "这个插件正在安装或卸载，请稍候。",
      plugin_uninstall_failed: "未能卸载插件，请重试。",
      plugin_install_cancelled: "已取消安装。",
    },
    items: {
      "externalStorage": { name: "外部存储", description: "插入 U 盘或移动硬盘时在岛上询问是否读取，直接浏览、管理并把文件拖到资源管理器或聊天窗口。" },
      quickLinks: { name: "快捷网址", description: "在岛上放一组常用网址，支持分组标签与自定义搜索引擎，点击即可用系统默认浏览器打开。" },
      appleMusicLyrics: { name: "Apple Music 官方歌词", description: "为 Apple Music 播放的歌曲显示官方逐字歌词和翻译。" },
      "window-topmost": { name: "窗口置顶", description: "按快捷键切换当前窗口置顶，关闭窗口后自动结束。" },
      screenshot: { name: "截图", description: "截图、标注、识别文字、翻译与桌面贴图；支持自定义快捷键。" },
      minimax: { name: "MiniMax Code", description: "在 Agent 页和消息页查看额度、任务进度和待审批提醒。" },
      "eye-care": { name: "护眼提醒", description: "在岛上查看用眼倒计时，休息时在各显示器上收到提醒。" },
      "doubao-sessions": { name: "豆包会话", description: "在岛上查看豆包桌面端当前会话，点一下回到豆包。" },
      "wireless-battery": { name: "无线设备电量", description: "查看支持的无线设备电量，自定义低电量提醒阈值。" },
      "device-battery": { name: "设备电量与音频", description: "查看支持的无线设备电量和低电量提醒，快速切换音频输出。" },
      calendarMarks: { name: "日历标记", description: "在中文界面的待办日历显示中国大陆节假日、调休、节气、纪念日和农历。" },
      clockWeather: { name: "时间与天气", description: "在收起的岛上显示时间与所选城市的天气，可分别开关和调整位置。" },
      centeredClock: { name: "居中时钟", description: "在折叠小岛中央显示时间与日期，按展示优先级让位。" },
      battery: { name: "笔记本电池", description: "在收起的岛上显示笔记本电量，点开可查看剩余时间、电池健康与电量曲线。" },
      offWorkCountdown: { name: "下班倒计时", description: "在岛上显示距下班倒计时、周末与发薪日倒计时、节假日提醒，可自定义工作日和薪资显示。" },
      dingtalk: { name: "钉钉", description: "钉钉有新消息时岛上提醒，消息页多一个钉钉标签，点一下回到钉钉。" },
      feishu: { name: "飞书", description: "飞书有新消息时岛上提醒，消息页多一个飞书标签，点一下回到飞书。" },
      wecom: { name: "企业微信", description: "企业微信有新消息时岛上提醒，消息页多一个企业微信标签。" },
      telegram: { name: "Telegram", description: "在岛上显示 Telegram Desktop 的 Windows 通知，消息页多一个 TG 标签，点一下打开对应对话。" },
      cursor: { name: "Cursor", description: "在 Agent 页显示 Cursor Agent 的运行、等待与完成状态。" },
      kimiCode: { name: "Kimi Code", description: "显示 Kimi Code 的会话状态和套餐剩余额度。" },
      codebuddy: { name: "CodeBuddy", description: "在 Agent 页显示 CodeBuddy CLI 的运行、完成与关闭状态，点一下回到运行它的终端。" },
      antigravity: { name: "Antigravity", description: "在 Agent 页显示 Google Antigravity 的运行与完成状态，并按模型显示剩余额度。" },
      zcode: { name: "Z Code", description: "显示 Z Code 的套餐剩余额度和重置时间。" },
      relay: { name: "第三方中转站", description: "读取 New API、Sub2API 或自定义中转站的账户余额与花费，在 Agent 页显示金额环。" },
      hermes: { name: "Hermes", description: "显示 Nous Research Hermes Agent 的本地会话。" },
    },
  },
};

export const en: SettingsPluginsText = {
  clockWeather: clockWeatherEn,
  centeredClock: centeredClockEn,
  checkUpdate: "Check for updates", runAction: "Run", actionDone: "Done", actions: "Actions", openSettings: "Open settings", guide: "Plugin development guide", guideHint: "What a plugin is, how to change the island's source, the demo and details a PR needs, and how review and release work.",
  readGuide: "Read guide",
  taskControls: {
    title: "Show on the island",
    hint: "Choose which controls appear on the island’s task page. Hiding controls doesn’t change your tasks or lists.",
    labels: {
      calendar: "Calendar view", sync: "Sync now", search: "Search tasks", bookmark: "Back to default view",
      listFilter: "Filter by list", dateFilter: "Filter by date", priorityFilter: "Filter by priority", sort: "Sort order",
      quickAdd: "Quick add", quickAddDate: "Choose a date", quickAddPriority: "Choose a priority",
      details: "Task details", editBody: "Edit task description", schedule: "Edit schedule", moveTask: "Move to list", focus: "Focus", deleteTask: "Delete tasks",
    },
  },
  defaultView: {
    title: "Default view",
    hint: "The task page opens with this view and these filters on its first open; later opens continue from the page you left, and the toolbar bookmark returns to these at any time. The collapsed island’s icon counts open tasks with the same lists, dates and priorities. Within a group, any pick counts; across groups, all must match; an empty group means every value.",
    view: "Opens with",
    views: { today: "Tasks", calendar: "Calendar" },
    list: "Lists",
    date: "Dates",
    priority: "Priority",
  },
  filtersSort: {
    title: "Filters & sorting",
    hint: "Choose which filter and sorting controls the island’s task page shows. Turning one off doesn’t change your tasks or lists; the default order only decides how the page opens, and switching on the page doesn’t change it.",
    defaultSort: "Default sort",
    defaultSortHint: "Each time the task page opens it uses this order; changing it on the page affects only that page.",
  },
  islandSlot: {
    title: "Island icon",
    show: "Show the open-task count on the collapsed island",
    description: "When off, the collapsed island no longer shows the TickTick icon; the task page inside the island stays as it is.",
    hint: "The count follows the lists, dates and priorities of the default view.",
  },
  openGuideFailed: "Could not open the guide. Please try again.",
  empty: "No plugins yet", installed: "Installed", available: "Available", install: "Install", update: "Update",
  uninstall: "Uninstall", enabled: "Enable", permissions: "Permissions", retry: "Refresh", save: "Save",
  developer: "Developer", developerMode: "Developer mode", develop: "Develop plugins", unavailable: "No plugins available", index: "Plugin index", directory: "Local plugin folder", load: "Load", secret: "Enter to replace credential",
  clear: "Clear", show: "Show credential", hide: "Hide credential", saved: "Saved",
  removeSecret: "Remove API token", confirmRemoveSecret: "Remove the saved API token? It has to be entered again: ", removeSecretConfirm: "Remove and confirm", cancelRemoveSecret: "Cancel",
  status: { starting: "Starting", running: "Running", restarting: "Restarting", stopped: "Disabled", failed: "Failed to start" },
  permission: { network: "Network", "read-home-files": "Read local files", "write-home-files": "Configure local hooks", notifications: "Messages", quota: "Quota", sessions: "Sessions", panel: "Island page", "system-devices": "Devices and audio output", "desktop-windows": "Desktop windows", "private-browser": "Private sign-in" },
  market: {
    title: "Plugin market", officeHint: (name) => `Get a heads-up when ${name} flashes in the taskbar; message text is not read. Click the reminder to switch to the app.`,
    hint: "Installed plugins appear where you use them on the island. Use the switch on a card to turn its plugin off and keep its settings.",
    install: "Get", uninstall: "Remove", installed: "Installed", inDevelopment: "In development", comingSoon: "Coming soon",
    installNamed: (name) => `Install ${name}`, uninstallNamed: (name) => `Remove ${name}`, enableNamed: (name) => `Enable ${name}`,
    cancel: "Cancel", cancelNamed: (name) => `Cancel installing ${name}`,
    authors: "Authors", operationFailed: (name) => `Could not complete the action for ${name}. Please try again.`,
    installing: "Installing…", uninstalling: "Removing…", retry: "Retry", connecting: "Preparing…", verifying: "Verifying…", unpacking: "Installing…",
    downloaded: (done, total) => `${done} / ${total} MB`, progressNamed: (name) => `Install progress of ${name}`,
    openSettingsNamed: (name) => `Open ${name} settings`, updateAvailable: (version) => `Version ${version}`, updateNamed: (name) => `Update ${name}`,
    upToDate: "All up to date",
    failure: {
      plugin_index_unavailable: "The plugin catalog is not published or temporarily unreachable. Try again later.",
      plugin_index_incompatible: "The catalog format is unsupported, or the plugin needs a newer version of Fly Island.",
      plugin_not_listed: "This plugin is not yet listed. Try again later.",
      plugin_package_download_failed: "Download failed. Check your connection and try again.",
      plugin_package_integrity_failed: "The download failed its size or checksum check.",
      plugin_package_invalid: "The package could not be unpacked, or its manifest did not match.",
      plugin_install_failed: "Could not save plugin files. Check disk space and write permissions.",
      plugin_start_failed: "The plugin could not start. Try enabling or installing it again.",
      plugin_download_timeout: "Download timed out: no data arrived for a while. Check your connection.",
      plugin_download_interrupted: "The connection dropped during the download. Try again.",
      plugin_download_http_client: "The server refused the download (HTTP 4xx). The package may be gone.",
      plugin_download_http_server: "The download server failed (HTTP 5xx). Try again later.",
      plugin_disk_full: "Not enough disk space. Free some and try again.",
      plugin_install_in_progress: "This plugin is already being installed or removed.",
      plugin_uninstall_failed: "Could not remove the plugin. Try again.",
      plugin_install_cancelled: "Installation cancelled.",
    },
    items: {
      "externalStorage": { name: "External Storage", description: "Ask before reading an inserted USB drive or external disk, browse and manage files on the island, and drag them into Explorer or a chat." },
      quickLinks: { name: "Quick Links", description: "Keep a set of favourite sites on the island, grouped in tabs with custom search engines, and open one in your default browser." },
      appleMusicLyrics: { name: "Apple Music lyrics", description: "Show official word-synced lyrics and translations for Apple Music." },
      "window-topmost": { name: "Always On Top", description: "Pin the active window with a shortcut. The pin ends when the window closes." },
      screenshot: { name: "Screenshot", description: "Capture, annotate, recognize, translate and pin images, with a customizable shortcut." },
      minimax: { name: "MiniMax Code", description: "See quota, session progress and pending approvals on the island." },
      "eye-care": { name: "Eye Care", description: "Track screen time on the island and get break reminders on each display." },
      "doubao-sessions": { name: "Doubao Sessions", description: "See the open conversation in the Doubao desktop app and click it to return to Doubao." },
      "wireless-battery": { name: "Wireless Battery", description: "Check supported wireless devices and set a low-battery alert threshold." },
      "device-battery": { name: "Device Battery & Audio", description: "Check battery levels for supported wireless devices and switch audio outputs." },
      calendarMarks: { name: "Calendar Marks", description: "Adds mainland China holidays, make-up workdays, solar terms, observances and lunar dates when the app language is Chinese." },
      clockWeather: { name: "Clock & Weather", description: "Show the time and your city’s weather on the collapsed island, with separate switches and positions." },
      centeredClock: { name: "Centered Clock", description: "Display the time and date at the center of the collapsed island." },
      battery: { name: "Laptop Battery", description: "Show laptop charge on the collapsed island; open it for time left, battery health, and charge history." },
      offWorkCountdown: { name: "Off-work Countdown", description: "See the countdown to off work, the weekend, payday and holidays on the island, with configurable workdays and salary." },
      dingtalk: { name: "DingTalk", description: "Get a heads-up on the island for new DingTalk messages, with a DingTalk tab in Messages." },
      feishu: { name: "Feishu", description: "Get a heads-up on the island for new Feishu messages, with a Feishu tab in Messages." },
      wecom: { name: "WeCom", description: "Get a heads-up on the island for new WeCom messages, with a WeCom tab in Messages." },
      telegram: { name: "Telegram", description: "Show Telegram Desktop's Windows notifications on the island, with a TG tab in Messages. Click one to open its chat." },
      cursor: { name: "Cursor", description: "Show Cursor Agent sessions as running, waiting or done on the Agent page." },
      kimiCode: { name: "Kimi Code", description: "Show Kimi Code sessions and how much of your plan is left." },
      codebuddy: { name: "CodeBuddy", description: "Show CodeBuddy CLI sessions, running or finished, and open the terminal running one." },
      antigravity: { name: "Antigravity", description: "Show Google Antigravity sessions, running or finished, and how much quota each model has left." },
      zcode: { name: "Z Code", description: "Show how much of your Z Code plan is left and when it resets." },
      relay: { name: "Third-party relays", description: "Read balances and spend from New API, Sub2API or custom relays and show them as amount rings on the Agent page." },
      hermes: { name: "Hermes", description: "Show local sessions of Nous Research's Hermes Agent." },
    },
  },
};
