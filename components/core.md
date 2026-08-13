# 核心骨架

本页覆盖 `packages/core` 全部 8 个包：`session`（会话事件源）、`system-prompt`（提示词与工具 schema 组装）、`tools`（工具注册表与受守护执行管线）、`agent`（Agent 抽象与 live registry）、`agent-loop`（默认循环 driver）、`scope`（per-agent 注册原语）、`agent-default-model` 与 `agent-tool-presentation`。这是 DSH 的产品 API 脊柱——`ctx.sessions` / `ctx.systemPrompt` / `ctx.tools` / `ctx.agents` / `ctx.agentLoop` 五个 core 服务都出自这里。宏观数据流见[一轮的生命周期](/architecture/turn-flow)。

## session：事件源会话日志

### 事件信封与格式版本

`SessionEvent<T>` 是对 `type` 判别的 discriminated union（`packages/core/session/src/types.ts:404-436`），信封字段：

| 字段 | 说明 |
| --- | --- |
| `type: K` | 事件键，收窄 `data` 的判别键 |
| `seq: number` | 会话内单调递增序号（= `log.length`） |
| `time: number` | Unix epoch 毫秒 |
| `data: SessionEventMap[K]` | 载荷 |
| `ignorable?: true` | 读者可跳过未知类型的标记（absent = required-on-read） |
| `sourceEventSeqs?: number[]` | 引用的更早事件 seq（仅 surface 事件） |
| `surfaceOp?: SurfaceOp` | 进入 surface 的方式（仅 surface 事件） |

`SessionEventMap` 是 interface（`types.ts:236`），`SessionEventType = keyof SessionEventMap`（`types.ts:336`）；插件经 `declare module '@deepseek-ai/dsh-session/types'` 追加变体。核心内建 **13 个事件**（`types.ts:236-333`）：`turn/start`、`turn/end`、`step/start`、`step/end`、`user/message`、`assistant/chunk`、`assistant/message`、`tool/call`、`tool/result`、`todo/write`、`request/header`、`request/context`、`session/end-seed`。

`SurfaceEventType = 'user/message' | 'assistant/message' | 'tool/result'`（`types.ts:343-346`）是唯一可投影为模型消息的三种类型；`SurfaceOp = 'append' | { op:'replace'; start; end }`（`types.ts:372-374`）。

`SESSION_FORMAT_VERSION = 0`（`types.ts:56`）：单一单调整数、无 major/minor 拆分；预发布钉在 0，不兼容日志直接拒绝、无迁移；只有四类结构变化（header 形状、事件信封、核心事件语义、surface 机制）才 bump；新增普通事件类型不 bump——由每事件 `ignorable` 守卫接管词表增长。语义细节见[会话日志与持久化](/architecture/sessions)。

### append 管线与回放

`Session.append`（`index.ts:604-655`）执行：snapshot → freeze → `validateNext` → collect → push → notify。回放（resume）经构造 seed 的 `seq === index` 连续性校验（`index.ts:525-527`）与 surface 增量 fold。

## system-prompt：十步组装

`assemble(context?)`（`packages/core/system-prompt/src/index.ts:467`）：

1. `chainLayers(scope)` 构建作用域层链；
2. 判定 runtime-context 是否被抑制（global 或任一链层有 suppressor）；
3. variables 先 global 再 scope-chain（farthest-first，最近者赢）；
4. `layers.merge` 合并 sections 与 contexts（scoped shadow global）；
5. 收集 tool providers，每个 schema 只保留 `name`/`description`/`parameters` 并 `structuredClone(parameters)`，同时积累 `knownNames`；
6. sections 按 `order` 升序（多于一个 `complete:true` 段 throw）；
7. contexts 升序；
8. `orderTools`：未配 `toolOrder` 则字典序；配了则列出的按列出位置、未列出的字典序插入 `TOOL_ORDER_REST = '<unlisted-tools>'`，未知名 throw、rest 标记必须恰好一次；
9. 跑 `system-prompt/assemble` waterfall（scope-filtered，默认 `next` 返回原 assembly）；
10. 存在 `complete` 段则还原该段为唯一 prompt 段；有 suppressor 则清空 contexts。

**各插件贡献的段**：`system-prompt` 构造器贡献 `harness:identity`（order -100）与 `deployment:persona`（0）；`tools` 贡献 `tools:code-only`（99）与 `tools:sdk`（150）；`agent-loop` 贡献 `provider`/`model`/`cwd` 变量；上下文插件（`agent-instructions`、`time-context` 等）经 section/context 注册。注意：AGENTS.md 等静态上下文经 `user/message`（inject）进入历史而非 system prompt 段；只有动态 runtime-context 以快照 user message 注入（`agent-loop/src/runtime-context.ts`）。

## tools：注册表与五阶段管线

