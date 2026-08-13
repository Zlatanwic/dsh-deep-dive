# 架构总览

DeepSeek Harness 是一棵在启动时由有序配置层拼装出来的 Cordis 插件树：vendored Cordis 底座之上，`packages/core` 提供产品 API 脊柱，能力接缝（capability seam）围绕它贡献可替换能力，api/host/client 与 bundles/profiles 构成对外表面与组合装配。本页给出分层全景、组合模型、核心包、事件三域与扩展点地图；逐机制细节见本组其余页面。

## 分层全景

从底到顶五层，每一层都通过插件贡献服务、类型化事件与可逆副作用（`ctx.effect()` / `ctx.on()`），卸载即回滚：

| 层 | 仓库位置 | 职责 | 代表包 |
| --- | --- | --- | --- |
| 插件底座 | `vendor/` | vendored Cordis 内核与配置/加载生态 | `@deepseek-ai/cordis`、`cosmokit`、`schemastery`、`cordis-plugin-loader` / `include` / `group`、`timer`、`hmr`、`logger-console` |
| 产品脊柱 | `packages/core/` | 事件源会话、系统提示词、工具注册表、Agent 抽象与主循环 | `session`、`system-prompt`、`tools`、`agent`、`agent-loop`、`scope` |
| 能力接缝 | `packages/{llm,shell,subprocess,terminal,fs,lsp,web,subagent,…}` | 每个可替换能力 = Service Definition + Provider + Consumer | `llm`、`shell`、`subprocess`、`fs`、`subagent`、`web` 等 |
| 对外表面 | `packages/{api,host,client,acp,sdk}` | 远程 BFF 与 Typert RPC、浏览器 surface、ACP/JSON-RPC 协议 | `api`、`host`、`client`、`acp`、`sdk` |
| 组合装配 | `packages/{bundle,boot,preset}` | profile/bundle/patch 组合、启动 boot、per-session preset | `dsh-base`、`dsh-web-app`、`dsh-headless`、`app-boot`、`agent-presets` |

脊柱内部是一条无环依赖链：`scope` 是唯一非 service 包（纯库、无 `ctx` 键），位于 `session` / `system-prompt` 之下以避免模块环；`session` 依赖 `scope`/`llm`/`brand`/`invariants`/`typert-protocol`；`system-prompt` 依赖 `scope`/`llm`/`schemastery`；`agent` 依赖 `session`/`system-prompt`/`scope`/`llm`/`typert-protocol`；`tools` 依赖 `agent`/`session`/`system-prompt`/`scope`/`code-runtime`/`user-approval`；`agent-loop` 依赖 `agent`/`session`/`system-prompt`/`tools`/`session-persistence`/`settings`。

Cordis 底座把「capability seam」三角色落到 service 上：Service Definition = 一个 default-export 的 `Service` 子类 + `static inject` + `static Config`（schemastery schema）+ 通过 `declare module '@deepseek-ai/cordis' { interface Context { … } }` 在 `ctx` 上声明键；Provider = 在某 fiber 里 `super(ctx, 'name')`（即 `ctx.reflect.provide`）；Consumer = `inject: ['name']` 或 `ctx.get('name')`。详见[能力接缝](/architecture/capability-seams)。

## Profiles、bundles 与 patch 组合

- **profile**：存于 Harness home 的命名组合，列出它堆叠的 bundles、持有树外插件安装、保存用户自己的 `cordis.patch.yml`。`web` 与 `headless` 随仓库附带。
- **bundle**：Cordis 配置行与所挂载代码的分发格式；它插入的任何行仍可被其上方的层 patch。
- **patch**：按行 id 整体替换某行配置，或插入新行。

三者通过 `package.json` 的 `dsh` 字段自我声明：

| `dsh` 字段 | 含义 |
| --- | --- |
| `dsh.profile.bundles` | profile 清单：它堆叠的 bundles 列表 |
| `dsh.bundle.patch` | bundle 指向它的 patch 文件 |

组合层按此顺序施加到空 entry 列表：**每个 bundle（按 profile 列出顺序）→ profile 的 `cordis.patch.yml` → home 级 `cordis.patch.yml` → 任意 `--patch` 覆盖层**（`docs/architecture.md:27`）。各层最终由 `composeEntries` 铺平成一次 `applyEntryPatches([], …)`（`packages/boot/app-boot/src/profile.ts:413`）。

随仓库附带的三个 bundle：

| bundle | 职责 | 关键事实 |
| --- | --- | --- |
| `dsh-base` | 每个 profile 的第一层：模型适配器、工具、持久化、沙箱与审批策略、settings、credentials、telemetry | 包体是 `cordis.patch.yml`，`src/index.ts` 只有 `export {}` |
| `dsh-web-app` | 浏览器应用表面 | `inject: ['webServer']`；`Config` 含 `printUrl` / `surfaceContext` / `trustedHosts` |
| `dsh-headless` | 一次性直驱 runner（无 Host/HTTP/浏览器） | `inject: ['agentDefaultModel','agents','sessions']`；`Config.task` 必填 |

profile 模板（`packages/boot/app-boot/src/profile.ts:114`）：`web: ['@deepseek-ai/dsh-base','@deepseek-ai/dsh-web-app']`、`headless: ['@deepseek-ai/dsh-base','@deepseek-ai/dsh-headless']`；未指明时为 `DEFAULT_PROFILE_BUNDLES = ['@deepseek-ai/dsh-base']`。

