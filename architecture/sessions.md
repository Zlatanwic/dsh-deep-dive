# 会话日志与持久化

会话日志是模型上下文的**唯一来源**：`Session.deriveMessages()` 把 surface 节点逐条投影为 `Message[]`（`packages/core/session/src/index.ts:726-747`），任何进入模型请求的内容都必须能从日志重建；这条「model-visible ⟺ logged」不变量由 agent-loop 的运行时断言与 `session-invariant`（`packages/core/session/src/invariant.ts:18`）维护。

## 事件信封与 SessionEventMap

`SessionEvent<T>` 是对 `type` 判别的 discriminated union（`packages/core/session/src/types.ts:404-436`），`switch (event.type)` 无需 cast 即收窄 `event.data`：

| 字段 | 说明 |
| --- | --- |
| `type` / `seq` / `time` / `data` | 事件键；会话内单调序号；Unix epoch-ms；`SessionEventMap[K]` 载荷（`types.ts:404-436`） |
| `ignorable?: true` | 可安全跳过的未知类型标记，absent = required（`types.ts:413-422`） |
| `sourceEventSeqs?` / `surfaceOp?` | 仅 surface 事件的条件字段，编译期在 `Session.append()` 调用点强制（`types.ts:396-435`） |

`sourceEventSeqs` / `surfaceOp` 只存在于 `SurfaceEventType = 'user/message' | 'assistant/message' | 'tool/result'`（`types.ts:343-346`）；`SurfaceOp = 'append' | { op:'replace'; start; end }`（`types.ts:372-374`）。

**声明合并**：`SessionEventMap` 是 interface（`types.ts:236`），`SessionEventType = keyof SessionEventMap`（`types.ts:336`），插件经 `declare module '@deepseek-ai/dsh-session/types'` 追加变体。核心内建 13 个事件（`types.ts:236-333`）：

| 事件 | `data` / 说明 |
| --- | --- |
| `turn/start` · `turn/end` | `{turn}`；`{turn, reason}`（成功即 commit） |
| `step/start` · `step/end` | `{turn, step}` |
| `user/message` | `UserMessage`（model-visible） |
| `assistant/chunk` | `{turn, step, chunk}` 原始流 chunk |
| `assistant/message` | `{turn, step, message, usage?}`（usage 同行携带） |
| `tool/call` · `tool/result` | `{…, callId, name, arguments}`；`{…, message, error?, meta?}` |
| `todo/write` | `{todos}` 整表快照 |
| `request/header` · `request/context` | 下一请求 header；路由元数据 |
| `session/end-seed` | 空载荷，seed 结束标记 |

**required-on-read**：`ignorable` absent = required，reader 遇未知 `type` 且无标记**必须拒绝**重构（`types.ts:413-422`）。协调器 `assertEventsSupported`：`KNOWN_SESSION_EVENT_TYPES.has(type) || event.ignorable === true`，否则 `SessionFormatUnsupportedError`（`coordinator.ts:1061-1066`）。`KNOWN_SESSION_EVENT_TYPES` 是 GENERATED 集合（45 个，`known-event-types.ts:19-64`）。

## SESSION_FORMAT_VERSION = 0

`types.ts:56`，JSDoc（`types.ts:33-55`）：

| 语义 | 说明 |
| --- | --- |
| 单一单调整数 | 无 major/minor 拆分 |
| 预发布钉在 0 | 不承诺兼容、不兼容拒绝、无迁移 |
| bump 由 writer 发出什么决定 | 仅当更旧运行时无法语义正确读新日志才 bump |
| 四类结构变更才 bump | header 形状、事件信封、核心事件语义、surface 机制 |
| 加普通事件类型不 bump | 每事件 `ignorable` 守卫接管词表增长 |

`SessionHeader.version` 创建时盖章（`types.ts:63`）；后端 load 时拒绝其它版本，方向感知文案（`coordinator.ts:77-81`）：`version > SESSION_FORMAT_VERSION` → "written by a newer harness — upgrade the harness to open it"；否则 "older … ships no upgrade path"。

## JSONL 后端

每会话日志写成 `session.jsonl`（zstd 后缀 `.jsonl.zstd` 仅标记压缩，逻辑名恒为 `session.jsonl`）。

