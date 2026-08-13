# 编排与委派

本页梳理 DSH 的任务委派、脚本工作流、后台作业与定时提醒，以及用 durable goal 驱动同会话自动续轮。核心是 `ctx.subagents` 这一**命名 provider 注册表**：同一接口可挂进程内 fork/spawn、ACP、Claude Code CLI、Codex CLI 与 DSH SDK 六种 provider。

## subagent 接缝

`SubagentRuntime extends Service`，注册名 `subagents`（`packages/subagent/subagent/src/index.ts:171-184`）。与 bash 缝「每上下文单执行器」不同，subagent 缝是命名 provider 注册表，多 provider 共存、按名选择（`index.ts:1-14`）。

| 事件 | 模式 | 说明 |
|---|---|---|
| `subagent/provider-added(provider)` | emit | 注册 provider |
| `subagent/provider-removed(name)` | emit | 移除 provider |
| `subagent/start(info)` | emit | 作用域过滤，carrier 是委托父代理 |
| `subagent/end(info)` | emit | 作用域过滤 |

`subagent/start` 与 `subagent/end` 是**作用域过滤派发**（`@dshScopeScan unsupported`），父作用域监听器只看得见自己的委派（`index.ts:150-166`）。

四个 START-TIME 能力由 `SubagentCapabilities` 声明（`src/types.ts:86-91`）：`outputSchema`/`depthLimit`/`toolFilter`/`persona`，对应 `SubagentStartRequest` 的 `outputSchema?/maxDepth?/toolFilter?/persona?`。`assertCapabilities` 逐一核对，缺者抛 `UNSUPPORTED_CAPABILITY`（`index.ts:481-496`）。`start(name, request)`：`expectProvider`→能力断言→`assertSubagentMaxDepth`→`assertObjectJsonSchema`→拍 descriptor→`observeRun`→`provider.start`（`index.ts:414-426`）。`prepareContinuable` **方法存在性即能力**——无此方法即 `UNSUPPORTED_CAPABILITY`（`index.ts:433-446`）。

### 六个 provider 逐一

| provider | capabilities | inheritsParentContext | 启动方式 | 结果返回 |
|---|---|---|---|---|
| `spawn` | 全 true | false | 进程内 `agents.create` 全新子代理 | 子日志最终 assistant 输出 |
| `fork` | 全 true | true | 进程内 create + 父已完结前缀 seed | 同上 |
| `acp` | 全 false | false | `ctx.subprocess.spawn` ACP 子进程 | `acpStopReason` 映射 |
| `claude-code` | 全 false | false | Claude Agent SDK + 真实 CLI | 只认 `type==='result'` |
| `codex` | 全 false | false | `codex app-server --stdio` JSON-RPC | `final_answer` |
| `dsh-sdk` | 全 false | false | SDK 客户端自己 spawn 子运行时 | `sdkStopReason` 映射 |

