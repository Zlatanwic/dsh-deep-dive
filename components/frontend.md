# 客户端与 Web 前端

浏览器客户端（`packages/client/*` 39 包 + `packages/attachment/*` 2 包）与 `apps/web` 壳共同构成 DSH 的 Web GUI：上行 JSON-RPC unary 走 HTTP POST，下行两条 downlink-only WebSocket；宿主注入 `window.__DSH_BOOT__` 入口图，浏览器端经 vendored Cordis Loader 把每个 UI 包当插件装配，组合只走 `ctx.slots.register` 槽系统。

## 总览：分层与包清单

| 层 | 包（`@deepseek-ai/dsh-client-*`） | 职责 |
| --- | --- | --- |
| 基础运行时 | `runtime` / `connection` / `modules` / `hmr` / `locale` / `schema-form` | React-free 数据对象层、wire、模块系统、热更、i18n、schema 模型 |
| 渲染机 | `web` / `web-react` | 壳装配 `AppWebEntry`、唯一 hook 构造点 |
| UI 原语 | `ui-primitives` / `ui-theme` / `ui-slots` / `ui-layout` / `ui-sidebar` | token、slot 核心、布局骨架 |
| 功能 UI | `ui-conversation` / `ui-tool` / `ui-trajectory` / `ui-user-questions` / `ui-message-feedback` / `ui-input-trigger` / `ui-commands` / `ui-attachment` / `ui-jobs` / `ui-workflow-run` / `ui-subagent` / `ui-goal` / `ui-plan` / `ui-deliverables` | 会话、工具、轨迹、输入、后台任务 |
| 设置侧 | `ui-settings` / `-general` / `-models` / `-plugins` / `-plugin-inventory` / `ui-permission-presets` / `ui-model-selection` / `ui-agent-preset` / `ui-directory-picker-browse` / `-native` / `ui-skill` / `ui-workspace` | 设置、权限、模型、预设、目录、技能、工作区 |
| 壳 | `apps/web`（包名 `@deepseek-ai/dsh-web-frontend`） | Vite 入口，装配全交给 `client-web` |

附件是独立能力接缝：`attachment`（`AttachmentStore` 抽象类）+ `attachment-local`（`LocalAttachmentStore`，内容寻址私有存储），`ui-attachment` 只是纯 React 原子，不含 cordis。分层单向：数据对象层（runtime）→ 渲染机（web-react）→ 展示组件（插件包，纯 props）。跨插件值导入是构建错误，平台单例走冻结 seed 表。

## 连接模型

wire 是 JSON-RPC over HTTP + 双 WebSocket 下行，非全双工 WS：

- **上行 unary**：`fetch POST ${origin}/api/<method>`，body 为 `ClientRequest{type:'client-request', rpcId, method, payload}`，响应经 `serverResponseSchema` 校验并核对 `rpcId`（`packages/client/connection/src/client/rpc.ts:21-46`）。
- **下行两条 WebSocket**：`/api/events.mux`（`MuxFrame`）与 `/api/events.host`（`HostFrame`），帧为 `ServerRequest`；下行单向，收到客户端消息即 `close(1008)`（`packages/client/connection/src/websocket-downlink.ts:109-111`）。
- **host 侧防线**：`api-request-trust` 是 DNS-rebinding 防线，`PRIVILEGED_METHODS`（settings/credentials/host 对话框）额外钉死 loopback（`packages/client/connection/src/index.ts:89-119`）。
- **重连机** `ConnectionController`：每代 `generation++`，握手 = 双流 `onOpen` + `host.describe`；失败指数退避（500ms → 2× → 10s 封顶）。

### 会话帧分发

`sink` 由 runtime 消费：`onMuxEnvelope`→`sessions.handleMuxEnvelope`；`onHostEnvelope`→sessions+workspaces，`host/remote-event` 帧直转 `ctx.remote.$dispatch`（`packages/client/runtime/src/client/index.ts:216`）。`Session.handleMuxEnvelope` 的 switch（`packages/client/runtime/src/client/sessions/session.ts:467-514`）：

