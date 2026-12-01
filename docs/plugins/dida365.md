# 滴答清单插件需求与开发文档

> 适用范围：fly-island（Fly Island）滴答清单插件 `dida365`
> 文档版本：v2.31（2026-12-01）
> 定位：**需求层冻结，适配层可变**。以后重写、换语言、跟上游插件平台升级，都以本文第 2、3 节的可见行为为准；第 6 节的平台适配细节可以随时替换。
> 代码基线：插件 manifest `0.2.7`，宿主插件 API `apiVersion 1`。
> 称谓说明：整篇叫「需求与开发文档」（产品需求 + 实现规格）；第 1 节是「项目概要」（背景、目标、范围），第 2 节才是「需求清单」（Requirements）。「项目概要」不承担逐条验收，别把两者混用。
> 文件位置：`docs/plugins/dida365.md`（2026-11-18 从桌面移入仓库，仓库内只保留这一份插件文档）。

---

## 0. 这份文档怎么用

本文把内容拆成三层，三层的修改权限不同：

| 层 | 内容 | 谁能改 | 改了会怎样 |
|---|---|---|---|
| **需求层** | 第 2 节 R01–R35 的可见行为、第 3 节的规则与文案、第 4 节的日期/重复/排序/创建/完成/改期语义 | 只有产品所有者（用户）能改 | 必须同时改版本号、需求表与第 7 节验收项 |
| **实现层** | 第 5 节的当前代码位置、修复方案 | 开发者 | 不影响需求，但必须跑第 7 节验收 |
| **适配层** | 第 6 节的 apiVersion、运行时语言、清单字段、宿主 UI 归属、分发方式 | 开发者，跟随上游平台 | 允许整体重写；重写后按第 6.3 迁移检查表逐项确认 |

**判定原则：文档与代码冲突时，以本文需求层为准，代码视为待修项。** 上游插件平台改了什么（apiVersion 升级、权限改名、UI 模板变化），只影响第 6 节，不构成修改需求的理由。

---

## 1. 项目概要与范围

本节是**项目概要**：为什么做、做到什么程度、不做什么。逐条可验收的需求在第 2 节。

**一句话**：把滴答清单里「还没做完的任务」搬到岛上，能按清单筛、按日期看、点一下就完成、顺手就能加一条。

明确要做：

- 任务列表：跨全部任务清单（含收集箱），显示未完成任务。
- 清单筛选：按滴答的清单分组与过滤。
- 时间语义：今天 / 逾期 / 未来，按用户本地日期。
- 日历：月历 + 某一天的任务，附逾期 / 今天 / 无日期的数量。
- 快速添加：待办页底部与日历右栏底部直接输入，回车即建任务，落到当前清单或收集箱。
- 改到期日：未完成行就地改成另一天（含过去日期）或清除日期，写回滴答。
- 完成回写：勾选直接调滴答接口。
- 品牌呈现：入口与页内用滴答清单自己的标识。

明确不做（不要因为「顺手」加回来）：

- 不做改标题、给已有任务改优先级、删除、移动清单。写操作有七种：新建（R35 起可选优先级）、完成 / 撤销、改到期日（R24）、编辑详情正文（R26）、设置到期时刻（R29）、设置重复规则（R30）。
- 不做清单管理：不建清单、不改名、不排序。
- 不做 AI Agent 会话展示（那是宿主 Agent 页的事）。
- 不做额度 / 配额环（2026-11-17 已删除，`ddaf09b8`）。
- 不做系统通知推送（已移除 notifications 声明）。
- 不在客户端内跑 MCP：直接用滴答 Open API，MCP 是给 AI 宿主用的。
- 不做完整 RRULE 展开（只处理「锚点在过去的重复任务归今天」）。
- 不修改应用主体的待办功能来替换它，插件与内置待办并存。

---

## 2. 功能需求清单（冻结，Requirements）

这一节是**需求清单**：一条需求 = 一个可独立验收的可见行为。改任何一条都要同步第 3 节详规与第 7 节验收。

优先级含义：P0 = 没有它插件不成立；P1 = 影响日常使用，必须做；P2 = 可以排后。

| ID | 需求 | 优先级 | 一句话验收 |
|---|---|---|---|
| R01 | 显示全部未完成任务，排除笔记类清单与任务 | P0 | 笔记清单里的内容不出现 |
| R02 | 待办和日历共用清单入口，同名清单按 ID 区分 | P0 | 3 个清单时两种视图的菜单都列出「全部清单 + 3」项 |
| R03 | 到期日按用户本地日期判定，不得错一天 | P0 | UTC 15:00 的全天任务落在本地次日 |
| R04 | 重复任务的过去锚点视为今天，不算逾期 | P0 | 每日任务锚点在 2 天前 → 出现在今天 |
| R05 | 默认「到期日」排序：逾期 → 今天 → 未来，同日最近修改在前 | P0 | 三条任务按到期先后排列 |
| R06 | 每行可勾选完成，失败要能被感知 | P0 | token 错误时勾选有失败反馈 |
| R07 | 每行一行详情：清单 · 到期/重复 | P0 | 逾期显示「逾期 N 天」 |
| R08 | 日历视图：月历 + 当天任务 + 当日勾选 | P0 | 点 15 号只显示 15 号的任务 |
| R09 | 待办 / 日历两视图切换，默认待办 | P0 | 切走再切回不丢当前清单 |
| R10 | 未配置、无任务、刷新失败三种状态要能区分 | P1 | 三种情况文案不同 |
| R11 | 界面与任务详情随语言切换 | P1 | 英文界面无中文详情 |
| R12 | 入口与页内显示滴答清单官方标识 | P1 | 只有一个插件时入口是滴答图标 |
| R13 | 刷新间隔可在设置里选，改后生效 | P1 | 设 1 分钟，改标题 ≤75 秒更新 |
| R14 | 任务多时不静默截断、不卡顿 | P1 | 60 条可滚动，截断有说明 |
| R15 | 任务行不干扰 Agent 区（页、状态灯、折叠岛命名） | P0 | 20 条任务时折叠岛仍显示空闲 |
| R16 | token 只存凭据管理器，不进日志与仓库 | P0 | 仓库与日志中搜不到 token |
| R17 | 待办和日历的快添框常显写入目标 | P0 | 选「计划」时两处都显示「添加到计划」并写入该清单；选「全部清单」时显示收集箱 |
| R18 | 日历给出逾期 / 今天 / 无日期数量与图例 | P1 | 图例数字与任务实际数量一致 |
| R19 | 勾选完成后行不消失，进「已完成 N」分组，可一键撤销 | P0 | 勾选后该行移到列表底部，再点勾回到原位 |
| R20 | 待办视图可切换排序：到期日 / 最近改动 / 按清单 / 优先级，按钮上写着当前规则 | P1 | 按钮显示当前规则，切换后顺序立即改变，默认仍是到期日 |
| R21 | 未完成行可「开始」，折叠岛显示正在做的事（可带专注倒计时） | P0 | 点开始后岛收起并显示该标题；再点停止；完成/删除/停用后自动消失 |
| R22 | 任务行显示滴答的优先级（无 / 低 / 中 / 高），「无」不显示；默认排序不受影响 | P1 | 高优先级行前有短标记；无优先级的行没有；默认顺序与加优先级前逐行一致 |
| R23 | 待办视图在添加框上方按日期筛选（不限日期 / 今天 / 明天 / 未来7天 / 逾期），与清单筛选叠加 | P1 | 两个筛选同时生效；无匹配项时可清除日期条件并保留当前清单 |
| R24 | 未完成行可就地改到期日（可选过去日期、可清除），写回滴答并立即生效 | P2 | 把一条改成明天，行与日历都到明天，滴答里也是明天 |
| R25 | 点任务行弹出只读详情框：按任务类型显示正文或清单描述与子任务，获取失败显示原因 | P1 | 点「逾期的活」弹出详情框，显示滴答里这条任务的正文 |
| R26 | 未完成行在详情框里可编辑正文并保存写回滴答，失败保留草稿 | P1 | 把正文改成两行保存，滴答里也是新正文；失败时草稿保留并显示原因 |
| R27 | 待办视图有关键词搜索框：标题匹配之外，插件已缓存详情正文里的关键词也参与匹配，与清单 / 日期筛选叠加，无匹配可一键清除 | P1 | 搜标题关键词只剩匹配行；搜只在正文里出现过的词也能找到那行；搜不到显示提示、清除后恢复全部 |
| R28 | 插件页可保存默认视图：工具栏书签把当前视图 / 日期 / 清单（多选）/ 优先级组合存为该插件页的默认，下次打开自动应用；再点一次清除恢复出厂 | P1 | 存「今天 + 某清单」后重开页面自动套用；改筛选不清除存储；再点书签清除后重开回出厂 |
| R29 | 未完成行可就地设置到期时刻：日期 + 具体时刻，或切回全天，写回滴答并立即生效 | P2 | 把一条全天任务改成「明天 09:30」，滴答里带时刻；再切回全天，滴答里也是全天 |
| R30 | 未完成行可就地设置重复规则：每天 / 每 N 天 / 每周几 / 每月几号与重复起点（到期日 / 完成时间），可清除；自定义规则只读展示 | P2 | 给一条任务设「每周一、三」，滴答里同样规则；完成一次出现下一次；清除后不再循环 |
| R31 | 搜索框旁可切换作用域：「当前筛选」（默认，保持现有叠加行为）或「全部清单」（跳过清单 / 日期 / 优先级筛选，行内强制显示清单名）；空结果时提供「在全部清单中搜索」放宽入口 | P1 | 筛到单一清单搜其他清单的任务，默认搜不到但可一键放宽找到；切换作用域来回行为正确 |
| R32 | 插件页工具栏有「立即同步」按钮：点击立刻跑一轮完整拉取（同 poll 逻辑），请求期间图标旋转、按钮禁用；岛上写回本来就是即时的，不经过这个按钮 | P1 | 在滴答客户端改任务后点按钮，≤3 秒内页面更新；连续点击不会并发拉取；未配置的插件不显示按钮 |
| R33 | 日历视图右栏的行文字也是详情入口，点它弹出与待办视图同一个详情框 | P1 | 在日历里点某天的任务行文字，弹出该任务的详情框 |
| R34 | 日历板块细节打磨：已完成灰点、详情焦点回退、优先级短标记、农历节日标记与悬停提示 | P2 | 日历显示农历节日标记、完成行灰点；详情关闭后焦点回到任务行 |
| R35 | 快速添加框提交前可选优先级（无 / 低 / 中 / 高，默认无）：提交创建的任务带上该档位，行内立即出现短标记，成功后档位复位为无 | P2 | 选「高」快添 → 滴答里任务是高优先级、行内有「高」标记；不选 → 与现状一致；成功后档位复位 |

---

## 3. 需求详规（规则、边界、验收、落点）

每条给出：规则 → 边界情况 → 验收方法 → 当前实现位置。实现位置会随适配层变化，规则不会。

### R01 任务范围

- **规则**：遍历滴答的「任务清单」（`kind = TASK`），跳过笔记清单（`NOTE`）；每个清单取全部任务，跳过：笔记类任务（`kind = note`）、无标题。`status ≠ 0` 的任务**不再丢弃**，而是进 R19 的已完成分组（列表接口正常不返回它们，真返回时也不能凭空消失）。**收集箱要算进来**：项目列表通常不含收集箱，需要补一个 `id = inbox` 的伪项目去拉取，否则「全部」里会丢任务。
- **边界**：单个清单请求失败不中断整轮，跳过该清单；全部清单都失败时本轮发布为空。
- **验收**：建 3 个任务清单 + 1 个笔记清单，笔记清单及其任务都不出现；收集箱里放 1 条能看到；在滴答里勾掉一条，下一轮它进「已完成」分组而不是消失。
- **落点**：`plugins/dida365/src/api.rs` / `fetch_projects`、`fetch_project_tasks`；`poll.rs` / `poll_ticktick`（补 inbox 在 `poll_ticktick` 开头）。

### R02 清单归属与筛选

- **规则**：待办和日历共用工具栏里的清单选择器。按钮显示「全部清单」或当前清单名，并附未完成数。菜单列出快照中的清单，按当前语言排序，当前项打勾。用 `listId` 识别清单，同名项加上 ID 以便区分；缺少 `listId` 的旧行仍可按名称筛选。只有一个清单且未选定范围时隐藏选择器。
- **计数口径**：计数按该插件块发布的全部会话算（已完成行不计入），**不随当前筛选变化**；菜单里各清单的数字保持不变，方便比较哪儿还有活。
- **行内清单名**：筛选「全部」且不止一个清单时，行详情写「清单 · 到期」；选中某个清单后按钮已经说明范围，行详情只写到期，不再重复清单名（见 R07）。
- **边界**：筛选状态留在组件内存，重开插件页回到「全部清单」。切换待办和日历保留当前清单。已选清单的最后一行在刷新时消失，仍保留该选择和快添目标，直到用户切换清单。
- **验收**：3 个清单时两种视图都显示「全部清单 + 总数」，菜单有 4 项；选「计划」后只剩该清单的行，行详情省去清单名，菜单计数不变；切到日历仍可查看并更改范围。同名的两个清单分别筛出各自的行。
- **落点**：`src/features/plugins/pluginTaskLists.ts`（清单身份与计数）、`PluginTasksPanel.tsx`（视图共享筛选）、`PluginListFilter.tsx`（按钮与菜单）。

### R03 本地日期语义

- **规则**：滴答的 `dueDate` 是**带时区的时间点**（如 `2026-11-08T16:00:00.000+0000`，配合 `timeZone: Asia/Shanghai`，本地实际是 11-09）。必须解析成带时区时间再换算成本机日期，**禁止截取字符串前 10 位**。`dueDate` 缺失时退回 `startDate`；两者都无 → 视为「未来」组（不显示日期）。
- **边界**：纯日期写法 `YYYY-MM-DD` 直接按当地日期；秒 / 毫秒混用的时间字段统一为 Unix 毫秒。
- **验收**：全天任务 `2026-11-08T16:00:00.000+0000` 在 `Asia/Shanghai` 机器上显示为 11-09 到期，日历落在 9 号。
- **落点**：`model.rs` / `parse_local_due_date`、`parse_epoch_millis`；单测 `parse_due_date_maps_same_instant_to_same_local_day`。

### R04 重复任务

- **规则**：`repeatFlag` 为真（兼容 bool / 非 0 数字 / 非空字符串）即视为重复任务。锚点**早于今天**时：归入「今天」组、不算逾期、详情写「重复任务 · 今天」、日历落在今天。锚点**等于或晚于今天**时按锚点日期正常处理，详情写「重复任务 · MM-DD 到期」。
- **边界**：不做 RRULE 展开、不判断 `UNTIL` 是否已结束——超出本插件范围。
- **验收**：每日重复任务锚点在 2 天前 → 出现在「今天」，详情「重复任务 · 今天」，不出现「逾期 2 天」；日历在今天的格子里。
- **落点**：`model.rs` / `parse_repeat_flag`、`task_bucket_for_due`；`sessions.rs` / `calendar_due`、发布行的 `bucket`；单测 `repeated_past_due_task_is_treated_as_today`、`task_rows_carry_the_calendar_day_and_repeat_anchors_move_to_today`。

### R05 默认「到期日」的比较序列（**已达成，2026-11-17；2026-11-18 改为展示层显式比较**）

- **规则**：默认模式（到期日）按以下序列比较未完成行：
  1. **逾期组恒置顶**：插件发布的 `bucket = "overdue"`；旧快照没有 `bucket` 时才回落到 `due < 今天` 且 `!repeat`。未完成行的 `status` 一律是 `running`，不参与分组；组内再按下面的到期日 / 修改时间比较。
  2. 其余任务按 `due` 升序，**无到期日的排在有日期的之后**。
  3. 同一到期日按 `updatedAt` 降序（最近修改在前）。
  4. `kind !== "task"` 的 Agent 行排在所有任务行之后，Agent 行内部同样按所选模式比较。
- **实现**：`src/features/plugins/pluginSort.ts` 的 `rankOf` + `sortOpenSessions`（`PluginTasksPanel.tsx` 的 `openRows` 调用）；旧实现的 `STATUS_RANK` / `sortedSessions` 已删除，不再用 `waiting / running` 状态分组。
- **注意**：SDK 发布前会按 `updatedAt` 降序重排（`plugins/sdk/src/lib.rs:43`），插件侧排序在网络层一定被覆盖；**验收只看展示层**，不要拿插件侧排序当依据。
- **验收**：造 3 条任务（昨天逾期、今天到期、3 天后到期），顺序必须是这三者的先后；随后改其中一条的修改时间，跨日的顺序不变（只有同一天内部会变）。默认进入插件页时，顺序与 R20 加入前逐行一致。
- **落点**：`pluginSort.ts` 的 `sortOpenSessions`（`due` 分支）。

### R06 勾选完成

- **规则**：每行左侧方形勾选框（复用内置待办的行样式）；点击调宿主 `run_plugin_action`，插件的 action 名固定为 `complete.<projectId>.<taskId>`；插件收到后 `POST /open/v1/project/{pid}/task/{tid}/complete`，然后用内存里的行直接重新 `publish`（不为一次勾选全量拉取）：该行从待办列表移到「已完成」分组（见 R19），不是凭空消失。
- **边界**：该行没有 action 的，勾选框禁用；请求期间禁用按钮，不重复提交（重复完成在滴答侧是幂等的，但别制造多余请求）。
- **验收（已达成）**：正常网络下勾选后 ≤3 秒该行移到「已完成」分组（动作后插件用内存快照立即重发，不再全量拉取）；token 错误或断网时行内显示插件给出的一行错误文案（如 `TickTick completion failed with status 401`，`role="alert"`），勾选按钮在请求期间禁用。
- **落点**：`api.rs` / `complete_task`；`PluginTasksPanel.tsx` / `TaskRow`；`PluginCalendar.tsx` 的当日行。

### R07 行详情

- **规则**（固定文案体系）：无到期 → 不显示详情；今天 → 「今天到期」；逾期 → 「逾期 N 天」；未来 → 「MM-DD 到期」；重复 → 「重复任务 · 今天」/「重复任务 · MM-DD 到期」。筛选「全部」且不止一个清单时行内展示为「清单 · 详情」，即 `cwd` 与 `detail` 用 ` · ` 连接；选中某个清单后只写详情（清单名已由筛选按钮给出，见 R02）。
- **边界**：任务行的详情**不写** Agent 的「进行中 / 待处理」状态词；Agent 会话行才写「状态 · 详情 · 目录」。
- **验收（语言见 R11）**：四种日期状态各造一条，详情文案逐字匹配。
- **落点**：`PluginTasksPanel.tsx` / `dueDetail`、`rowDetail`；`src/i18n/sections/plugins.ts` 的到期文案键（文案归前端，插件只发 `due` 与 `repeat`）。

### R08 日历视图

- **规则**：月历 7 列、可翻月、可回今天；点击日期即选中并显示当天任务，右栏摘要写「N 条待办」（**只算未完成**，不写完成进度）；当天任务行可直接勾选（同 R06）；今天完成的行留在当天、划线显示但不再计数；**逾期任务留在原日期**（用来暴露拖欠），**重复任务归今天**；无 `due` 的行不进日历（只在待办视图出现），改由 R18 的数量与图例交代。
- **边界**：跨月的格子显示为浅色但仍可点；切换日期不改变月份以外的东西。
- **验收**：造 5 条任务分布在 3 个日期，日历圆点数与右栏列表一致；点 15 号只显示 15 号的任务。
- **落点**：`src/features/plugins/PluginCalendar.tsx`；复用 `src/features/todos/` 的 `getMonthGrid`、`TodoDayDetail`、`TodoDayRow`。