- **spawn**（`spawn-in-process/src/index.ts`）：`inheritsParentContext=false`（`:44`），全新子代理看不到父对话；`start`→`startInProcessRun(request,{})` 无 seed（`:48-53`）；`prepareContinuable()` 返回 `{}`（`:55-59`）。
- **fork**（`fork-in-process/src/index.ts`）：`inheritsParentContext=true`（`:64`）；`completedTurnPrefix` 取 `findLast(turn/end)` 的 `slice(0,seq+1)`，无则空（`:48-54`）；前缀创建时捕获一次，但带 `TODO(fork-continuable-prefix-reuse)`，无 shipped 组合绑定 fork 到 continuable，故保持 one-shot 前台（`:77-82`）。
- **acp**（`subagent-acp/src/index.ts`）：Config `providerName='acp'`、`command` 必填、`permission:'allow'|'reject'` 默认 `'reject'`、`disposeEofGraceMs=6000`、`disposeGraceMs=3000`（`:66-75`）；spawn 走 subprocess 缝；生命周期 id 在**父命名空间** mint（`run.ts:204`）；握手不宣告 fs/terminal（`run.ts:294-317`）；`requestPermission` 自动应答、不向人类呈现（`run.ts:252-263`）；`acpStopReason`：`end_turn→completed`、`max_tokens→max-tokens`、`refusal→refusal`、`cancelled→aborted`、其余→`error`（`run.ts:135-157`）。
- **claude-code**（`subagent-claude-code/src/index.ts`）：`NO_START_CAPABILITIES`（`:54`）、固定名 `'claude-code'`；`resolveExecutable('claude')`；`textTask` 只收纯文本；options `persistSession:false`、`disallowedTools:['AskUserQuestion']`；`spawnClaudeCodeProcess` 把 SDK spawn 转 `spec.spawn`；`consumeClaudeQuery` 只认 `type==='result'` 且 `subtype==='success' && !is_error && trim()非空`（`run.ts:92-127`）。
- **codex**（`subagent-codex/src/index.ts`）：固定名 `'codex'`；argv win32 走 `cmd.exe` shim，否则 `['codex','app-server','--stdio']`（`run.ts:36-42`）；`CodexAppServerWire` 基于 `JsonRpcLineTransport`，`runTurn` 等 `turn/completed`，`isContextWindowExceeded`→max-tokens，`collectOutput` 取 `lastFinalAnswer ?? lastUnphasedAnswer`（`wire.ts:222-227`）；服务端请求自动应答：approval→`unattendedDecision`、mcp elicitation→`decline`（`wire.ts:294-318`）。
- **dsh-sdk**（`subagent-dsh-sdk/src/index.ts`）：`NO_START_CAPABILITIES`（`:94`）；子进程由 SDK 客户端自己 spawn（`run.ts:118-132`），是 subprocess 缝文档化例外（`inject` 不含 subprocess）；Config `provider='deepseek-official'`、`model='deepseek-v4-flash'`、`shutdownTimeoutMs=1000`；无 wire 级取消；`sdkStopReason` 直译 completed/max-tokens/aborted，其余→`error`（`run.ts:78-92`）。

进程外 provider 的 result **永不在发布后 reject**：异常折 `stopReason:'error'`，取消先本地结算则折 `aborted`（`out-of-process.ts:156-175`）。

### 服务侧 Activation 延续编排

`SubagentContinuationManager`（`continuation.ts:349-1480`）。一个续聊子代理 = 一个持久 Session + 至多一个进程内 Activation；`ActivationState='running'|'waiting'|'settled'`（`:159`）。

| 消息源（`MessageSourceMap` 合并，`:92-98`） | form | 语义 |
|---|---|---|
| `coordinator` | relay | 协调者对子代理的 follow-up |
| `subagent-report` | relay | 子代理自己写的显式回报 |
| `subagent-settled` | notice | 运行时对「子代理已结算」的声明 |

`report` 与 `settled` 刻意不同 kind，避免把运行时账记成子代理原文（`:75-90`）。`startContinuable`（`:403-457`）在首个 await 前拍 descriptor 与 policy overrides，返回 `{childId, messageId}`——**inbox 接受即 resolve**，不等 turn 启动。`interrupt` 要求确切 live ancestor（`:528-568`）；`reportFrom` 要求 child 是恰一个 resident Activation 的 Agent（`:583-593`）；结算时 `notifySettlement` 对 busy 父 `steer`、idle 父 `followup`（`:1400-1449`）。

## 模型面委派工具

### tool-subagent

`inject=['tools','subagents','systemPrompt']`（`src/index.ts:23`）。Config：`provider`(必填)、`toolName='subagent'`、`enableRunInBackground=true`、`backgroundMode:'one-shot'|'continuable'` 默认 `'one-shot'`、`maxDepth=3`（`:81-99`）。

- 输入 schema（`:307-326`）：`description`(必填，3-5 词)、`prompt`(必填)、可选 `run_in_background`；`promptDescription` 依 `inheritsParentContext` 动态取词。
- 输出 schema（`:327-356`）：`oneOf` 三分支——`{kind:'background', jobId}`、`{kind:'continuable', subagentId}`、`{kind:'foreground', runId, output}`；continuable 默认后台、one-shot 默认前台（`:259-264`）。
- 前台非 completed 抛 `stopReasonError`（`aborted/error/max-tokens/refusal` 各有文案，`:123-140`）。

### tool-subagent-control 与 tool-subagent-report

| 工具 | 参数 | 行为 |
|---|---|---|
| `send_message` | `subagent_id`+`message` | `followup`，返回 `{messageId}` |
| `interrupt_agent` | `agent_id` | `interrupt(ancestor authority)`，返回 `{accepted:true}` |
| `list_agents` | `scope`(默认 children) | `running/idle/ready` 三态投影，丢弃 one-shot child |
| `report` | `output` | 子作用域回报，返回 `{messageId}` |

