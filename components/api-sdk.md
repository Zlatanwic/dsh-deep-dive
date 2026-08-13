# API / SDK / Typert / Host

本页覆盖 DSH 的进程外集成面：Typert 类型图反射与 RPC 代码生成、stdio JSON-RPC SDK 协议与 TS 客户端、api 网关与 remotes 的 BFF 组装、host 服务组（webserver / apiproxy / 静态托管 / 插件清单 / 目录选择），以及 `apps/cli` 启动流程与 boot 胶水。

## Typert：类型图与四包分工

Typert 是「把 TypeScript 类型系统当作数据」的反射 + RPC 代码生成系统：让 Host 端 Cordis Service 方法在不跨进程传对象的前提下，被浏览器/别的进程强类型、强校验地调用。四包分工：`protocol` 声明契约；`generator` 只做构建期分析；`registry`/`loader` 运行时注册；`api/gateway` 运行时调用。

### Type graph（编译器无关）

Type graph 是 **compiler-independent 的 TypeScript 类型表达式图**：把 AST/checker 里的类型转成不依赖 `typescript` 编译器对象的纯数据图，供 emitter 渲染成文本 / Zod schema。

- 根模型 `TypeNodeModel`（`packages/typert/generator/src/model.ts:350-387`）是判别联合：`keyword`、`literal`、`reference`、`union/intersection`、`array`、`tuple`、`object`、`function`、`mapped`、`conditional` 等。
- `TypeGraph` 只含 `declarations` 与 `nodes` 两个数组（`src/model.ts:430-433`）。
- 关键隔离：`ts.Node`/`ts.Type`/`ts.Symbol` 只是「提取输入」，绝不进入 emitter 边界（`src/emitter.ts:1-5`）。

### generator（构建期）

`WorkspaceTypertGenerator`（`src/workspace.ts:20`）：`discover()` 找贡献包，`generate()` 依次 analyze + emit。`analyze` 对每个 face 建 `ts.Program`，产出 `PackageModel`：`collectServices`（从 `interface Context` 提取 service）、`collectEvents`（要求 `@mode` 标签）、`collectInvocations`（扫 `@Remote`/`@RemoteScope` 装饰器 + `gatewayBinding` 找 `TypertRemoteService` 基类或 `readonly typertRemote = bindTypertRemote(...)`）。`invocationModel` 严格校验：public、非 static、有 body、非 generic、末尾 `signal: AbortSignal` 识别为 cancellation。

`FaceModelEmitter.emit`（`src/emitter.ts:104-128`）产出：`SchemaEmitter` 把 type graph 渲染成 Zod v4；`renderJs` 生成 `lib/typert.<face>.js`（`TYPERT = { package, face, schemas, invocations, model }`）；`emitRemote` 生成 `typert.remote-client.js`；`renderRemoteDts` 对 `TypertRemoteMap` 等 declaration merge，方法签名 `(args) => Promise<RemoteResult<T>>`。构建期接线是 `tsdownPlugin`（`src/tsdown-plugin.ts:38-101`）；`validateExport`（`src/workspace.ts:68-126`）校验贡献包导出。

### protocol / registry / loader

**protocol 不是 JSON-RPC 扩展**：Typert 层没有自己的传输或消息信封，只描述「一次 Remote 方法调用」的语义，物理载体复用 Connection 的 `/api` 路由（`POST /api/<namespace>/<method>`，payload 只含命名 `args`）。运行时内容（`packages/typert/protocol/src/index.ts`）：`Remote`/`RemoteScope` 是 stage-3 方法装饰器，**只**往模块私有 `WeakMap` 写 marker；`bindTypertRemote(service, serviceKey, options?)` 返回 `{ service, serviceKey, namespace }`；`TypertRemoteService` 是 `extends Service` 基类。类型侧（`src/types.ts`）：merge-extensible 空接口 `TypertLookupMap`/`TypertContextMap`/`TypertRemoteMap` 等，`RemoteResult<T>` 把 carrier 失败折进 error 分支。

**registry**：`TypertRegistry`（`registry/src/service.ts:446`）是 `ctx.typert` 实现，内部四个 store——schema/package 反射、local invocations（`hasSeen` 阻止热卸载后退化到 SRC）、Remote 贡献、lookup 提供者、Context 提供者。