**每行格式**：首行 `type:'session'` header（`{version, id, createdAt, cwd?, parentSession?, seedLength?, origin?, delegationDepth, agentPreset?}`，`format.ts:33-44`）；后续每行 `JSON.stringify(StorageRecord)`，`StorageRecord = SessionEvent | ChunkRow`（`chunk-rows.ts:70`）。连续 delta run（`MIN_RUN = 3`）打包为 `text-chunks` / `reasoning-chunks` / `tool-call-chunks` 行（`{type, seq0, time0, data}`），成员 k 重构 seq `seq0+k`、time 累加 dt（`chunk-rows.ts:37-67`）；malformed 行视为损坏（`chunk-rows.ts:339-346`）。`delegationDepth` 在磁盘行总存在（缺省 0），`fromHeaderLine` 拒绝退役 `sandboxMode` / `approvalPolicy`（`format.ts:61,72-74`）。

**原子写（materialize）**：header + 首批事件作为单 Buffer 原子提交（`index.ts:514-526`）。POSIX 用 **`link(tmp, finalPath)` 而非 rename**——目标已存在时 EEXIST，两进程并发物化不互相覆盖；发布后 fsync 父目录（`index.ts:529-569`）。Win32 经 `MoveFileExW(…, MOVEFILE_WRITE_THROUGH)` 无替换（`win32.ts:116-120`）。追加 `appendLines` 记录 before 大小 → write + `sync()`，失败 `truncate(size)` 回滚后重抛（`index.ts:651-689`）。崩溃修复 `commitRepair` 截断撕裂尾 + 追加闭合器，两步各 fsync（`index.ts:436-444`）。通用 `packages/util/atomic-write`（rename 覆盖 + 文件锁）**不**被 JSONL 后端使用，是 `credentials-local` / `settings-file` 等的小工具。

**checkpoint 策略**（`session-checkpoint-policy/src/index.ts:63-83`）：

| 挂点 | 时机 |
| --- | --- |
| `llm/stream` waterfall | 首个 chunk 前 `sessions.flush`，拒绝阻止 adapter 派发（fail-closed） |
| `tools/execute` waterfall | 顶层工具调用先 flush call；已中止返回合成 `abortedBeforeDispatchResult` |
| `agent/pre-step` waterfall | 每请求前 flush 前一步已提交内容 |

## SQLite 后端

一事件一行，字段 1:1 映射信封，无并行 schema。`SCHEMA_VERSION = 15`（单调表布局版本，与会话 `version` 正交，`schema.ts:15-20`）；`application_id = 0x44534850`（`schema.ts:23`）。三表（均 `STRICT`，`schema.ts:116-147`）：

| 表 | 字段 |
| --- | --- |
| `persistence_state` | `singleton`(CHECK=1)、`store_id` |
| `sessions` | `id`(PK)、`version`、`created_at`、`cwd`、`parent_session`、`seed_length`、`origin`、`delegation_depth`、`agent_preset`、`incarnation`、`revision` |
| `events` | `session_id`(FK CASCADE)、`seq`、`type`、`time`、`data`、`source_event_seqs`、`surface_op`、`ignorable`(1/null)，主键 `(session_id, seq)` |

**打开/配置**（`schema.ts:92-172`）：`foreign_keys = ON`；`BEGIN IMMEDIATE` 写锁内读 `user_version` / `application_id` / 对象数。空库初始化；`onDisk ≠ 0 且 ≠ 15` → **拒绝（无 in-place 迁移）**；`application_id` 不匹配拒绝防外来库。`journal_mode` 于初始化 commit 后应用，`wal|delete|truncate|persist`（排除 memory/off，`schema.ts:70`）。`appendBatch` 单事务 `BEGIN → 物化 → 逐事件 INSERT → revision+1 → COMMIT`，失败 ROLLBACK（`index.ts:284-302`）；`commitRepair` 单事务 DELETE 撕裂尾 + INSERT 闭合器（`index.ts:309-338`）；`scanRows` 定位撕裂尾（最后一个合法 `turn/end` 之前洞=已提交损坏，之后=撕裂容忍，`schema.ts:232-270`）。`locate` 返回 `undefined`（多会话共享一库）。两后端是可互换 seam，source of truth 是事件日志本身。

## 投影与缓存

**session-projection**（`packages/session/session-projection/src/index.ts`）：`ProjectionDefinition<K, S>` = `key` / `schema`（zod）/ `init` / `apply(state, event)`（纯同步，不感兴趣返回**同一引用**，`Object.is` 门控）/ `view` / `stateVersion`；`state` 必须 plain JSON（`index.ts:34-41`）。