`list_agents` 经 live Agent registry 投影三态，`descendants` scope 走 `listDescendants`（`list-agents.ts:59-85`）。`report` 由 `tool-subagent-report` 经 `registerContinuableSetup` 安装进每个续聊子作用域（`src/index.ts:136-142`），`reportDelivery:'quiet'|'wakeup'` 默认 `'wakeup'`。

## 子代理会话模型

1. **独立会话**：进程内 provider 通过 `parent.ctx.agents.create({sessionId: childId})` 创建全新 child Session（`in-process-driver/src/index.ts:132-139`）；续聊 materialize 用 `agents.create/resume`（`continuation.ts:1016-1023`）。子代理有自己的 system prompt、工具、日志。
2. **事件并入父日志**：子的 turn/消息写入子自己的日志；父日志得到 `tool/call` 与 `tool/result`；续聊子的 `report` 与运行时 `settled` 作为父日志 user-role 消息写入（`subagent-report`/`subagent-settled` 消息源）；fork 子 header 记 `seedLength` 区分继承与自己的工作（`child-agent.ts:118`）。
3. **可重建不变量**：`subagent/descriptor` 是 log-only 事件，不进模型历史但必须持久化；`appendDelegatedPolicyOverrides` 把 `sandbox/mode`+`approval/policy`（`source:'delegation'`）写进子日志，使子的有效策略仅凭子日志可重建（`child-agent.ts:206-225`）。
4. **生命周期不持久化**：`subagent/start`/`subagent/end` 是 observe-only emit，只存在于进程内、不写会话日志。

## workflow

### 引擎与脚本钩子

`WorkflowEngine extends Service`，注册名 `workflowEngine`（`packages/workflow/workflow/src/index.ts:157,159`）。事件 `workflow/start|phase|log|agent-start|agent-end|end` 全 `@mode emit`，带 DATA 快照、不暴露 live run。`WorkflowErrorCode`（`index.ts:108-120`）含 `SCRIPT_PARSE/META_INVALID/UNSUPPORTED_OPTION/UNSUPPORTED_SCHEMA/AGENT_CAP/ITEM_CAP/CANCELLED` 等。

worker-thread 引擎在独立 `node:worker_threads` 的 `vm` 里跑脚本，暴露五个全局钩子（`runtime.ts:100-112`，`Object.freeze`）：

| 钩子 | 语义 |
|---|---|
| `agent(prompt, opts?)` | 启一个子代理；opts 支持 `label/phase/schema/provider/model` |
| `pipeline(items, ...stages)` | 每项独立贯穿 stages，**无跨 stage barrier**；stage 抛只丢该项 |
| `parallel(thunks)` | `Promise.all` barrier 全等待；thunk 抛（非 fatal）→ `null` |
| `phase(title)` / `log(message)` | 进度与日志回调，非空 string 校验 |

`opts.schema` 用 `assertObjectJsonSchema` 校验（失败 `UNSUPPORTED_SCHEMA`）；`effort/isolation/agentType` 是 `DEFERRED_AGENT_OPTIONS`，报 `UNSUPPORTED_OPTION` 并点名（`runtime.ts:39-41`）。

### 并发上限与错误即抛

- `maxConcurrentAgents` 默认 `0`（auto = `min(16, max(1, availableParallelism()-2))`）；`maxTotalAgents` 默认 `1000`；`maxItemsPerCall` 默认 `4096`（`worker-thread/src/index.ts:31-49,151-153`）；并发槽 `acquireSlot` FIFO。
- **错误即抛**：`AGENT_CAP`（`started >= maxTotalAgents`）、`ITEM_CAP`（超 `maxItemsPerCall`）、`UNSUPPORTED_OPTION`/`UNSUPPORTED_SCHEMA` 等是 fatal，直接抛杀脚本；普通 thunk/stage 抛折为该项 `null`。
- host 侧先用同 wrapper 解析一次，保证 `start()` 同步抛 `SCRIPT_PARSE`（`index.ts:64-74`）。realm 物化拒绝 bigint/function/symbol/循环/`__proto__` 污染（`realm.ts:66-143`）。

### tool-workflow