### R09 视图切换

- **规则**：「待办 / 日历」分段控件与插件标识放在同一行；默认「待办」；切换时保留当前清单筛选；页高固定 420 px（不超过面板上限），超出滚动。
- **验收**：切到日历、选一个日期、再切回待办，仍停在原来选中的清单。
- **落点**：`PluginTasksPanel.tsx` / `PluginBlock`（复用 `src/features/todos/TodoViewSwitch`，`views = [today, calendar]`）。

### R10 三种状态要能区分（2026-11-18 关闭）

- **规则**：① 没填 token → 引导「去设置里填 API 口令」；② 已配置但没有未完成任务 → 「没有待办」；③ 刷新失败 → 保留上一次的数据，并给出一次失败提示。**不得把「失败」显示成「没有任务」**。
- **现状（修复前）**：三条路都落到同一个空态文案「启用的插件还没有发布任务」。更糟的是失败时 SDK 会 `publish(empty())`（`plugins/sdk/src/lib.rs`），把已有列表清空。
- **落实（分两步，第二步依赖宿主改动）**：
  1. ~~插件内缓存上一次成功结果~~（已改为 **SDK 统一缓存**，所有插件受益）：SDK `run` 缓存最近一次成功的 poll 结果，`poll` 失败时发布 `{...缓存, stale: true}` 而不是 `empty()`；协议 `Contributions` 加 `stale` 布尔（`#[serde(default)]`，旧插件不填不影响宿主解析；反向注意——旧宿主会拒绝带 `stale` 的 publish，插件与宿主需同版本分发）。
  2. ~~宿主暴露 `settingsConfigured` 布尔~~：已落地——宿主 `Live` 加 `settings_configured`（camelCase `settingsConfigured`，`start` 时判定所有 secret 设置非空，无 secret 的插件恒为 true），随 `snapshot` 给前端；前端据 `settingsConfigured === false` 显示「未配置」引导，`stale` 显示一次失败提示并保留行，`composer` 插件无未完成任务显示「没有待办」。
- **验收**：填错 token → 列表保留旧数据并出现一次失败提示；清空 token → 显示「未配置」。两句话不能是同一句。（回归页 `plugin-tasks.tsx` 用 `unconfig` / `staleTodo` 两个 mock 插件覆盖）
- **落点**：`plugins/sdk/src/lib.rs`（缓存与 `stale`）；`src-tauri/src/plugin_host/protocol.rs`（`Contributions.stale`）；`service.rs`（`Live.settings_configured`）；`PluginTasksPanel.tsx` 三空态分支。

### R11 语言

- **规则**：插件页界面文案（全部/待处理/进行中/已完成、空态、勾选无障碍名）随中文/英文切换（已有，`src/i18n/sections/plugins.ts`）。**任务详情文案也必须随语言切换**。
- **现状**：`due_detail` 在 Rust 里硬编码中文，英文界面显示中文。
- **落实（推荐 B）**：
  - A：宿主在 initialize 时把 locale 注入 settings，插件按 locale 输出文案——需要改协议与 SDK，收益是文案集中在一处。
  - **B（推荐）**：协议给 task 行加可选 `repeat: bool`，插件只发 `due` 与 `repeat`，详情文案由前端按 locale 生成。改动集中在协议 + `PluginTasksPanel`，插件不再持有文案，天然多语言。
  - C：保持中文并在文档标注——不满足 R11，不接受。
- **验收**：切英文，四种日期状态的详情分别为 `Today` / `Overdue 2 days` / `Nov 20` / `Repeats today`。
- **落点**：`main.rs` / `due_detail`；`src-tauri/src/plugin_host/protocol.rs` 的 `Session`；`PluginTasksPanel.tsx` / `rowDetail`。

### R12 品牌标识

- **规则**：manifest 的 `icon` 写宿主内置名 `ticktick`（插件不自带图片）；宿主把 `ticktick` 映射到 `src/assets/brands/ticktick.svg`（官方矢量 1024×1024、透明底、原样保存）；未知或不填回落拼图；只有一个启用的会话类插件时，顶栏入口直接显示该标识，悬停与无障碍名显示插件名「滴答清单」，多个插件时才用拼图与「插件」。
- **验收**：只启用滴答插件 → 入口是滴答图标、悬停「滴答清单」；启用第二个会话类插件 → 变拼图、悬停「插件」。
- **落点**：`fly-island-plugin.json` 的 `icon`；`src/features/plugins/PluginIcon.tsx`；`src/windows/island/IslandHeader.tsx`。

### R13 刷新节奏

- **规则**：设置项 `interval` 三档 60 / 180 / 600 秒，默认 180；**改设置后立即生效**（宿主会重建插件进程）。
- **现状（已达成，此处更正）**：SDK 在 initialize 时读取 `settings["interval"]` 并 clamp 到 1–3600 秒（`plugins/sdk/src/lib.rs:202`），覆盖 `main()` 里传入的 180 秒默认值。之前文档误判此项不生效，以此为准。
- **验收**：设 1 分钟，在滴答里改一条任务标题，≤75 秒内岛上更新；设 10 分钟，同样操作 3 分钟内不更新。
- **落点**：`fly-island-plugin.json` 的 `settings`；`plugins/sdk/src/lib.rs:202`。
- **位置**（2026-11-27 用户确认）：设置在独立栏目「滴答清单」里，排在侧栏「功能」组末尾（页面 `plugin:dida365`），不再落在「AI 会话」页。声明在 `features/plugins/native/catalog.ts` 的 `EXTERNAL_PLUGIN_PLACEMENTS`，侧栏用 `ListTodo` 线条图标。
- **版式**（2026-11-28 用户确认）：页首是插件简介（图标、名称、清单里的一句话说明、版本与运行状态）；设置和「测试连接」分成两张卡片，动作结果只显示在动作卡片下方；权限从最后一行改成卡片下方的折叠项，默认收起。

### R14 规模与截断

- **规则**：任务多时页面不卡、不撑高（420 px 内滚动）。**不得静默截断**：若一轮只能发布前 N 条，界面或设置里要看得出「最多显示 N 条」。
- **现状**：插件 `take(20)`（`main.rs:200`）硬截断且无提示；协议与 SDK 的硬上限是 200 条 / 单条 4096 字节 / 整行 256 KB。
- **落实**：把 20 提到 200（或按「逾期 + 今天优先」截断后仍提示上限），插件页验证 60 条时的滚动与渲染性能；上限写进插件设置页说明。
- **验收**：造 60 条任务，页面不卡不空白、可滚动；超过上限时能看到说明。
- **落点**：`sessions.rs` / `build_sessions`；`PluginTasksPanel.css` 的滚动容器。

### R15 不干扰 Agent 区

- **规则**：`kind: "task"` 的行只进插件页；不进 Agent 页、不点亮 Agent 状态灯、不参与已读/归档，任务再多也不会自动让折叠岛显示「运行中」。唯一的例外是用户主动「开始」的那一条（R21）：它借用折叠岛的待办位显示标题与专注倒计时，仍不算 Agent 会话、不改滴答数据。
- **验收**：滴答有 20 条未完成任务、无任何 AI 会话时，折叠岛仍显示空闲状态。
- **落点**：`src-tauri/src/plugin_host/protocol.rs`（`kind` 只接受 `agent` / `task`）；`src/features/agent-status/pluginSessions.ts`；`PluginTasksPanel.tsx` 的筛选条件。

### R16 凭据安全

- **规则**：token 用设置项 `secret` 类型，存 Windows 凭据管理器，不返回前端、不写 `plugins-state.json`、不进日志；错误信息里不打印 token 或完整响应体；只接受 `Authorization: Bearer <token>`。
- **验收**：在仓库、`plugins-state.json`、插件 stderr 中搜索 token 原文，均无命中。
- **落点**：`fly-island-plugin.json` 的 `settings.type = "secret"`；`src/features/plugins/PluginSettingRow.tsx`。

### R17 快速添加待办

- **前置**：插件在 `publish` 顶层发 `composer: true`（**每轮都发**，包括 0 条任务时）。宿主据此显示输入框，也据此在「没有任务」时仍保留该插件块，否则空列表会把添加入口一起藏掉。
- **位置**：待办视图**紧跟「待办 / 日历」分段控件下方**，排在任务行之上，随页面一起滚动（不再 sticky 在页面底部——固定在底部会盖住最后几行文字）；日历视图在选中日期详情下方。
- **日期**：待办视图默认今天，且**在提交那一刻取当天**（窗口开着跨过午夜，不会写到前一天）；日历视图固定使用选中日期。
- **目标清单**：待办与日历的输入框上方都常显「添加到『清单名』」，输入时仍可见。选带 `listId` 的普通清单时发 `create.<日期>.list:<listId>.<标题>`；选「全部清单」、收集箱或没有 `listId` 的旧清单时发 `create.<日期>.<标题>`，并显示默认收集箱。
- **交互**：回车提交（中文输入法组合态的回车不提交）；空标题不提交；标题做 trim；成功后清空输入；失败保留文本供重试。
- **插件侧**：`POST /open/v1/task`，body `{ "title", "dueDate": "<日期>T00:00:00±HHMM", "isAllDay": true, "priority": <0|1|3|5>, "projectId"? }`；偏移取**本机时区**（如 `+0800`），不能写死 `+0000`（在负时区机器上会落早一天）；成功后**只重取目标清单一次**并立刻 `publish` 快照，新行不用等下一轮轮询。
- **长度与转义**：标题上限必须前后端一致；标题里的点号要保留（`create.<日期>.<标题>` 只按前两个点切分，`p:` / `list:` 形式再多切一或两层）。
- **验收**：选「全部」添加 → 进收集箱；筛「计划」添加 → 进计划；跨午夜后添加 → 落到新一天；标题含「.」正常；超长中文标题有明确提示且输入不被清空。
- **落点**：`src/features/plugins/PluginQuickAdd.tsx`；`actions.rs` / `parse_create_action`、`api.rs` / `create_task`；协议 `Contributions.composer`、`Session.listId`；SDK `task(..., list_id)`；宿主 `service.rs` / `action`（`composer` 已发布时放行 `create.*`，否则前端提交必然报 `Unknown plugin action`）。

### R18 日历数量与图例

- **规则**：月历网格下方常驻三项图例：逾期 N、今天 N、无日期 N 不显示。计数只算未完成任务，按 `due` 与今天比较；无日期任务不落在月历格子里，靠这条图例说明它们被隐藏而不是丢了。
- **边界**：图例数字随已发布快照实时变化，不做本地推算；语言切换时图例文案跟着走。**已完成的行（R19）仍在日历里划线显示，但不参与逾期 / 今天 / 无日期计数，也不算进格子圆点与「N 条待办」。**
- **验收**：3 条逾期、1 条今天、2 条无日期 → 图例为 3 / 1 / 「无日期 2 不显示」；勾掉一条逾期并刷新后，数字减一。
- **落点**：`PluginCalendar.tsx` / `counts` 与 `plugin-calendar__legend`；`src/i18n/sections/plugins.ts` 的 `legendOverdue` / `legendToday` / `legendUndated`。

### R19 勾选完成后不消失，进「已完成 N」分组并可撤销（2026-11-18）

- **规则**：「待办」视图分成上下两段——未完成的按 R05 排序；底部是「已完成 N」分组，**只放今天完成的**，组内**最近完成的在上**。已完成的勾选框仍是方形勾（打勾态），点它**撤销完成**并立即把该行放回未完成列表。分组在快速添加输入框之上。
- **日历视图同样可勾选和撤销**：右栏每行**左边的方框**就是勾选框（未完成点完成、已完成点撤销），右边不再放勾选按钮；失败时右栏底部给出一行错误文案，行不动。
- **撤销**：action 名为 `reopen.<projectId>.<taskId>`；插件 `POST /open/v1/task/{taskId}`，body `{"id": "<taskId>", "projectId": "<pid>", "status": 0}`（**必须带 `projectId`**，否则 404 `task not found`）；成功后立即重新 `publish`。
- **怎么知道任务完成了**：`GET /open/v1/project/{id}/data` 永远只返回未完成任务，**没有**「读已完成任务」的接口（详见附录 A）。所以插件记住上一轮发布过的任务 id，本轮消失的那些逐条 `GET /open/v1/project/{pid}/task/{tid}` 复核：`status ≠ 0` 才算完成，取真实 `completedTime`；`404` / `410` 表示任务已被删除或移走，直接忘记这一行（不再复查）；网络或解析失败保留重试，连续 3 轮失败后放弃；`status = 0` 也先保留重试几轮（列表与单条接口可能短暂不一致），稳定为 0 后才不再复查；不是今天完成的，不进分组。单轮最多复核 20 条，避免批量删除把请求打成突发。
- **已知代价**（可接受）：插件没运行期间、或在别的设备上完成的任务，不会出现在分组里（没有 id 可复核）；撤销后滴答会残留旧的 `completedTime` 字段，判断完成状态**只看 `status`**，不看这个字段。动作成功后立即刷新：完成与撤销直接用内存里的行构造快照（不再为一次点击全量拉取），内存里没有这一行时才回到全量刷新；刷新失败时重发上一次快照并带 `stale`，界面上会显示「刷新失败，显示的是上次的数据」，不会静默停在用户刚点过的那一行（`0.1.9`）。
- **边界**：已完成行占用的额度从 200 条上限里扣（未完成任务优先，见 R14）；分组最多 50 条，跨到第二天自动清空；同一任务在别处被重新打开时，本轮就从分组里移除，不会两处都显示。
- **验收**：勾一条 → 行移到「已完成 1」，未完成列表少一条，进度分母不变；再点这条的勾 → 回到原位、分组消失；断网或 token 错误时点勾，行内显示宿主错误原文且行不动。
- **落点**：`plugins/dida365/src/` 的 `poll.rs`（`PluginState` 消失差集 + `fetch_task` 复核）、`api.rs`（`fetch_task`、`reopen_task`）、`sessions.rs`（`done_row`）、`actions.rs`（`parse_id_action`）；`PluginTasksPanel.tsx`（`openRows` / `doneRows` 分组、撤销按钮）；`PluginTasksPanel.css` 的 `.plugin-tasks__done*`；`TodoDayRow.tsx` 的 `toggle`（行首方框可点）与 `TodoDayRow.css` 的 `.todo-day-row__check`；`PluginCalendar.tsx` 传 `toggle` 而非右侧 `action`；i18n `completedGroup` / `reopenTask`。

### R20 排序方式可切换（2026-11-18）

- **规则**：「待办」视图工具栏的 `.plugin-tasks__aside` 里、进度条左侧有一个排序按钮：`ArrowUpDown` 图标 + **当前规则名**（`到期日` / `最近改动` / `按清单` / `优先级`），`aria-label` 是「排序方式: 规则名」。点开是菜单，**每项两行**——规则名 + 一句说明它怎么改顺序（`到期日`「逾期的在前，没日期的在最后」/ `最近改动`「刚改过的在前」/ `按清单`「同一清单挨在一起，组内按到期日」/ `优先级`「重要的在前，组内按到期日」），当前项打勾。只在**待办视图且存在未完成任务行**时出现，日历视图与空列表不显示。默认 `due`。
- **四种模式**（只作用于未完成行；下面的等级分组在每种模式下都成立，组内再套模式）：
  - `due`（到期日）：`due` 升序（空最后），同日 `updatedAt` 降序。
  - `updated`（最近改动）：`updatedAt` 降序，无到期日的任务仍排在有日期的之后。
  - `list`（按清单）：清单名升序（当前语言），同一清单内 `due` 升序；无到期日的任务仍最后。
  - `priority`（优先级）：高 → 中 → 低 → 无，同一档内 `due` 升序；「无」仍然排在有优先级的之后。
- **为什么是这四种**：旧的 `smart` 与 `due` 共用「逾期 → 有日期 → 无日期 → Agent」等级，只在**同一到期日内部**不同（最近改动 vs 标题），实际输出几乎一样，等于给同一行为起了两个名字——这正是「智能 / 按到期日」读不懂的根因。现在合成一个 `due`，同日一律按最近改动；旧 `due` 的标题序取消。优先级排序（R22）是用户可选的第四项，默认顺序不因它改变。
- **选项按当前范围裁剪**：「按清单」只在**视图里有 ≥ 2 个清单**时出现；筛到单个清单（或插件本来只有一个清单）时它一行也重排不了，就不出现在菜单里，已选中的 `list` 回落成 `due`（`sortModesFor()` + `activeSort`）。
- **不变量**：逾期组在**每种**模式下都置顶（换模式不会把逾期任务藏下去）；已完成行固定在底部按 `updatedAt` 降序（R19 不动）；Agent 行排在任务行之后；不按创建时间或具体时刻排序。
- **交互**：菜单用 `position: fixed` 弹出并夹在视口内（`.plugin-tasks` 是 `overflow-y: auto`，`absolute` 会被裁）；关闭逻辑复刻 `TodoDatePicker`——外部 `pointerdown` / `focusin`、岛折叠、窗口失焦、`Escape`（焦点回到按钮），打开期间调用 `holdIslandPicker()` 防止岛被自动收起。
- **边界**：排序状态只放 `PluginBlock` 的 `useState`，不写 `localStorage`，切视图或重开插件页回到 `due`；排序只重排当前筛选后的可见行，不改变筛选结果；窄窗口下按钮文字省略（`max-width: 92px` + 省略号），不会挤掉进度条。
- **验收**：按钮上读得到当前规则名（含 `aria-label`）；菜单四项（筛到单清单时三项）、每项带一句说明；依次切到「最近改动 / 按清单 / 优先级 / 到期日」，顺序按上述规则变化，切回到期日与默认顺序逐行一致；菜单不被列表滚动裁掉；日历视图没有排序按钮。
- **落点**：`src/features/plugins/pluginSort.ts`（`PluginSortMode` / `PLUGIN_SORT_MODES` / `sortModesFor` / 比较器）、`pluginPriority.ts`（优先级档位与排序权重，R22）、`PluginSortMenu.tsx`（按钮含规则名 + 两行菜单）、`PluginTasksPanel.tsx` 的 `sort` / `sortModes` / `activeSort` / `openRows`、`PluginTasksPanel.css` 的 `.plugin-tasks__sort*` / `.plugin-sort-menu*`、`src/i18n/sections/plugins.ts` 的 `sortMode` / `sortModes`（`{ label, hint }`）、`tests/unit/plugin-sort.test.mjs`。

### R21 待办行可以「开始」，折叠岛显示正在做的事（2026-11-18）