**loader**：`typert-loader` 对每个 Loader entry 做 `processOne`——`resolveArtifact` 读 `<pkg>/package.json` 的 `exports["./typert"]`（负向判定缓存为 `null` 且永不过期），`loadManifest` 动态 `import` 并逐字段校验 `TYPERT.package`/`face==='host'`/schema 是 zod v4 实例。

## SDK 协议（`@deepseek-ai/dsh-sdk-protocol`）

纯线协议库：newline-delimited JSON-RPC 2.0 over stdio。`serverInfo.name` 固定为 wire-stable 的 `deepseek-harness-sdk-runtime`（`protocol/src/types.ts:6`）。

### 请求方法清单

| 方法 | params | result | 用途 |
| --- | --- | --- | --- |
| `initialize` | `{ cwd, provider, model, maxTokens? }` | `{ serverInfo:{name,version} }` | 进程级握手：设定所有 SDK 会话的 cwd/provider/model/可选输出 token 上限 |
| `session/prompt` | `{ sessionId, contentBlocks }` | `{ messageId }` | 一次用户 turn；未知 sessionId 惰性创建 agent+session 对 |
| `shutdown` | `undefined` | `Record<string, never>` | 优雅关停 |

### 通知清单

| 通知 | payload | 语义 |
| --- | --- | --- |
| `session.event` | `{ sessionId, event: SessionEvent }` | 会话日志事件流式推送 |
| `session.status` | `{ sessionId, status:'idle'\|'running' }` | 整 agent 生命周期状态迁移 |
| `subagent.started` | `{ parentSessionId, childSessionId }` | 进程内子会话被创建 |
| `subagent.finished` | `{ provider, agentId, parentSessionId, childSessionId, status, stopReason, lastAssistantMessage? }` | 进程内 subagent run 结束（remote run 不报告）；`status: 'ok'\|'error'` |

### 传输、错误与流式

`JsonRpcLineTransport`（`transport.ts:62`）：帧判别 `id`+`method`=request、`id` 单独=response、`method` 单独=notification；畸形 JSON 行忽略，无 handler 的通知丢弃。`request(method, params, signal?)` id 为 `req_<uuid 去连字符>`，支持 `AbortSignal`。错误码 `-32601`（method not found）、`-32603`（handler 抛错）；peer 返回的 error 帧转 `JsonRpcResponseError`。`flush()` 写空字节 barrier，保证 shutdown 响应刷出后才退出。

协议层**没有请求级 streaming**（只有 unary request/response + server→client 通知）：增量数据通过 `session.event` 通知逐条推，`session.status = idle` 承担「run 结束」信号。

### server 与 client

`HarnessSdkJsonRpcServer`（`server/src/server.ts:53`）**构造即订阅**：4 个 Cordis 事件映射成 4 个通知（`session/event`→`session.event`、`agent/status`→`session.status`、`session/created` 带 `parentSession`→`subagent.started`、`subagent/end` 且 `info.local`→`subagent.finished`）。`initialize` 校验 `maxTokens` 正整数；若 provider 是 `deepseek-official` 且无 adapter，则挂 `LlmDeepSeek` fallback。插件壳 `disposeAndExit` 先 `transport.flush()` 再 `rootFiber.dispose()` 再 `exit(0)`（`server/index.ts:66-74`）。

`HarnessClient`（`client/src/client.ts:184`）在**任何 harness context 之外**运行，直接 `spawn` 运行时子进程（stderr 保留尾部 400 行）。`request` 的 timeout 用 `AbortController + setTimeout` 实现**放弃语义**。`close()` 先 best-effort `shutdown`（1s）再走 `stdin EOF（6s）→ SIGTERM（3s，仅 POSIX）→ SIGKILL（3s）` 梯子。高层 `DeepSeekHarness.run`（`client/src/api.ts:146-194`）：`subscribeSessionTree` → `prompt` → 遇 `session.status = idle` 结束 → 返回 `RunResult { sessionId, finalResponse, events, notifications }`。

## api/gateway 与 api/remotes

### Host 端 Gateway（`ctx.typertGateway`）