用 `dsh --profile web --dump-config` 打印本机实际会启动的树；`renderConfigDump` 用 `applyEntryPatches` 一次铺平各层、按 source 分组注释输出、`!!js` 原样打印不求值（`packages/boot/app-boot/src/index.ts:379`）。打印出的任意一行都可被自己的 patch 替换。

## 核心脊柱包

| 包（`packages/` 下） | 职责 | `ctx` 键 |
| --- | --- | --- |
| `core/session` | 只追加的 `SessionEvent` 日志 + 内存 store | `ctx.sessions` |
| `core/system-prompt` | prompt-section 与 tool-schema 组装 | `ctx.systemPrompt` |
| `core/tools` | 作用域工具注册表 + 受守护执行管线 | `ctx.tools` |
| `core/agent` | `Agent` 接口、live registry、`agent/*` 事件 | `ctx.agents` |
| `core/agent-loop` | 实现该接口的默认 driver | `ctx.agentLoop` |
| `core/scope` | per-agent scoped-registration 原语 | 无键（纯库） |
| `llm/llm` | 消息与流词表 + 适配器接缝 | `ctx.llm` |

`packages/core` 组还含两个辅助包：`agent-default-model`（`ctx.agentDefaultModel`，settings 支撑的无显式 model 默认选择）与 `agent-tool-presentation`（函数插件、无服务），细节见[核心骨架](/components/core)。

## 事件三域

选对事件域是多数变更的第一决策（`docs/architecture.md:53-61`）：

| 域 | 语义 | 何时使用 | 代表事件 |
| --- | --- | --- | --- |
| 会话事件 | 追加到日志并经 `session/event` 广播的持久事实 | 事实必须跨 reload 存活 | `turn/*`、`step/*`、`user/message`、`assistant/*`、`tool/*`、`todo/write`、`request/*` |
| Agent 事件 | 携带活 `Agent` 的在途协调信号 | 观察或拦截在途工作 | `agent/pre-step`、`agent/request`、`agent/request-error`、`agent/turn-stopping`、`agent/status`、`agent/inbox/*` |
| 能力事件 | 把策略与适配器挂到接缝上、不 import 循环 | 给某能力加策略 | `fs/*`、`tools/*`、`telemetry/*`（另如 `approval/request`） |

完整生产/消费矩阵见仓库内 `docs/event-producer-consumer.md`；事件派发模式（`emit`/`waterfall`/`serial`/`parallel`/`bail`）见[一轮的生命周期](/architecture/turn-flow)。

## 新行为放哪里

新行为挂在文档化扩展点上；改 `agent-loop` 本身才更新这张表（`docs/architecture.md:104-127`）。

| 目标 | 机制 |
| --- | --- |
| 加一个模型 provider | 在 `ctx.llm` 上注册它的 adapter |
| 加一个模型可见能力 | 在 `ctx.tools` 上注册；其 schema 汇入 prompt 组装 |
| 给一个 session 换能力集 | 组合一个 agent preset；其中的 service 行需要 `isolate` realm |
| 加 shell 执行 | 注册一个 `ctx.shell` backend；本地实现经 `ctx.subprocess` spawn |
| 加持久终端执行 | 注册一个 `ctx.terminals` backend 再加 `dsh-tool-terminal` |
| 加人类命令 | 注册到 `ctx.commands`；不经模型 turn 即派发 |
| 加后台工作 | 注册到 `ctx.jobs`；`job_*` 工具收集或停止它 |
| 加文件系统访问或策略 | 注册 `ctx.fs` provider 或监听 `fs/*` 事件 |
| 约束 spawn 的进程 | 用 `ctx.sandbox` backend；消费者 spawn 前包 argv |
| 拦截一次请求、工具或 turn | 用其 `agent/*` 或 `tools/*` 事件；`agent/turn-stopping` 停止一轮 |
| 加模型可见上下文 | 调 `agent.inject()`；它落在下一次获准请求里 |
| 加 UI 或编辑器集成 | 驱动 `ctx.agents` 并从 `session/event` 渲染 |
| 加 Web Client Chat 节点 | 注册 `ConversationNodeDefinition` + keyed renderer |
| 加持久会话状态 | 扩展 `SessionEventMap`；从日志渲染与回放 |
| 生成会话标题 | 注册唯一的 `ctx.sessionTitle` provider |
| 管理同会话目标 | 用 `ctx.goals`；经 `agent/*` 延续 |
| fork 一个活会话 | `ctx.sessions.fork(source, boundary?, childSessionId?)` |
| 把注册作用域限定到一个 agent | 用该 agent 的 `agent.ctx` |

## host / client 两个编译面

DSH 编译两个 TypeScript 编译面：host（Node，运行服务与主循环）与 client（浏览器，运行 surface 与动态插件 client half）。每个包使用一个 aggregate（`api/remotes` 除外）；静态门禁与测试经 tsconfig `paths` 解析到 `src`，消费构建 `lib/` 的产物门禁声明其依赖。client-half 插件的 node 半通常是空 `apply()`，其行只为了让浏览器半经 `exports["./client"]` 被发现。编译面与产物布局的完整约定见[工程化](/engineering)。

## 下一步

- [一轮的生命周期](/architecture/turn-flow)：turn/step 语义、事件时序与取消/恢复。
- [能力接缝与服务地图](/architecture/capability-seams)：三角色、provider 迁移与显式解析模式。
- [会话日志与持久化](/architecture/sessions)：事件源、surface 投影与 `SESSION_FORMAT_VERSION`。
- [插件体系](/plugin-system/)：Cordis 内核与「一切皆插件」。
- [ctx.* 服务目录](/appendix/service-catalog)：全部服务速查。