- **规则**：插件页「待办」视图里，每条**未完成**行的右侧有一个「开始」按钮（已完成行没有），旁边是选时长的怀表。「开始」只标记正在做：这一条成为唯一焦点，岛随即收起，折叠岛的待办位显示这条任务的标题；再点同一条停止，点另一条就切过去。用怀表里的小时间开始一轮时，标题旁多一个倒计时，到时显示「时间到」。表现与内置待办的「开始 / 怀表」一致，但插件行不显示按钮文字，只留图标以适配窄页。
- **只在这台机器上**：焦点的开始、停止和每个任务的时长只写 `localStorage`（`fly-island-plugin-focus`），**不调用任何插件 action**，不改滴答里的到期日、标签或状态；换设备看不到，重启后任务仍在快照里就继续显示。
- **自动停止**：这条任务完成后（快照里 `status: "completed"`）、被删除（从快照消失）、插件被停用或卸载时，焦点自动清除，折叠岛回到原来的内容。插件还没发布快照、或最近一次刷新失败（`stale`）时不猜，保留上次的标题，避免网络抖动把正在做的事清掉。
- **不牵连 Agent**：焦点只借用折叠岛的「待办」位，不产生 Agent 会话、不点亮 Agent 状态灯、不进入 Agent 页；任务再多也不会自动显示其中任何一条（R15 不变）。
- **不叠加**：同一时间岛上只显示插件焦点或内置待办的倒计时之一。有插件焦点时，内置待办的计时与轮播不占这一行，避免插件标题配着内置倒计时（或轮播标题盖掉焦点）这种混搭；焦点本身直接占住折叠岛的待办位，不会被运行中的 Agent 会话或歌词按展示优先级挤掉。
- **怀表常驻**：正在做的那一行也保留怀表，否则点过「开始」就再没有给这条任务开计时的入口；只有已完成的行没有开始按钮与怀表。
- **验收**：点「开始」→ 岛收起并显示该标题；点另一条 → 岛切到另一条；再点 → 回到原来的折叠显示。用怀表开始 15 分钟 → 标题旁出现倒计时，到时显示「时间到」；开始时已有运行中的 Agent 会话，岛仍显示这条任务。在滴答里完成/删除这条，或停用插件 → 岛不再显示它。开始前后滴答里的任务数据不变。
- **落点**：`src/features/plugins/pluginFocus.ts`（焦点与时长模型、`resolvePluginFocus` 判定 active/gone/unknown）、`usePluginFocus.ts`（持久化、倒计时到时、消失清理）、`PluginFocusContext.tsx`（插件页与岛共用一份焦点）、`PluginFocusButton.tsx`（开始 / 停止 / 常驻怀表）、`src/lib/islandCollapseRequest.ts`（请求岛收起，避免 feature 直接依赖 `windows/`）、`useCollapsedTodo.ts` 与 `IslandCollapsedBar.tsx`（折叠岛显示标题与倒计时、焦点占住待办位）、`PluginTasksPanel.tsx` 的行接入、`usePlugins.ts` 的 `pluginsLoaded()`（快照到达前不误判任务已消失）。

### R22 任务行显示优先级（2026-11-18）

- **规则**：滴答任务的优先级是四档——`0` 无、`1` 低、`3` 中、`5` 高。插件把原值发进会话的 `priority` 字段，宿主只接受 `0..5`；插件页把它画成标题前的**一个短词**：「高」「中」「低」（英文 High / Med / Low），`0` 不画任何东西。标记是标题行里的内联小块，不占第二行、不把行撑高，`aria-label` 是「标题 · 优先级档位」。
- **默认顺序不动**：`priority` 只是多出来的一列数据，默认 `due` 排序仍按 R05 / R20 的比较序列；想按重要性排时，用户自己在排序菜单里选「优先级」（R20 的第四项）。同一天内没有其他排序差异。
- **数据不写回**：只读滴答的 `priority`，不因显示或排序改任务；`4` 之类不在四档里的值一律当「无」，不凭空造档位。
- **边界**：已完成行同样带标记（它仍是同一条任务）；日历视图不显示标记，只按日期落位；同一清单筛选下标记照常显示。
- **验收**：一条高优先级、一条中、一条低、一条无优先级的任务行，前三条标题前分别有「高 / 中 / 低」，最后一条什么都没有；切英文后是 High / Med / Low；在排序菜单选「优先级」后高在前、无在后，逾期行仍然置顶；不选时默认顺序与加优先级前逐行一致。
- **落点**：`plugins/dida365/src/model.rs` 的 `parse_priority` / `TaskEntry.priority` / `DoneEntry.priority`、`plugins/sdk/src/lib.rs` 的 `task()`、`src-tauri/src/plugin_host/protocol.rs` 的 `priority` 与 0–5 校验、`src/features/plugins/api.ts` 的 `PluginSession.priority`、`pluginPriority.ts`、`PluginTasksPanel.tsx` 的标题前标记、`PluginTasksPanel.css` 的 `.plugin-tasks__priority*`、i18n `priorities` / `priorityLabel`、`tests/regression/plugin-priority.tsx`。

### R23 日期标签筛选（2026-11-18）

- **规则**：待办视图的快速添加框上方有一排标签：`不限日期 | 今天 | 明天 | 未来7天 | 逾期`。默认「不限日期」；标签单选，选中的那个高亮并带 `aria-pressed`。先按清单取行，再按日期取行。日期筛选没有匹配时，提示当前清单与日期条件，并提供「清除日期筛选」，恢复该清单的所有任务。
- **窗口口径**：
  - `今天`：按今天的本地日期算；重复任务的过去锚点视为今天（R04），也算进来。
  - `明天`：明天的本地日期。
  - `未来7天`：今天起共 7 个自然日，**含今天**，即 `今天 ≤ 到期日 ≤ 今天 + 6 天`。
  - `逾期`：插件标为 `bucket = "overdue"` 的行（没有 `bucket` 的旧快照回落到「到期日早于今天且**不是重复任务**」）；重复任务的过去锚点算今天，不算逾期。
  - `不限日期`：包含无到期日的任务和 Agent 会话。
- **计数与进度**：清单菜单里的未完成计数不随日期标签变化（口径同 R02）；进度条按当前两个筛选后的可见行计算。
- **快速添加**：日期标签不影响目标清单：窗口为空时仍按当前选中的清单添加（不会退回收集箱），日期仍取提交当天或日期选择器的值。
- **边界**：标签状态留在组件内存，重开插件页回到「不限日期」。已发布到期日或正在使用日期条件时显示标签；日历只沿用清单筛选。筛选后若只剩已完成行，它们仍按 R19 进入底部分组。
- **验收**：造昨天（非重复）、今天、明天、今天+3、今天+6、今天+7 各一条，重复任务锚点在昨天一条，无日期一条：五个标签的行数与上述口径逐条一致；`今天` 与 `逾期` 都不把重复任务算错；选清单 +「今天」两个条件同时满足才留下；清空窗口后添加仍进当前清单。
- **落点**：`src/features/plugins/pluginDateFilter.ts`（`PluginDateFilter` / `PLUGIN_DATE_FILTERS` / `shiftDay` / `matchesDateFilter`）、`PluginDateChips.tsx`（一排标签）、`PluginTasksPanel.tsx` 的 `dateFilter` / `inList` / `visible` / `hasDue`、`PluginTasksPanel.css` 的 `.plugin-tasks__dates` / `.plugin-tasks__date*`、i18n `filterDates` / `dateFilters`、`tests/unit/plugin-date-filter.test.mjs`、`tests/regression/plugin-dates.tsx`。

### R24 行内改到期日（2026-11-28）

- **规则**：「待办」视图里每条**未完成**行的右侧、开始按钮左边有一个日期按钮（只有日历图标，`aria-label` 为「修改到期日：任务标题 · 当前日期 / 无到期日」）。点开复用待办页自己的月历：**允许选择过去的日期**（直接拖成逾期），底部「今天 / 清除日期」两个快捷项。选中某天立即写回滴答，行详情、分桶、排序与日历落位随下一份快照更新；选「清除日期」把到期日置空（落进「无日期」）。已完成行没有这个按钮。
- **写回**：`POST /open/v1/task/{taskId}`，body `{"id","projectId","isAllDay":true,"dueDate":"<日期>T00:00:00±HHMM","startDate":null}`；偏移取本机时区（同 R17 的 `all_day_due`），同时清掉旧的 `startDate`，避免起止日互相拉扯把任务留在原来的日历格。任务的其他字段不发送，保持原样。
- **即时反馈**：动作成功时用内存里的行更新到期日（不重新 fan-out），立即重发快照；失败时行内显示插件错误原文，按钮日期回到修改前的值，行不移动。请求进行中按钮禁用，同一行的勾选也暂停，避免同一任务两个写操作并发。
- **权限**：插件在每行发布一个动作**命名空间** `actionPrefixes = ["due.<清单id>.<任务id>."]`，前端只能在这个前缀后拼日期；宿主只接受以前缀开头的动作 id（前缀必须以 `.` 结尾），插件自己再校验日期或 `clear`。不为每个可能的日期各发一个动作 id——366 天 × 200 行会把发布报文顶到宿主的 256 KB 行上限。
- **边界**：编辑状态只存在组件内存，不写 `localStorage`；日历视图右栏的行暂不提供改期（与 R21 的开始按钮一样只在待办视图）；重复任务改期即改锚点，改到今天起按 R04 正常处理；修改成功后 `modifiedTime` 取本机当前时间，供「最近改动」排序使用。
- **验收**：把一条逾期任务改成明天 → 滴答里到期日变成明天、行详情变成「明天到期」、日历从原日期移到明天；改成 3 天前的日期 → 进逾期组；点「清除日期」→ 详情不再显示日期、日历里消失；清空 token 后改期 → 行内出现插件错误原文、按钮日期不变；已完成行没有日期按钮；动作在滴答里生效但宿主超时或网络失败时，界面保留原日期并提示，刷新后以滴答为准。
- **落点**：`plugins/dida365/src/actions.rs`（`parse_due_action` + `due.` 分发）、`api.rs`（`update_due_date`）、`sessions.rs`（每行一个 `due.<pid>.<tid>.` 前缀）、`plugins/sdk/src/lib.rs`（`task()` 的 `actionPrefixes`）、`src-tauri/src/plugin_host/protocol.rs`（`action_prefixes` 字段与校验）、`service.rs`（前缀授权）、`src/features/plugins/api.ts` 的 `PluginSession.actionPrefixes`、`PluginDueDateEditor.tsx` / `.css`、`PluginTasksPanel.tsx` 的行接入、`src/features/todos/TodoDatePicker.tsx`（`label` / `ariaLabel` / `allowPast`）、`TodoDatePopover.tsx`（可选过去日期与「清除日期」）、`datePickerCalendar.ts`（`quickAddDateChoice` / `taskDueDateChoice`）、i18n `changeDueDate` / `noDueDate`。

### R25 任务详情弹框（只读，2026-11-29）

- **规则**：点任务行文字弹出详情框。打开即发动作 `detail.<清单id>.<任务id>.fetch`，插件把单条任务接口（`GET /open/v1/project/{pid}/task/{tid}`）的答案整理成 `{title, kind, content, desc, items:[{id,title,status}]}` 作为动作结果回传——协议不加字段，宿主本来就原样透传动作结果，授权复用 `actionPrefixes`（行上新增 `detail.<pid>.<tid>.` 前缀）。正文按 `kind` 分流：CHECKLIST 任务显示 `desc` 与子任务清单（已完成划线），TEXT / NOTE 任务显示 `content`；正文与子任务都没有时显示空态文案。**已完成行同样可以看详情**（详情框只读，不做编辑入口之外的写操作）。载荷在前端先经 `parseTaskDetail` 校验再渲染（动作结果是外部数据）。
- **边界**：弹框与页面其它浮层同一套关闭逻辑——Escape、关闭按钮、**点击卡片外自动收起**（2026-11-29 用户拍板改为收起，替代最初的「点外部不关闭」）、岛收起时关闭（复刻排序菜单的关闭逻辑与 `holdIslandPicker`）。插件没声明 `detail.` 前缀的旧行（旧插件版本 / 其他插件）保持纯文本行，不可点。日历右栏行原先不提供详情入口，**R33（2026-12-01）起与待办视图一致**：同样按 `detail.` 前缀判定可否点，同一个弹框。详情内容是纯文本：滴答客户端详情区的图片与富文本 Open API 读不到，只能显示能读到的文字。插件把已读的详情缓存起来（`DetailCache`，以任务当时的 `modifiedTime` 为新鲜度凭据）：任务没变时再次打开直接命中缓存不发请求，轮询发现任务在别处被改动后缓存自动失效重新拉取，保存成功后缓存就地改写；每轮轮询清理已不存在的任务条目。
- **验收**：点行出框并显示该任务的正文；CHECKLIST 任务列出子任务、已完成的划线；无内容的任务显示空态；fetch 失败显示插件错误原文；Escape 与关闭按钮都能收起；点卡片外自动收起；重复打开同一任务不再等待网络（缓存命中）；中英文案齐全（行入口无障碍名、弹框名、加载中、空态、关闭、子任务）。
- **落点**：`plugins/dida365/src/actions.rs`（`parse_detail_action` / `detail_payload`）、`sessions.rs`（未完成与已完成行各声明 `detail.` 前缀）、`src/features/plugins/PluginTaskDetail.tsx`（弹框）与 `.css`、`pluginDetailPayload.ts`（载荷校验纯函数）、`PluginTasksPanel.tsx`（行文字改按钮 + 弹框挂载）、`src/i18n/sections/plugins.ts`、`tests/regression/pluginDetailChecks.ts`。

### R26 详情正文编辑保存（2026-11-29）

- **规则**：声明了 `save.<清单id>.<任务id>.` 前缀的**未完成**行，详情框里正文就是可编辑的 textarea（上限 20000 字符，与插件的 `BODY_MAX_CHARS` 同一口径）；保存把 `save.<pid>.<tid>.<正文>` 发给插件，**前缀之后整段都是正文**——点号、冒号、换行原样保留；空正文（trim 后为空）表示清除。插件先单条 GET 一次拿到任务类型，CHECKLIST 任务写 `desc`、其余写 `content`，`POST /open/v1/task/{tid}` patch 语义只发这一个字段，其余字段保持原值；空正文以**空字符串**写回——显式 `null` 会被滴答端点读作「无改动」、旧正文原样保留（实测 2026-11-29）；成功后就地更新内存行的 `modified_at`（「最近改动」排序跟随）并重发快照。保存后弹框显示「已保存」，正文与弹框内副本一致；改动前保存与取消按钮禁用；取消把 textarea 恢复为当前正文。**编辑框里 Enter 保存并收起弹框**（无改动时 Enter 仅收起），Shift+Enter 换行，输入法组合中的 Enter 不触发保存。**已完成行只读**（行上不声明 `save.` 前缀）。
- **边界**：保存失败显示插件错误原文，**草稿保留**供重试（与页面其他写操作同一约定）；保存是任务写操作，走宿主的长等待窗口，未确认时前端显示「先核对」提示；`save.` 前缀非法后缀（理论上不存在——后缀就是正文本身）一律报错不静默；编辑期间轮询带来的快照更新不影响弹框内容，重开弹框重新 fetch。日历右栏行**不提供**独立编辑入口，但 R33 起可打开同一个弹框，未完成行在弹框里同样可编辑保存。富文本限制同 R25：保存的是纯文本，滴答客户端详情区的图片/富文本会被覆盖成纯文本，这是 Open API 的边界，不是插件的。
- **验收**：改正文保存 → 动作 id 带整段正文（含点号）、显示「已保存」、滴答里为新正文、行的「最近改动」位置变化；清空保存 → 滴答里正文被清；Enter 保存并收起（IME 组合与 Shift+Enter 不保存）；CHECKLIST 任务保存写 `desc`；保存失败 → 错误原文 + 草稿保留；已完成行详情只读、无编辑框；中英文案齐全（编辑框无障碍名、保存 / 保存中 / 已保存 / 取消）。
- **落点**：`plugins/dida365/src/actions.rs`（`parse_save_action` / `BODY_MAX_CHARS`）、`api.rs`（`update_task_body`）、`sessions.rs`（未完成行追加 `save.` 前缀）、`PluginTaskDetail.tsx`（textarea / 保存 / 取消 / 已保存 / 失败草稿保留）、`PluginTaskDetail.css`、`src/i18n/sections/plugins.ts`、`tests/regression/pluginDetailChecks.ts`。

### R27 待办视图关键词搜索（2026-11-29）

- **规则**：搜索默认收起——待办视图工具栏（视图开关与清单筛选之间）有一个搜索图标按钮，点击展开搜索输入行（在工具栏下方、日期标签上方，待办添加框同一套样式），再点收起并清空当前关键词。关键词过滤行，与清单、日期筛选叠加。匹配交给插件的 `search.` 命名空间动作（行上声明前缀，`search.<query>` 整段是查询），插件**纯内存**返回匹配的 id 列表（`["清单id:任务id", …]`）：标题包含，或已缓存详情的正文 / desc / 子任务标题包含，大小写不敏感；不发任何网络请求。回答未到时（输入防抖 300ms）前端先按标题过滤兜底——这也兼容没有 `search.` 命名空间的插件。已完成行同样参与搜索。
- **边界**：只搜插件已发布的行和**打开过的任务**的详情——没打开过的任务正文不在插件内存里，不参与匹配（Open API 没有全文搜索端点，不为搜索逐条拉取详情）；日历视图没有搜索框；空查询不发动作，查询上限 200 字符；无匹配时显示提示并可一键清除（筛选提示与输入框清除按钮都恢复全部行）。
- **验收**：默认没有搜索框，工具栏图标按钮可切换展开 / 收起（收起时关键词清空、行恢复）；标题关键词只剩匹配行且动作确实发到 `search.` 命名空间；只在详情正文里出现过的词也能找到那一行；无匹配时显示提示，清除后恢复全部行；图标按钮与搜索框有无障碍名；搜索结果里的行仍是详情入口。
- **落点**：`plugins/dida365/src/actions.rs`（`parse_search_action` / `search_memory` / `SEARCH_MAX_CHARS`）、`sessions.rs`（行上追加 `search.` 前缀）、`PluginTasksPanel.tsx`（搜索框 / 防抖 / 兜底与叠加过滤 / 空态）、`PluginTasksPanel.css`、`src/i18n/sections/plugins.ts`、`tests/regression/pluginSearchChecks.ts`、`pluginTasksFixture.ts`。

### R28 默认视图（2026-11-29）