`TypertGatewayService`（`gateway/src/index.ts:90`）在 Connection 的 `/api` 上注册 interceptor（`authority:'trusted-host'`）。`claimsEndpoint` 只认领**两段**且非空端点，且满足：`ctx.typert.local.get(endpoint)` 存在、或 `hasSeen(endpoint)`、或 `collectSrcClaims()` 命中。`invoke`（`gateway/index.ts:145-184`）：`resolveDescriptor`（strict 优先，`hasSeen` 抛 `definition-unavailable`，否则 SRC 弱模式）→ `assertExactArguments`（args 必须 plain object）→ `resolveReceiverContext` → 逐参数 `resolveParameter` → `Reflect.apply` → 结果 decode。错误分类 `rpcFailure`：`RemoteInvocationCancelled` → `{code:'cancelled'}`；`TypertLookupFailure` → **原样返回 adapter payload**；其余 → `{code:'internal'}`（`gateway/index.ts:471-489`）。

**SRC fallback**（无生成产物的弱模式）：从 live function 的 `Function.prototype.toString` 解析参数名，名字匹配 lookup 的 `parameter` 就作为 lookup，否则 json；不读类型、不生成 Zod。

### Client 端 Gateway（`ctx.remote`）

`ClientRemoteService`（`gateway/src/client/index.ts:88`）提供 `$mount`/`$on`/`$dispatch`。namespace 是 **traced Cordis 子 Service** `remote.<namespace>`（用 `ctx.plugin` 动态创建）；方法经 `Object.defineProperty` 的 getter 安装（**不是 JS Proxy**）。`invoke` 走 `connection.rpc.call('/api', endpoint, { args }, signal)`；卸载 token 失效时返回 `withdrawn`。

### api/remotes：多 face 特例

`api/remotes` 是 repo 里**唯一**的 split-face 包（`docs/api-gateway.md:101`）：`tsconfig.host.json`（Host 工程，拥有 Agent/Session lookup 策略）与 `tsconfig.client.json`（Client 工程，依赖 Host 生成的 `/remote` 声明）分开。

- **Host face**：`createApiRemoteAgentResolver`（`agent-lookup.ts:121-211`）构建 `agentFor(sessionId)`（复用 live Agent；普通 cold session 每个 identity 只 resume 一次；subagent-owned identity 保留 `agent-busy` fence），并配置 `lookups.configure('agent'|'session')`、`contexts.configureHost('agent')`。事件 allowlist `API_REMOTE_FORWARDED_EVENTS`（`remote-events.ts:17-29`）含 11 个事件。
- **Client face**：`apply` 显式 `$mount` 五个贡献——`commandsRemote`、`goalsRemote`、`dynamicRemote`、`pluginInventoryRemote`、`messageFeedbackRemote`（`remotes/src/client/index.ts:105-122`）。

一句话区别：Host face 拥有「identity 策略」，Client face 拥有「选择哪些 Remote 能力 + 把类型带进业务代码」。

### 流式帧清单

`api/events.ts` 定义两族 SSE 帧：

- **`MuxFrame`**（`events.ts:69-108`）：`session/event`（带 `view?`）、`session/subscribed`、`approval/requested|resolved`、`question/requested|resolved`、`session/queue`、`session/jobs`、`session/projection`、`stream/error`。
- **`HostFrame`**（`events.ts:127-155`）：`host/session-added|removed|status`、`host/agent-error`、`host/workspace-changed|removed|order-changed`、`host/archived-sessions-changed`、`host/remote-event`（allowlist 转发，落到 `ctx.remote.$on`）、`stream/error`。

## host 服务组

### webserver

`WebServer`（`webserver/src/index.ts:59`）是 `ctx.webServer` service，基于 `node:http`。**不知道任何 harness 概念、不 serve 文件**——dist 由前端插件通过 fallback hook 拥有。路由表：`exact`/`prefixes`/`upgrades` 三个 Map + `fallback` 单席位 + `indexTaps` 数组。`register(route)` 支持 `exact` 与 `prefix`，重复 `(kind,path)` 抛错；`registerFallback` 单 owner。请求 dispatch：exact 优先，否则**最长前缀胜**；未匹配走 fallback（无 fallback → 404）；每请求 handler 抛错日志 + 400（绝不 kill 进程）。`Config`：`host: '127.0.0.1'|'0.0.0.0'`，`port` natural ≤65535（0 = OS 分配）。

### apiproxy

`packages/host/apiproxy` 是「每个 client shape 共享的 API 网关」，**传输无关**（`fetch` 载体 + SSE 每流订阅）：