| 帧 `type` | 处理 |
| --- | --- |
| `session/event` | `acceptLiveEvent`（append + 增量投影） |
| `session/queue` | `queueMirror.replace(frame.items)` |
| `session/subscribed` | 记 `subscribedLastSeq` 基线 + `queueMirror.reset()` |
| `approval/requested` | `mint(PendingWait('approval', …))` |
| `approval/resolved` | 按 `approvalId` `settle` |
| `question/requested` | `mint(PendingWait('question', …))` |
| `question/resolved` | 按 `q:<rpcId>` `settle` |
| 未知 | 忽略 |

### open / loadOlder / resync 语义

- `open()`（`session.ts:364-374`）：首次拉尾部历史页，幂等（open/in-flight 返回既有 promise）。
- `loadOlder()`（`session.ts:377-410`）：以 window 首条 `seq` 作 `beforeSeq` 向上翻页 prepend；连续性断言 `tail.event.seq + 1 === baseSeq`，违反则 fail-soft 丢弃该页。
- `resync()`（`session.ts:416-438`）：重连重建 = 清 window 重跑 `open`；先 `openGeneration++` 使 in-flight `open` 失效，`cold` 会话跳过。

## boot 协议三元组

`window.__DSH_BOOT__`（宿主注入入口图）→ `window.__ModuleLoader__.load`（bundle 注册工厂 sink）→ `window.__DSH_MODULES__`（内核构造后、cordis 前的移交槽，`packages/client/modules/src/client/manifest.ts:159-171`）。

- `parseBootManifest(wire)`（`manifest.ts:108-144`）把 wire 解析成两个视图：`modules`（`{id, url, rev}`）与 `plugins`（`inject`、`immediately`）；缺失/畸形在 wire 边界抛错。
- **UI 全是 cordis 插件**：每个 UI 条目是一个 plugin bundle，跑在同一张 client 侧 cordis 图上；vendored Loader 把 `ctx.modules` 当 internal import seam（`packages/client/web/src/boot.tsx:168`）。`ctx.modules` 是 lazy-CJS 模块表：bundle 只注册工厂，副作用（含 CSS）在 `materialize` 时跑。激活顺序由 fiber 的 service inject 等待决定，`dsh.client.inject` 边仅信息性。

## runtime 与 modules

**状态管理**（React-free）：`createSnapshotStore`/`defineStore`（`packages/client/runtime/src/client/contract/store.ts:86,207`）基于 zustand/vanilla + immer + `subscribeWithSelector` + rafFlush + 可选 localStorage；产物是裸 observable（`getSnapshot`/`subscribe`/`update`/`set`），无 React hook。`Notifier`（`sessions/notifier.ts:14`）：`markDirty` 微任务合并、`markFrameDirty` 每帧一次、`notifyNow` 同步。

**启动装配**（`packages/client/runtime/src/client/index.ts:188-233`）：`SlotRegistry` → `ConversationEventRegistry`/`ConversationViewRegistry` → `SessionRuntime` → `typert.contexts.registerClient('agent', …)` → `WorkspaceRuntime` → `connection.start`。

**node 半 `ctx.clientModules`**（`ClientModuleRegistry`，`packages/client/modules/src/index.ts:184`）：增量扫描 cordis `internal/plugin` 微任务 flush；`resolveMeta` 读 `package.json` 的 `dsh.client` + `exports["./client"]`，`rev` 取 bundle sha1 前 12 hex；`injectBootManifest` 把 `<` 转义为 `\u003c` 后作为 `window.__DSH_BOOT__` 注入 `<head>` 首位（`index.ts:168-175`）。

