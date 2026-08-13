# 智能能力

本页覆盖 DSH 的「智能」与 I/O 类能力接缝：LLM（`ctx.llm`）、语言服务器（`ctx.lsp`）、MCP 工具桥、网络搜索/抓取（`ctx.web`）、技能（`ctx.skills`）与上下文压缩（`ctx.compaction`）。每个接缝都是 Service Definition / Provider / Consumer 三角色，Provider 可整体替换。

## llm 接缝

`LlmRuntime extends Service`，注册名 `llm`（`packages/llm/llm/src/index.ts:284,293`）。核心注册方法：

- `registerAdapter(providers, adapter)`（`:338-367`）：一个 adapter 持有多个路由；空 providers → `INVALID_ADAPTER`，重复 provider → `DUPLICATE_ADAPTER`；返回 `AdapterRegistrationHandle`（disposer + `replace(providers)` 原子整组替换）。
- `registerConfigurableProviders(entries)`（`:431-484`）、`registerModelDiscovery(settingsNs, discover)`（`:504-521`）；只读 `listProviders()`/`listModels()`/`resolveModelInfo()`/`providerRetryPolicy()`。
- `prepareCall`（`:730-814`）冻结 config、捕获 adapter 注册，返回 `PreparedLlmCall.stream()` 单次派发；`stream()`（`:913-927`）→ `ctx.waterfall(this, 'llm/stream', options, () => adapterStream(...))`。

`LlmAdapter`（`index.ts:180-233`）唯一必实现 `abstract stream(options): AsyncIterable<StreamChunk>`（`:232`）；可覆写 `providerInfo/providerRetryPolicy/listModels/resolveModel`。

### llm/stream 瀑布与深冻结只读

`llm/stream`（`@mode waterfall`，`index.ts:46-67`）：环绕每次流式模型调用，`this` 绑定 `LlmRuntime`；调 `next()` 到达已解析 adapter，或自行 yield 短路。loop 构建的请求带 `markAgentLoopRequest` 标记且被**深冻结**（mutation 抛错），是会话日志的纯函数——listener 只读不改写，维护「可重建」不变量。`llm/adapters-updated`（emit）是无载荷注册表通知，observer 失败被包含、不能否决注册表变更。

流语法不变式 `validateStream`（`invariant.ts:36-84`）：block-start 索引非负安全整数、delta 命中同型开放块、usage 至多一次、finish 后无 chunk、流必须终结于 finish。

### 请求/响应词汇

| 类型 | 说明 | 出处 |
|---|---|---|
| `ContentBlockMap` | `text/reasoning/image/tool-call/tool-result` 五种块，merge-extensible | `types.ts:99-105` |
| `FinishReasonMap` | `stop/tool-calls/max-tokens/aborted/error` | `types.ts:116-122` |
| `TokenUsage` | 计数 disjoint：`inputTokens`(未缓存输入) + `cacheReadTokens`/`cacheWriteTokens` 分列 | `types.ts:135-141` |
| `StreamChunk` | `block-start/text-delta/…/usage/finish`；usage 在 finish 之前 | `types.ts:291-303` |
| `GenerateOptions` | `provider/model/reasoningEffort?/messages/system?/tools?/maxTokens?/signal?/sessionId?/purpose?` | `types.ts:320-356` |

`adapterStream`（`adapter-failure.ts`）把 adapter 选择/构造/迭代失败归一为**一个终态 finish chunk**，按 `signal.aborted`/`ABORTED` 选 `aborted`/`error`。`BlockAssembler`（`assembler.ts`）把 chunk 流组装成 `ContentBlock[]` + assistant Message；`finish.kind==='max-tokens'` 时**丢弃 tool-call 块**（截断不可安全执行）。

「Model-visible ⟺ logged」的实际事件写入在 `agent-loop`：每步派发前 append `request/header` 与 `request/context`，逐 chunk append `assistant/chunk`，终态 append `assistant/message`（`packages/core/agent-loop/src/agent.ts:349,381-390,466-482`）；`agent-loop/src/invariant.ts:37` 断言「无 `request/header` 的 loop 请求」即失败。dsh-llm 本身不写会话事件，只提供词汇 + 冻结标记 + 流不变式 + `llm/stream` 插桩点。

## LLM provider 与配套

### llm-deepseek

