# 一轮的生命周期

一轮（turn）从认领收件箱输入开始，到「不再欠任何东西」结束；一个 step 是一次模型请求加其触发的工具执行。本页给出完整时序、事件派发模式、工具五阶段管线，以及取消与错误恢复语义。

## turn 与 step

| 概念 | 定义 | 来源 |
| --- | --- | --- |
| step | 一次模型请求 + 其响应引发的工具执行 | `docs/architecture.md:65` |
| turn | 零到多个 step；在第一条输入被 claim 之前打开，到不再欠任何东西时关闭 | `docs/architecture.md:65` |
| round | 包裹一轮的外层策略迭代（如 goal round、Ralph round），计数属于该策略 | `docs/glossary.md` |

无内建 `maxTurns` 上限：循环停止完全由收件箱状态与工具欠账驱动（`packages/core` 内 grep `maxTurn` 零匹配）。

## 完整时序

1. **收件箱入队**：`followup`/`steer`/`inject` 把消息 splice 进 `Inbox`（`agent/inbox/spliced`、`agent/inbox/inserted`）；入队工作唤醒 driver，`agent/status` 转 `running`。
2. **`turn/start`**：driver 开 turn 并 `session.append('turn/start', { turn })`。
3. **claim**：`inbox.claim(target, turn)` 取走全部 next-step +（target 为 next-turn 时）1 条 next-turn，纯删除 splice + 逐条 `agent/inbox/claimed`。
4. **组装系统提示词**：`systemPrompt.assemble(...)`（十步，见下节）。
5. **`agent/pre-step` waterfall**：返回权威 `{reject}` 或 `{enter, messages}`；拒绝或首个 enter 被改写为空 → 关闭该 turn（`blocked` / `completed`），不花 step，但 turn 仍落日志以记录这次尝试。
6. **`step/start`**；逐条 `session.append('user/message', msg, { surfaceOp: 'append' })`。
7. **派生历史**：`session.deriveMessages()` 从日志投影模型历史。
8. **`agent/request` waterfall**（默认 next = seed config）→ `llm.prepareCall` → `llm/stream` waterfall。
9. **流式消费**：每 chunk `session.append('assistant/chunk', …)`；随后 `assistant/message` 带 `usage` 与 `sourceEventSeqs` 落日志。
10. **工具调用**（若有 tool-call）：逐 call 记 `tool/call` → 工具五阶段管线 → `tool/result`（见下）。
11. **`step/end`**；`max-tokens` 是 sticky（跨后续 step 保持）。
12. **终局检查点**：自然停止且 next-step 收件箱为空 → `agent/turn-stopping` serial（监听器可 `agent.steer(...)` 重新注入；serial 之后重读收件箱，由数据决定结果）。
13. **`turn/end`**（reason：`completed`/`blocked`/`aborted`/`error`/`max-tokens`/`interrupted`）；收件箱还有 pending → 换新 `AbortController`、`phase.step = 0`，驱动下一 turn；否则 `agent/status` 回 `idle`。

## system-prompt/assemble 十步

`assemble(context?)`（`packages/core/system-prompt/src/index.ts:467`）：

1. `chainLayers(scope)`；
2. 判定 runtime-context 是否被抑制；
3. variables 先 global 再 scope-chain（farthest-first，最近者赢）；
4. `layers.merge` 合并 sections 与 contexts（scoped shadow global）；
5. 收集 tool providers，每个 schema 只保留 `name`/`description`/`parameters` 并 `structuredClone(parameters)`，积累 `knownNames`；
6. sections 按 `order` 升序（多于一个 `complete:true` 段 throw）；
7. contexts 升序；
8. `orderTools`（未配 `toolOrder` 则字典序）；
9. `system-prompt/assemble` waterfall（默认 next 返回原 assembly）；
10. 存在 `complete` 段则还原为唯一 prompt 段；有 suppressor 则清空 contexts。

## 工具执行五阶段管线

| 阶段 | 机制 | 关键语义 |
| --- | --- | --- |
| `tools/pre-execute` | waterfall | `{allow}` / `{deny, reason}` / `{ask, reason?}`；默认 next = allow |
| guards | 注册的单调 guard | 只 deny 或弃权、无 allow 结果；global 先、scope-chain farthest-first；位于 pre-execute 与 approval 之后、body 之前 |
| approval | `ctx.approval` 一次性提示 | `{ask}` 触发；absent/agentless → deny；`allowed-once` → allow；`rejected`/`cancelled`/`unavailable` → deny |
| `tools/execute` | waterfall（around 派发） | 包住 `execute()` body；timeout/retry/metrics 挂这里 |
| `tools/post-execute` | waterfall | accept / block / 替换 value / 替换 content / `additionalContexts`（value 与 content 互斥） |
| `finalizeContent` | Definition 自有回调 | 同步 last-mile content 变换，恰好一次，total 且不 throw |
| `tools/result` | emit | 冻结的权威终局；派发前 exec/result/content 必须已冻结 |

调度器四阶段接口：`prepare` / `dispatch` / `finalize` / `finish`（`packages/core/tools/src/index.ts:451`）。

## 事件派发模式

Cordis 共五种模式：`emit`、`parallel`、`serial`、`bail`、`waterfall`（`vendor/cordis/src/events.ts:32`）。loop 用到三种：