**hmr**：node 半 `setInterval`（默认 500ms）stat-poll bundle，变化即 `ctx.clientModules.rebuilt(id)` 重哈希，经 `/plugins/events` SSE 推 `rebuilt` 帧；browser 半 `EventSource` 收帧 → `reload(id)`：`invalidate`→`prefetch`→registry-first teardown→排干 `fiber.inertia`→`delete fiber`→移除 `<style data-plugin>`→`refresh()`。下游以 provider fiber uid 为 epoch 原生重级联，无回滚。

## schema-form

纯 model 层，无 React 组件（编辑器自绘控件）。把 wire 传来的 schemastery `schema.toJSON()` 信封重建为 live validator：`rehydrateSchema`/`validateDraft`/`nodeAtPath`/`getPath`/`setPath`/`deletePath`/`hasPath`（`packages/client/schema-form/src/model.ts:19,29,47,64,84,128,144`）。作为 shell 静态模块被 bundle 引用（`web/src/seed.ts:39`），**审批与设置共用**（permission 枚举 / settings 草稿校验）。

## locale / web vs web-react / UI 原语

**locale**：`LocaleRuntime` 持字典表 + 偏好，内置 `zh`/`en`，`FALLBACK_LOCALE='zh'`；查找链 entry 命名空间 → 该命名空间 zh → `common` → key 本身。`setLocale` 唯一写入口，持久化到 namespace `'locale'`；Language 行注册进 `settings.general.item`。

**web vs web-react**：`web` 是 shell 库，产品为 `AppWebEntry`（`packages/client/web/src/boot.tsx:68`）；`web-react` 是 shell-only React 绑定层，`bindSnapshotSelector`（`bind.ts:18`）是 uSES 的唯一 hook 构造点，另含 `createSlotRenderer`、`SessionProvider`。

**ui-primitives**：cordis-free、纯 `--dsw-*` token 的 React 原语，CSS Modules + clsx。内容块 `TerminalBlock`/`ReadBlock`/`DiffBlock`/`SearchBlock`/`WebBlock`、markdown `CodeBlock`/`JsonBlock`/`MarkdownText`/`MessageText`、`JsonTree`、`RiskConfirmation` 等。

**ui-theme**：token 所有权（对照 `docs/web-styling.md:7-11`）——`--dsw-static-*` 静态刻度 + `--dsw-alias-*` 语义别名 + 排版/动效/渐变/阴影/滚动条；暗色经 `body[data-ds-dark-theme]`。`ThemeRuntime` 持 `light|dark|system`（`system` 经 `prefers-color-scheme` 解析），持久化到 namespace `'ui-theme'`；DOM 写全在 ui-layout 的 `ThemePresenter`。

**ui-slots**：纯注册核心 `SlotCore`。`SlotEntryDef` 轴 = `kind`（`single|list|keyed|chain`）+ `scope`（`root|session-maybe|session`）。**一次 `register()` 同时贡献组件 + 声明 children（独占渲染授权）+ store seat + inject 业务面**；重复声明/未声明目标/kind 缺失/跨 scope store 都 load 时 fail loud；同 cell shadowing 按 priority 最低胜出。四份 props 合成 `ComposedProps` = runtime + renderSlots + store + inject + locale `t`。

**ui-layout / ui-sidebar**：`AppFrame` 注册进内置 `'root'` 槽，声明四个子槽 `sidebar`/`conversation`/`details`/`shell.overlay`；`SidebarRoot` 注册进 `sidebar`，声明 `sidebar.workspaces`/`sidebar.settings`/`sidebar.footer.action`。

## 渲染管线

**会话消息**：markdown 渲染器在 ui-primitives 的 `MarkdownText.tsx`，走 mdast 管线（`parseGfm`/`parseGfmWithMath` + KaTeX）；streaming 走 `StreamingRenderer` 只重 parse 尾部。raw HTML/相对链接/不安全协议禁用。`AssistantMarkdown` 按 block kind 分派：`text`→`MarkdownText`、`reasoning`→`ReasoningRow`、`image`→`ImageGallery`、`tool-call`→跳过、default→`JsonBlock`。diff/terminal 是工具结果的 render intent，不是 Markdown 的一部分。

