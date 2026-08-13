# 与 Codex 逐维度对比

本页把 DSH 与 Codex CLI（Codex）逐项对比，覆盖概况、插件、配置与 AGENTS.md、approval modes、hooks、沙箱、会话存储、子代理、SDK 与 MCP/ACP。Codex 的外部事实均标注来源，无法核实处保留「未核实」标注。

## 概况

| 维度 | DSH | Codex |
| --- | --- | --- |
| 发布方 | DeepSeek AI | OpenAI |
| 许可 | MIT（`package.json` 的 `"license": "MIT"`） | 开源 GitHub `openai/codex`（Apache-2.0，具体条款**未核实**） |
| 主要语言 | TypeScript（ESM）+ Python SDK + native Rust addon（`native/landlock-run`） | Rust 核心（`codex-rs`）+ TypeScript/Node 前端 |
| 开源度 | 全量开源，developer preview | 核心开源 |
| 模型绑定 | 模型无关（`ctx.llm` 接缝，内置 DeepSeek providers） | 默认绑定 OpenAI 模型，`config.toml` 可配自定义 provider/API 端点（**未核实细节**） |
| 形态 | 库 + `dsh` CLI + Web UI + ACP server + TS/Python SDK | 交互式编码 CLI（`codex`）+ `codex app-server` + SDK |

Codex 主仓库为 <https://github.com/openai/codex>；Rust 核心 + 前端的架构见镜像 <https://mintlify.wiki/openai/codex/architecture/overview>，Rust 重写说明见第三方 <https://codex.danielvaughan.com/2026/03/28/codex-rs-rust-rewrite-architecture/>。

## 插件：实验性 vs 一等公民

- **Codex —— 实验性插件**：Codex 有 experimental plugins 机制（web 检索到第三方 starter-kit 使用「Superpowers/GitHub plugin config」，官方细节**未核实**）。与 Claude Code 的成熟插件面相比，Codex 的插件体系仍标注为实验性。
- **DSH —— 运行时一等公民**：插件是运行时骨架本身，卸载即撤走其 effect（`docs/architecture.md` 第 13 行「registrations are effects that unwind when their plugin unloads」）；agent 可在运行时检查/定义/运行/停止/移除自己的插件（`packages/extensions/tool-cordis/src/index.ts`）。见[插件体系](/plugin-system/)与[运行时自修改](/plugin-system/self-modification)。

## 配置、AGENTS.md 与 approval modes

### 配置与 AGENTS.md

| | DSH | Codex |
| --- | --- | --- |
| 组合机制 | `cordis.yml` **preset**（每会话 agent 组合）+ profile/bundle/patch 分层 | `config.toml`（+ `AGENTS.md`） |
| 逐会话差异 | 每个 agent 可挂不同 preset（`packages/preset/agent-presets`），preset 之间可隔离服务（`isolate` realm） | 多 profile（`~/.codex/config.toml`），**未核实细节** |
| 分层覆盖 | profile → bundle → `cordis.patch.yml` → home 级 → `--patch` overlay（`docs/architecture.md` 第 15–37 行） | 全局 `~/.codex/config.toml` → 项目 `./.codex/config.toml`（**未核实优先级细节**） |

在三者的组合机制对照中，Codex 记为 `config.toml`（+ `AGENTS.md`），对应 Claude Code 的 `CLAUDE.md` 与 DSH 的 `cordis.yml` preset。DSH 的 `cordis.yml` 允许 `!!js`（非 `!js`）表达式与 overlay 条件组合（见根 `AGENTS.md`「Secrets / .env」节），是 TOML/JSON 配置不具备的**可编程组合**能力。

### approval modes