`name='llm-deepseek'`、`inject=['llm']`（`src/index.ts:41-42`）。单一路由 `PROVIDER='deepseek-official'`（`:47`）；`PUBLIC_BASE_URL='https://api.deepseek.com'`，`BASE_URL_ENV='DEEPSEEK_BASE_URL'`（仅可信环境层）；`DEFAULT_MODELS`：`deepseek-v4-flash`、`deepseek-v4-pro`。

Config（`:62-101`）：`apiKeyEnv?`/`baseURL?`/`thinking?:'enabled'|'disabled'`/`reasoningEffort?:'off'|'high'|'max'`/`maxTokens?`(默认 256000)/`defaultContextWindow?`(默认 1e6)/`models?`/`streamIdleTimeoutMs?`(默认 300000)/`retryPolicy?`。

- **凭据经 `ctx.credentials` 引用**：`resolveApiKey`（`:225-246`）先 `ctx.credentials.resolve(ref)`，无 seam 时读环境，均空抛 `MISSING_CREDENTIAL`。
- endpoint 回退链 `config.baseURL → $DEEPSEEK_BASE_URL → PUBLIC_BASE_URL`；settings 组合基座是 settings ns `llm-deepseek`。
- retry policy 是唯一「注册期捕获」事实，变化时 `registration.replace([PROVIDER])` 原地重注册（`:258-268`）。
- `stream()`（`adapter.ts:214-269`）每次调用 resolve 一次连接事实 + 凭据快照（端点与密钥同代）；`AbortSignal.any` 熔合；`idleWatchdog` 读超时 → `TIMEOUT`。`request()` headers 带 `authorization: Bearer`、`x-deepseek-harness-user-id`、`x-deepseek-harness-session-id`、`x-deepseek-harness-compact:1`（`purpose==='compaction'`）、`attributionHeaders()`。
- 线格式（`types.ts`/`serialize.ts`）：`WireRequest` 顶层 `thinking?`、`reasoning_effort?`；`WireAssistantMessage.reasoning_content` 仅在带 tool_calls 的轮次回传；`WireUsage.prompt_tokens` 含缓存命中，`mapUsage` 减除使 input 互斥。`resolveThinking`：`purpose==='session-title'` 强制 disabled。
- SSE（`sse.ts`/`translate.ts`）：`[DONE]` 终值；block-end/usage/finish 全延迟到 `[DONE]`；`stop` 且零块 → `EMPTY_RESPONSE`；尾部未到 `[DONE]` → `STREAM_CLOSED`。

### llm-pi-ai 差异

`name='llm-pi-ai'`，多供应商 SDK 后端，settings ns `llm-pi-ai`。`Config.providers` 是 route-keyed dict，空 dict 是 dormant 姿态。三个可懒加载协议 `openai-completions/openai-responses/anthropic-messages`（`provider.ts:47-51`）。

与 deepseek 的差异：`resolveApiKey` 命名了 ref 却缺失 → 硬失败 `MISSING_CREDENTIAL`，**不**回退 pi-ai 环境发现；`stream()` 拒绝 `GenerateOptions.stop`（`UNSUPPORTED_OPTION`）；`profileOptions` 显式 `maxRetries:0`（恢复层归 llm-retry 管）；`PiAiAdapter.current()` 按 `profiles()` Map 身份记忆化，配置变则新建 `Models` 集合，已捕获快照不受影响。

### llm-retry 重试策略

`name='llm-retry'`、`inject=['agents']`，无自身配置（policy 归 provider）。监听 `agent/request-error` 瀑布。`RetryPolicyConfig` 是 `normal|always` 判别联合；默认 `DEFAULT_MAX_RETRIES=2`、`DEFAULT_INITIAL_DELAY_MS=500`、`DEFAULT_MAX_DELAY_MS=10_000`、`DEFAULT_JITTER_RATIO=0.1`、`DEFAULT_RETRYABLE_CODES=[EMPTY_RESPONSE, RATE_LIMIT, SERVER, TIMEOUT, TRANSPORT]`（`retry-policy.ts:14-24`）。

- `recover`（`:156-208`）：无 policy → `next()`；`normal` 且 `failure.code` 不在 `retryableCodes` → `next()`；`previousRetry >= maxRetries` → `next()`。
- 延迟（`:193-205`）：`providerRetryAfterMs` 有效且 ≤ maxDelayMs → 用之；否则对称抖动指数退避 `min(initialDelayMs*2^min(retry-1,1024), maxDelayMs) * (1-jitter+2*jitter*random())`。
- `backoff`（`:111-154`）：先 append `llm/retry`（**持久化先于可取消等待**），`cancellableDelay` 成功后再 append `llm/retry-started`。两层分离：provider 只声明 policy，执行在 llm-retry，adapter 自身 `maxRetries:0`。