**presentCall / presentResult 的 UI 对应**：展示方法是 `ToolDefinition` 的纯函数，类型在 `packages/core/tools/src/presentation.ts`。词表不对称——call 侧只有 `generic|terminal|diff`，result 侧扩展 `search|read|web`；`locations` 不是 card kind，而是 `FileLocation[]` 字段，供编辑器 follow-along。view 由 host 的 apiproxy 在 `tool/call`/`tool/result` 事件上计算，进快照后存入 `ToolCallBlock.callView`/`resultView`。card model → 组件映射：

| intent (card) | 渲染组件（ui-primitives） |
| --- | --- |
| `terminal` | `TerminalBlock` |
| `diff` | `DiffBlock` |
| `read` | `ReadBlock` |
| `search` | `SearchBlock` |
| `web` | `WebBlock` |
| `generic` | ToolRow IN/OUT 文本（`code` variant 走 `CodeBlock`） |

`ToolRow` 是唯一摘要行，chat row 与 `ToolDetails` 面板共用同一套 card model。pending 态 = `presentCall(args)`（`RunningToolCall`，无 `kind`），完成态 = `presentResult(args, result)`（`ToolResultNode`，`kind:'tool-result'`）。

**trajectory**：`TrajectoryTable`（ledger 表）+ `TrajectoryTimeline`（cell 投影到三 lane，模式 `sequence|duration|time|actual`）。布局把 event nodes 折叠成 turn → groups（`Message`/`Step N`/`Compaction <seq>`）→ cells。

**审批呈现**：客户端 `PendingApproval.answer` 只有 `'allowed-once' | 'rejected'`；host `ApprovalOutcome = 'allowed-once'|'rejected'|'cancelled'|'unavailable'`，`ApprovalPolicy = 'ask'|'never'`——**"always" 在语义上不存在**，`'allowed-once'` 是唯一 grant。composer takeover 是链 + selector 路由：approval（priority 1）> question（0）> subagent readonly（-10）。

**ask-user 问答卡**：`QuestionComposer` 一个 entry 两种形态——`planReviewOf` 把「单 question + `intent.kind==='plan-review'` + 单选框 ≤2」窄化成 `PlanReviewPanel`，其余走 `QuestionFlow`（分页、多选/单选、自定义输入、skip）。

## 功能 UI

| 包 | 注册点 | 要点 |
| --- | --- | --- |
| `ui-tool` | `conversation.chat.node` key `tool-call`；`conversation.details.tool` | 递归 root+subCalls；keyed toolview 按 wire 工具名派发（7 个内建），否则 fallback `GenericToolCard` |
| `ui-user-questions` | `conversation.composer` | `answer` 走 `wait.respond({ok:true})`，`cancel` 走 `respond({ok:false, error:{code:'cancelled'}})` |
| `ui-message-feedback` | `conversation.chat.assistant-actions` id `feedback` | 每 Session 一个 controller，Host 持 per-item CAS；`connection/reset` 时 resync |
| `ui-input-trigger` | `conversation.input.overlay` | 触发字符只有 `/` 与 `@`；guard tier `plain|claimed|frozen`；`/` 在 URL 里死掉 |
| `ui-commands` | `/` 的 `command` source + popup | 数据来自 `remote.commands.list`；epoch 守卫 + single-flight + 软/硬失效 |
| `ui-attachment` | （纯原子，无 slot） | `AttachmentRail`/`DropOverlay`/`ImageLightbox`/`ImageGallery`，被 ui-conversation 消费 |
| `ui-jobs` | `conversation.session.header.actions` id `job-list` | `useSessions(...jobsBySession)` **零 RPC** 纯 list mirror；`status` 闭集 `running|stopping|completed|killed|failed` |
| `ui-workflow-run` | `conversation.chat.node` key `workflow-run` | match `tool-workflow/run-start` + `agent-start|agent-end|run-end`；run→phase→member 三级 |
| `ui-subagent` | `@` 触发源 + header action + composer -10 | `@` 候选零 RPC 取自 `sessions.list` 的 running 子会话；pick 插入字面 `@label ` |
| `ui-goal` | `conversation.input.dock` id `goal` | 投影模式 `useProjection('goal')`，无 store/无事件监听；动词走 `remote.goals` |
| `ui-plan` | `conversation.input.plan` → `PlanChip` | `useProjection('plan')`；退出走 `/plan off` |
| `ui-deliverables` | `conversation.chat.turnTail` | 只认 diff card 或 generic `kind==='edit'` 的 `locations[].path`；`chatFileMentions` 解析行内 code token |