### 注册表与 guard

`ctx.tools` 是 core 服务（`packages/core/tools/src/index.ts`）。工具经 `defineTool<const S, const O>(options)`（`schema.ts:545-617`）定义：编译期推断 args/输出，运行时 `execute` 先校验再调用户函数；`presentCall`/`presentResult`/`isConcurrencySafe` 走软校验（replay 旧 args 失败则 fallback 泛型渲染）。注册表提供 `guard()`（monotonic，只 deny 或弃权，`index.ts:711,1110-1116`）、`presentAs(...)` 与 `executionMode`。

### JSON Schema 子集

`json-schema.ts` 强制一个 JSON Schema 子集：任意 JSON 根、annotation-only schema、单 `type`、object `properties/required/additionalProperties`(bool)、array `items`、标量 `enum/const`、exact-one `oneOf`。`assertSupportedJsonSchema` 收集**全部**违规路径（`code:'UNSUPPORTED_SCHEMA'`）；`validateJsonSchemaValue` 是 total 的显式栈帧校验，返回路径限定的全部违规。子集保证了模型写出的工具参数可以被精确、可回放地校验（workflow/subagent 结构化输出也复用它）。

### 五阶段管线

| 阶段 | 机制 | 关键语义 |
| --- | --- | --- |
| `tools/pre-execute` | waterfall | `{allow}` / `{deny, reason}` / `{ask, reason?}`；默认 next = allow |
| guards | 注册的单调 guard | 只 deny 或弃权；global 先、scope-chain farthest-first；位于 pre-execute 与 approval 之后、body 之前 |
| approval | `ctx.approval` 一次性提示 | `{ask}` 触发；absent/agentless → deny；`allowed-once` → allow；`rejected`/`cancelled`/`unavailable` → deny |
| `tools/execute` | waterfall（around 派发） | 包住 `execute()` body；timeout/retry/metrics 挂这里；取消**绝不放弃 body promise** |
| `tools/post-execute` | waterfall | accept / block / 替换 value / 替换 content / `additionalContexts`（value 与 content 替换互斥） |
| `finalizeContent` | Definition 自有回调 | 同步 last-mile content 变换，恰好一次，total 且不 throw |
| `tools/result` | emit | 冻结的权威终局，keyed by `exec.agent`；派发前 exec/result/content 必须已冻结 |

tools 事件：`tools/pre-execute`、`tools/execute`、`tools/post-execute`、`tools/code-dispatch-log`（四个 waterfall，`index.ts:152,163,175,189`）、`tools/result`（emit，`:197`）、`tools/change`（emit，`:207`，unfiltered）。

### Code Mode：run_code 保留传输

`RUN_CODE_NAME = 'run_code'`（`code-mode.ts:20`）把模型写的一段程序作为**保留传输**执行：参数 `{ code, description }`，输出 `{ logs: string[], result?: json }`；`execute` 内建 per-run 调度器（与 native 调度同序）；binding 枚举 calling agent 可见集；子调用 id = `<parent>:code:<n>`；`shapeDispatchLog` 走 `tools/code-dispatch-log` waterfall。`tool/code-dispatch-start` 与 `tool/code-dispatch` 是两个**仅日志**会话事件（`deriveMessages` 忽略），供 UI 渲染子调用状态。

## agent：Agent 抽象与 registry

### Agent 接口

`Agent`（`packages/core/agent/src/runtime-types.ts:64-144`）：`id: SessionId`（与 session 共享身份）、`options`、`session`、`inbox`、`status: 'idle' | 'running'`、`ctx`（agent-scoped 上下文：贡献 agent-local、卸载即 unwind、dispose 后拒绝注册）。方法：`cancel(cause, options?)`、`whenIdle()`、`runMaintenance(task)`、`send(message, target, wakeup)`、`followup`（next-turn wake）、`steer`（next-step wake）、`inject`（next-step 不 wake）。

`AgentOptions = { provider?, model?, maxTokens? }`（merge-extensible；persona 归 system-prompt sections）。

### agent/* 事件

| 事件 | 模式 | 说明 |
| --- | --- | --- |
| `agent/created` | emit | 同步 throw 否决 |
| `agent/disposed` / `agent/status` | emit | 生命周期 |
| `agent/inbox/inserted` / `claimed` / `discarded` | emit | 收件箱投影变更 |
| `agent/session-start` | emit | notification，非 veto |
| `agent/pre-step` | **waterfall** | 权威 reject 或 enter(messages) |
| `agent/request` | **waterfall** | 请求配置的机器扩展点 |
| `agent/request-error` | **waterfall** | 返回 `{kind:'retry'}` 即重试 |
| `agent/turn-stopping` | **serial** | 无 `next()`；终局检查点 |
| `agent/error` | emit | 错误通知 |

### AgentRegistry 与 initiator scope