Codex 用 approval mode 控制「是否自动接受编辑」：read-only（只读/建议，不改文件）与 auto-accept edits（自动接受编辑）是常见档位（任务书给定；对应 web 检索到的 `approval_policy` 值 `untrusted`/`on-failure`/`on-request`/`never` 与 sandbox 模式，[openai/codex issue #3545](https://github.com/openai/codex/issues/3545)、[issue #8714](https://github.com/openai/codex/issues/8714) 中可见 `CODEX_SANDBOX=seatbelt` 与 `approval_policy=on-request`）。具体 mode 名与 `approval_policy` 的精确映射**未核实**。

对比：DSH 把「审批」做成可替换接缝（`ApprovalOutcome` 闭集 fail-closed；`ApprovalPolicy` 为 `ask`（默认）或 `never`（确定性拒绝）；ACP 客户端可作 answerer），Codex 的 approval modes 是面向「是否信任本次编辑」的档位切换（见[交互与安全](/components/interaction)）。

## Hooks

DSH 的 Codex 桥 `dsh-hooks-codex` 实现 5 个事件——`PreToolUse`、`PostToolUse`、`SessionStart`、`UserPromptSubmit`、`Stop`（`packages/hooks/hooks-codex/src/config.ts` 第 11 行 `CODEX_EVENTS`）。Codex 官方另有其他事件（如 `Notification`、`SubagentStart`/`SubagentStop`、`SessionEnd`、`Error` 等，参照 [codex-rs/hooks/src/lib.rs](https://github.com/openai/codex/blob/main/codex-rs/hooks/src/lib.rs)），其**完整清单未核实**。

| Codex 事件 | DSH 扩展点 | DSH 决策映射 |
| --- | --- | --- |
| `SessionStart` | `agent/session-start`（emit，detached） | 纯 stdout（exit 0、非 JSON）→ `additionalContext` → `inject()` |
| `UserPromptSubmit` | `agent/pre-step`（waterfall） | `block`→`reject`；仅附加上下文时不 veto，`next()` 后折叠进 `enter` |
| `PreToolUse` | `tools/pre-execute`（waterfall） | `block`→`deny`（不识别 allow/ask） |
| `PostToolUse` | `tools/post-execute`（waterfall） | `block`→`block`+feedback；仅上下文时折叠 |
| `Stop` | `agent/turn-stopping`（serial） | 阻塞型 Stop → 转向下一步（`agent.steer`） |

映射证据：`packages/hooks/hooks-codex/src/index.ts` 第 188–270 行注册 5 个点。

### block 语义映射与 JSON 协议

- **block 语义**：`PreToolUse` 的 `block`→DSH `deny`（不识别 allow/ask）；`UserPromptSubmit` 的 `block`→DSH `reject`；`PostToolUse` 的 `block`→DSH `block`+feedback。
- **JSON 协议（payload）**：Codex 为 snake_case，且每个事件带 `model`、`turn_id`、`permission_mode: 'default'`（`packages/hooks/hooks-codex/src/index.ts` 第 292–303 行）。
- **Matcher**：始终按正则（区别于 CC 的字面/正则自动判断；`packages/hooks/hook-protocol/src/types.ts` 第 73–79 行的 `MatcherMode`）。
- **stdin 换行**：不写尾部换行（`trailingNewline: false`）。
- **命令替换**：无替换、无插件 env 注入（`packages/hooks/hooks-codex/src/config.ts`）。
- **hook 类型子集**：只跑同步 `command`，跳过 `async: true` 与非 command（`packages/hooks/hooks-codex/src/config.ts`）。
- **HookOutput 归一化**：退出码 + stdout JSON + stderr 解析出中性 `HookOutput`（`packages/hooks/hook-protocol/src/types.ts` 第 89–137 行）；`updatedInput` 与 `systemMessage` 目前只记日志并告警、不生效（`packages/hooks/hooks-codex/src/index.ts` 的 warn 分支）；`continue:false` 硬停未落地（`TODO(hook-continue-false)`）。

## 沙箱

| | DSH | Codex |
| --- | --- | --- |
| Linux | `bwrap`（优先 bubblewrap）→ `landlock` 链，fail-closed | Landlock（+ seccomp） |
| macOS | `seatbelt`（`sandbox-exec` + SBPL profile） | Seatbelt |
| Windows | `windows-acl`（受限 token runner，`packages/sandbox/sandbox-windows-acl`） | 未提及（以 macOS/Linux 为主） |
| 失败语义 | 探测失败即抛 `SandboxUnavailableError`，命令绝不裸跑 | 精确沙箱模式与系统调用组合**未核实** |

Codex 在 macOS 用 Seatbelt、Linux 用 Landlock（+ seccomp）做沙箱（web 检索到 [Codex sandboxing 架构文档镜像](https://mintlify.wiki/openai/codex/architecture/sandboxing) 与 [openai/codex docs/sandbox.md](https://github.com/openai/codex/blob/main/docs/sandbox.md)；`CODEX_SANDBOX=seatbelt` 见 [issue #8714](https://github.com/openai/codex/issues/8714)）。精确的沙箱模式与系统调用组合**未核实**。DSH 把沙箱抽象成 `ctx.sandbox` 接缝（`PLATFORM_CHAINS` 见 `packages/sandbox/sandbox-local/src/index.ts` 第 159–166 行、`confine` 第 316–333 行），额外覆盖 Windows ACL 受限 token，并对「探测失败即 fail-closed」有显式契约与测试。

## 会话存储

| 维度 | DSH | Codex |
| --- | --- | --- |
| 存储 | append-only `SessionEvent` 日志 + 内存 store（`packages/core/session`），持久化后端可选 JSONL 或 SQLite（`packages/session/session-persistence-sqlite`） | `~/.codex/sessions/` 的 rollout 文件 + `session_index.jsonl` |
| 派生视图 | `session-projection` 投影单元 + 缓存；telemetry | `session_index.jsonl` 索引 + 恢复（**未核实细节**） |
| 不变式 | 模型可见 ⟺ 已日志（`docs/architecture.md` 第 92–96 行） | 转写即会话 |

DSH 的 SQLite 后端（`packages/session/session-persistence-sqlite/src/index.ts`、`schema.ts`）使会话可做结构化查询（`session-query-sqlite`），这一点在 Codex 的 rollout/JSONL 文件方案上需另行索引（见[会话日志与持久化](/architecture/sessions)）。

## 子代理与 SDK

**子代理 —— DSH 把 Codex 当 provider**：`subagent-codex`（`packages/subagent/subagent-codex`）启动真实 `codex app-server --stdio` 进程，通过 `dsh-sdk-protocol` 的 `JsonRpcLineTransport` 走 0.147.0 app-server 协议（`initialize`/`initialized` → `thread/start`（ephemeral）→ `turn/start` → `turn/completed`），对审批请求做无人值守自动拒绝（`wire.ts` 第 294–318 行：`item/commandExecution/requestApproval`、`item/fileChange/requestApproval`、`item/tool/requestUserInput`、`mcpServer/elicitation/request` 的自动决策）。注册进 `ctx.subagents`（`docs/capability-seams.md` 第 458 行）。反方向不成立：Codex 有自定义 agents，但**不能**把另一个竞品的 CLI 当子代理（见[编排与委派](/components/orchestration)）。

**SDK**：

| 维度 | DSH | Codex |
| --- | --- | --- |
| TypeScript SDK | `@deepseek-ai/dsh-sdk-client`（`packages/sdk/client`）：spawn `dsh-jsonrpc-agent` 运行时，走 stdio JSON-RPC | `@openai/codex`（TS），Rust crate `codex-rs` |
| Python SDK | `deepseek-harness` / `deepseek_harness`（`python/sdk`）+ 捆绑运行时 | Python SDK 存在性**未核实** |
| 协议库 | `@deepseek-ai/dsh-sdk-protocol`（`packages/sdk/protocol`）共享 JSON-RPC 帧/关联 | `codex app-server --stdio` JSON-RPC（被 DSH 的 `subagent-codex` 直接复用） |

DSH 的 SDK 是「库驱动子进程运行时」：SDK 是纯库、spawn 一个由自身 `cordis.yml` 完整配置的 harness 子进程（`packages/sdk/client/src/index.ts` 第 1–10 行）；Codex 的 SDK 是对其产品的编程接口（见[API / SDK](/components/api-sdk)）。

## MCP 与 ACP

- **DSH 双向**：
  - **MCP 客户端桥** `packages/mcp/mcp-client`：连接外部 MCP server（stdio 或 Streamable HTTP/SSE），把其工具注册进工具运行时，命名契约 `mcp__<serverName>__<rawName>`（`packages/mcp/mcp-client/src/index.ts` 第 2–4 行、`tools.ts`）。
  - **ACP server** `packages/acp/acp`：面向自动化的 Agent Client Protocol 服务端；`newSession` 目前**不支持** `mcpServers`（`packages/acp/acp/src/index.ts` 第 435 行抛「mcpServers is not supported」），即 ACP 入口尚未打通 MCP。
- **Codex**：支持 MCP（`config.toml` 中配置 MCP server，web 检索到第三方 starter-kit 的「MCP docs servers」；**未核实细节**）。

即 DSH 既能「消费外部 MCP 工具」也能「作为 ACP 客户端被外部编辑器驱动」。

## 来源清单

**本地事实（仓库内证据路径）**

- 定位/许可：`package.json`、`README.md`、`docs/architecture.md`。
- 插件/自修改：`README.md` 第 7 行、`docs/architecture.md` 第 11–13 行、`packages/extensions/tool-cordis/src/index.ts`。
- hooks 桥：`packages/hooks/hooks-codex/src/{index.ts,config.ts}`、`packages/hooks/hook-protocol/src/{types.ts,matcher.ts,runner.ts}`、`.agents/notes/implemented/feature/2026-06-30-hook-bridges.md`。
- 子代理：`packages/subagent/subagent-codex/src/{index.ts,run.ts,wire.ts}`、`packages/subagent/subagent/src/index.ts`。
- 沙箱：`packages/sandbox/sandbox-local/src/{index.ts,profiles.ts}`、`packages/sandbox/sandbox-windows-acl/src/{acl.ts,token.ts,runner.ts}`。
- 会话/投影：`packages/core/session/src/index.ts`、`packages/session/session-persistence-sqlite/src/{index.ts,schema.ts}`、`packages/session/session-projection/src/index.ts`。
- MCP/ACP：`packages/mcp/mcp-client/src/{index.ts,tools.ts,transport.ts}`、`packages/acp/acp/src/index.ts`（第 435 行 mcpServers 不支持）。
- SDK：`packages/sdk/client/src/index.ts`、`packages/sdk/protocol/src/index.ts`、`python/README.md`。

**外部事实（URL，均经 web 检索；标注「未核实」处未直接打开官方页面）**

- Codex CLI 主仓库：<https://github.com/openai/codex>。
- Codex 架构（Rust 核心 + 前端）：<https://mintlify.wiki/openai/codex/architecture/overview>（镜像）；Rust 重写说明见第三方 <https://codex.danielvaughan.com/2026/03/28/codex-rs-rust-rewrite-architecture/>。
- Codex 沙箱（seatbelt/landlock）：<https://mintlify.wiki/openai/codex/architecture/sandboxing>、<https://github.com/openai/codex/blob/main/docs/sandbox.md>、<https://github.com/openai/codex/issues/8714>（`CODEX_SANDBOX=seatbelt`）。
- Codex hooks：<https://github.com/openai/codex/blob/main/codex-rs/hooks/src/lib.rs>（事件定义源码）；第三方汇总 <https://github.com/mehmetbaykar/codex-docs-skill/blob/main/skills/codex-docs/references/hooks.md>。Codex 完整事件清单**未核实**。
- Codex 配置/审批：<https://github.com/openai/codex/issues/3545>（`approval_policy` 不一致）、<https://github.com/openai/codex/issues/8714>（`approval_policy=on-request`）。approval modes 精确档位名**未核实**。

## DSH 的独特价值与诚实性说明

**独特价值一句话**：DSH 是「造 agent 的乐高」，Codex 是「已经拼好的成品」——而 DSH 的 hooks 兼容桥与 `subagent-codex` provider 又让它能「把成品当乐高块」：在 DSH 里原样跑 Codex 的 hooks、或直接把 `codex app-server` 当子代理调用。

**诚实性说明**：Codex 的精确字段级细节（approval mode 枚举、hooks 完整事件集、沙箱模式与系统调用组合、MCP 配置键）在无法直接打开官方页面核对的前提下，均已标注「未核实」，未做推测性断言；DSH 侧全部事实来自本仓库源码与文档，路径可复核；hooks 桥的「未实现/降级」清单（`updatedInput`、`systemMessage`、`continue:false`）是**当前实现状态**而非设计目标，随仓库迭代可能变化。