### token-meter

`TokenMeter extends Service`（`super(ctx,'tokenMeter')`），无配置，持 `WeakMap<Session, ReplayState>` 隔离逐会话 fold。`measure(session, requestHeader?)` 回放 + 复用 provider usage 作 baseline（仅当其 ≥ 启发全价），否则整信封启发重估；返回 `{logRevision, baseline, surfaceDeltaTokens, totalTokens, surfaceTokens, nodes}`。注册三个投影 `tokenUsage`/`contextPressure`/`contextBreakdown`。启发常量 `CHARS_PER_TOKEN=4`、`BLOCK_OVERHEAD=4`、`ROLE_OVERHEAD=4`。语义是「估算 + 锚定」、非权威计费；`ContextPressureProjection` 字段是不同时刻 last-wins，仅用户参考。

## lsp

`LspOperation = 'goToDefinition'|'findReferences'|'goToImplementation'|'hover'`，**闭合联合、恰四种**（`packages/lsp/lsp/src/types.ts:17`）。`LspPosition/LspRange` 是**零基 UTF-16**；`LspQueryRequest{operation, filePath, position, workspaceRoot}`（workspaceRoot 必填、无 resolve 默认）。`finalExtension`（`index.ts:60-67`）末段扩展、小写、带点（`foo.d.ts`→`.ts`）；`registerProvider` 全量校验（id 非空/扩展非空/跨 provider 冲突）后原子 reserve；`query` 按 `finalExtension` 路由，无 → `LSP_UNAVAILABLE`。

`lsp-stdio`（Provider）：`inject=['fs','lsp','subprocess']`；`Config.servers: Record<providerId, LspLocalServerConfig>`；**每 canonical workspace 一个进程**、每 workspace 一个查询串行队列。JSON-RPC 帧 `Content-Length: N\r\n\r\n` + UTF-8 JSON（`framing.ts:19-23`）；`initialize` 后 `negotiatePositionEncoding` 仅 utf-16；`runQuery` 走 didOpen→请求→归一化→didClose；`findReferences` 带 `context.includeDeclaration:true`；`tearDown` 先 `shutdown/exit` 再 `forceTerminate`。默认上限 `MAX_MESSAGE_BYTES=16_000_000`、`SHUTDOWN_TIMEOUT_MS=5_000`、`KILL_GRACE_MS=2_000`。

`tool-lsp`（Consumer）：工具 `lsp`，参数 `operation`(enum 四值)/`file_path`/`line`/`character`（**一基**，执行期转零基）；`sessionCwd` 缺失 → `LSP_WORKSPACE_REQUIRED`（无 provider 回退）；`timeoutMs=60000`；`maxLocations=100`。

## mcp-client

`name='mcp-client'`、`inject=['tools']`。`Config = StdioConfig | StreamableHttpConfig`：

| 传输 | 关键字段 |
|---|---|
| `stdio` | `serverName/command/args/env/cwd` |
| `streamable-http` | `serverName/url/headers` |

没有独立 SSE 传输——Streamable HTTP（SDK 内部可回落 SSE）是唯一远程面（`transport.ts:31-49`）。`SERVER_NAME_PATTERN=/^[A-Za-z0-9_-]{1,32}$/`，`activeServerNames` 按 `ctx.root` 隔离，重复即加载失败。

- **工具命名**：`publicToolName(serverName, rawName)` → `mcp__<serverName>__<rawName>`；若替换/截断到 64 字符或非法字符改变了名字，追加 SHA-256 前 12 hex 防碰撞（`tools.ts:96-102`）。raw 名只在线发，公开名永不解析回来。
- **工具暴露**：`syncTools` 两阶段（分页 `tools/list` 建下一代 → swap 先 dispose 再注册，冲突回滚空集）。`createExecutor` 关闭 raw name，`tools/call` 用 `RawCallToolResultSchema` 绕过 SDK 输出 schema 缓存；`isError:true` → throw 使 ToolRuntime 产出 isError 结果。
- 连接监督：`RECONNECT_DEFAULTS {enabled:true, initialDelayMs:500, maxDelayMs:30_000, maxAttempts:10}`；`failedAttempts > maxAttempts` → 卸载全部工具并永久停止；指数退避 `min(maxDelayMs, initialDelayMs*2^(failedAttempts-1))`。

## web

