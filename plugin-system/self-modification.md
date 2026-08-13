# 运行时自修改

agent 能检视、定义、运行、停止、移除自己的插件——Claude Code / Codex 不具备这一能力。动态插件是纯 JS 函数体，经 Host/Client 双半与 `node:vm` 沙箱在运行时挂成 `cordis-dynamic` group 下的 fiber。

## 定位与机制

因为「一切皆插件」且无特权核心，agent 可以在运行时修改自己的运行时（`docs/architecture.md:11-13`）。但这不是「改源码文件」，而是**不可变 Package 版本 + 运行时挂 fiber**：`cordis_define` 只记录纯 JS 函数体（不执行、不审批），`cordis_run` 才激活；每次修正 append 新 Package，`mode:'update'` 切换版本。模型可见工具在 `packages/extensions/tool-cordis`，Host 半在 `packages/extensions/cordis-host-runner`，浏览器半在 `packages/extensions/cordis-client-runner`。

## tool-cordis：模型可见工具全集

`name='tool-cordis'`，`inject=['tools','systemPrompt','dynamicCordisRunner','cordisInspect']`，并注册 `systemPrompt.section({name:'tool:cordis', order:115, ...})`（`packages/extensions/tool-cordis/src/index.ts:26-36`）。七个工具：

| 工具 | 参数 schema | 语义 |
| --- | --- | --- |
| `cordis_inspect_list` | `{}` | 列出 Host 已知 Inspect Provider（platform/purpose/只读 methods/输入输出 schema）`index.ts:42-58` |
| `cordis_inspect_query` | `{platform(enum host/client), provider, method, input?}` | 只读查询（`Service.listService`/`Event.listEvents`/`Slots.listSubTree` 等）；host 本地执行，client 查询等页面应答或取消 `index.ts:61-94` |
| `cordis_inspect_self` | `{pluginId?, packageId?}` | 分层自检：无 id → plugins 列表；有 pluginId → 摘要 + packages；加 packageId → 源码 + 运行时诊断（`packageId` 不能单独给）`index.ts:97-146` |
| `cordis_define` | `{plugin(oneOf new/existing), name, purpose, code{host?,client?}}` | 定义不可变 Package：`kind:'new'` 给 3–6 位小写字母前缀；`kind:'existing'` append 到既有 pluginId。只校验+记录，不审批不执行 `index.ts:149-238` |
| `cordis_run` | `{pluginId, packageId, mode(enum run/update)}` | 激活某个 Package；返回 `awaiting-approval`/`starting`/`running` 及 host/client 状态 `index.ts:241-327` |
| `cordis_stop` | `{pluginId}` | 停止当前 run + 取消待审批；保留定义、版本、授权与 `currentPackageId`/`nextPackageId` `index.ts:330-349` |
| `cordis_undefine` | `{pluginId}` | 永久移除插件及所有 Package/授权/版本指针，返回 `{pluginId, wasRunning}` `index.ts:352-379` |

**`@pluginId` 上下文注入**（`index.ts:381-398`）：`agent/pre-step` 里用正则 `/(?:^|\s)@([a-z]{3,6}-\d+)(?=\s|$)/g`（`:499`）从用户消息提取 `@pluginId`，`reference(agent, id)` 生成 `<cordis_dynamic_plugin_context>` 指令消息追加进 enter messages。注入的是身份/默认 base Package/版本指针/运行状态，**不含源码**——模型须再调 `cordis_inspect_self` 读源码（`packages/extensions/tool-cordis/src/prompt.ts:48-54`）。

**审批需求**：无 Client 半的 Package 直接 `activate`；有 Client 半且未授权时 `cordis_run` 返回 `awaiting-approval`，经 `cordis/request-run` 往返等待用户在 UI 允许/拒绝（见下）。

## cordis-host-runner（Host 半）

`DynamicCordisRunnerService extends TypertRemoteService`，`inject=['tools']`，声明 `Context.dynamicCordisRunner`；Config `vmTimeoutMs` 默认 5000（`packages/extensions/cordis-host-runner/src/index.ts:124-129,80-85`）。