- **规则**：待办视图工具栏（搜索图标左侧）有一个书签按钮，把当前筛选组合——视图（待办 / 日历）、日期窗口、清单、优先级——存为**该插件页自己的默认**，写入 localStorage `fly-island-plugin-view-default`（`{ "<插件 id>": 组合 }`，按插件 id 一份）。页面每次挂载读一次默认并应用到初始状态，运行中的改动不打断；书签呈按下状态表示当前组合与存储一致（集合比较，不看清单 / 档位顺序），改筛选后自动弹起但**不清除**存储。再点一次清除默认并删掉对应条目，页面下次打开回到出厂视图。配套两处筛选升级：清单筛选从单选改**多选**（菜单项为 checkbox，点选保持菜单打开可继续加选，「全部清单」复位并收起，多选时按钮显示「已选 N 个清单」与合计未完成数，行内恢复清单名）；日期标签旁新增**优先级筛选**（「无 / 低 / 中 / 高」chips，任一命中即保留，与清单 / 日期「与」叠加，「无」匹配没有档位的行）。
- **边界**：损坏或字段非法的存储按字段回退出厂值，不抛异常；存储的清单 key 已不存在时按未选处理（全部失效即全部清单）；书签按钮只在插件已配置且有行时显示；优先级 chips 只在任务里有优先级或已选档位时显示；设置页不放此配置——manifest settings 行表达不了多选 UI，且设置页禁止插件 id 分支，故用页面级「所见即所存」；书签存的是组合快照，不跟随后续功能变化（旧数据由 normalize 兼容）。
- **验收**：出厂状态书签未按下；筛到「今天 + 单一清单」点书签后按下且存储里出现该插件条目；改筛选书签弹起但存储不变；重开页面自动套用保存的组合；再点书签清除并删掉存储，重开回出厂；清单菜单多选两个清单两边的行都在、取消一项只剩另一项、「全部清单」复位收起；优先级 chips 任一档可筛、「无」也是一档、全取消恢复全部；中英文案齐全（书签两个状态、已选 N 个清单、优先级组名、「无」档位）。
- **落点**：`src/features/plugins/pluginViewDefault.ts`（读写与 normalize / 相等比较）、`pluginPriority.ts`（`matchesPriorityFilter`）、`PluginPriorityChips.tsx`、`PluginListFilter.tsx`（多选）、`PluginTasksPanel.tsx`（初始应用 / 书签按钮 / 过滤链）、`PluginTasksPanel.css`、`src/i18n/sections/plugins.ts`、`tests/unit/plugin-view-default.test.mjs`、`tests/regression/plugin-view.tsx`（新页）、`plugin-priority.tsx`（chips 检查）、`plugin-tasks.tsx` 与 `plugin-dates.tsx`（多选语义）。

### R29 行内设置到期时刻（2026-11-29）

- **规则**：「待办」视图每条未完成行的动作区、日期按钮旁边有一个时间按钮。点开浮层：日期（默认当前到期日）、「全天」开关（默认开，关闭后出现时刻输入）与保存。保存发 `time.<清单id>.<任务id>.<YYYY-MM-DD>.<HH:mm|allday>`，插件 `POST /task/{tid}` 写 `{id, projectId, isAllDay, dueDate, startDate: null}`——时刻带本机时区偏移（同 `all_day_due`），全天写法与 R24 同形。写回后行的分桶、排序与日历落位随快照更新。
- **边界**：行的 `due` 只有日期，当前时刻不发布——时刻输入从空开始，非全天且没选时刻时保存不可点；清除日期仍归 R24 的日期按钮；日期与时刻在一个动作里写入，避免与改期互相覆盖；已完成行没有按钮（行不声明 `time.` 前缀）；失败错误原文显示在行内。
- **验收**：全天任务改成「明天 09:30」→ 滴答里带时刻；再切回全天 → 滴答里是全天；没选时刻保存按钮禁用；失败行内显示插件错误原文；已完成行没有按钮；中英文案齐全。
- **落点**：`plugins/dida365/src/actions.rs`（`parse_time_action`）、`api.rs`（`update_task_time`）、`sessions.rs`（`time.` 前缀）、`src/features/plugins/PluginTimeEditor.tsx` / `.css`、`usePluginPopover.ts`、`PluginTaskRow.tsx`、i18n `setTime` / `timeTitle` / `timeDate` / `timeAllDay` / `timeAt` / `timeSave`、`tests/regression/pluginEditChecks.ts`。

### R30 行内设置重复规则（2026-11-29）

- **规则**：动作区、时间按钮旁有一个重复按钮。点开浮层：频率预设（每天 / 每周 / 每月）与各自的每 N 天 / 星期几多选 / 每月几号，「重复起点」两选（按到期日 `repeatFrom: "0"` / 按完成时间 `"1"`，做完才起算），保存发 `repeat.<清单id>.<任务id>.<0|1>:<RRULE>`，清除发 `…clear`。行上发布原始规则 `repeatRule` 与锚点 `repeatFrom`，文案归前端；当前规则能映射到预设时浮层按它预填，否则（滴答「自定义日期」的 ERULE 等）只读展示原文并提供清除。
- **边界**：只写插件能拼出的 RRULE 预设（`DAILY` / `WEEKLY;BYDAY` / `MONTHLY;BYMONTHDAY`），UNTIL / COUNT 暂不提供；清除必须发空字符串——端点对 repeatFlag 的 `null` 直接忽略（200 但不生效，整对象写入也一样），`""` 会被存储且读作「无重复」：完成后不再生成下一次循环（实测 2026-11-29 真实账号，与 content 的空串语义相反）；按完成时间重复的任务完成一次后同 id 轮转到完成日期 + 周期（实测同上）；每周至少选一天才能保存；已完成行没有按钮。
- **验收**：设「每周一、三」→ 滴答里同样规则；完成一次 → 出现下一次；清除 → 滴答里不再循环；ERULE 任务打开浮层显示只读原文并可清除；失败行内显示插件错误原文；中英文案齐全。
- **落点**：`plugins/dida365/src/actions.rs`（`parse_repeat_action` / `RULE_MAX_CHARS`）、`api.rs`（`update_repeat`）、`model.rs`（`parse_repeat_rule` / `parse_repeat_from`）、`sessions.rs`（`repeat.` 前缀与 `repeatRule` / `repeatFrom`）、`plugins/sdk/src/lib.rs`（`task()` 两个新参数）、`src-tauri/src/plugin_host/protocol.rs`（`repeat_rule` / `repeat_from` 字段与校验）、`src/features/plugins/PluginRepeatEditor.tsx` / `.css`、i18n `setRepeat` / `repeat*`、`src/features/plugins/api.ts`（`repeatRule` / `repeatFrom` 类型）、`tests/regression/pluginEditChecks.ts`。

### R31 搜索作用域切换（2026-11-30）

- **规则**：搜索输入行内有作用域切换，两个选项「当前筛选」（默认，行为与 R27 完全一致：关键词与清单 / 日期 / 优先级「与」叠加）和「全部清单」——后者让关键词直接对插件发布的全部会话过滤，跳过筛选链；防抖期间按标题的兜底过滤同样按作用域走。「全部清单」作用域下行内强制显示清单名（不受「单清单时隐藏」规则约束），否则分不清结果来自哪个清单。作用域为「当前筛选」且 0 结果时，空态在「清除搜索」之外多一个「在全部清单中搜索」按钮，点击切到全部清单作用域并沿用当前关键词。
- **边界**：作用域是临时状态——不进书签（`pluginViewDefault.ts` 不动）、不进 `sameViewDefault` 比较；关闭搜索（点工具栏图标收起）时随关键词一起重置回「当前筛选」；日历视图无搜索框（沿用 R27 边界）。插件端 `search_memory` 本来就是全局匹配（遍历 `last_open` / `done` / `detail`，不分清单），本次零改动；`matched.keys` 可能含前端已不发布的行 id（复核中），前端按 sessions 过滤天然安全。未实现「切视图时清关键词」——切到日历再切回，关键词与作用域都保留（与 R27 现状一致）。
- **验收**：作用域切换默认「当前筛选」，两个选项可来回切换；筛到单一清单后搜其他清单的关键词在「当前筛选」下 0 结果、空态出现「在全部清单中搜索」按钮，点击后沿用关键词并显示其他清单的行且行内带清单名；关闭再打开搜索，作用域重置回「当前筛选」；中英文案齐全（组名、两个选项、放宽按钮）。
- **落点**：`src/features/plugins/usePluginSearch.ts`（新 hook：query / matched / searchOpen / scope / toggleSearch）、`PluginTasksPanel.tsx`（作用域过滤链 / 空态按钮 / `showList` 放开）、`PluginTasksPanelSearch.css`（新文件，搜索行与作用域样式，从 Panel.css 拆出以守 500 行上限）、`src/i18n/sections/plugins.ts`（`searchScope` / `searchScopeFiltered` / `searchScopeAll` / `searchInAllLists`）、`tests/regression/pluginSearchChecks.ts`（作用域检查，fixture 的多清单数据已够用）。

### R32 立即同步按钮（2026-11-30）

- **规则**：插件页每个已配置插件块的工具栏（额度环右侧）有一个「立即同步」图标按钮（`RefreshCw`，`aria-label` 同步中会变成「同步中…」）。点击发宿主动作 `sync`，插件直接执行一轮完整 `poll_ticktick`（与轮询同一逻辑：清单列表 + 各清单并行拉取 + 消失复核）并 `publish` 新快照，前端随后 `refreshPlugins` 刷新页面。请求进行中按钮禁用、图标旋转（`prefers-reduced-motion` 时停用旋转），防止并发全量拉取。岛上做的修改（完成 / 改期 / 新建 / 编辑正文等）本来就即时 POST 到滴答、不走这个按钮；按钮面向的是「别的设备或客户端上改了东西，想立刻拉过来看」。
- **授权**：`sync` 是 manifest 声明的动作（同 `test` 的授权方式，service.rs 的 `p.manifest.actions` 白名单），不依赖行级 `actionPrefixes`。
- **边界**：未配置（`configured === false`）的插件块不显示按钮；插件不在 `running` 状态时按钮禁用；同步失败时行保持不变（轮询路径的 `stale` 机制兜底）；同步动作本身走宿主 16 秒通用 action 超时（非任务写操作）。
- **验收**：在滴答客户端改一条任务标题 → 点同步 → ≤3 秒页面更新；点同步期间按钮禁用、图标旋转；未配置插件块无按钮；清空 token 后点同步 → 快照保留（stale 提示路径兜底）。
- **落点**：`plugins/dida365/fly-island-plugin.json`（`sync` 动作，版本 `0.2.6`）、`plugins/dida365/src/actions.rs`（`sync` 分支调 `poll_ticktick`）、`src/features/plugins/PluginTasksPanel.tsx`（`syncing` 状态与工具栏按钮）、`PluginTasksPanel.css`（`.plugin-tasks__sync` 与旋转动画）、`src/i18n/sections/plugins.ts`（`syncNow` / `syncingNow`）、`tests/regression/plugin-tasks.tsx`（同步按钮检查）。

### R33 日历视图也可打开详情框（2026-12-01）

- **规则**：日历视图右栏的当日任务行，**行文字是详情入口**——点它弹出与待办视图同一个详情框（`PluginTaskDetail`），打开即发同一条 `detail.<清单id>.<任务id>.fetch` 动作，正文 / 子任务 / 空态 / 失败与待办视图完全一致；未完成行的正文仍可编辑保存，已完成行仍只读。行首方框的勾选（完成 / 撤销）与详情入口互不干扰。
- **边界**：插件没声明 `detail.` 前缀的行（旧插件版本 / 其他插件）在日历里仍是纯文本行，不可点——与待办视图的兼容策略一致。改动只落在宿主的展示层，插件端零改动：日历右栏的每行本来就带着完整的 `actionPrefixes`。
- **验收**：在日历里点某天的任务行文字 → 弹出详情框并显示该任务正文；动作发到插件的 `detail.` 命名空间；已完成行同样能打开（只读）；未声明 `detail.` 前缀的插件日历行不可点。
- **落点**：`src/features/todos/TodoDayRow.tsx`（新增可选 `onTitleClick`，把标题渲染成按钮）与 `TodoDayRow.css`（`.todo-day-row__title--button`）、`src/features/plugins/PluginCalendar.tsx`（按 `detailPrefix` 决定行文字是否可点）、`PluginTasksPanel.tsx`（把 `setDetailFor` 传给日历）、`tests/regression/plugin-tasks.tsx`（日历详情入口检查）。

### R34 日历板块打磨（2026-12-01）

- **规则**：日历板块与内置待办日历及待办视图对齐四处细节：① 月历圆点用全部当日行（`dayDots(items)`），已完成任务显示灰点；右栏摘要与月历格无障碍名仍只数未完成，R18 图例语义不变。② 详情框关闭后键盘焦点回到打开它的任务行（按钮）——点关闭、Escape、点外部、岛收起都走同一路径。③ 日历行标题前显示与待办行相同的优先级短标记（无 / 低 / 中 / 高），无优先级不画；标记带 `aria-label`。④ 日历月历补齐内置日历同款能力：节日 / 农历 / 休息日标记（仅中文且开启「日历标记」内置插件时）、日期格的 `title` 悬停提示（优先农历节日文案，否则「N 条待办」）、右栏标题下的农历 / 节日注解。
- **边界**：① 灰度点只是视觉，不改变 R18 的逾期 / 今天 / 无日期计数；② 焦点回退在打开行已被筛选掉时跳过（元素不在 DOM 中）；③ 优先级标记沿用 `pluginPriority()` 的 0 / 1 / 3 / 5 映射，旧插件 / 无优先级行不受影响；④ 日历标记逻辑完全复用 `features/todos/calendar-marks/`，插件端零改动。
- **验收**：日历里今天有已完成行 → 月历格出现灰点，摘要与图例数字不变；详情框从日历 / 待办视图打开后关闭 → 焦点回到原行；日历行有优先级 → 标题前显示对应短标记；中文环境开启日历标记 → 节日格显示标记、右栏显示注解、悬停有文案；英文或无标记插件 → 与现状一致。
- **落点**：`src/features/plugins/PluginCalendar.tsx`（`dayDots(items)`、`calendarMarkOn`、`priorityBadge`、`title`）、`src/features/todos/TodoDayRow.tsx`（`beforeTitle` 与 `onTitleClick` 传 opener）、`PluginTasksPanel.tsx`（`detailOpener` ref 与 `onClose` 焦点回退）、`tests/regression/plugin-tasks.tsx` 与 `plugin-priority.tsx`（对应检查）。

### R35 快速添加可选优先级（2026-12-01）

- **规则**：快添输入行内、日期选择器右侧有一个旗帜按钮（「无」档时灰旗、选档后点亮为强调色），点开是四档单选菜单（无 / 低 / 中 / 高，默认「无」），形制与排序 / 清单菜单一致（fixed 定位浮层、`menuitemradio`、点外部 / Escape / 岛收起关闭、关闭后焦点回旗帜按钮）。提交时动作带 `p:1|3|5` 段（在 `list:` 之前、日期之后）；「无」档位省略段。创建的任务在滴答里带该优先级；创建成功后行内立即出现对应短标记、输入清空、档位复位为「无」（真实账号写测 2026-12-01：`priority: 3` 落库、provider 回显一致）。
- **不变量**：R17 的四条不动——默认今天、跟随当前清单、提交即建、建完立即可见；省略优先级段时行为与现状完全一致（`create.<日期>.<标题>` 与 `create.<日期>.list:<id>.<标题>` 原样解析）。
- **边界**：旗帜按钮贴在输入行网格内（`todo-form` 加一列），不另占一整行——第一版用四颗 chips 平铺占宽过多，2026-12-01 用户拍板改为按钮 + 菜单；提交中禁用；失败（含未确认）时档位与草稿一并保留供重试；「无」= 0 也写进请求 body（字段格式单一）；创建响应缺 `priority` 时行内按所选档位显示，下一轮轮询以服务方为准；重复任务、日历视图的快添同样支持，不受影响。
- **验收**：见第 7.2 第 39 步。
- **落点**：`src/features/plugins/PluginQuickAdd.tsx`（旗帜按钮挂进表单与 `p:` 段）、`PluginQuickAddPriority.tsx`（按钮 + 四档菜单）、`PluginQuickAdd.css`、`plugins/dida365/src/api.rs`（`create_task` 带 `priority`）、`actions.rs`（`parse_create_action` 解析 `p:` 段，非法值整动作报错）、`src/i18n/sections/plugins.ts`（`pickPriority`）、`tests/regression/plugin-tasks.tsx`（快添优先级检查）。

---

这一节是可移植到任何语言的判定逻辑，推荐配单测固化。

### 4.1 分桶

```
today = 本机今天的日期
due  = 任务的本地到期日（可能为空）
repeat = repeatFlag 为真

if due 为空:        桶 = future
else if due < today: 桶 = repeat ? today : overdue
else if due == today: 桶 = today
else:                桶 = future
```

未完成行发布时把这个桶原样写进 `bucket`（`overdue` / `today` / `future`），`status` 一律取 `running`；宿主按 `bucket` 判定逾期，不再从日期或状态词反推。

### 4.2 排序

```
未完成行先分等级（四种模式共用）：
  rank = 0  逾期：bucket == "overdue"（没有 bucket 的旧行回落到 due < 今天 且 !repeat）
       = 1  任务且有到期日
       = 2  任务且无到期日
       = 3  Agent 行（kind !== "task"）
再按 rank 升序；同 rank 内按所选模式，最后统一用 updatedAt 降序兜底：
  due      到期日    due 升序（空最后）
  updated  最近改动  updatedAt 降序
  list     按清单    清单名 localeCompare（当前语言）→ due 升序（空最后）
  priority 优先级    priority 5 → 3 → 1 → 0（其他值当 0）→ due 升序

已完成行（completed）单独固定在底部，组内按 updatedAt 降序（不看到期日）
```

说明：逾期组在四种模式下都排最前；任务行永远在 Agent 行之前，无到期日任务永远在有日期任务之后。默认 `due` 就是原来的「逾期 → 今天 → 未来，同日最近修改在前」。「按清单」在视图里只剩一个清单时不出现在菜单里（重排不了任何行）。

注意：SDK 发布前会按 `updatedAt` 重排（`plugins/sdk/src/lib.rs:43`），插件的排序在网络层会被覆盖；**顺序必须在展示层成立**，也就是插件页的 `openRows` / `sortOpenSessions`，不要把插件侧排序当作验收依据（见 R05、R20）。

### 4.3 详情文案

| 情况 | 中文 | 英文（R11 目标） |
|---|---|---|
| 无到期 | 不显示 | 不显示 |
| 今天到期 | 今天到期 | Today |
| 逾期 N 天 | 逾期 N 天 | Overdue N days |
| 未来 | MM-DD 到期 | Due MM-DD |
| 重复且锚点 ≤ 今天 | 重复任务 · 今天 | Repeats today |
| 重复且锚点 > 今天 | 重复任务 · MM-DD 到期 | Repeats · due MM-DD |

### 4.4 日历落位

```
逾期任务：留在原到期日
重复任务：锚点 <= 今天 → 落在今天；否则落在锚点
其余任务：落在到期日
无到期：不进日历
已完成：沿用其到期日（划线显示），但不计入任何数字；左边方框是勾选态，点它撤销
```

- 日历右栏每一行**左边的方框就是勾选框**：未完成点它 → 完成；已完成点它 → 撤销。右边不再挂勾选按钮。

### 4.5 快速添加动作契约

```
create.<YYYY-MM-DD>.<标题>
create.<YYYY-MM-DD>.p:<1|3|5>.<标题>
create.<YYYY-MM-DD>.list:<清单id>.<标题>
create.<YYYY-MM-DD>.p:<1|3|5>.list:<清单id>.<标题>
```

- 前两个点是有含义的分隔符，**标题里其余的点原样保留**；`p:` 与 `list:` 形式各多切一层（`p:` 在 `list:` 之前）。
- 日期必须是合法 `YYYY-MM-DD`；标题 trim 后非空。
- `p:` 段可选，取值只接受 `1`（低）、`3`（中）、`5`（高）；省略即优先级「无」（0）。其他取值整个动作报错（与非法日期同一处理，前端保留输入）。该段只由宿主的快添表单发送；「无」档位省略段、不发 `p:0`。
- 新建一律是全天任务：`dueDate = "<日期>T00:00:00±HHMM"`（本机时区偏移，见 `local_offset` / `all_day_due`）、`isAllDay = true`。
- 带 `list:<清单id>` 落到该清单；不带则落到收集箱。
- 请求 body 一律带 `priority` 字段（服务方四档 0 / 1 / 3 / 5，选「无」发 0），格式单一。
- 成功后插件立即重发快照，让新行当轮出现；创建响应不带 `priority` 时，内存行按用户所选档位显示短标记，下一轮轮询以服务方为准。
- **长度限制前后端必须同一口径**：200 个字符（前端 `[...title].length`，插件 `chars().count()`）。