`WebRuntime extends Service`（`super(ctx,'web')`）。选择规则 `resolveProvider`（`index.ts:172-194`）六情形：配置 id 已注册且 available → 用之；未注册 → `WEB_PROVIDER_CONFIGURED_MISSING`；不可用 → `WEB_PROVIDER_CONFIGURED_UNAVAILABLE`；无配置且恰一个可用 → 用之；多个可用 → `WEB_PROVIDER_AMBIGUOUS`；无可用 → `WEB_PROVIDER_UNAVAILABLE`。`search` 后 `capSources` 按 `maxResults` 截断。

| provider | id | 说明 |
|---|---|---|
| `web-fetch-http` | `http` | 匿名公开抓取，无凭据 |
| `web-search-deepseek` | `deepseek-official` | Anthropic 兼容 Messages API 原生 `web_search_20250305` |
| `web-search-exa` | `exa` | `POST /search` |
| `web-search-perplexity` | `perplexity` | `POST /chat/completions`，生成答案成为 content |

**fetch 安全校验（SSRF）**：`validateFetchUrl`（`policy.ts:24-41`）只做 http/https、无内嵌凭据、长度上限三件事；**SSRF/私网阻断未实现**（`policy.ts:18` 明示），部署层注意。`web-fetch-http` 无凭据，故 `redirect:'manual'` + 同源跟随（`isSameOrigin`），跨源重定向 → `WEB_REDIRECT_BLOCKED`；三个搜索 provider 均 `redirect:'error'`（fail-before-follow，避免转发 API key）。`readBody` 流式超限截断；解码后按 `maxBodyChars` 截断。

`web-search-deepseek` 复用 `DEEPSEEK_API_KEY` 但**不用** `DEEPSEEK_BASE_URL`（搜索与 chat 不同 base，搜索专用 env `DEEPSEEK_SEARCH_BASE_URL`）；每个请求派发前 `recordRequest` 写 `web/deepseek-search-llm-request` 会话事件（辅助调用也 Model-visible ⟺ logged）。

`tool-web`（Consumer）：工具 `web_search`（`maxResults=8`、`timeoutMs=30000`）与 `web_fetch`（HTML→Markdown turndown、深度 512 上限、`fetchMaxOutputChars=200000`）；`WebFetchMeta` 携带 `truncated`（含输出上限的有效截断，随 meta 持久化）。

## skill

`SkillRegistry extends Service`（`super(ctx,'skills')`）。`SKILL_NAME=/^[a-z0-9]+(?:-[a-z0-9]+)*$/`（kebab-case）；`SkillSource = project-dsh|project-agents|runtime|user-dsh|user-agents|custom|bundled`；`SkillInvocationPolicy{modelInvocable, userInvocable}`。`SkillProvider`：`name + list(options) + get(candidate, options)`。

- **分层与优先级**：`SkillLayer` 每层持 providers + runtime Map；`collectFresh` global 层 + scope 链（远祖先→近 scope），近层同名直接替换远层（shadowing）；层内排序 = `rank` 升序 → `providerOrder` → `localOrder`。
- `get` 先 `isSkillName` → `collect` → `waitWithAbort` 竞速 provider.get → `validateDefinition`。事件 `skills/change`（emit）。

### skill-filesystem（Provider）

rank 常量：`PROJECT_DSH_RANK=100`、`PROJECT_AGENTS_RANK=200`、`CUSTOM_RANK=300`、`USER_DSH_RANK=400`、`USER_AGENTS_RANK=500`（bundled 600）。`roots(cwd)` 找 `.git` 项目根拼 `<project>/.dsh/skills`、`<project>/.agents/skills`、`customSkillDirs`、`<dshHome>/skills`、`<agentsHome>/skills`、`bundledSkillDir`。

`discoverRoot`：目录 → `join(dir,'SKILL.md')`（directory bundle），`.md` 文件 → flat skill。frontmatter 必须字段 `name`/`description`，name 过 `isSkillName`；`parseInvocationPolicy` 读 `disable-model-invocation` 与 `user-invocable`（并拒绝 legacy 键 `disableModelInvocation`/`modelInvocable`/`userInvocable`）。

### skill-badge 与 tool-skill

`skill-badge`：单技能 `dsh-badge`，`source:'bundled'`、`rank=BUNDLED_SKILL_RANK`(600)。