输入：`script`(必填)、`meta`(必填，`name/description` 必填，`whenToUse?/phases?`)、`args?`；输出 `{runId, agentsStarted, result}`（`tool-workflow/src/index.ts:220-266`）。`recordsRun = exec.parent === undefined`——**仅顶层 workflow 写持久记录**（`:283`）；持久事件 `tool-workflow/run-start|agent-start|agent-end|run-end`（`types.ts:41-63`）。

## ralph（tool-ralph）

`inject=['tools','workflowEngine','subagents','systemPrompt']`（`src/index.ts:20`）。Config：`subagentProvider='spawn'`、`maxRounds=256`、`maxHandoffChars=16384`、`maxResultChars=16384`（`:35-40`）。

- **fresh-agent 迭代循环**：每轮开全新子代理（无父对话、无先前子会话），共享 workspace 作长期记忆，轮间只传**有界结构化 handoff**。`RALPH_META`/`RALPH_SCRIPT` 是部署固定脚本，模型只能给 `objective` 与 `maxRounds`（数据），无法改循环/provider/schema（`:80-177`）。
- `reportSchema`（`:91-102`）：`{status: enum[continue|complete|blocked], summary, evidence[], nextSteps[], blocker}`，全 required、`additionalProperties:false`。
- 循环体（`:153-175`）：`for (round=1; round<=maxRounds; round++)` → `agent(prompt, {schema: reportSchema})`；`rawReport===null`→`round-failed`；`complete/blocked` 直接返回；耗尽→`budget-limited`。
- `requireFreshProvider` 要求 provider 存在、支持 `outputSchema` 且 `inheritsParentContext===false`（`:220-232`）；`maxTotalAgents: maxRounds` 与 workflow runaway backstop 对齐。

**与 goal 的区别**：ralph 是**跨全新子代理**的 fresh-agent 迭代（workspace 是唯一长期记忆）；goal 是**同一会话**内的 durable 完成目标续轮。

## schedule / jobs / todo

### schedule（定时）

`inject=['agents','sessions','tools','sessionPersistence']`（`src/index.ts:34-35`）。`apply` 仅对**未来发布的 live root Agent** 建 `ScheduleRuntime`。语义边界：不扫描持久会话、不收养已发布 root、不唤醒冷会话、不注册全局工具、teardown 不删持久记录（`packages/schedule/AGENTS.md`）。

- `schedule/change` 是唯一持久权威；`SCHEDULE_CHANGE_VERSION=1`；`MIN_EVERY_INTERVAL_SECONDS=300`（`domain.ts:21-24`）。
- 工具 `schedule_create`/`schedule_list`/`schedule_delete`；`validateCreateArgs` 要求**恰好一个** selector（`after_seconds`/`at`/`every_seconds`），否则 `invalid_selector`（`tools.ts:253-289`）。
- 运行时只在 root agent **idle 时** `runMaintenance` claim 维护相位，busy 则 `waitForIdle`；绝不 `steer`/打断当前 turn；分段定时器每次唤醒重读墙钟（`runtime.ts:231-323`）。
- dispatch 边界是 **at-least-once**：同步 enqueue 成功后才 append dispatch，窄崩溃窗口可能重复（`docs/subsystems/schedule.md:186`）。

### jobs（后台作业）

`JobRegistry extends Service`，注册名 `jobs`，抽象类、9 个抽象方法（`packages/jobs/jobs/src/index.ts:62-176`）。`JobStatus='running'|'stopping'|'completed'|'killed'|'failed'`；`JobId=Branded<'JobId'>`，生成 `<kind>-N`（`brand.ts:19`）；`JobKindMap` merge-extensible，已知 `bash`/`subagent`。

- `jobs-local`：进程内注册表；`ScopedLayers` 让 owner-relative 读取成立——扁平表会让某 preset 的 job 控件为没有该控件的 agent 打开 `start()`（`:100-116`）；`maxConcurrentJobsPerOwner=10`；**settlement first-wins**。
- `tool-jobs`：加载即 `attachController('tool-jobs')`；工具 `job_output`/`job_list`/`job_kill`。`job_output` 的 `wait:true` 自持 deadline（不用 `ToolDefinition.timeoutMs`），超时返回 `[status: running]` 而非 TOOL_TIMEOUT（`:307-308`）。`onJobDone`：busy owner `inject`、idle owner `followup`，`maxConsecutiveWakes=3` 上限自激链（`:279-300`）。