| 原语 | 说明 |
| --- | --- |
| `register` | effect 注册，`refs` 计数，`stateVersion` 不匹配拒绝共享 |
| `snapshot` | 一致读，`asOfSeq = session.seq - 1`，每值过 schema |
| `checkpoint` | `{key → {ver, seq, val}}`，`val` 为 detached `structuredClone` |
| `restoreFloor` | 锚点 = 最低 watermark **再减 1**（空尾读暴露日志收缩） |
| `restore` | 可用行作种子，前向 apply 尾事件 |
| `drive` | eager 驱动，引用变 + 有待监听者才通知 |

**整值事件规则**：状态事件必须携带**完整变更后状态**，从不是裸 delta（`index.ts:13-15`）。

**session-projection-cache**：`ctx.sessionProjectionCache`，落盘为 `session_projcache` domain（`version: 3`，`spec.ts:66-70`）。缓存是 fold 捷径、**永不权威**，写路径 fail-soft，`ver` 不匹配丢弃行（`index.ts:3-13`）。写点 = throttle（`writeEveryEvents` / `writeIntervalMs`）+ 强制（`turn/end`、dispose）。`write` 顺序 **先 `sessions.flush` 后 `put`**（崩溃只能落后于日志，绝不超前，`index.ts:140-152`）。冷读阶梯 `coldSnapshot`：缓存行 + `readFrom(floor)` 尾 + `restore` + 写回；缓存行失效时触发一次从 seq 0 全重读（`index.ts:166-197`）。身份绑定 `CheckpointIdentity = {createdAt, cwd?}` 防换 store 误用旧行（`spec.ts:39-42`）。

## session-query

`SessionQueryEngine`（`ctx.sessionQuery`）提供**类型化请求对象**接口：抽象 `searchSessions` / `searchEvents` + 后端无关 `listSessions`（live 优先）、`readSession`、`filterSessions`、`readTitle*`、`listEvents`、`filterEvents`、`readSurface`、`traceSession`、`traceEvent`、`readEvent`（`index.ts:113-313`）；17 个错误码（`config.ts:20-37`）。语料 live 优先，否则 `inspectPersisted`（`corpus.ts:88-116`）。

**SQLite（FTS5）**：`persisted_docs` + `temp.live_docs` FTS5 虚表（`tokenize='unicode61'`），`SCHEMA_VERSION = 8`（派生索引可重置，`schema.ts:8,103-169`）。每次搜索前 `_reconcile` 对账（`index.ts:395-481`）；排名按 `match_count DESC, document_length ASC, time DESC, seq DESC` 取每会话最强匹配（`index.ts:653-669`）；游标含 `generation`，变化 → `STALE_CURSOR`（`index.ts:955-990`）；摘要按匹配位置截 excerpt（高亮 `\uFDD0/\uFDD1`）。默认 limit 20、上限 100、snippet 240（`index.ts:76-80`）。

**session-log-export**：`/export` 命令返回 ack，浏览器下载 `dsh-session-<id>.zip`。导出是 **ZIP（非 OKF）**：根会话 `readRaw` 逐字工件 + `subagents/<id>/` + `media/<attachmentId>.<ext>`（`apiproxy/src/session-export.ts:219-266`）。

**tool-session-query**：5 个模型工具（`session_search` / `session_event_search` / `session_trace` / `session_event_trace` / `session_event_read`）+ prompt section（order 113）。授权边界 = **cwd**（`workspace-access.ts:73-88`）；错误折成 model-safe 文案，未授权 `SESSION_QUERY_TOOL_UNAUTHORIZED`。

## spill

`SpillStore`（`ctx.spillStore`）唯一方法 `saveText(input): Promise<SpillRef>`，`SpillRef {locator, bytes, retrievalHint}`；`spill-local` 返回路径 locator + hint "Use read with offset/limit, or grep this path to search within it."。策略插件 `spill-policy`（`maxInlineBytes` 省略 = 不注册）两臂：

| 臂 | 挂点 | 行为 |
| --- | --- | --- |
| 模型面 | `tools/post-execute`（`prepend: true`） | 先 `next()` 委托 → 跳过 block / `value` 替换 / 嵌套 / `read`（防循环）→ 纯文本 > cap 才 spill |
| 日志面 | `tools/code-dispatch-log` | 对超大 `run_code` 子调用结果副本施加同一 cap；`read` 子调用也 spill（非模型上下文） |

替换为 "head/tail 预览 + 模型可见 locator + hint"；无 owner / 无 store / save 失败 → 返回原文（best-effort，不把成功调用变 `isError`，`index.ts:130-188`）。与 compaction 无关：spill 在结果落地前替换内容，compaction 在后续 turn 用 `surfaceOp:'replace'` 遮蔽历史。