## 设置侧

**ui-settings 家族**：`SettingsScopeBinder`（Service key `'settingsScope'`）在调用方 fiber 上 `bind(spec)` 构造 `SettingsScopeController`。**namespace 发现全经 wire**：客户端不直接读 host `ctx.settings`，而是 `api.settings.describe({})` 按 `spec.namespace` 找 view（找不到则 `status='unavailable'`）；host 侧由各插件 `ctx.settings.register(ns, schema, {base})` 注册。**user layer 写入**走 `api.settings.mutate({ns, ops:[{op:'set'|'unset', path, value}], expectedRevision})`，冲突报 `SettingsConflictError`。

- `ui-settings-general`：`SettingsRoot` 占 `sidebar.settings`，声明 `settings.trigger/header/action/close/section/onboarding` 子槽。
- `ui-settings-models`：`ModelsSettingsStore` 并行 `llm.providers` + `settings.describe` + `credentials.describe`；写 key 走 `credentials.set`。
- `ui-settings-plugins`：三张 Host 卡片（`shell`/`agent-loop`/`web-search-deepseek`）各自 `settingsScope.bind({namespace})`，注册进 `settings.plugin.item`。
- `ui-settings-plugin-inventory`：数据源是 host `PluginInventoryGateway` `@Remote('list')` 读 `ctx.loader.entries()` 产出 `{entryId, moduleName, enabled, fiberPhase}`。

**ui-permission-presets**：`/permission` popupSelect 装饰（当前会话）+ General 行（新会话默认）。机器值 `FULL_ACCESS_PRESET='danger-full-access'`；另一预设 `workspace-write` 是 host 默认表项。`permission/preset` 是**持久但仅日志的用户意图事件**：先 append，再对变化旋钮走 `setSandboxMode`/`setApprovalPolicy`，产生真正控制执行的 `sandbox/mode` 与 `approval/policy` 事件。Full access 走 `RiskConfirmation`。

**ui-model-selection**：`/model` popup + 作曲器 `conversation.input.model` 座共享 per-session `ModelDirectory`，由 `ModelDirectoryResolver`（`ctx.modelDirectories`）拥有；host 报告的 current 是唯一事实源。**ui-agent-preset**：四个面共享 roster，复制是唯一创建路径。**ui-directory-picker 两实现**：都填充 ui-workspace 声明的两个 `directoryFlow` 洞；`browse` 渲染 Miller 双列 `DirectoryBrowser`，`native` 是 renderless flow（每 rising `open` 只跑一次 `ctx.workspaces.pickDirectory()`）。**ui-skill**：数据经 wire `connection.api.skills.list`，非直接引用 host `ctx.skills`；pick 落地纯文本 `/{name} `。**ui-workspace**：客户端是 `ctx.workspaces`（wire 服务），不是 host 的实体注册表 `ctx.workspaceRegistry`（`packages/workspace/workspace/src/index.ts`）。

## apps/web 壳

**`AppWebEntry` 两阶段 boot**（`packages/client/web/src/boot.tsx`）：