### tool-todo

`todo_write` 工具（`packages/todo/tool-todo/src/index.ts:149-225`）：输入 `todos`(必填) item `{content, status}`、`additionalProperties:false`；输出 `{todos, counts:{pending, inProgress, completed}}`。`todos` 投影 key `'todos'`、`stateVersion:2`：`todo/write`→取 `todos`，`turn/start`→`null`（新一轮清空），`turn/end` 保留已完成清单（`:135-148`）。Config `allowParallelInProgress` **必填无默认**——部署显式选择。

## goal

goal 是附在现有会话的 durable 完成目标：revisioned `active/paused/blocked/complete` phase + goal-round cap；不是 scheduler 也不是独立对话，session log 是 source of truth（`docs/glossary.md:23-27`）。

| 类型 | 定义 | 出处 |
|---|---|---|
| `GoalPhase` | `'active'|'paused'|'blocked'|'complete'` | `goal/src/types.ts:44-48` |
| `GoalActivation` | `'armed'|'disarmed'`，**process-local 永不持久化** | `types.ts:71` |
| `GoalSnapshot` | `{objective, phase, blockedReason?, maxGoalRounds}` | `types.ts:59-68` |
| `GoalView` | snapshot + `roundsStarted/createdAt/updatedAt/activation` | `types.ts:74-83` |

`goal/change` 持久事件 `GOAL_CHANGE_VERSION=1`（`runtime.ts:8`）；`goal/changed` 是 scope-filtered emit（`domain.ts:114`）。fold 是 strict replay：malformed change **fail replay loudly**，`applyGoalEvent` 校验 `source.round === roundsStarted+1 && <= maxGoalRounds`（`fold.ts:313-332`）。投影 key `goal` 无 activation（`types.ts:91-111`）。

mutations 走 CAS（revision 不匹配 → `GOAL_STALE_REVISION`）：`create`（revision:1、active、armed）、`edit`（改 objective/cap 不改 phase）、`pause`（→paused，disarm）、`resume`（`active|paused|blocked` 可续）、`complete`（→complete，disarm）、`block`（仅 active）、`clear`（留 tombstone）（`index.ts:251-390`）。`defaultMaxGoalRounds=256`（`index.ts:187`）。

### goal-round-driver（自动续轮）

`inject=['agents','goals','sessions']`（`index.ts:18-19`）。`readyToDrive`（`:103-109`）= fiber ACTIVE && agent live && idle && !competingQueued。`drive`：`roundsStarted >= maxGoalRounds` → `block('round-limit')`；否则 `round=roundsStarted+1`，`renderGoalRoundPrompt` 生成 `<goal_round>` 内容，`followup` 带 `source:{kind:'goal', goalId, revision, round}`（`:138-205`）。

`agent/pre-step` 的 `validReservation` 是 race fence：精确 live revision + deep-equal content + `round===roundsStarted+1`，不 valid 则 restore + reject（`:349-414`）。blocked 判定：driver 只对 `round-limit`/`queue-failed`/`prompt-rejected` 主动 block；模型自报 `blocked` 受 `tool-goal` 的 `blockedAfterConsecutiveRounds`（默认 3）门控，只在同一条件持续多轮后。

### tool-goal 与 command-goal

`tool-goal` 提供 `get_goal`/`create_goal`/`update_goal`。`update_goal` 的 `edit/pause/resume` 要求 `requireDirectHuman`；`complete/blocked` 允许直接人类**或** exact goal round（`authority.ts:50-108`）。`blocked` 在 goal-round authority 且 `roundsStarted < blockedAfterConsecutiveRounds` 时拒绝（`GOAL_TOOL_BLOCK_THRESHOLD`）。

`command-goal` 提供 `/goal` 命令：`/goal`(show)、`/goal clear|pause|resume|edit <obj>`、`/goal <objective>`(create)；`renderGoal` 输出 Status/Blocker/Objective/Rounds/Activation/Commands（`index.ts:76-94`）。

## 延伸阅读

- 智能能力（llm/lsp/mcp/web/skill/compaction）：[/components/intelligence](/components/intelligence)
- 会话日志与可重建不变量：[/architecture/sessions](/architecture/sessions)
- 交互与安全（approval/permission）：[/components/interaction](/components/interaction)
- 对比 Claude Code / Codex：[/comparison/](/comparison/)