## 标题生成与遥测

**标题**：日志事件 `session/title {title, messageSeqs, source}`，`source = fallback | provider{provider,model?} | user`（user 改名 pin 标题，停止自动调度）；fold latest-wins（`index.ts:48-58,94-101,191-201`）。三种策略：

| 策略 | 触发 | 选择器 |
| --- | --- | --- |
| 确定性 fallback | 每次新 user 消息后；无 provider | 首条消息前 N 词 + UTF-8 字节截断（`normalize.ts:70-74`） |
| `first-prompt-llm` | 首次（无父 + 1 消息 + 无标题） | `messages[0]` |
| `all-prompts-llm` | 每条新 user 消息 | 全部人类消息 |

fallback 先落日志，provider 成功再覆盖；失败保留 fallback。LLM 策略派发前先 append `session/title-llm-request`（记录 route / system / messages / maxTokens，保证摘要可重建），再 `llm.stream → BlockAssembler → 仅文本校验 → 规范化`（`session-title-llm/src/index.ts:40-45,229-293`）。

**遥测**：`SessionTelemetryRecord {channel: 'ledger'|'ops', time, severity, attributes, body}`（`index.ts:64-87`）。ledger = 日志镜像（attributes 带 `session.id`/`event.type`/`event.seq`）；ops = op payload（`agent-error`/`shutdown`）。**redaction waterfall** `session-telemetry/record`：本包零规则，部署规则脱敏，抛错 fail-closed 扣押记录，只作用于导出副本、**canonical 日志从不重写**（`index.ts:25-43`）。`assistant/chunk` 只投每 `(turn,step)` 首个（`coordinator.ts:181-190`）。**OTel**：`LoggerProvider + BatchLogRecordProcessor + OTLPLogExporter`，`ledger`/`ops` 两个 logger，Resource `user.id = anonymous-user-id`；`FULL / FEEDBACK_ONLY / DISABLED`（默认 DISABLED，`index.ts:44-51,219-220`）。

## 恢复数据流与身份

`SessionPersistence.load(id)` / `prepare(id)` 完整数据流：

1. **找文件**：`backend.loadStored(id)`——JSONL `findLog` 扫 `<encodeSegment(id)>/session<…>`；SQLite `rowFor(id)`。
2. **解析**：JSONL `readPrefix`（zstd 逐帧 / `SessionLogScanner` 扫行 / `decodeStorageRecord` / seq 校验）；SQLite `scanRows` 找撕裂尾 → `StoredPrefix {meta, events, revision, tornMarker?}`。
3. **校验 + 修复**：`prepareCore`（`coordinator.ts:892-931`）→ `adoptStoredEvents` → `assertVersion` → `assertEventsSupported` → `interruptedTurnClosers` 合成 `turn/end {interrupted}` → `Session.fromRestore` 验证并冻结。
4. **提交**：`commitPrepared` 有 tornMarker/closers 则 `commitRepair`，否则建 ownerless state（`coordinator.ts:934-963`）。
5. **投影**：`SurfaceManager` 折叠 surface → `deriveMessages()` → `sessionProjections` 驱动 `apply`。
6. **进 loop**：`ctx.agents.resume({resumeSessionId})`；发布时 `attachPrepared` 绑定持久化 state（`coordinator.ts:1185-1207`）。

**anonymous-user-id**：随机 UUID v4，存 `$DSH_HOME` 内 `.anonymous-user-id` 的裸行；`wx` 独占创建 + EEXIST 重读赢家；只读 home 时 best-effort 仍返回；按路径 memoize；**从不**从 hostname / 网络 / git 派生（`anonymous-user-id/src/index.ts:28-99`）。

**storage / storage-domain**：`storage` hub 无 IO——backend 拥有介质、form 拥有语义（`index.ts:30-34`）。`storage-domain` 的 `DomainFacility.open` 路由选 backend → `kv.open` → `loadAll` + zod 校验（`index.ts:100-156`）；领域对象是 `Domain` / `DomainGlobal` / `KvTable`，单写链「先 backend 耐久 → 再内存 → 再 emit `domain/changed`」（`domain.ts:2-9,263-270`）。

## 延伸阅读

- 事件在循环中的产生与消费：[一轮的生命周期](/architecture/turn-flow)
- `session` 在 core 脊柱中的位置与 `deriveMessages`：[核心骨架](/components/core)
- 全部 `ctx.*` 服务：[ctx.* 服务目录](/appendix/service-catalog)
- 术语：[术语表](/appendix/glossary)