`AgentRegistry`（`index.ts:256`）：内存 store、`factory` 槽（单例 `setFactory`）、`AsyncLocalStorage` 双栈实现 **initiator scope**（进程内因果归因，非授权）；`create/resume` 把目标重新 trace 到调用方 context；`enter/announce/detachEntered/emitDisposed` 与 session 同构的顺序生命周期原语；`roots()` 过滤 `owner === undefined`。

### Inbox：持久化的待处理消息投影

`InboxTarget = 'next-turn' | 'next-step'`。`Inbox` 维护两份 `UserMessage[]`，从 `agent/inbox/spliced` 事件增量重放（跳过 `header.seedLength` 之前）。`splice` **先 append durable 事件、后 mutate 投影**（同步观察者看到 pre-splice 列表）。`claim(target, turn)` 取走全部 next-step +（next-turn 时）1 条 next-turn，纯删除 splice + 逐条 claimed 通知。

### dispatch / model-selection / consumed-work

- `agentEvents(ctx, agent, carrier?)`（`dispatch.ts:107-149`）返回 `{emit, serial, waterfall}` 融合派发器：注入 agent 载荷、scope carrier 作 thisArg、`emit` 逐监听器隔离——保证「scope key 与 payload 的 agent 永不背离」。
- `installModelSelection`：在 `system-prompt/assemble` 处 snapshot 当前选择注入 provider/model 变量；在 `agent/request` 处写回 config——并发切换在**下一步**生效。
- `foldConsumedWork`：只有 `step/start` 或「claim 后非 completed 结束」的 turn 计为已消费；`droppedUnrun` 捕获取消导致的未运行丢弃。

## agent-loop：默认 driver 主循环

`AgentLoop` 的 `static inject = ['agents','sessions','llm','tools','systemPrompt']`（`agent-loop/src/index.ts:297`）——这就是 Agent 构造所依赖的完整 service 集。`Config.maxParallelToolCalls` 默认 10（`constants.ts:6`）。

### 创建 / 恢复事务

`prepare(ownerCtx, id, options, session, callerSignal?)`（`index.ts:459-578`）是核心：fuse 三路取消（caller signal + owner fiber unload + factory teardown）→ `new ReactLoopAgent(...)`。`publish(source)` 顺序：`sessions.enter(session)` → `agents.enter(agent, ownerCtx.agent)` → `announce(session)` → `announce(agent)` → `agent/session-start`，每步之间 `assertLive()`；`dispose` 反向 teardown（cancel → whenIdle → scope.dispose → detach agent → detach session）。

### Phase 状态机与 wake

`ReactLoopAgent`（`agent.ts:64`）三相位：`{idle, lastTurn}` | `{maintenance, abort, lastTurn, wakeRequested}` | `{running, abort, turn, step, wakeRequested}`。`status` = maintenance/idle → idle，running → running；状态翻转时发 `agent/status`（agent-invariant 拒绝 no-op transition）。`wakeDriver`：非 idle 时 latch `wakeRequested`；idle 时开新 AbortController、置 running、`withInitiator(this, () => this.kick())`。`kick()` = `while (await this.turn()) {}`。

### turn() 主循环逐步（`agent.ts:246-330`）

1. `turn = phase.turn + 1`；`append('turn/start')`；
2. 内层循环：`preStep(target, position)`（claim → `systemPrompt.assemble` → `agent/pre-step` waterfall → 返回权威决策）：
   - `{reject}` → `turnEnds = {kind:'blocked'}`，turn 关、无 step；
   - 首个 claim 被改写为空 → `{kind:'completed'}`，turn 关、无 step（durable turn 记录尝试但无模型调用）；
3. `append('step/start')`；逐条 `append('user/message', ..., {surfaceOp:'append'})`；`stepEnd = await this.step(assembly)`；`turnEnds` sticky 保持 max-tokens；finally `append('step/end')`；
4. `turnEnds && inbox.nextStep.length === 0` → `agent/turn-stopping` serial（监听器可 `agent.steer(...)` 重新注入；serial 之后**重读 inbox，由数据决定结果**）；
5. 仍空 → break；否则 target = 'next-step'（工具欠下一次请求或 steering 已到）；
6. 取消 → `{kind:'aborted'}` rethrow；模型失败 → `LlmError` 保留 failure，其余结构化 `{message: errorChain, code:'UNKNOWN'}`，发 `agent/error` 后 rethrow；
7. finally `append('turn/end', {turn, reason})`；inbox 还有 pending → 换新 AbortController、`phase.step = 0` 驱动下一 turn；否则回 idle。

### step()：一次模型请求（`agent.ts:332-401`）