1. `parseBootManifest(window.__DSH_BOOT__)` → `new ClientModuleSystem(...)` → 注册静态模块 `APP_SHELL_ID`/`MODULES_ID` → 放到 `globalThis.__DSH_MODULES__` → 渲染 loading 门 → 并行 `prefetchImmediateTier()`。
2. `runPluginBoot`：`ctx.plugin(Loader)` → `loader.internal = modules`（先于任何 entry）→ 按 `[MODULES_ID, ...plugins, APP_SHELL_ID]` 并发 `loader.create({name})` → `loader.await()` + `assertEntriesActive()` sweep。

`app-shell.ts` 的 `APP_SHELL_ID='@deepseek-ai/dsh-client-app-shell'` 是伪包 id（无 npm 包），`inject=['slots','sessions','layout']`，apply 里 `ctx.slots.install(createSlotRenderer())` 后 `ctx.reflect.provide('appShell', …)`。

**`__DSH_BOOT__` 注入顺序**：node 半 `injectBootManifest` 把序列化的入口图作为 `<script>` 插入 `<head>` 首位，经 `ctx.webServer.tapIndex` 注册。

**dev 与生产路径**：生产 `apps/web` `build = vite build`（产出 `dist/`），`packages/bundle/web-app` 用 `require.resolve('@deepseek-ai/dsh-web-frontend/dist/index.html')` 挂载 `FrontendStatic`。dev `pnpm run dev:web` 跑 `scripts/dev-web.ts`：tsdown watch 重编各 `lib/client.js`，host webserver 自己 stat-poll 并广播 `rebuilt` 帧。Vite `dev`/`serve` 被 `rejectStandaloneServe` 挡住（裸 Vite 无法注入 `window.__DSH_BOOT__`），apps/web 不是独立应用。

**frontend-static 关系**：`packages/host/frontend-static` 占 webserver fallback seat，miss→index 200（SPA）；**每次 index 响应都跑 `ctx.webServer.applyIndexTaps(…)`**，boot-manifest（及 ui-theme 主题注入）随 index 落地。

## 样式体系

对照 `docs/web-styling.md` 的要点：

- **所有权**：`ui-theme` 拥有 `--dsw-static-*` 静态刻度、`--dsw-alias-*` 语义别名、排版/动效/渐变/阴影/滚动条与明暗偏好；`ui-layout` 把主题快照应用到 document。feature 包只消费语义别名。
- **组件规则**：CSS Modules + `clsx`，不用 Tailwind 或组件库；feature 组件只写 `--dsw-alias-*`，不写死颜色；明暗覆盖只在 theme owner；保留键盘焦点可见性与 reduced-motion。
- **表现归 CSS**：行内 React style 只传组件本地 custom-property，不得编码主题分支；源码文本/终端输出/diff 行在需要保列时不换行。

## UI 扩展点与延伸阅读

**槽（`ctx.slots.register`，唯一组合 API）**：`root` → `sidebar`/`conversation`/`details`/`shell.overlay` → 会话级 `conversation.chat.node`（keyed）、`conversation.chat.turnTail`（chain）、`conversation.chat.assistant-actions`、`conversation.composer`（chain）、`conversation.input.overlay`/`dock`/`plan`/`model`、`conversation.view`、`tool.call.toolview`（keyed）；设置侧 `settings.section`/`settings.general.item`/`settings.plugins.tab`/`settings.plugin.item`。

**服务/注册**：`ctx.slots.inject(name, () => ctx.slots.register(...))` 跨包延迟注册；`ctx.conversationEvents.register(ConversationNodeDefinition)`；`ctx.inputTriggers.registerSource`；`ctx.commandUi.register`/`.decorate`；`ctx.theme.register`/`overrideTokens`；`ctx.locale.register` + `LocaleNamespaceMap` declare-merge；`dsh.client` manifest（`platform:'web'`/`immediately`/`inject`）。

延伸阅读：[组件地图](/components/)、[API / SDK / Host](/components/api-sdk)、[一轮的生命周期](/architecture/turn-flow)、[交互与安全](/components/interaction)、[ctx.* 服务目录](/appendix/service-catalog)、[Cordis 内核源码解析](/plugin-system/cordis)。