- **不可变 Package 定义 + 内存注册表**：`define` 校验非空 `name`/`purpose`、至少一个 `code.host/client`、`precheckCode`；`kind:'new'` 校验 `idPrefix` 匹配 `/^[a-z]{3,6}$/` 并 `mintPluginId(prefix)`，`kind:'existing'` 校验 sessionId 归属；`mintPackageId`；存不可变 `DynamicCordisDefinition`。**define 只校验+记录，不审批不执行**（`index.ts:151-202`）。注册表 mint 各 id：`mintPluginId` `${prefix}-${n}`、`mintPackageId` `pkg-N`、`mintPluginRunId` `run-N`、`mintApprovalRequestId` `approval-N`（`registry.ts:154-183`）。
- **request-run 往返与审批流**：`run` 先 `resolvePlan`（`run`/`update` 语义校验）；无 Client 半直接 `activate`；有 Client 半则 `mintApprovalRequestId`、判定 `requiresApproval = !clientVersionUpdatesApproved && !approvedClientPackages.has(packageId)`、`armRequest`、`emit('cordis/request-run', ...)`，返回 `awaiting-approval`/`starting`（`index.ts:248-312`）。`runHostHalf`（`@Remote`）校验 pending request 与 latestRun 一致；审批通过时 `approvedClientPackages.add(packageId)`，`approveFutureVersions` 时 `clientVersionUpdatesApproved=true`，再 `activate`（`index.ts:324-374,348-351`）。
- **审批失败关闭**：拒绝走 `settleActivation` 的 `reason:'rejected'` 分支——`attempt.status='rejected'`、错误诊断 phase `'approval'`（「the run request was declined」），插件不运行；`currentPackageId` 只在 `commitActivation`（完全成功）后才改（`index.ts:917-989`）。单勾授权当前 Package，双勾授权同 Plugin 未来版本；授权在技术失败后仍有效（`packages/extensions/tool-cordis/src/prompt.ts:45-46`）。
- **`node:vm` 沙箱（host 半边）**：`createSandbox` 用 `node:vm createContext` 注入 `nodeApiTraps`（`require`/定时器/`fetch` redirect）、`taggedConsole`（`[cordis:<id>]` 前缀）、`harness = {defineTool, registerTool, ...}`、base64/编码原语、`patchDualRealmInstanceof`（`sandbox.ts:129-145`）。`precheckCode` 与 `evaluateHostCode` 用同一 wrapper `(async()=>{ code })()`：前者 `new Script` 仅编译，后者 `runInContext` 带 `timeout: vmTimeoutMs`——**只限同步段，异步体逃逸**（`sandbox.ts:206-238`）。
- **guard 白名单 facade**：`sandboxContext` 是白名单 `ctx`：`tools`（register/schemas/get，`get` 只返回 schema 视图不返回可调用 ToolDefinition）、`get`、`CTX_VERBS`（`effect/on/once/provide/timeout/...`）惰性转发、声明服务属性访问；`set` 只读；`denyRead` 区分「未声明服务」与「框架内部 withheld」（`guard.ts:636,718-781`）。`guardedService` 拒绝「服务返回 Context」（否则是逃逸句柄）；`guardedPlugin` 把 `apply` 包装成收 facade ctx（`guard.ts:685-697,802-819`）。
- **挂载**：`requireGroup()` = `rootCtx.plugin({name:'cordis-dynamic', apply(){}})`（`index.ts:1237-1240`）；`startHostHalf` 先 `await group.await()` 再 `group.ctx.plugin(guardedPlugin(...))`，失败 `fiber.dispose()` 再 throw（`lifecycle.ts:22-45`）。
- **inspect provider 注册**：`Context.cordisInspect`（`inspect-registry.ts:38-39`）。事件（均 `@mode emit`）：`cordis/request-run`、`cordis/request-run-resolved`、`cordis/dynamic-package`、`cordis/dynamic-retract`、`cordis/inspect-query`、`cordis/inspect-query-resolved`（`types.ts:360-398`）。steering（`steerRunOutcome` 等）用 `agent.steer(createUserMessage(...))` 把审批/失败结果注入模型下一步（`index.ts:1019-1093`）。

## cordis-client-runner（浏览器半）

node 半是空实现 `apply(): void {}`——插件行出现在 host `cordis.yml` 只为让浏览器半经 `exports["./client"]` + `dsh.client` 声明被发现（`packages/extensions/cordis-client-runner/src/index.ts:9`）。client 半 `name='cordis-client-runner'`，`inject=['loader','modules','slots','remote','remote.dynamicCordisRunner']`（`client/index.ts:173-181`）。

浏览器半的生命周期是 **closure → guard → module table → loader entry**（`client/runtime.ts:1-15`）：evaluate 闭包 → 把 `apply` 包进 guard facade → 在 module table 里放 ready-made factory → 建 loader entry——**动态 Package 走与静态插件完全相同的机制**（inject 激活门、fiber-effect 清理、状态投影）。unload = loader entry 移除（fiber dispose 级联 slot entry 与 facade effect）+ factory 失效 + style 移除。