### 4.6 完成与撤销动作契约

```
complete.<清单id>.<任务id>   → POST /open/v1/project/{pid}/task/{tid}/complete
reopen.<清单id>.<任务id>     → POST /open/v1/task/{tid}  { id, projectId, status: 0 }
```

- id 里不含点号，按**第一个**点切成清单 id 与任务 id。
- 两条动作成功后都立即重发快照，不用等下一轮轮询。
- 判断「完成」只看 `status ≠ 0`；`completedTime` 在撤销后可能仍是旧值，不能拿它当状态。
- 已完成行靠「上一轮有、这一轮消失」加一次单条 `GET` 复核得出，详见 R19。

### 4.7 改到期日动作契约

```
行声明前缀：actionPrefixes = ["due.<清单id>.<任务id>."]
改到某天：  due.<清单id>.<任务id>.<YYYY-MM-DD>
清除到期日：due.<清单id>.<任务id>.clear
```

- 只接受自己发布的前缀；前缀必须以 `.` 结尾，宿主据此拒绝相邻 id。
- 日期必须是合法 `YYYY-MM-DD`，`clear` 是唯一的关键字；其他值一律返回错误，不静默忽略。
- 写回 `POST /open/v1/task/{tid}`：`{ id, projectId, isAllDay: true, dueDate: "<日期>T00:00:00±HHMM", startDate: null }`；`dueDate` 用本机时区偏移，`clear` 时 `dueDate` 与 `startDate` 都为 `null`。
- 成功后就地更新内存里的行并重发快照；失败返回插件错误原文，内存与页面都不变。

### 4.8 详情动作契约（R25 查看 + R26 保存）

```
行声明前缀：actionPrefixes += ["detail.<清单id>.<任务id>."]（未完成与已完成行都有）
            actionPrefixes += ["save.<清单id>.<任务id>."]（只有未完成行）
查看详情：  detail.<清单id>.<任务id>.fetch
保存正文：  save.<清单id>.<任务id>.<正文>   （空正文清除）
```

- 授权与 `due.` 前缀同一机制；前缀以 `.` 结尾。fetch 的后缀必须是 `fetch`，其他后缀报错；save 的后缀就是正文本身，点号、冒号、换行原样保留，trim 后为空表示清除。
- fetch 调 `GET /open/v1/project/{pid}/task/{tid}`；404 / 410 回「task not found」，其余错误原样回传。成功时把答案整理为 `{title, kind, content, desc, items:[{id,title,status}]}`（items 去掉空标题项，status 非 1 一律按未完成），作为动作结果回传。**fetch 是读操作：不重发快照、不写内存。**
- save 先单条 GET 一次拿任务类型（CHECKLIST → 写 `desc`，其余 → 写 `content`），再 `POST /open/v1/task/{tid}`，body `{id, projectId, <字段>: <正文或 null>}`，patch 语义其他字段不动。正文上限 20000 字符（插件 `BODY_MAX_CHARS`，与前端 textarea 的 `maxLength` 同一口径）。
- save 成功后就地更新内存行的 `modified_at` 并重发快照；失败透传插件错误原文，内存与页面都不变。save 是任务写操作，享受宿主的长回执等待窗口。
- 前端对 fetch 载荷先校验（title 非空、字段缺省为空串/空数组）再渲染。

### 4.9 时间与重复动作契约（R29 时间 + R30 重复）

```
行声明前缀：actionPrefixes += ["time.<清单id>.<任务id>.", "repeat.<清单id>.<任务id>."]（只有未完成行；全行共 6 个前缀，协议上限 8）
设置时刻：  time.<清单id>.<任务id>.<YYYY-MM-DD>.<HH:mm|allday>
设置重复：  repeat.<清单id>.<任务id>.<0|1>:<RRULE|ERULE…>
清除重复：  repeat.<清单id>.<任务id>.clear
```

- `time` 写 `POST /task/{tid}`：`{id, projectId, isAllDay, dueDate, startDate: null}`；时刻带本机时区偏移，`HH:mm` 必须两位数字。日期与时刻一个动作写入，避免与 R24 的改期互相覆盖。
- `repeat` 的规则是原始 RRULE / ERULE（上限 256 字符，必须以 `RRULE:` 或 `ERULE:` 开头），前导数字是锚点（`0` 到期日 / `1` 完成时间）。清除发 `repeatFlag: ""`——实测端点忽略 `null`（200 但不变，部分写和整对象写都一样），`""` 会被存储且读作「无重复」（与 content 的空串写正文相反）。
- 成功后就地更新内存行（`modified_at = now_millis()`、清 `verify_misses`）并重发快照；失败透传插件错误原文，内存与页面都不变。
- 请求体断言见 `plugins/dida365/src/tests/write_consistency.rs`（时刻 / 全天 / 设置 / 清除四种 body）。

---

## 5. 当前实现与差距

**写入一致性**：宿主从动作入队开始计时；宿主和 SDK 在各自的队列出口检查截止时间，确定未执行的操作可重试。开始窗口（15 秒）与回执等待（任务写入 27 秒）分开：动作已经交付时，宿主会等到插件给出确定结论，不会因为开始截止时间已过就把已收到或即将收到的结果丢掉。请求已发出但结果未确认时，保留输入并提示先在滴答清单里核对，不自动重试；插件在提交期间重启时，宿主发布 `restarting`、保留上次快照，快添框和草稿不卸载，恢复前不能再提交。服务端已确认的写入不会因随后的拉取失败回退：插件能从内存或创建响应组装新行时先发布，再由轮询校对；SDK 与宿主在刷新失败时保留最近成功发布的快照。部分清单拉取失败时仍更新成功的清单，同时保留失败清单原有的任务，不把拉取失败当成任务消失；插件进程重启后内存为空，因此还把失败清单 id 通过 `failedTaskLists` 交给支持该能力的宿主，由宿主保留它上次显示的行。全部清单都拉取失败时按 R10 保留快照并提示。

### 5.1 已达成的需求

R01、R02、R03、R04、**R05**（2026-11-17 由 `7925288c` 修好，2026-11-18 改为默认「到期日」比较序列）、R06、R07（中文，**R11 已关**：英文详情由前端生成）、R08、R09、R10（2026-11-18 关闭）、R11（2026-11-18 关闭）、R12、R13、R14（2026-11-18 关闭）、R15、R16、R17、R18、R19（2026-11-18 达成）、R20（2026-11-18 达成）、R21（2026-11-18 达成）、R22（2026-11-18 达成）、R23（2026-11-18 达成）、R24（2026-11-28 达成）、R25（2026-11-29 达成）、R26（2026-11-29 达成）、R27（2026-11-29 达成）、R28（2026-11-29 达成）、R29（2026-11-29 达成）、R30（2026-11-29 达成）、R31（2026-11-30 达成）、R32（2026-11-30 达成）、**R33**（2026-12-01 达成）、**R34**（2026-12-01 达成）、**R35**（2026-12-01 达成）。

### 5.2 差距与落实清单

无——R35 落地后 35 条需求全部达成。

> R06（2026-11-18 关闭）：`TaskRow` / `PluginCalendar` / `PluginQuickAdd` 都有行内错误提示（宿主错误原样显示 + `role="alert"`），勾选时禁用按钮防重复提交；快速添加失败保留文本。
>
> R10（2026-11-18 关闭）：SDK `run` 缓存最近一次成功的 poll 结果，失败时发布 `{...缓存, stale: true}` 而非 `empty()`（清空列表的病根）；协议 `Contributions` 加 `stale` 布尔、宿主 `Live` 加 `settingsConfigured`（所有 secret 设置非空，无 secret 恒 true）；前端三空态——未配置（引导去设置）、无未完成任务（「没有待办」）、刷新失败（保留行 + 一次提示）。回归页用 `unconfig` / `staleTodo` mock 插件覆盖三态。
>
> R11（2026-11-18 关闭，方案 B）：协议 `Session` 加 `repeat` 布尔（`#[serde(default)]`，旧插件不填不影响宿主解析），插件删除 `due_detail`，只发 `due` 与 `repeat`；前端 `PluginTasksPanel.dueDetail` 按 locale 生成「逾期 N 天 / 今天到期 / M月D日到期 / 重复任务 · 今天」。收集箱伪项目不再发硬编码「收集箱」，插件对 `project_id == "inbox"` 的行发 `cwd: null` + `listId: "inbox"`，前端凭 `listId` 用 i18n `inbox` 键命名（筛选列表同样本地化）。
>
> R14（2026-11-18 关闭）：`build_sessions` 的 `take(20)` 改为 `take(200)`（与宿主协议 200 条上限对齐；SDK `bounded_contributions` 本就会把超量裁到 200，此前 20 只是插件自己的额外收紧）。回归页补了「收集箱行」「重复任务行」断言。
>
> R17（2026-11-18 关闭）：标题上限前后端统一为 200 **字符**（前端 `[...title].length`，插件 `chars().count()`），超限前端直接提示不清空；`create.` 动作解析失败时插件返回 JSON-RPC 错误而不是 `Ok(false)`，前端因此保留输入。日历右栏快速添加也跟随清单筛选（此前漏掉，永远进收集箱）。
>
> R19（2026-11-18 达成，方案 B）：实测确认**没有**读已完成任务的接口，改为「记 id + 消失后单条复核」——插件 `PluginState` 保留上一轮 `last_open`，本轮消失的 id（单轮≤20）逐条 `GET /project/{pid}/task/{tid}`，`status ≠ 0` 才算完成并取真实 `completedTime`，只保留今天的、按完成时间倒序、上限 50，以 `status: "completed"` + `action: "reopen.<pid>.<tid>"` 追加在未完成行之后（占用同一 200 条额度）。撤销走 `POST /open/v1/task/{tid} {id, projectId, status: 0}`（缺 `projectId` 会 404），成功后从 `state.done` 移除并立即 `publish`。前端「待办」视图拆 `openRows` / `doneRows`，底部渲染「已完成 N」分组，勾选框由禁用改为可点撤销；日历里完成行划线但不计数。
>
> R20（2026-11-18 达成，同日 v2.1 改写）：展示层新增 `pluginSort.ts`，比较器共用「逾期 → 有日期任务 → 无日期任务 → Agent 行」的等级；`PluginBlock` 加 `sort` 状态，工具栏进度条左侧渲染 `PluginSortMenu`（fixed 菜单，复用 `TodoDatePicker` 的关闭与 `holdIslandPicker` 逻辑）；排序不持久化。v2.1 把读不出区别的 `smart` / `due` 合成一个 `due`（同日一律按最近改动），菜单改成「规则名 + 一句说明」，按钮上直接写当前规则名，「按清单」在单清单范围里不再出现。回归页 67 → 86 检查（含「工具栏在 476px 最窄宽度下不溢出」），新增单测 4 个。

> 结论：34 条需求全部达成。

### 5.3 需要拍板的方案（均已拍板）

1. ~~**R11 选 A 还是 B**~~：已拍板并落地——选 **B**（协议 `Session.repeat` 布尔 + 前端 i18n 生成详情文案；收集箱伪项目名一并移入前端 i18n）。
2. ~~**R10 的失败信号走哪条**~~：已拍板并落地——等宿主状态字段（协议 `Contributions.stale` 布尔 + 宿主 `Live.settingsConfigured`），不重新申请 `notifications` 权限。
3. ~~**R17 标题上限按什么算**~~：已拍板并落地——200 **个字符**（前端 `[...title].length`，插件 `title.chars().count()`），前端超限提示、不再 `slice` 截断。
4. ~~**R19 已完成任务怎么读出来**~~：已拍板——两条候选方案中选 **B（记 id 后复核）**；A（放弃读已完成，只在前端本地标记）被否，因为换个设备打开就丢状态。

---

## 6. 适配层（可自由变更）

这一节就是「关于适配原作者的插件开发规范可以动态调整」的落点。

### 6.1 可以随便改的（不影响需求）

- **运行时语言**：当前 Rust（`ureq` + `chrono`）。换成 PowerShell / JS / Python 都行，只要 R01–R24 的可见行为不变。
- **apiVersion**：当前 `1`（JSON-RPC stdio）。上游升到 2 时改清单与少量调用点（如 `contributes.views` / `activationEvents` / `secrets` 取代 `settings.secret`）。
- **清单字段与权限名**：`icon`、`permissions`、`contributes`、`settings` 的具体写法随上游 schema。
- **UI 归属**：当前由宿主渲染（`PluginTasksPanel` + `PluginCalendar` + `PluginQuickAdd`），插件只发数据、只声明 `composer: true`。若上游支持插件自绘 `views` 模板，可改为插件渲染，但文案体系、行结构、快速添加位置必须一致。
- **输入通道**：`composer` / `listId` / `create.<日期>[.list:<id>].<标题>` 是平台契约。上游若换成表单式创建（如 `actions` 里出表单），动作格式可以变，但「默认今天、跟随当前清单、提交即建、建完立即可见」四条不能丢。
- **分发方式**：本地目录 + `plugins-state.json` 注册，或打包进安装包，或走插件索引仓库（索引需维护者签名，插件包可带作者签名；插件 id 不得包含 `fly-island` 这个官方保留前缀）。
- **轮询实现**：常驻进程 Sleep、页面不可见时暂停、缓存策略都可改。
- **目录结构、依赖库、代码拆分**。

### 6.2 依赖宿主的点（换平台时要重新确认）

| 依赖 | 当前形态 | 上游变化时的替代 |
|---|---|---|
| 任务行渲染 | 宿主按 `kind = "task"` 分流到插件页 | 若插件自绘：自己实现「清单筛选 / 日历 / 勾选」三块 |
| 快速添加入口 | 插件发 `composer: true`，宿主在待办视图「待办 / 日历」切换行下方与日历右栏渲染输入框，并把 `create.*` 转成 action | 若插件自绘或平台改为表单：自己渲染输入框并按同格式调用；空列表时也要保留入口 |
| 秘密存储 | `settings.type = "secret"` → 凭据管理器 | 若上游只有 string：首启转存到 `secrets` 再清空设置项 |
| 文案本地化 | 宿主 i18n（详情除外） | 若插件自绘：插件读宿主 locale 或自带双语字典 |
| 配置状态可见性 | 宿主 `Live.settingsConfigured` 布尔（所有 secret 设置非空即 true），secret 值本身仍不返回前端 | 已随 R10 落地；若换平台需提供等价信号，否则「未配置」与「无任务」退化为同一空态 |
| 已完成分组 | 宿主按 `status: "completed"` 渲染划线行，勾选框转成撤销动作 | 已随 R19 落地；宿主不推算「今天完成」，由插件决定谁进分组 |
| 进行中的任务 | 宿主用自己的本地焦点（`fly-island-plugin-focus`）+ 折叠岛待办位显示标题，不写回插件 | 已随 R21 落地；换平台时「开始」仍是纯本地状态，插件不需要新增动作 |
| 行内改到期日 | 宿主复用待办页的月历（`TodoDatePicker` / `TodoDatePopover`），位置与文案由宿主决定；插件只发布 `actionPrefixes` 前缀并处理动作 | 已随 R24 落地；换平台时需提供「行级动作命名空间 + 可编辑日期值」的等价能力，或改成插件自绘 |

### 6.3 迁移检查表（换语言 / 升 apiVersion / 换 UI 归属时逐项打勾）

- [ ] 清单文件三件套：`id`、`name`（中英）、`icon = ticktick`、`permissions`、`contributes = ["sessions"]`、两个设置项（token / interval）。
- [ ] 六个 API 端点全部走通：`GET /project`、`GET /project/{id}/data`（收集箱用 `project/inbox/data`）、`POST /task`、`POST /project/{pid}/task/{tid}/complete`、撤销用的 `POST /task/{tid}`（带 `projectId` + `status: 0`），以及复核用的 `GET /project/{pid}/task/{tid}`。
- [ ] 日期换算用带时区解析，没有 `slice(0,10)` 这类截断。
- [ ] 重复任务旧锚点归今天，详情与日历同时正确。
- [ ] 任务行带 `kind: "task"`、`due`（`YYYY-MM-DD`，宿主会校验格式）、`bucket`（`overdue` / `today` / `future`）、`listId`（清单 id，供快速添加定位）、`action = complete.<pid>.<tid>`、`actionPrefixes`（未完成行共六个：`due.` / `detail.` / `save.` / `search.` / `repeat.` / `time.`，详见 4.7–4.9）、`cwd = 清单名`，未完成行 `status: "running"`；已完成行 `status: "completed"` + `action = reopen.<pid>.<tid>`，只发 `detail.` / `search.` 前缀。重复任务行另带 `repeatRule`（原始 RRULE / ERULE）与 `repeatFrom`（`0` / `1`）。
- [ ] `due.<pid>.<tid>.<YYYY-MM-DD>` / `due.<pid>.<tid>.clear` 解析正确；改期走 `POST /task/{tid}`（带 `id`、`projectId`、`isAllDay`、本机时区 `dueDate`，`startDate: null`），其他字段不动；成功后就地更新并重发快照，失败透传错误。
- [ ] 发布顶层带 `composer: true`，且**没有任务时也发**（否则空态下添加入口消失）。
- [ ] `create.<日期>[.list:<id>].<标题>` 解析正确：日期合法、标题点号保留、非法输入不报错也不清空用户输入。
- [ ] 标题上限前后端同一口径（字符或字节只能选一个）。
- [ ] 勾选与快速添加都走宿主 action 通道，不自己弹窗、不绕过权限。
- [ ] 200 条额度优先给未完成任务，已完成分组只拿剩余额度（上限 50）；单轮复核上限 20 条。
- [ ] token 不落明文、不进日志。
- [ ] 不发布 `quota`、不发布 `notifications`（除非为 R10 重新申请）。
- [ ] 第 7 节验收全部重跑一遍。

---

## 7. 验收

### 7.1 环境与数据准备

用真实滴答账号，在「计划」清单里造 6 条：

1. 今天到期的一条；
2. 逾期 2 天的一条；
3. 3 天后到期的一条；
4. 每日重复、锚点在 2 天前的一条；
5. 无到期日的一条；
6. 一条已完成的（原本完成，验证不进「已完成」分组：插件只认自己看着变成已完成的行）。

另建一个「笔记」清单放 1 条笔记，收集箱放 1 条任务（分别验证 R01 的两个排除/包含分支）。快速添加那几步会真的建任务，验完自行清理。

### 7.2 手工验收步骤（逐条对应需求）