- **契约层**：`ApiProxy`（`api/index.ts:22-42`）聚合 12 个域（`sessions/subagents/host/workspace/skills/agentPresets/events/goals/settings/credentials/llm/downloads/respond`），零 Node 依赖、browser 可 import。`rpc.ts` 定义**四象限消息模型**：`ClientRequest`/`ServerResponse`（客户端发起的 unary POST）与 `ServerRequest`/`ClientResponse`（服务端发起）；`rpcId` 双向：发起方 mint、响应方 echo。
- **RPC 方法**：`RpcMethodMap`（`rpc-map.ts:24-77`）含 56 个 unary 方法（`POST /api/<method>`），按域分布：session、subagent、host、workspace、skill、agentPreset、goal、settings、credentials、llm。
- **错误码**：`RpcErrorDetailsMap`（`rpc.ts:32-102`）共 42 个 code（`bad-request` 带 `issues: ZodIssue[]`、`session-not-found`、`agent-busy`、`settings-rejected`、`credential-rejected` 等）。HTTP 状态只表达 carrier（404/415/400/500）；业务错误恒 200 + `ServerResponse`。
- **载体**：Host 侧 `toFetchHandler` 路由 `GET /api/events.mux`/`GET /api/events.host`（SSE）、`GET /api/session.export`（ZIP）、`POST /api/respond`、`POST /api/<method>`。Client 侧 `AbstractApiClient`/`InProcessApiClient`，`callUnary` mint → POST → 校验 rpcId echo → `UNARY_VALUE_SCHEMAS[method].parse`；默认 timeout `30_000`。
- **服务**：`ApiProxyService`（`apiproxy/index.ts:69`）`static inject` 列 12 个服务；`createApiProxy`（`api-proxy.ts:1106`）含 `selections`/`presetSwitches`/`sessionCreations`/`pendingQuestions/pendingApprovals/muxQueues` 等闭包状态，`DEFAULT_MAX_MESSAGES=50`。

### frontend-static / plugin-inventory / directory-picker

**frontend-static**：`serveStatic` + `apply` 占用 webserver fallback 席位。traversal 拒绝（越界 403）；`/` 或 distIndex → `renderIndex`（`applyIndexTaps`，即 boot-manifest 注入）；miss（ENOENT/EISDIR）→ 200 index（SPA 路由）；非 GET/HEAD → 405。

**plugin-inventory**：`PluginInventoryGateway extends TypertRemoteService`，`@Remote('list')` 一个方法，每次调用直接读 `ctx.loader.entries()`（不缓存），投影 `{ entryId, moduleName, enabled: !entry.disabled, fiberPhase }`。

**directory-picker**（三实现）：seam `DirectoryPicker` 是 `ctx.directoryPicker` 能力 seam 的 Service Definition，`capability()` 返回判别联合（`native`/`browse`）。`auto` 纯函数选后端：`bindHost !== '127.0.0.1'` 或 SSH env → browse；darwin/win32 → native；linux 且 `zenity`/`kdialog` 存在且 DISPLAY → native，否则 browse；把 backend+surface 两个 Loader 条目 create 进 in-memory 根树。`browse` 用 Node stdlib 单层列举 + 建目录，`maxEntries` 默认 1000；`native` 按平台：darwin `osascript`、win32 `IFileOpenDialog`、linux `zenity`→`kdialog` 回退。

## apps/cli 启动流程

### bin.ts 与参数解析

`bin.ts`（`apps/cli/src/bin.ts`）：`readVersion()` → `parseDshArgs(process.argv.slice(2), version)` → 按 `invocation.mode` 动态 import 分派：`profile` → `runProfile`、`plugin` → `runPlugin`、`dump-config` → `runDumpConfig`。

`parseDshArgs`（`args.ts:112-191`）用 commander：launcher 只解析自己的 flag，**第一个不认识的 token 起就是 inner args**。子命令：默认命令（`--profile <name>`、repeatable `--patch <path>`、`--dump-config`、`--dump-default-config`）、`web` 别名（等于 `--profile web`）、`plugin`（requiredOption `--profile` + 转发 pnpm args）。`--patch` 用 `collect` 单值重复收集（**绝不 variadic**，否则吞 inner args）。`resolveBoot` 在 dump 与 boot 之间抉择：dump 是 boot-free，不能带 app 参数。

### profile-boot：profile 加载 + 启动