- **evaluator**：源码作为 async function body 运行，参数即符号面；shadowing 参数（`setTimeout`/`fetch`/`require`）把浏览器全局变成教学 redirect（`client/evaluator.ts:1-8,54-63`）。
- **guard**：`dynamicCordisContext` 是 host `sandboxContext` 的浏览器孪生（`CTX_VERBS` 一致），额外 `guardedSlots`（`slots.register` 自动分配 shadowing priority、`tool.view.cordis` 只接受 `key:'self'`）与 `guardedTheme`（`overrideTokens` 的 source 强制为 `${pluginId}.${packageId}`）（`client/guard.ts:188-233,96-137,148-178`）；`denyContext` 同样拒绝 Context 返回（`:56-64`）。
- **`CordisRunnerFace`**：`activeRuns`/`lastRunError`/`renderFailures` observable、`approve`/`decline`/`startUserRun`/`reconcileApprovals`、`subscribe`/`getSnapshot`/`isLoaded`（`client/index.ts:65-123`）。

Host 与 Client 经 Package 私有 JSON 方法通信：`harness.handle(method, fn)`（Host）/ `host.call(method, args)`（Client），方向 Client→Host，仅无损 JSON 可跨界（`prompt.ts:98`）。

## ui-cordis

`packages/extensions/ui-cordis`（`src/index.ts` 与 `src/client/*`：`card-model`/`dynamic-port`/`events`/`inventory`/`run-card-index`/`slots`/`status` 等）是浏览器表面：把 `cordis/*` 事件与 `dynamicCordisRunner` 的 inventory 渲染成面板/卡片/状态；`invariant.ts` 为运行时不变式。其 client 插件经同一 `exports["./client"]` 机制被发现（见[组合、配置与作用域](/plugin-system/composition)）。

## HMR：插件模块热替换与配置热刷新

`hmr` 服务（`vendor/hmr/src/index.ts`）负责两件事：插件模块热替换与配置热刷新。事件 `hmr/change(url)`、`hmr/reload(reloads)`、`hmr/config-update-failed(filename, error)`（**parallel**）（`vendor/hmr/src/index.ts:20-31`）。`registerConfig(filename, refresh)` 监视配置，`add/change/unlink` 时串行化 refresh 并合并 coalesce（`:134-187`）；`refreshConfig` 失败 `logger.warn` + `ctx.parallel('hmr/config-update-failed', filename, error)`（`:297-324`）。

用户 patch 层的热刷新走 `watchUserPatches` → `hmr.registerConfig`，profile 与 home 两层都监视并事务性重放（`packages/boot/app-boot/src/index.ts:232-265`、`apps/cli/src/profile-boot.ts:285-294`）。web bundle 把 `hmr` 行 `disabled`（其 reload 生命周期未测试），此时 launcher 挂一个 watch-only 实例（`root:[]`）保持 `cordis.patch.yml` 编辑在长驻表面上生效（`apps/cli/src/profile-boot.ts:272-284`）。

## demo、与 safety 的关系、局限

- **demo:cordis**：`node scripts/demo-cordis.mjs [web|acp]`，默认 web（`dsh web --patch examples/web-cordis/cordis.yml`，端口 3081）；acp 走 `acp-demo --config examples/acp-agent/cordis-tools.cordis.yml`（`scripts/demo-cordis.mjs:6-20`）。需要 `DEEPSEEK_API_KEY`。
- **与 safety 的关系（审批失败关闭）**：有 Client 半的 Package 必须经用户审批；拒绝即 `rejected`，插件不运行、`currentPackageId` 不变，模型被提示「不要在被拒绝后再次请求审批」（`packages/extensions/tool-cordis/src/prompt.ts:20`）。但沙箱明确**不是 containment**：`sandbox.ts:1-12` 与 `client/guard.ts:12-13` 都写明 host-realm helper 是逃逸路径——guard 是 API discipline 而非安全边界；`denyContext` 拒绝「服务返回 Context」只是兜底。受限执行环境防止的是**误用**，不防恶意代码（`prompt.ts:8`）。
- **局限**：定义仅存于当前进程（不写源码/配置/磁盘），进程重启即失（`prompt.ts:7`）；host/client 代码不经过 TypeScript/JSX/import 转换，须纯 JS；`node:vm` 的 `timeout` 只覆盖同步段，异步体逃逸（`sandbox.ts:216-225`）。

## 延伸阅读

- 组合、配置与作用域：[/plugin-system/composition](/plugin-system/composition)
- 审批、权限与交互安全：[/components/interaction](/components/interaction)
- Cordis 内核源码解析：[/plugin-system/cordis](/plugin-system/cordis)
- `ctx.*` 服务目录（`dynamicCordisRunner` / `cordisInspect`）：[/appendix/service-catalog](/appendix/service-catalog)