| 步骤 | 期望 | 对应 |
|---|---|---|
| 1. 打开插件页 | 6 条里出现 5 条，未完成列表里没有已完成那条、也没有笔记；收集箱那条也在 | R01 |
| 2. 在待办和日历打开清单菜单 | 「全部清单」与各清单显示未完成数，当前项打勾；切换视图保留当前清单；选其中一个同名项只显示它的任务；手动勾掉任务后对应清单的计数减一 | R02 |
| 3. 看日期 | 逾期那条显示「逾期 2 天」，不是错一天 | R03 |
| 4. 看重复任务 | 在「今天」组，详情「重复任务 · 今天」 | R04 |
| 5. 看顺序 | 默认按到期日：逾期 → 今天（含重复）→ 3 天后 → 无到期 | R05 |
| 6. 勾选逾期那条 | ≤3 秒从列表移到「已完成 1」；清空 token 再点时有失败反馈且行不动 | R06、R19 |
| 7. 看详情格式 | 每行是「计划 · 今天到期」这种结构 | R07 |
| 8. 切日历 | 逾期在原日期、重复在今天；点某日只显示当天 | R08 |
| 9. 切回待办 | 仍停在原清单 | R09 |
| 10. 清空 token | 显示「未配置」，不是「没有待办」 | R10 |
| 11. 切英文 | 界面与详情都变英文 | R11 |
| 12. 入口与悬停 | 滴答图标；悬停「滴答清单」 | R12 |
| 13. 设 1 分钟间隔，改标题 | ≤75 秒更新 | R13 |
| 14. 造 60 条 | 不卡、可滚动、截断有说明 | R14 |
| 15. 无 AI 会话时看折叠岛 | 仍显示空闲，不显示「运行中」 | R15 |
| 16. 待办视图「待办 / 日历」按钮下方的输入框输入「买牛奶」回车 | 立刻出现在列表（进收集箱），输入框清空；滚动任务行时输入框随页面滚走，不遮盖行文字 | R17 |
| 17. 筛「计划」后输入「写周报」回车 | 输入期间仍显示「添加到计划」，任务落入该清单 | R17 |
| 18. 切日历，选 20 号，输入「交材料」 | 保留并显示写入目标；任务落到该清单 20 号当天 | R17 |
| 19. 输入 80 个汉字的标题回车 | 有超限提示，输入不被清空，不静默丢弃 | R17 |
| 20. 看日历图例 | 逾期 / 今天 / 无日期三项数字与任务数一致（今天完成的行划线但不计数） | R18 |
| 21. 点「已完成」分组的勾选框 | 那条回到原位，分组消失或减一，滴答里也变回未完成；失败时行内给出一行错误文案、行不动 | R19 |
| 22. 连勾 3 条再「已完成」区看顺序 | 最近完成的最在上面；第二天再看，分组为空 | R19 |
| 23. 切日历，点某行**左边的方框** | 那行变勾选（待办页里也进「已完成」分组）；再点变回未勾选；右侧没有另外的勾选按钮 | R19 |
| 24. 待办视图看进度条左侧的排序按钮 | 按钮上写着当前规则「到期日」，菜单四项各带一句说明、当前项打勾，顺序与第 5 步一致；切「最近改动 / 按清单 / 优先级」顺序按规则变化；切回「到期日」恢复原顺序；用清单筛选切到单个清单后菜单只剩三项（没有「按清单」）；菜单不被列表裁掉；日历视图没有该按钮 | R20、R22 |
| 25. 点某条未完成行的开始按钮 | 岛收起并显示这条的标题；点另一条切过去、再点停止；用怀表开始后标题旁有倒计时；正在做的行仍有怀表；有运行中的 Agent 会话时岛仍显示这条；在滴答里完成/删除这条或停用插件后，岛不再显示；开始前后滴答里的任务数据不变 | R21 |
| 26. 给几条滴答任务设高 / 中 / 低 / 无优先级 | 行标题前分别出现「高 / 中 / 低」，无优先级的行没有标记；行仍是单行；默认顺序与加优先级前一致；切英文后标记变 High / Med / Low | R22 |
| 27. 切换日期标签，并选一个在「今天」无匹配项的清单 | 各标签只留对应日期的行，重复任务的过去锚点归今天；空结果提示当前清单与日期，清除日期后恢复该清单的任务，快添目标不变；日历没有这排标签 | R23 |
| 28. 点某条未完成行右侧的日期按钮，选明天；再改到 3 天前；再点「清除日期」 | 每次滴答里的到期日立即跟着变，行详情、分桶与日历落位随之更新；可选过去日期；清除后变成无日期、日历里消失；已完成行没有这个按钮；清空 token 后改期，行内出现错误原文且按钮日期不变 | R24 |
| 29. 点「逾期的活」行文字弹出详情框；再点重复任务行；再点一条拉取失败的任务 | 分别显示正文 / 子任务清单（已完成划线）/ 插件错误原文；Escape 与关闭按钮都能收起；点卡片外自动收起；关掉再点开同一条，内容立刻出现（缓存命中，不显示「正在获取」）；在滴答里改这条任务再等一轮刷新后打开，显示的是新内容；已完成行同样能看详情；切英文后文案随语言 | R25 |
| 30. 在「逾期的活」详情框改正文（含点号）保存；再清空保存；再用 Enter 保存并收起（输入法组合中的 Enter、Shift+Enter 不保存）；再让保存失败（断网或错 token）；再看已完成行的详情框 | 滴答里正文跟着变、显示「已保存」、「最近改动」位置前移；清空后滴答里正文为空；Enter 保存后弹框收起、输入法组合中的 Enter 与 Shift+Enter 留在编辑框；失败时弹框显示插件错误原文且草稿保留；已完成行只有只读文本、没有编辑框 | R26 |
| 31. 点工具栏搜索图标展开搜索框；输入标题关键词；再输入只在详情正文里出现过的词；再输入搜不到的词后点清除；再点图标收起 | 默认没有搜索框；点图标后出现；只剩匹配的行（动作确实发到 `search.` 命名空间）；正文关键词也能找到那一行；无匹配时显示提示，清除后恢复全部行；收起后搜索框消失 | R27 |
| 32. 清单菜单里点选两个清单（菜单保持打开），再点「全部清单」复位；日期标签旁勾「高」「无」优先级；筛到「今天 + 单一清单」后点工具栏书签；改筛选；关岛重开；再点书签清除后重开 | 多选时两个清单的行都在、按钮报合计；全部清单复位收起；任一优先级档可筛、「无」也是一档；重开页面自动回到保存的组合（书签按下）；清除后重开回出厂（书签未按下） | R28 |
| 33. 给一条全天任务点时间按钮，取消全天、选 09:30 保存；再打开选回全天保存；再让保存失败（断网或错 token） | 滴答里第一次带时刻、第二次回到全天；没选时刻时保存不可点；失败时行内显示插件错误原文；已完成行没有时间按钮 | R29 |
| 34. 给一条任务设「每周一、三」保存；完成一次；再打开浮层点「清除重复」；再给 ERULE 自定义任务打开浮层 | 滴答里出现同样规则；完成一次后出现下一次（按所选起点）；清除后滴答里不再循环；ERULE 任务浮层只读展示原文并可清除；失败时行内显示插件错误原文 | R30 |
| 35. 展开搜索，筛到单一清单后搜其他清单的关键词；点空态「在全部清单中搜索」；切回「当前筛选」；收起再展开搜索 | 「当前筛选」下 0 结果并出现放宽按钮，点击后沿用关键词、显示其他清单的行且行内带清单名；作用域可来回切换；关闭搜索再打开时作用域重置回「当前筛选」；中英文案齐全 | R31 |
| 36. 在滴答客户端改一条任务标题，点插件页工具栏的同步按钮；再在同步进行中连点几次；看清空 token 的插件块 | 页面在几秒内显示新标题；同步中按钮禁用、图标旋转，不产生并发请求；未配置的插件块没有同步按钮 | R32 |
| 37. 切到日历视图，点某天任务行的文字；再点一行已完成的任务 | 弹出与待办视图同一个详情框、显示该任务正文；已完成行同样能打开（只读）；行首方框仍只管勾选 | R33 |
| 38. 看日历月历圆点；点任务行文字打开详情再按 Escape 关闭；看高优先级任务行；中文环境开启日历标记后再看月历 | 已完成行显示灰点但计数不变；焦点回到原任务行；高优先级有短标记；节日 / 农历 / 休息日有标记、右栏有注解、悬停有文案 | R34 |
| 39. 待办页快添框点旗帜按钮选「高」输入标题回车；再不选档位回车添加一条；再到日历视图右栏选「中」添加一条；断网（或错 token）选「低」提交 | 滴答里第一条是高优先级、行内出现「高」短标记；不选档位的创建与现状一致；日历快添同样带档位；添加成功后档位复位为「无」（旗帜变灰）；失败时档位与草稿保留、行内显示原因 | R35 |

### 7.3 自动验收

| 项 | 位置 | 覆盖 |
|---|---|---|
| 插件单元测试（36 个） | `plugins/dida365/src/tests.rs`（`cargo test --manifest-path plugins/Cargo.toml -p dida365`） | 日期换算、重复归今天、日历日与锚点、创建动作解析（含标题点号、非法日期、`p:` 段四档与非法值、`p:` + `list:` 组合）、完成时间只取 `status ≠ 0`、已完成行的 `reopen` 动作、200 额度优先给未完成、`reopen` id 切分、优先级 0 / 1 / 3 / 5 原样落到未完成行与已完成行、改期动作解析（日期 / clear / 非法值）与行只声明前缀、详情 fetch 后缀与载荷按 `kind` 分流（CHECKLIST 走 `desc` + items 去空标题）、保存动作解析（正文含点号 / 换行 / 空清除 / 20000 字符上限、不经 `parse_id_action` 的长度检查）、时间与重复动作解析（两位 `HH:mm` / allday / `0|1:<RRULE>` / clear / 非法拒绝）、行发布原始 `repeatRule` / `repeatFrom`（奇怪锚点不发）、快添请求 body 带四档 `priority`（含 0）且回响应缺 `priority` 时行内按所选档位（`tests/write_consistency.rs`） |
| 宿主协议测试 | `src-tauri/src/plugin_host/tests.rs` | `kind` / `due` / `listId` / `priority`（0–5）/ `status: completed` 解析与校验、`actionPrefixes`（必须以 `.` 结尾、最多 8 个）与行级前缀授权、`composer` / `stale` / `failedTaskLists` 字段、结果等待不从开始截止时间截断、重启后保留失败清单的行、重启退避 |
| 日期选择单测（6 个） | `tests/unit/todo-date-picker.test.mjs` | 周起始与月网格、跨月翻页、键盘移动与最小日期、新建待办与改期对「今天 / 过去」的不同映射、没有最小日期时可退到过去 |
| 排序单测（7 个） | `tests/unit/plugin-sort.test.mjs`（`pnpm check` 中的 `node --test`） | 到期日顺序（逾期恒置顶、同日按最近改动）、最近改动降序、清单名 + 到期、优先级高→中→低→无且同档按到期、四个档位的映射、`bucket = overdue` 优先且无 `bucket` 时回落日期、`sortModesFor()` 在单清单时去掉「按清单」 |
| 日期筛选单测（9 个） | `tests/unit/plugin-date-filter.test.mjs`（`pnpm check` 中的 `node --test`） | `shiftDay` 跨月 / 跨年 / DST、全部不过滤无日期与 Agent 行、今天 / 明天、未来7天含今天且第 8 天在外、逾期按日期且排除重复任务、`bucket` 覆盖日期、重复任务过去锚点归今天、日期窗口只保留有日期的行 |
| 日期与清单回归（24 检查 × 中英） | `tests/regression/plugin-dates.tsx` | 日期标签与清单叠加、日期窗口边界、空态与清除入口、空态时的快添目标、待办和日历共用清单、同名清单分开显示和写入 |
| 插件页回归（220 检查 × 中英） | `tests/regression/plugin-tasks.tsx`（`pnpm test:regression plugin`；详情弹框与搜索检查在 `pluginDetailChecks.ts` / `pluginSearchChecks.ts`，时间与重复编辑器检查在 `pluginEditChecks.ts`） | 分组、清单筛选按钮与多选菜单（未完成计数、保持打开加选、取消一项、全部清单复位、选中单清单后行内不再重复清单名）、勾选（完成移入分组 / 撤销 / 失败保留）、日历（完成行不计数、左方框勾选与撤销、失败提示、行文字是详情入口：弹框、fetch 动作与正文）、快速添加（位置与目标清单、优先级旗帜按钮与四档菜单（默认「无」、选中档位随动作发 `p:` 段、Escape 收起焦点回旗帜、待办与日历两处、成功后档位复位）)、图例、排序按钮（显示当前规则名）与四种模式、单清单范围不再提供「按清单」、恢复「全部」、日期标签的位置与日历视图隐藏、开始按钮（唯一焦点 / 切换 / 停止 / 不调插件动作 / 不自动计时 / 怀表默认 15 分钟）、改到期日（按钮无障碍名、可选过去日期、写入命名空间动作、清除、失败回退与行内错误、已完成行没有）、详情弹框（行文字可点、fetch 动作、正文与子任务、空态与失败、Escape / 关闭 / 点外部收起）、正文编辑（textarea 上限、整段正文进动作 id、空正文清除、已保存确认、Enter 保存收起 / IME 与 Shift+Enter 不保存、失败草稿保留、已完成行只读）、搜索与作用域（图标按钮展开 / 收起、无障碍名、位置、标题关键词过滤、正文关键词匹配、无匹配提示与清除、恢复全部行、当前筛选 / 全部清单切换、空结果放宽按钮、关闭搜索重置作用域）、时间编辑（默认全天与当前日期、取消全天出时刻输入、未选时刻保存禁用、动作 id 带日期与时刻、失败行内错误、点外部收起）、重复编辑（预设按当前规则预填、星期几多选、锚点默认按到期日、动作 id 带锚点与规则、clear 动作、无规则的行没有清除按钮、失败行内错误）、手动同步（工具栏按钮、aria-label、点击发出 sync 动作、已配置插件块都有按钮） |
| 优先级回归（18 检查 × 中英） | `tests/regression/plugin-priority.tsx` | 高 / 中 / 低显示短标记、「无」不画、标记是标题行内的内联小块且有带标题的 `aria-label`、默认顺序不变、切「优先级」后高在前且逾期仍置顶、优先级 chips 任一档可筛（含「无」档）、全取消恢复全部 |
| 默认视图回归（14 检查 × 中英） | `tests/regression/plugin-view.tsx` | 出厂书签未按下、保存组合进存储（按插件 id）、改筛选书签弹起但存储保留、重开自动套用、再点清除并删存储、重开回出厂 |
| 默认视图单测（3 个） | `tests/unit/plugin-view-default.test.mjs`（`pnpm check` 中的 `node --test`） | 损坏组合按字段回退出厂值、清单 key 去重去空、按插件 id 的存储剔除损坏条目、两份组合忽略集合顺序的比较 |
| 设置归类回归（32 检查 × 中英） | `tests/regression/plugins-placement.tsx` | 插件设置放在声明页面 / 独立栏目、不堆在插件页；独立栏目页首为插件简介（图标、名称、说明、版本与状态），设置与动作分卡片，权限默认折叠 |
| 插件焦点回归（8 检查） | `tests/regression/plugin-focus.tsx` | 点开始后岛收起并显示标题；正在做的行仍有怀表；怀表开始一轮后标题旁出现倒计时 |
| 插件焦点单测（6 个） | `tests/unit/plugin-focus.test.mjs` | 损坏的存储回退、标题与时长归一化、时长范围、完成/删除/停用判定为 gone、未发布与 stale 保持 unknown、焦点 key |
| 折叠岛回归（48 / 54 检查） | `tests/regression/collapsed-message-animation.tsx` | 插件焦点计时时折叠岛显示标题与倒计时，停止后恢复 |
| 前端总检查 | `pnpm check` + `pnpm build` | 类型、lint、行数、单测 |
| Rust 检查 | `cargo test --manifest-path src-tauri/Cargo.toml` + `pnpm tauri build --no-bundle` | 宿主与桌面配置 |

判据：R01–R35 的手工步骤全过 + 自动项全绿，才算一次「需求完整交付」；只过自动项不算。

注意：release 构建把前端资源**编译时嵌入** `fly-island.exe`，改完前端只跑 `pnpm build` 不会进到已安装的岛里，手工验收前必须重跑 `pnpm tauri build --no-bundle`（或改用 `pnpm tauri dev`）。插件同理——`plugins/dida365/dida365.exe` 要重新编译并覆盖，且宿主会立刻用旧镜像重启，替换前得先结束运行中的插件进程。

---

## 8. 变更纪律

- **需求变更**：只有你能提。改需求要同时改三处：第 2 节需求表、第 3 节对应详规、第 7 节验收步骤；并在下面登记。
- **适配变更**（换语言、升 apiVersion、改 UI 归属、换分发）：不需要改需求，但必须重跑 7.3 与 7.2 全表。
- **修复已达成项**（如顺手改文案）：视为实现层变更，需保证 7.2 不失守。
- **不允许**为了适配方便删需求。上游不支持某能力时，写「阻塞 + 替代方案」，不要静默降级。

### 版本记录