`runProfile`（`profile-boot.ts:207-300`）：`composeProfile(name, patchFiles)`（读 home 层 `$DSH_HOME/cordis.patch.yml` → `--patch` overlays → 各 bundle 层拼接 → `composeEntries([bundles, profile.patches, homePatches, overlays])` 建 row index）；`createProcessShutdown`（`SIGTERM→interrupt(0)`、`SIGINT→interrupt(130)`）；`boot(NAME, rootConfig, patches, prepare)`（`prepare` 在**任何 config-tree entry 挂载前**提供 `DSH_LAUNCH_ENVIRONMENT_KEY` 与 `provideCmdline`）；post-boot 若树仍 ACTIVE，保证 HMR 存在、`watchUserPatches`、`composeLive`。

`loadProfile`（`app-boot/profile.ts:371-403`）解析 `dsh.profile.bundles` → 读每个 bundle 的 `dsh.bundle.patch`；profile 自有 `cordis.patch.yml` 作为 user layer。`PROFILE_TEMPLATES`：`web: [dsh-base, dsh-web-app]`、`headless: [dsh-base, dsh-headless]`（`profile.ts:114-117`）。

`runPlugin`（`plugin.ts:120-158`）：init profile → `spawnSync('pnpm', args)` → `reconcilePlugins` 把声明 `dsh.bundle` 的包并入 `dsh.profile.bundles`。`runDumpConfig`（`dump-config.ts:30-52`）用 `renderConfigDump` 单次拍平各层，输出带 `# ==` 来源注释的 YAML。

## boot 两包

### `@deepseek-ai/dsh-app-boot`

`app-boot/src/index.ts` 是 app bin（`dsh`、`dsh-acp-demo`）共享的启动胶水：

- `resolveConfigPath`：`$DSH_SNAPSHOT === 'replay'` 时把 `cordis.yml` 换成 `cordis.snapshot.yml`（`index.ts:61-69`）。
- `loadEnv`/`loadLayeredEnv`：gitignored `.env` 分层加载（inherited > project `.env` > `$DSH_HOME/.env`）；`BOOTSTRAP_NAMES` + `BOOTSTRAP_PREFIXES`（`DSH_`/`XDG_`/`DYLD_`/`BASH_FUNC_`）命名的变量只许来自启动环境，`.env` 里出现即 fail loud（`index.ts:93-117`）。
- `boot()`（`index.ts:757-802`）：`new Context()` → `ctx.baseUrl` → `ctx.provide('dshHomePath')` → `ctx.plugin(Loader)` → `prepare?.(ctx)` → `mountRootInclude` → `loader.await()` → `assertEntriesActivated`；失败分两阶段标签（`host preparation failed` / `plugin tree failed to load`），dispose 部分 context 后抛带 deepest cause 的错误。
- `mountRootInclude`（`index.ts:486-529`）：把 `cordis:include` 作为 pinned-id `'include'` 根条目挂载，可接 `bareModuleBaseUrl`。
- `assertEntriesLoaded`/`assertEntriesActivated`：settle 后审计无 fiber 的 entry（仅 disabled 合法）、未激活 entry（列出缺失的 inject 服务）。

### `@deepseek-ai/dsh-cmdline`

`cmdline/src/index.ts`：launcher 只解析自己的 flag，**其余原样交给 app**。`CmdlineArgs`（不可变快照 getter）与 `AppExit` 经 `provideCmdline` 以 `ctx.provide('cmdlineArgs'|'appExit')` 提供。`parseCmdline(ctx, program)` 跑 app 的 commander program：读 `cmdlineArgs`/`appExit`，`hasAction` 守卫，`configureExitAndOutput` 递归子命令设置 `exitOverride` + stdout/stderr 写向进程流，`CommanderError` 用 `isCommanderError` 结构检测（不用 `instanceof`）后 `exit(exitCode)`。

## 延伸阅读

- 浏览器端 boot 装配、`window.__DSH_BOOT__` 注入与 HMR 路径见[客户端与 Web 前端](/components/frontend)。
- 全部 `ctx.*` 服务（`ctx.typert`/`ctx.typertGateway`/`ctx.remote`/`ctx.webServer`/`ctx.apiProxy`/`ctx.directoryPicker`）见[ctx.* 服务目录](/appendix/service-catalog)。
- 能力接缝三角色与 Remote/Connection 分层见[能力接缝](/architecture/capability-seams)。