1. `system = renderPrompt(assembly)`；
2. 重试环：`buildRequest` → `llm/stream` waterfall → 逐 chunk `append('assistant/chunk')` 并 push 进 `BlockAssembler`；
3. `assembler.finish`；error/aborted → `agent/request-error` waterfall（返回 `{kind:'retry'}` 则 continue，否则 `throw new LlmError`）；
4. `append('assistant/message', {..., surfaceOp:'append', sourceEventSeqs: chunkSeqs})`；
5. `finish.kind === 'max-tokens'` → 返回 max-tokens（sticky）；无 tool-call → completed；
6. 有 tool-call → `executeToolCalls(...)`（`additionalContexts` 以 next-step splice 注入）→ concluded 则 completed，否则 null（工具欠另一次请求）。

### buildRequest：请求组装（`agent.ts:407-495`）

`session.requestHeader()` 折叠历史 header → `agent/request` waterfall（默认 next = seedConfig）→ 校验 provider/model 非空 → `llm.prepareCall` → 写 `request/header`（首次 `reason:'initial'|'resume'`，之后仅在变化时写 `reason:'change'`）→ 写 `request/context` → `markAgentLoopRequest(deepFreeze(...))`。

### 工具调度：bounded rolling pool（`tool-calls.ts`）

按 `ctx.tools.executionMode(first.exec).kind` 分组成 parallel/group 或 exclusive 单 call；`runGroup` 读 `maxParallelToolCalls`，bounded rolling pool：`fillPool` 在 in-flight < 上限时 `startCall`（先记 `tool/call` → prepare → dispatch）；`commitReady` **按模型顺序**提交（finalize/finish → `appendToolResult` → 接受 additionalContexts → 累积 concluded）；exclusive 的 barrier 覆盖其完整管线直到 commit；reclassification 在 start 前重读。abort：停新派发、排水已启动、为 skipped 合成 `ABORTED_BEFORE_DISPATCH` 结果。

### 停止条件汇总

无内建 `maxTurns` 上限（源码 grep 零匹配），停止是**数据驱动**的：pre-step 拒绝 → blocked；首 claim 改写为空 → completed；step 完成（无 tool-call）→ completed；max-tokens → sticky；工具 `concludesTurn` → completed；工具欠账或 steering 在 inbox → 下一步；turn-stopping 后 inbox 空 → break；取消 → aborted；模型失败且无 retry → error；崩溃恢复合成 interrupted。

### 运行时不变量：model-visible ⟺ logged

`agent-loop-invariant`（`invariant.ts:19-55`）在 `llm/stream`（prepend）对 loop-built 请求断言：frozen、有 live sessionId、messages frozen、**`options.messages` 与 `session.deriveMessages()` JSON 严格相等**、header 字段与折叠 header 一致。这就是「模型可见 ⟺ 已日志」的运行时断言本体。

## scope：per-agent 注册原语

`packages/core/scope` 是纯库（无 ctx key）：`ScopeKey` / `createScope` / `scopeTarget` 实现两层层级的 per-agent 注册隔离——贡献要么全局、要么属于恰好一个 scope key（惯例：活 agent 即自己 scope 的 key）；scoped dispatch 带着 subject 的 carrier，放行未标记监听器 + 主体自己的监听器；shadowing = 同名就近取胜。语义细节见[术语表](/appendix/glossary#agent-scope-agent-作用域)与[组合、配置与作用域](/plugin-system/composition)。

## agent-default-model 与 agent-tool-presentation

- `agent-default-model`（`ctx.agentDefaultModel`）：无显式 model 的 Agent 的 settings-backed 默认模型选择。`currentSelection()` 把 settings 投影为 `{provider, model, reasoningEffort?}`；`saveSelection` 写 settings；settings 注册即校验唯一可变关系（invariant 为空）。
- `agent-tool-presentation`：preset 行上声明工具 presentation（`native` / `code` / `both`），`code`/`both` 需 `ctx.codeRuntime`，**缺 runtime 在 mount 处失败**；作用域是 mounting composition 的 standing scope（一个 preset 一个声明，覆盖其下所有 agent）。

## 发现与要点

1. `docs/subsystems/core.md:248` 的事件清单已过期：写「十二个事件」且含历史词表 `steering/message`；当前 `SessionEventMap` 实为 13 个内建事件，并遗漏 `request/context` 与 `session/end-seed`。
2. `docs/architecture.md:84` 说「三个 `tools/*` waterfall」，源码实为四个——`tools/code-dispatch-log` 未被 architecture 正文点名（`docs/tool-execution-pipeline.md:60` 才以 prose 提及）。

## 延伸阅读

- [一轮的生命周期](/architecture/turn-flow)：事件时序与取消/恢复语义
- [会话日志与持久化](/architecture/sessions)：JSONL/SQLite 后端
- [能力接缝与服务地图](/architecture/capability-seams) 与 [ctx.* 服务目录](/appendix/service-catalog)