| 版本 | 日期 | 变更 |
|---|---|---|
| v1.0 | 2026-11-17 | 首版：从现有实现反向整理出 16 条需求、语义规则、差距与验收 |
| v1.1 | 2026-11-18 | 同步 5 个新提交：新增 R17 快速添加（待办页 sticky + 日历右栏）、R18 日历数量与图例；R05 排序已达成并关闭；协议补 `composer` / `listId`；收编「四行差距 + 新增长度口径差距」；验收加到 20 步、单测 4 → 5、附录 A/B/C 更新 |
| v1.2 | 2026-11-18 | R06 与 R17 关闭：三处入口行内错误提示、勾选防重复提交；标题上限统一 200 字符并超限提示；`create.` 解析失败改为返回错误（不再静默丢稿）；日历右栏快速添加跟随清单筛选；插件 `0.1.5`；验收步骤 19 可通过 |
| v1.3 | 2026-11-18 | R11（方案 B）与 R14 关闭：协议 `Session` 加 `repeat`，插件删 `due_detail`，详情文案由前端 i18n 生成；收集箱伪项目名移入前端（`cwd: null` + `listId: "inbox"`）；`take(20)` → `take(200)`；回归页补收集箱/重复行断言（48 检查）；插件 `0.1.6` |
| v1.4 | 2026-11-18 | R10 关闭，18 条需求全部达成：SDK 缓存最近成功 poll，失败发布 `{...缓存, stale: true}` 而非 `empty()`；协议 `Contributions` 加 `stale`、宿主 `Live` 加 `settingsConfigured`；前端三空态（未配置 / 没有待办 / 刷新失败保留行 + 提示）；回归页 53 检查（`unconfig` / `staleTodo` mock）；插件 `0.1.7` |
| v1.5 | 2026-11-18 | 新增 R19，19 条需求全部达成：实测确认没有读已完成任务的接口，改为「记上一轮 id + 消失后单条 GET 复核」（方案 B）；插件放开 `status ≠ 0` 过滤、`reopen.*` 撤销动作、完成后立即 republish；前端「待办」视图底部「已完成 N」分组（只今天、最近完成在上、可撤销），日历完成行划线不计数；插件 `0.1.8`；单测 6 → 10，回归页 53 → 60 检查 |
| v1.6 | 2026-11-18 | R19 收尾：动作后刷新失败改为重发上一次快照并带 `stale`（不再静默停在旧行）；补记「release 构建把前端资源嵌入 exe、验收前必须重建岛」这条验证纪律；插件 `0.1.9` |
| v1.7 | 2026-11-18 | 日历视图的勾选改成**左边的方框**（`TodoDayRow` 新增 `toggle`），完成和撤销都在这里点，右栏不再有右侧勾选按钮；已完成行同样可撤销；回归页 60 → 67 检查 |
| v1.8 | 2026-11-18 | 新增 R20 排序切换（智能 / 到期日 / 更新时间 / 清单），R05 改写为「智能模式的比较序列」；展示层新增 `pluginSort.ts` 与 fixed 菜单 `PluginSortMenu.tsx`，默认顺序逐行不变；排序不持久化；回归页 67 → 77 检查，新增 4 个排序单测 |
| v1.9 | 2026-11-18 | 视觉与布局：插件页去卡片底色与标志、添加框改用原生 `todo-form` + 日期选择；快速添加从「sticky 页面底部」改为**紧跟「待办 / 日历」切换行**（不再遮挡行文字）；R02 筛选按钮加未完成计数（「全部」为总数，选中时各数字不变）；回归页 77 → 80 检查 |
| v2.1 | 2026-11-18 | R20 重设计：排序从四项收成三项（`smart` 与 `due` 合并成 `due`，同日按最近改动）；按钮写当前规则名，菜单每项加一句说明；筛到单个清单时不再提供「按清单」；R05 改为「默认「到期日」的比较序列」；回归页 84 → 86 检查；回归页 fixture 宽度改为 476px（岛在 0.85 缩放下最窄的现实宽度），mock 的额度文案改短（真实插件不发布额度） |
| v2.2 | 2026-11-18 | 新增 R21 焦点：未完成行可「开始」（唯一焦点、再点停止、点另一条切换），岛收起并把折叠岛的待办位让给这条任务的标题；怀表开始一轮时显示倒计时。焦点只存本地 `fly-island-plugin-focus`，不调用插件动作；完成后/删除/停用自动清除，快照未知或 stale 时保留。插件焦点存在时不让内置待办的计时与轮播混进同一行。新增 `plugin-focus` 单测 6 个，插件页回归 86 → 94 检查，折叠岛回归补焦点标题与倒计时 |
| v2.0 | 2026-11-18 | R02 筛选取舍：整行清单胶囊去掉，改成工具栏「当前清单 + 未完成数」按钮 + fixed 菜单（`PluginListFilter.tsx`），计数在菜单里；选中清单后行详情不再重复清单名（R07 同步）；R17 位置描述改为「任务行之上」；回归页 80 → 84 检查 |
| v2.3 | 2026-11-18 | 新增 R22 优先级：协议 `Session.priority`（宿主收 0–5）、插件解析 0 / 1 / 3 / 5、标题前内联短标记（「无」不画）、排序菜单加第四项「优先级」（默认仍是到期日）；R21 修正：正在做的行保留怀表（此前点过开始就再也开不了计时），插件焦点直接占住折叠岛待办位，不被 Agent 会话或歌词挤掉；宿主修正：崩溃 / 重启期间保留上次快照（含握手时不再发空快照）、失败重试成功后重置退避、消失任务超出单轮复核额度时保留到下一轮；插件 `0.2.0`；插件单测 10 → 11、排序单测 4 → 6、插件页回归 101 检查，新增 `plugin-priority` 回归（10 检查）与 `plugin-focus` 回归（8 检查） |
| v2.4 | 2026-11-18 | 新增 R23 日期标签：添加框上方一排 `全部 / 今天 / 明天 / 未来7天 / 逾期`，与清单筛选「且」；按本地日期判定，重复任务过去锚点归今天，未来7天含今天（第 7 天在内、第 8 天在外）；只有发布 `due` 的插件块显示，日历视图不显示；窗口为空时快速添加仍进当前清单；新增 `pluginDateFilter.ts` / `PluginDateChips.tsx`、8 个单测与 `plugin-dates` 回归（15 检查 × 中英），插件页回归 101 → 102 检查 |
| v2.5 | 2026-11-27 | R19 实现修正（需求不变）：消失任务的单条复核把 `404` / `410` 当作终态（任务已删除或移走，直接忘记，不再每轮重查），网络 / 解析失败最多重试 3 轮；此前删除的任务会被当作临时失败永久保留，累计超过 20 条后占满每轮复核名额，「已完成 N」会静默失效。新增 `verified_completion` 与复核判定单测，插件单测 11 → 12 |
| v2.6 | 2026-11-27 | 动作后不再全量 fan-out（需求不变）：完成 / 撤销用 `snapshot_from_memory` 从内存状态直接重发（0 次请求），快速添加只重取目标清单（1–2 次），内存里没有该行时才回退全量刷新。新增 `published` 记录上次发布过的未完成行，防止待复核的消失行被动作带回页面。此前每次点击要发 1 + N 个请求并可能撞上宿主 15 秒 action 超时。插件单测 12 → 13 |
| v2.7 | 2026-11-27 | R19 与失败反馈收尾（需求不变）：消失行复核遇到 `status = 0` 时不再立即丢弃，而是按同一 3 轮上限重试，避免列表与单条接口短暂不一致时丢掉完成事件；宿主与 SDK 不再把 action 错误压成一句 `Plugin action failed`，改为显示插件自己的一行错误文案（≤300 字符，无 message 时回退通用错误），R06 的「错误原文」这才真正成立。插件单测 13 个不变，宿主新增 `action_error_message` 单测 |
| v2.8 | 2026-11-27 | P1 打磨（需求不变）：新建全天任务的 `dueDate` 改成本机时区偏移（`local_offset` / `all_day_due`），负时区机器不再把任务落早一天；多清单拉取按 8 个线程分批并行，串行 fan-out 的等待降为最长一批；设置新增「测试连接」动作（只拉一次清单列表，token 失效立即显示插件的错误原文）；设置页对插件自己的动作错误显示原文（`pluginFailureDetail`），宿主错误仍走本地化文案；动作成功后分组底部显示「操作成功 / Done」，测试连接不再是点完没反应。插件 `0.2.1`；插件单测 13 → 14，前端补 `pluginFailureDetail` 单测 |
| v2.9 | 2026-11-27 | 设置归位（用户确认）：滴答清单的设置、动作与版本 / 权限从「AI 会话」页移到独立栏目「滴答清单」（侧栏「功能」组末尾，页面 `plugin:dida365`）。目录新增 `EXTERNAL_PLUGIN_PLACEMENTS`，给还没上架的外部插件声明 `settings`；只影响设置页位置，不增加市场卡片。新增归类单测 1 个 |
| v2.10 | 2026-11-27 | P2 结构整理（零行为变化）：766 行的 `main.rs` 拆成 `main.rs`（40 行接线）+ `model.rs` / `api.rs` / `sessions.rs` / `poll.rs` / `actions.rs`，每个文件只有一个职责；函数、注释与测试逻辑原样搬迁，单测 14 个不变 |
| v2.11 | 2026-11-27 | 分桶改成显式字段（需求不变）：协议 `Session.bucket`（`overdue` / `today` / `future`，宿主校验三值），插件按 4.1 的规则发布，未完成行 `status` 统一为 `running`，不再借用 Agent 的 `waiting` 表示逾期；排序与日期标签优先用 `bucket`，没有该字段的旧快照仍按日期回落。插件单测补 `bucket` 断言，宿主补校验单测，前端排序 / 标签各补 1 个用例 |
| v2.12 | 2026-11-28 | 新增 R24 行内改到期日（P2 剩余项）：未完成行右侧加日期按钮，复用待办页月历，允许过去日期与「清除日期」，写回 `POST /task/{tid}` 后立即重发快照；协议新增行级动作命名空间 `actionPrefixes`（前缀必须以 `.` 结尾、最多 8 个），宿主按前缀授权，避免为每天各发一个 action id 顶爆 256 KB 报文上限；插件 `0.2.2`；文档「明确不做」从「不做任何任务编辑」改为「只做改到期日」。插件单测 14 → 15，宿主协议 / 授权补测，日期选择单测补 2 个，插件页回归 102 → 114 检查 |
| v2.13 | 2026-11-28 | 独立栏目版式（用户确认）：页首改为插件简介（图标、名称、清单里的一句话说明、版本与运行状态），设置与「测试连接」拆成两张卡片，动作结果只显示在动作卡片下方；权限从最后一行改成卡片下方的折叠项，默认收起。共用页面 / 分组版式不变（仍为单卡片最后一行的版本 / 状态 / 权限）。`PluginSettingsGroup.tsx` 80 → 121 行，设置归类回归页补 3 项断言 |
| v2.14 | 2026-11-28 | 待办和日历共用清单入口与写入目标；按 ID 区分同名清单；日期筛选无结果时可以只清除日期条件。对应 R02、R17、R23。 |
| v2.15 | 2026-11-29 | 新增 R25 只读详情弹框：点任务行文字弹出详情框，打开即发 `detail.<pid>.<tid>.fetch` 动作，插件单条 GET 后把 `{title, kind, content, desc, items}` 作为动作结果回传（协议不加字段，复用 `actionPrefixes` 授权）；正文按 `kind` 分流，CHECKLIST 显示 desc 与子任务（完成划线）；未完成与已完成行都可看；点外部不关闭。插件单测 15 → 16（27 → 28 个），插件页回归 121 → 133 检查。 |
| v2.16 | 2026-11-29 | 新增 R26 详情正文编辑保存：未完成行的详情框里正文是 textarea（上限 20000 字符），保存发 `save.<pid>.<tid>.<正文>`（前缀之后整段是正文，空正文清除），插件先 GET 拿任务类型再 patch 写 `content` 或 `desc`，成功后更新 `modified_at` 并重发快照；失败草稿保留；已完成行只读。插件单测 16 → 17（28 → 29 个），插件页回归 133 → 143 检查；「明确不做」更新为四种写操作。 |
| v2.17 | 2026-11-29 | 详情弹框打磨（R25 边界一项变更 + 实现优化）：弹框改为点击卡片外自动收起（用户拍板，替代「点外部不关闭」）；去掉铺满岛窗口的黑色遮罩层（透明置顶窗口的全窗口 alpha 每帧重绘，既卡又是用户看到的「大块阴影背景」），卡片入场 140ms 淡入缩放（reduced-motion 停用）；弹框按任务 id 重挂载；插件缓存已读详情（`DetailCache`，`modifiedTime` 为新鲜度凭据，保存就地改写、轮询清理），重复打开同一任务不再等网络。插件单测 17 → 18（29 → 30 个）。 |
| v2.18 | 2026-11-29 | 详情编辑框（R26）交互补充：Enter 保存并收起弹框（无改动时 Enter 仅收起），Shift+Enter 换行，输入法组合中的 Enter 不触发保存。插件页回归 143 → 147 检查。 |
| v2.19 | 2026-11-29 | 新增 R27 待办视图关键词搜索：搜索框在工具栏下方，标题匹配之外插件已缓存详情正文也参与（`search.<query>` 动作纯内存返回 id 列表，行上声明 `search.` 前缀），回答未到按标题兜底，与清单 / 日期筛选叠加，无匹配可清除。修复 R26 清空正文：显式 `null` 被滴答端点读作「无改动」、旧正文在下次轮询后回显（实测），改为写回空字符串。插件单测 30 → 32 个；插件页回归 147 → 154 检查。 |
| v2.20 | 2026-11-29 | R27 交互调整（用户拍板）：搜索不常驻，工具栏（视图开关与清单筛选之间）改为搜索图标按钮，点击展开输入行、再点收起并清空关键词。插件页回归 154 → 157 检查。 |
| v2.21 | 2026-11-29 | 修复清空正文后详情「打不开」（实测）：标题字段为空、标题实际写在正文里的任务，清空正文后详情 payload 的 title 变成空串，前端 parse 以「无可用标题」拒绝、弹框显示「无法获取任务详情」，且下次轮询后整行消失。前端 parse 改为只要像详情回答就接受（空标题合法，弹框标题头本来就显示行标题）；插件 `pretty_task_title` 对空串标题也走正文回退（顺带修了「标题空、正文有内容」的任务不出现在列表里的存量问题）。回归页补「保存 / 清空保存后重开详情框」检查，保存 mock 同步更新缓存；插件页回归 157 → 160 检查。 |
| v2.22 | 2026-11-29 | 新增 R28 默认视图：工具栏书签把当前组合（视图 / 日期 / 清单 / 优先级）存为该插件页的默认（localStorage `fly-island-plugin-view-default`，按插件 id 一份），每次挂载应用一次，再点清除恢复出厂。清单筛选升级多选（菜单保持打开加选、全部清单复位）；新增优先级筛选 chips（无 / 低 / 中 / 高，任一命中，与清单 / 日期「与」叠加）。前端单测新增 pluginViewDefault 3 个；插件页回归 160 → 163，新增 plugin-view 回归页 14 检查，优先级回归 10 → 15。 |
| v2.23 | 2026-11-29 | 新增 R29 行内设置到期时刻与 R30 行内设置重复规则：未完成行的动作区加时间与重复按钮。时间编辑（日期 + 时刻 / 全天开关，一个动作 `time.<pid>.<tid>.<日期>.<HH:mm|allday>` 写入）；重复编辑（每天 / 每 N 天 / 每周几 / 每月几号 + 重复起点按到期日 / 完成时间，可清除，ERULE 等自定义规则只读展示），动作 `repeat.<pid>.<tid>.<0|1>:<RRULE>` / `.clear`；行新增原始字段 `repeatRule` / `repeatFrom` 与 `repeat.` / `time.` 前缀（全行 6 个，上限 8 内），协议 Session 加两个可选字段。实测记录（真实账号 2026-11-29）：repeatFlag 清除必须发空串——`null` 被端点忽略（200 但不变，部分写和整对象写都一样），`""` 存储后读作「无重复」，完成后不再生成下一次循环；repeatFrom='1' 完成后同 id 轮转到完成日期 + 周期。插件 `0.2.5`；插件单测 32 → 35 个，宿主协议补测，插件页回归 163 → 186 检查（新检查在 `pluginEditChecks.ts`）。 |
| v2.24 | 2026-11-29 | 优先级筛选与日期标签同排（用户拍板，实现层布局）：两排 chips 合并进同一容器 `.plugin-tasks__windows`，优先级紧跟日期标签右侧（列间距 12px），岛最窄宽度下优先级整组换行、不在组中间断开；类名避开旧设计遗留的 `__filters`。回归页断言同步：plugin-dates 与 pluginSearchChecks 的相邻结构检查改指向新容器，plugin-priority 新增「两排共用同一行容器」检查。 |
| v2.25 | 2026-11-29 | R29 / R30 交互合并：日期、时刻、重复三个编辑器合并为一个日程按钮与浮层（`PluginScheduleEditor`），旧 `PluginDueDateEditor` / `PluginTimeEditor` / `PluginRepeatEditor` 删除。 |
| v2.26 | 2026-11-30 | 新增 R31 搜索作用域切换：搜索行内「当前筛选 / 全部清单」两个选项（默认当前筛选，行为与 R27 一致），全部清单作用域跳过清单 / 日期 / 优先级筛选链、行内强制显示清单名；空结果时新增「在全部清单中搜索」放宽按钮；作用域为临时状态，不进书签，关闭搜索时随关键词重置。搜索状态抽成 `usePluginSearch` hook（面板组件守规模上限），搜索样式拆到 `PluginTasksPanelSearch.css`。插件端零改动。插件页回归 183 → 197 检查。 |
| v2.27 | 2026-11-30 | 文档同步：R31 登记进 5.1 / 5.2 与 7.2 验收步骤（第 35 步）、7.3 插件页回归检查数与覆盖按实跑校正为 199（优先级回归 16）；文档版本与代码基线更新为 v2.27 / manifest `0.2.5`。 |
| v2.28 | 2026-11-30 | 新增 R32 立即同步：插件页工具栏「立即同步」按钮发 `sync` 动作，插件直接跑一轮完整 `poll_ticktick` 并 publish（不重置轮询计时之外的任何状态），前端刷新快照；请求期间按钮禁用、图标旋转。manifest 加 `sync` 动作（`0.2.6`）。插件页回归补同步按钮检查。 |
| v2.29 | 2026-12-01 | 新增 R33 日历视图也能打开详情框：日历右栏的行文字变成详情入口（`TodoDayRow` 新增可选 `onTitleClick`，标题渲染成按钮），点它弹出与待办视图同一个详情框、动作仍是 `detail.<pid>.<tid>.fetch`；插件端零改动（每行本就有 `actionPrefixes`），没声明 `detail.` 前缀的插件在日历里仍是纯文本行。插件页回归 203 → 209 检查。 |
| v2.30 | 2026-12-01 | 日历板块打磨（R34）：月历圆点含已完成灰点、详情关闭后焦点回退到打开行、日历行标题前显示优先级短标记、补齐内置日历的农历/节日/休息日标记与日期格悬停提示。插件端零改动。 |
| v2.31 | 2026-12-01 | 新增 R35 快速添加可选优先级：快添输入行加优先级选择（初版四颗 chips 平铺，当日用户拍板改为旗帜按钮 + 四档菜单，不占行宽），动作格式扩展为 `create.<日期>[.p:1|3|5][.list:<id>].<标题>`（省略 `p:` 段行为不变），插件 `create_task` 的请求 body 一律带 `priority`（0 / 1 / 3 / 5）；创建响应缺 `priority` 时内存行按所选档位显示短标记，下一轮轮询以服务方为准；成功后档位复位。插件 `0.2.6` → `0.2.7`；插件单测 35 → 36（新增 `p:` 段解析与写侧请求体检查），插件页回归 212 → 220 检查。真实账号写测已做（2026-12-01：`priority: 3` 创建成功、provider 回显一致、测试任务已删除）。 |

---

## 附录 A：滴答 Open API 事实（实测，2026-11-16 首测，2026-11-18 补测完成 / 撤销路径）