`tool-skill`（`inject=['agents','tools','skills']`）：工具 `skill`（参数 `name`，双重 `isModelInvocable` 校验）；用户 `/name` 手势（`SKILL_GESTURE`）只对 `isUserInvocable` 技能注入 `skill-invocation` 上下文——这是 `disable-model-invocation` 技能的唯一入口；会话目录注入仅在工具身份未被 shadow 时，`snapshot` 过滤 `isModelInvocable` 产出 `<system-reminder>` + `<available_skills>`。

**Progressive disclosure（三段式）**：目录只发 `name + description`（摘要层，≤500 字符归一化）→ 模型按需调 `skill` 工具 `get()` 全文（加载层）→ 跟随 body 指令 + `<skill_resources>` 按需加载资源（执行层）；用户 `/name` 直接注入 body 是第三入口。

## compaction

`CompactionEngine extends Service`（`super(ctx,'compaction')`），抽象三方法 `compactIfNeeded(agent, trigger:'pressure'|'context-overflow', signal)` / `compactNow(agent, signal, sourceCommandId?)` / `compactRegion(start, end, agent, signal?)`。

会话事件（`types.ts`）：`compaction/start`（log-only，持锁至 end）、`compaction/summary`（含 `summary`/`shadowedRange/shadowedSeqs/shadowedTokenCount`/provider/model/usage，`llmStreamCall:true` 必须带 rawOutput）、`compaction/end`、`compaction/prune`（shadow-price 协议）。

### compaction-basic（LLM 摘要压缩）

`_registerAutomaticCompaction` 挂三个 listener：

1. `agent/pre-step`（`:147-165`）：每步边界试 `compactIfNeeded(agent,'pressure')`，失败仅警告不阻断 turn。
2. `agent/status` idle / `session/event` assistant/message 清 overflow 重试计数。
3. `agent/request-error`（`:179-223`）：仅 `CONTEXT_WINDOW_EXCEEDED` 时按 policy 做 `maxOverflowRetries` 次 `compactIfNeeded(agent,'context-overflow')`；surface 有进展则 `{kind:'retry'}`，否则保留原错。

`compactIfNeeded`（`:258-332`）：pressure 分支 `thresholdTokens=floor(window*thresholdRatio)`（`DEFAULT_THRESHOLD_RATIO=0.8`），未达阈值 return null；可选 prune 后再测；循环 `compactionRetries+1` 次选 range → `compactRegion`。`compactRegion`：校验 surface region（tool-pairing 平衡）→ 锁（`compaction/start` 先于 await）→ 摘要 → **shrink 校验**（framed summary token ≥ 被遮蔽 token 则抛）→ `assertStable` → append `compaction/summary` + `user/message`（surfaceOp replace）+ `compaction/end`。

`summarizer.ts`：`COMPACTION_INSTRUCTION` 七段式 checklist（Primary Request/Key Concepts/Files and Code/Errors and Fixes/Pending Jobs/Current Work/Next Step/Critical Context）；摘要指令作为最后一条 user 消息追加（保留会话 system/tools 前缀，供 KV cache 复用）；`GenerateOptions` 带 `purpose:'compaction'`、`sessionId`；`finishError` 拒绝 error/aborted/max-tokens（截断摘要不可作 checkpoint）。`selectCompactableRange` 头锚定、保尾、平衡切割（不拆 tool-call/result 对）。

### tool-result-pruner 与 command-compact

`ToolResultPruner extends Service`（`super(ctx,'toolResultPruner')`），core 服务、无 Provider 注册面。Config `thresholdChars=8192`/`headChars=4096`/`tailChars=1024`；`pruneContent` 超阈值保留 head/tail、中间插 `[... tool result middle pruned ...]`；`pruneSession` **先 append `compaction/prune` shadow-price 事件，再 append `tool/result` 替换**（surfaceOp replace + sourceEventSeqs）。prune 是 model-free 的，原节点经 `sourceEventSeqs` 与 `compaction/prune` 保留全量引用。

`command-compact`：`/compact`（无参数）→ `compactNow(...)`；成功 →「Compacted N history items (~M tokens).」；`ManualCompactionError` 六条文案（busy/cancelled/changed/summary/commit/persistence）；`ctx.compaction` 无模型工具但有 `/compact` 命令。

## 延伸阅读

- 编排与委派：[/components/orchestration](/components/orchestration)
- 会话日志与可重建不变量：[/architecture/sessions](/architecture/sessions)
- 能力接缝：[/architecture/capability-seams](/architecture/capability-seams)
- 对比 Claude Code / Codex：[/comparison/](/comparison/)