| 模式 | 语义 | loop 事件 |
| --- | --- | --- |
| `waterfall` | around 中间件：`(...args, next)`；`next()` 委托、直接 return 即短路 | `agent/pre-step`、`agent/request`、`agent/request-error`、`llm/stream`、`tools/pre-execute`、`tools/execute`、`tools/post-execute`（另有 `tools/code-dispatch-log`、`system-prompt/assemble`） |
| `serial` | 顺序 `await`，`isBailed` 即返回 | `agent/turn-stopping`（无 `next()`） |
| `emit` | 同步跑，忽略返回值（不 await） | `agent/created`、`agent/disposed`、`agent/status`、`agent/inbox/*`、`agent/error`、`session/*`、`tools/result`、`tools/change`、`system-prompt/change` |

waterfall 契约：监听器收到 `(...args, next)`；调 `next()` 委托给下一个（最终是内建默认行为），返回值向上传播；不调 `next()` 即 veto 短路（`vendor/cordis/src/events.ts:234`）。`agent/turn-stopping` 是 serial 无 `next`，监听器无法 veto，只能重读数据后由数据决定结果。

## 取消语义

- 创建期信号融合：`prepare` 把三路取消融成一个 signal——caller signal + owner fiber unload + factory teardown（`packages/core/agent-loop/src/index.ts:479`）。
- 工具信号融合：`fuseToolSignals(caller, wrapper)` 不嵌套 `AbortSignal.any`（`packages/core/tools/src/index.ts:1889`）；abort 前置短路。
- 绝不放弃 body promise：一旦 `bodyInvoked = true`，取消不丢弃工具 body 的 promise（`packages/core/tools/src/index.ts:1529`）。
- 两档取消结果常量：`TOOL_ABORTED = 'ABORTED'`（body 已调用）、`TOOL_ABORTED_BEFORE_DISPATCH = 'ABORTED_BEFORE_DISPATCH'`（body 未调用）（`packages/core/tools/src/index.ts:469,472`）。
- 组取消：停新派发、排水已启动、为 skipped call 合成 `ABORTED_BEFORE_DISPATCH` 结果（`packages/core/agent-loop/src/tool-calls.ts:237`）。
- turn 取消：`signal.aborted` → `turnEnds = { kind: 'aborted', reason: signal.reason }`；`AgentCancelCause` ∈ `user` / `parent` / `hook` / `disposed`。

## 错误与恢复

- `agent/request-error` waterfall：模型流失败或 abort 时派发；监听器返回 `{kind: 'retry'}`（`RequestErrorAction`）→ `continue` 重试，否则抛 `LlmError` 保留原始 failure（`packages/core/agent-loop/src/agent.ts:355`）。
- compaction 恢复（`docs/agent-lifecycle.md:76`）：`dsh-compaction-basic` 用 `agent/pre-step` 处理请求派生前的压力、用 `agent/request-error` 只处理 canonical context overflow；任一触发成立后，摘要选择前可选跑 tool-result 剪枝。恢复发生在已关闭的失败 step 与失败 turn 关闭之间，仅当剪枝或摘要推进了 surface replacement generation 才开新重试 turn；否则原始请求错误保持权威。
- 崩溃恢复：`interruptedTurnClosers` 为未完成的开放 turn 合成 `TOOL_NOT_STARTED` / `TOOL_OUTCOME_UNKNOWN` 结果，再合成 `step/end` 与 `turn/end { interrupted }`（`packages/core/session/src/repair.ts:27`）。

## 时序图

```mermaid
sequenceDiagram
  participant U as 调用方
  participant D as Driver (agent-loop)
  participant S as Session log
  participant P as ctx.systemPrompt
  participant L as ctx.llm
  participant T as ctx.tools

  U->>D: followup / steer / inject
  D->>S: turn/start
  Note over D: claim next-step + 一条 next-turn
  D->>P: system-prompt/assemble (waterfall)
  D->>D: agent/pre-step (waterfall) → enter(messages)
  alt 拒绝 / 首个 enter 被改写为空
    D->>S: turn/end（无 step）
  else 进入 step
    D->>S: step/start
    D->>S: user/message ×n
    D->>L: agent/request → llm/stream (waterfall)
    L-->>D: StreamChunk*
    D->>S: assistant/chunk*
    D->>S: assistant/message
    alt 含 tool-call
      D->>S: tool/call
      D->>T: tools/pre-execute → guards → tools/execute → tools/post-execute
      D->>S: tool/result
    end
    D->>S: step/end
    opt 自然停止且 next-step 空
      D->>D: agent/turn-stopping (serial)
    end
    opt next-step 有输入
      D->>D: 再次 claim → 下一 step
    end
  end
  D->>S: turn/end
```

## 下一步

- [能力接缝与服务地图](/architecture/capability-seams)：`tools/*` 与 `llm/stream` 背后的接缝方法论。
- [会话日志与持久化](/architecture/sessions)：`turn/*`、`assistant/chunk` 的落盘与回放。
- [核心骨架](/components/core)：`agent-loop`、`tools`、`session` 的包级细节。
- [Cordis 内核源码解析](/plugin-system/cordis)：waterfall/serial/emit 的派发实现。