| 项 | 结论 |
|---|---|
| 认证 | 个人 API 口令，`Authorization: Bearer <token>`；网页版「设置 → 账户与安全 → API 口令」获取；无需 OAuth |
| 端点 1 | `GET /open/v1/project` — 清单列表，`kind` 区分 TASK / NOTE |
| 端点 2 | `GET /open/v1/project/{id}/data` — `{ project, tasks, columns }` |
| 端点 3 | `POST /open/v1/project/{projectId}/task/{taskId}/complete` — 完成写操作 |
| 端点 4 | `POST /open/v1/task` — 新建任务；body `{title, dueDate: "<日期>T00:00:00±HHMM", isAllDay, priority, projectId?}`，不带 `projectId` 进收集箱；`priority` 取 0 / 1 / 3 / 5（无 / 低 / 中 / 高，社区 spec 与官方文档一致，附录 A 附录已实测读侧；写侧按同值发送）；`dueDate` 是时间点，偏移要写本机时区（写死 `+0000` 在负时区会落早一天） |
| 端点 5 | `POST /open/v1/task/{tid}` — 通用更新，**撤销完成**用它：body `{id, projectId, status: 0}`，缺 `projectId` 返回 404 `task not found`（实测 200，任务回到 `/data`）。同一端点做部分更新可改到期日：只发 `{id, projectId, isAllDay, dueDate, startDate}`，未发送的字段保持原值 |
| 端点 6 | `GET /open/v1/project/{pid}/task/{tid}` — 单条任务，**能读到已完成**（`status: 2` + 真实 `completedTime`），是唯一可靠来源 |
| 已完成批量端点 | **不存在**：`GET /project/{id}/task/completed` → 404 `task not found: completed`（路由把它当 taskId）、POST → 405；`/project/{id}/completed`、`/completedTask`、`/task/completedByDay`、`/completed/list` 全 404；`/open/v2/...` → 403；`/data` 加 `status=2` / `completed=true` / `includeCompleted=true` / `from&to` 参数被忽略，始终只回 `status 0` |
| 全局读端点 | 不存在：`GET /open/v1/task` 返回 405，只能 1 + N 次 fan-out；收集箱数据走 `GET /open/v1/project/inbox/data` |
| 规模与限流 | 5 个清单一轮 4 次请求、约 300 ms；限流宽松（约 100 次/分钟），3 分钟轮询余量约 20 倍 |
| 字段 | 实测并集 24 个；实现用 `id`、`title`、`dueDate`、`startDate`、`modifiedTime`、`createdTime`、`status`、`kind`、`repeatFlag`、`priority` |
| 取值 | `priority ∈ 0/1/3/5`（无 / 低 / 中 / 高）；`status 0 = 未完成`；日期 `yyyy-MM-dd'T'HH:mm:ssZ`（`+0000` 无冒号） |
| 重复字段 | `repeatFlag` 是 RRULE / ERULE 字符串（官方文档有记载）；`repeatFrom` 官方文档基本未记载但可用：`0` 按到期日、`1` 按完成时间（完成一次后同 id 轮转到完成日期 + 周期，`completedTime` 留在归档的旧实例上）、`2` 默认（实测 2026-11-29）。**清除重复必须发空字符串 `""`**——端点对 `null` 直接忽略（200 但不生效，部分写和整对象写都一样）；`""` 会被存储且读作「无重复」，完成后不再生成下一次循环。这与 content 字段相反（content 的 null = 不修改、空串 = 清空正文，见 R26/R27） |
| 已知坑 | dueDate 是 UTC 时间点；重复任务 dueDate 是锚点；**列表读不到已完成任务**（`/data` 只回 `status 0`，只能靠单条 GET 复核）；撤销完成后 `completedTime` 残留旧值，判断完成只看 `status`；`dida365` 的 token 打到国际版 `api.ticktick.com` 会 401 `invalid_token`（两站账号不通用） |

---

## 附录 B：代码地图（当前实现）

| 文件 | 行数 | 职责 |
|---|---|---|
| `plugins/dida365/src/main.rs` | 44 | 接线：SDK 生命周期、poll / action 回调、token 读取 |
| `plugins/dida365/src/model.rs` | 251 | 任务行与状态：`TaskEntry` / `DoneEntry` / `PluginState`、日期与时间字段解析（`parse_local_due_date` / `parse_epoch_millis`）、分桶（`task_bucket_for_due`）、`entry_from_task`、优先级（`parse_priority`） |
| `plugins/dida365/src/api.rs` | 196 | 滴答 Open API 调用：清单与清单任务、单条复核（`fetch_task`，404/410 为终态）、完成 / 撤销 / 新建 / 改到期日（`update_due_date`）/ 改详情正文（`update_task_body`）/ 设置时刻（`update_task_time`）/ 设置与清除重复（`update_repeat`）、本机时区 `dueDate`（`all_day_due`） |
| `plugins/dida365/src/sessions.rs` | 142 | 发布行：`build_sessions`（含 `bucket`、原始 `repeatRule` / `repeatFrom` 与每行的 `due.` / `detail.` / `save.` / `repeat.` / `time.` 前缀，未完成行 `status = running`）/ `done_row` / `append_done` / `snapshot_from_memory`、200 / 50 额度 |
| `plugins/dida365/src/poll.rs` | 180 | 轮询：每批 8 个线程并行拉取、消失任务复核（`Verified` / `verified_task`）、`republish` / `refresh` / `refresh_list` |
| `plugins/dida365/src/actions.rs` | 430 | 动作 id 解析（`parse_create_action` / `parse_id_action` / `parse_due_action` / `parse_detail_action` / `parse_save_action` / `parse_search_action` / `parse_time_action` / `parse_repeat_action`）与分发（`create` / `reopen` / `complete` / `due` / `detail` / `save` / `time` / `repeat`、「测试连接」）、详情载荷 `detail_payload` |
| `plugins/dida365/src/tests.rs` | 387 | 36 个单测（日期换算、重复归今天与 `bucket`、完成时间、复核结果判定、内存快照只含已发布行、`reopen` 动作、200 额度、创建解析、全天日期往返本机日期、优先级档位、改期动作与前缀、时间 / 重复动作解析、行发布原始重复字段） |
| `plugins/dida365/fly-island-plugin.json` | 34 | id / 名称 / 图标 / 权限 / 设置 / 动作（`0.2.7`，动作 `test` = 测试连接、`sync` = 立即同步） |
| `plugins/sdk/src/lib.rs` | 317 | `task()` 构造器（含 `listId` / `repeat` / `priority` / `bucket` / `actionPrefixes`）、`run()` 生命周期（含失败缓存与 `stale()`）、`interval` 读取、发布裁剪、action 错误透传 |
| `src-tauri/src/plugin_host/protocol.rs` | 204 | 会话字段与校验（`kind` / `due` / `listId` / `repeat` / `priority` / `bucket` / `actionPrefixes`）、`composer` 与 `stale` 字段 |
| `src-tauri/src/plugin_host/manifest.rs` | 137 | manifest 的 `icon` 等字段 |
| `src/features/plugins/PluginTasksPanel.tsx` | 314 | 插件页：分组（未完成 + 底部「已完成 N」）、视图切换、清单筛选与日期标签（「且」关系）、紧跟切换行的快速添加、工具栏的清单筛选与排序（选项按清单数裁剪）、任务行（含勾选/撤销失败提示、前端到期文案、优先级标记、改到期日按钮、开始按钮与怀表）、三空态 |
| `src/features/plugins/PluginDueDateEditor.tsx` | 86 | 行内改到期日：按行的 `actionPrefixes` 拼 `due.<pid>.<tid>.<日期>` / `.clear`、乐观显示与失败回退、固定定位的月历 |
| `src/features/plugins/PluginTimeEditor.tsx` / `.css` | 104 / 76 | 行内设置到期时刻（R29）：`time.<pid>.<tid>.<日期>.<HH:mm|allday>`，日期默认当前到期日、全天开关、未选时刻保存禁用 |
| `src/features/plugins/PluginRepeatEditor.tsx` / `.css` | 224 / 139 | 行内设置重复规则（R30）：预设预填与星期几多选、锚点两选、ERULE 只读展示、`repeat.<pid>.<tid>.<锚点>:<规则>` / `.clear` |
| `src/features/plugins/usePluginPopover.ts` | 65 | 行编辑器共用浮层 hook：fixed 定位、点外 / Escape / 失焦 / 岛收起关闭（排序菜单保留自己的同款实现） |
| `src/features/plugins/PluginTaskDetail.tsx` | 196 | 任务详情弹框：点行打开、发 `detail.fetch` 动作、载荷校验后渲染正文 / 子任务 / 空态 / 失败、Escape / 关闭 / 岛收起关闭（点外部不关闭）、未完成行的正文编辑（保存 / 取消 / 已保存 / 失败草稿保留）、`detailPrefix` 入口判定 |
| `src/features/plugins/PluginTaskDetail.css` | 176 | 详情弹框的覆盖层与卡片样式（复用排序菜单的浮层视觉变量）、正文 textarea 与保存 / 取消按钮 |
| `src/features/plugins/pluginDetailPayload.ts` | 34 | 详情载荷校验纯函数：`parseTaskDetail`（title 必须可用、items 去空标题、status 收敛为 0/1）、`isChecklistDetail` / `detailBody`（正文按 `kind` 分流） |
| `tests/regression/pluginDetailChecks.ts` | 103 | 详情弹框与正文编辑回归检查（从 plugin-tasks.tsx 拆出，保持页面在 400 行内） |
| `tests/regression/pluginEditChecks.ts` | 109 | 时间与重复编辑器回归检查（R29 / R30，从 plugin-tasks.tsx 拆出） |
| `src/features/plugins/PluginDueDateEditor.css` | 32 | 日期按钮（只留图标）与行内动作区、月历的 fixed 定位变量 |
| `src/features/plugins/pluginDateFilter.ts` | 52 | 日期窗口：`PluginDateFilter`、`shiftDay`、`matchesDateFilter`（逾期优先看 `bucket`，重复任务的过去锚点归今天，未来7天含今天） |
| `src/features/plugins/PluginDateChips.tsx` | 31 | 添加框上方的一排日期标签（单选、`aria-pressed`、无障碍组名） |
| `src/features/plugins/pluginFocus.ts` | 133 | 焦点与时长模型：归一化、`pluginTaskKey`、状态判定（active / gone / unknown）、`PluginFocusController` 类型 |
| `src/features/plugins/usePluginFocus.ts` | 113 | 焦点状态 hook：localStorage 持久化、开始 / 切换 / 停止、倒计时到时、任务消失清理、请求岛收起 |
| `src/features/plugins/PluginFocusContext.tsx` | 36 | 插件页与岛共用一份焦点的 Provider；没有 Provider 时给出空实现 |
| `src/features/plugins/PluginFocusButton.tsx` | 82 | 任务行的开始 / 停止按钮与常驻怀表（时长选择、开始一轮；正在做的行也有怀表） |
| `src/lib/islandCollapseRequest.ts` | 25 | feature → 窗口的收起请求桥（`request` / `take` / `on`），避免 feature 依赖 `windows/` |
| `src/features/plugins/PluginListFilter.tsx` | 139 | 工具栏清单筛选按钮与 fixed 菜单（当前清单 + 未完成数、各清单计数打勾、外部点击 / 岛折叠 / Escape 关闭） |
| `src/features/plugins/pluginSort.ts` | 65 | 四种排序模式（`due` / `updated` / `list` / `priority`）、`sortModesFor()` 与比较器（逾期优先看 `bucket`，再分有日期 / 无日期 / Agent 等级，模式内比较） |
| `src/features/plugins/pluginPriority.ts` | 29 | 服务方优先级 → `none / low / medium / high` 与排序权重；0 / 1 / 3 / 5，其他值当「无」 |
| `src/features/plugins/PluginSortMenu.tsx` | 138 | 工具栏排序按钮（图标 + 当前规则名）与 fixed 菜单（四项，标题 + 说明两行、打勾、外部点击 / 岛折叠 / Escape 关闭） |
| `src/features/plugins/PluginTasksPanel.css` | 434 | 插件页与任务行样式（含切换行下的输入区、日期标签、清单筛选按钮与菜单、已完成分组、stale 与空态提示、排序按钮与菜单、开始按钮与计时） |
| `src/features/plugins/PluginQuickAdd.tsx` | 117 | 快速添加输入框（原生 `todo-form` 结构 + 日期选择与优先级旗帜按钮、Enter 提交、IME 组合态不提交、超限与失败提示、成功后档位复位） |
| `src/features/plugins/PluginQuickAdd.css` | 57 | 快速添加的表单列、优先级旗帜按钮与菜单、行内错误样式 |
| `src/features/plugins/PluginQuickAddPriority.tsx` | 145 | 快添的优先级选择：旗帜按钮与四档单选菜单（fixed 浮层，形制同排序菜单） |
| `src/features/plugins/PluginCalendar.tsx` | 223 | 日历视图：月历、图例、右栏「N 条待办」与快速添加（跟随清单筛选）；行首方框即勾选（可完成 / 撤销），完成行划线但不计数；行文字是详情入口（声明了 `detail.` 前缀时） |
| `src/features/plugins/PluginIcon.tsx` | 13 | `ticktick` → 官方 SVG |
| `src/i18n/sections/plugins.ts` | 307 | 插件页中英文案（含图例、`addTaskFor` 占位、`titleTooLong`、到期详情、收集箱、三空态、`completedGroup` / `reopenTask`、`sortMode` / `sortModes`、`changeDueDate` / `noDueDate`） |
| `src/features/todos/TodoDatePicker.tsx` / `TodoDatePopover.tsx` / `datePickerCalendar.ts` | 90 / 97 / 37 | 与内置待办共用的日期选择：可选的按钮文案与无障碍名、允许过去日期、选日映射（新建 → 今天及更早归当前清单；改期 → 原样保留 / 空值清除） |
| `src/features/plugins/errors.ts` | 26 | 失败分流：市场 / 安装错误码（`pluginFailureCode`）与插件自己的动作错误（`pluginFailureDetail`，宿主错误不误当原文） |
| `src/windows/settings/PluginSettingsGroup.tsx` | 121 | 插件设置分组：独立栏目用页首简介 + 设置 / 动作两张卡片 + 折叠权限；共用页面仍是单卡片（设置、动作、版本 / 状态 / 权限与错误显示） |
| `src/windows/settings/PluginSettingsGroup.css` | 109 | 插件设置分组的简介、运行状态、折叠权限与权限短标签样式 |
| `src/features/plugins/native/catalog.ts` | 91 | 内置与打包插件的目录声明；`EXTERNAL_PLUGIN_PLACEMENTS` 声明还没上架的外部插件（滴答清单）的设置页位置 |
| `src/features/plugins/placement.ts` | 96 | 归类：目录声明 → 设置页 / 分组 / 独立栏目；未声明的插件按 `contributes` 回退 |
| `src/features/plugins/pluginLineIcons.ts` | 21 | 独立栏目的侧栏线条图标（滴答清单用 `ListTodo`） |
| `tests/unit/plugin-sort.test.mjs` | 87 | 三种排序模式、`bucket` 优先级与 `sortModesFor()` 的单元测试 |
| `tests/unit/plugin-date-filter.test.mjs` | 81 | 日期窗口与 `bucket` 覆盖日期的单元测试 |
| `tests/unit/plugin-focus.test.mjs` | 66 | 焦点存储归一化、时长范围、任务消失判定与 unknown 保留 |
| `tests/regression/plugin-tasks.tsx` | 386 | 插件页回归（220 检查：快速添加与优先级、清单筛选、完成/撤销、日历勾选与详情入口、排序、开始按钮、改到期日、详情弹框等；检查内容见 7.3） |
| `docs/plugins/api.md` | — | `composer` / `listId` / `create.*` 动作的对外契约（第 52、61、63 行） |
| `docs/design/island.md` | — | 插件页设计的权威描述（第 121 行） |

## 附录 C：提交记录（需求来源）

| 提交 | 说明 |
|---|---|
| `6b3f080f` | 插件首次落地（manifest + main.rs + Cargo） |
| `8f169df7` | 会话支持 `detail` |
| `62775c70` | 插件页与任务详情 |
| `d3990e94` | 任务行显示到期详情 |
| `b654817e` | 插件页回归页 |
| `cfd48aeb` | 品牌标识；任务行离开 Agent 页；协议加 `kind` |
| `375695f0` | 改用官方 SVG |
| `ddaf09b8` | 删除额度摘要，版本 0.1.2 |
| `64606f35` | 按清单筛选；入口提示插件名 |
| `c0285faa` | 待办 / 日历两视图；协议加 `due` |
| `66c55811` | 标识并入切换行，去掉插件名 |
| `524d846c` | 日历右栏显示待办数、逾期/今天/无日期图例（0.1.3） |
| `a12a0fa5` | 图例移到月历下方；日历右栏支持快速添加待办 |
| `69c33584` | 待办页底部支持快速添加待办（协议加 `composer`，SDK 加 `listId`） |
| `ce4f5bbb` | 快速添加跟随清单筛选并固定在待办页底部（0.1.4） |
| `7925288c` | 待办页按到期日排序（关闭 R05） |
| `6b57124d` | 到期与收集箱文案由前端按语言生成，任务上限提至 200（关闭 R11、R14） |
| （本批） | 刷新失败保留上次数据并提示；未配置与没有待办三空态区分（关闭 R10；协议 `stale`、宿主 `settingsConfigured`、SDK 缓存） |
| （本批 R19） | 勾选完成后进「已完成 N」分组并可撤销：插件记住上一轮 id、消失后单条复核 `status`/`completedTime`，`reopen.*` 动作走 `POST /task/{tid} {status: 0}` 并立即重发快照；前端拆未完成/已完成两段，日历完成行不计数（0.1.8） |
| （本批 R20） | 插件页待办视图支持排序：新增 `pluginSort.ts` 与 fixed 菜单，默认顺序不变，排序不持久化；R05 改写为默认比较序列 |
| （本批 R20 重设计） | 排序从四项（智能 / 到期日 / 更新时间 / 清单）改为三项（到期日 / 最近改动 / 按清单）：`smart` 与 `due` 合并、同日一律按最近改动；按钮上写当前规则名，菜单每项带一句说明；单清单范围不再提供「按清单」 |
| （本批 视觉） | 插件页去掉卡片底色与插件标志、添加框改用原生 `todo-form`（含日期选择）；R17 位置随后从 sticky 底部改为紧跟视图切换行（见下一行） |
| （本批 布局与筛选） | 快速添加移到「待办 / 日历」按钮下方、不再 sticky 遮挡行文字；清单筛选显示各清单未完成数（「全部」为总数，选中时数字不变）；随后清单筛选从整行胶囊改为工具栏一个按钮 + 菜单（见下一行） |
| （本批 筛选取舍） | 清单胶囊行去掉，改成工具栏「当前清单 + 未完成数」按钮 + fixed 菜单；选中清单后行详情不再重复清单名；日历视图沿用同一份筛选 |
| （本批 R21） | 未完成行可「开始」：唯一焦点、点另一条切换、再点停止；岛收起后折叠岛待办位显示该任务标题，怀表启动的一轮显示倒计时。焦点只存本地、不走插件动作；完成/删除/停用自动清除。插件焦点优先于内置待办计时与轮播，两者不混在一行 |

## 附录 D：历史决策记录（旧方案已删除）

仓库根目录曾有一份 `fly-island-滴答清单插件方案.md`（2026-11-17，166 行，未纳入版本管理），记录接入前的选型与 API 验证。2026-11-18 已删除，只保留本文；需要留存的结论压缩在这里：

- **为什么走插件路线**：改 fork 主体要跟上游提交长期分叉、每次合并都是大工程；插件只依赖带版本号的 API，应用本体零改动，还能发布给别人。代价是「要等平台合并」。
- **当时的平台状态**：2026-11-17 插件系统还只在作者的 PR #47 里（v3.0.0 的提交说明写明 "Left out: plugins and the plugin market"），这是当时唯一的进度风险。
- **旧方案里已被实现推翻的假设**：PowerShell 运行时、`apiVersion 2`、`secrets` 权限、`contributes.views` 自绘模板、旧的插件清单文件名。**实际落地是 Rust、`apiVersion 1`、`settings.secret`、宿主渲染、`fly-island-plugin.json`。**
- **仍有价值、已并入本文的部分**：三个坑（`dueDate` 是 UTC 时间点 / 重复任务锚点在过去 / 列表 GET 读不到已完成任务，只有单条 GET 能）见 R03、R04、R19 与第 4 节；API 实测结论见附录 A。
- **已过期、不再保留的部分**：P0–P4 开发计划、市场提 PR 的具体流程、本地探针脚本路径。发布相关只看 §6.1 的分发方式。

凡与实现冲突，以本文为准；旧方案不再作为依据。
