# 滴答清单摘要 / TickTick Summary

独立 API 1 插件（`id: dida365-panel`，最低宿主 3.3.0）。只使用通用 `panel` 贡献，不改宿主协议与界面；权限为 `network` 与 `panel`，唯一联网域为 `api.dida365.com`。

## 配置与数据

在「设置 → 插件」安装并启用后，在插件设置中填写：

- **API 口令**：在滴答清单网页版「设置 → 账户与安全 → API 口令」获取，作为 secret 由宿主保存。
- **刷新间隔**：1 / 3 / 10 分钟，默认 3 分钟。
- **页面语言**：简体中文 / 英文。API 1 初始化不带 locale，动态文案由该设置决定。

口令只放在发往 `api.dida365.com` 的 `Authorization` 头里；插件不写本地文件、不发送遥测，也不把响应正文或口令写进面板、诊断或错误提示。

## 页面与动作

插件页是只读摘要：标题显示逾期与今日任务数量；最多列出 16 条未完成任务，按逾期、今天、未来、无日期排序（同一组按到期时间）；每行显示任务标题、到期说明和清单名。逾期行使用 `danger`，今日行使用 `warning`；今天且带具体时刻的任务在行尾由宿主倒计时。

面板底部提供两个 manifest 静态动作：**立即同步**、**测试连接**。动作只触发同步或校验口令，不修改任务。

刷新时逐清单读取任务；单个清单读取失败或超过 20 秒总预算会在说明行标注数量。整次刷新失败（网络错误、口令失效或全部清单读取失败）时保留上次成功的行，并把说明改为刷新失败提示；首次失败显示无法连接提示。没有口令时显示未连接提示且不显示动作。

## 边界

通用 panel 的行不可点击，所以本插件不提供逐条完成、编辑、改期、快速添加、清单或文件夹管理；这些能力需要专门的协议或宿主界面，不在本插件范围内。完整交互版由个人 fork 另行维护，不随本插件发布。

## English

Standalone API 1 plugin (`id: dida365-panel`, minimum host 3.3.0). It uses only the stock `panel` contribution with `network` and `panel` permissions; the only network host is `api.dida365.com`.

Settings are the TickTick API token (stored by the host as a secret), refresh interval (1 / 3 / 10 minutes, default 3) and page language (Simplified Chinese / English; API 1 initialization carries no locale). The token appears only in the `Authorization` header to `api.dida365.com`; the plugin writes no files, sends no telemetry and never echoes tokens or response bodies.

The page is a read-only summary: the headline counts overdue and today's tasks, and up to 16 open tasks are listed in overdue → today → future → undated order, each with title, due text and list name. Overdue rows use `danger`, today rows use `warning`, and today's timed rows show a host countdown. The panel offers two manifest actions, Sync now and Test connection.

A failed refresh keeps the last successful rows and replaces the note with a stale warning; failed or over-budget lists and the 16-row cap are reported in the note. Rows cannot be clicked in API 1 panels, so this plugin deliberately omits per-task completion, editing, rescheduling, quick add and list management; the full interactive edition is maintained separately in a personal fork.
