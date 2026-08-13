# 与 Claude Code 逐维度对比

本页把 DSH 与 Claude Code 放在同一维度逐项对比，覆盖插件模型、配置与 agent 组合、权限审批、hooks、沙箱、会话日志、子代理与 SDK。Claude Code 的外部事实均标注来源，无法核实处保留「未核实」标注。

## 插件模型

| | DSH | Claude Code |
| --- | --- | --- |
| 扩展形态 | 「一切皆插件」+ 运行时自修改 | 清单式插件 + marketplace |
| 声明方式 | `cordis.yml`（可编程组合）；插件是运行时骨架本身，卸载即撤走其 effect | `.claude-plugin/plugin.json` 清单声明组件 |
| 组件类型 | 任意 Cordis 插件（工具、服务、事件监听等） | commands（斜杠命令）、agents（子代理定义）、skills、hooks、MCP server |
| 分发/安装 | 仓库源码 + profile/bundle | 安装到 `~/.claude/plugins`，marketplace（GitHub 仓库）分发 |

- Claude Code 的插件以 `.claude-plugin/plugin.json` 清单声明，组件类型包括 commands、agents、skills、hooks、MCP server，安装到 `~/.claude/plugins`，可通过 marketplace（GitHub 仓库）分发（来源：Claude Code 官方文档 [Plugins reference](https://code.claude.com/docs/en/plugins-reference) 与 [hooks 参考](https://code.claude.com/docs/en/hooks)；细节经 web 检索，部分字段名**未核实**）。这是一种**声明式、静态**的扩展：插件的结构由清单预先确定，运行时不会由模型改写插件清单并热挂载。
- DSH 的插件是运行时骨架本身：模型适配器、工具注册表、会话日志、乃至 agent loop 本身都是插件（`README.md` 第 7 行、`docs/architecture.md` 第 11–13 行），agent 可在运行时检查/定义/运行/停止/移除自己的插件（`packages/extensions/tool-cordis/src/index.ts`），卸载即撤走其 effect（`docs/architecture.md` 第 13 行「registrations are effects that unwind when their plugin unloads」）。见[插件体系](/plugin-system/)。

## 配置与 agent 组合

| 维度 | DSH | Claude Code |
| --- | --- | --- |
| 组合机制 | `cordis.yml` **preset**（每会话 agent 组合）+ profile/bundle/patch 分层 | `CLAUDE.md` / `settings.json` / `.claude-plugin` 清单 |
| 逐会话差异 | 每个 agent 可挂不同 preset（`packages/preset/agent-presets`），preset 之间可隔离服务（`isolate` realm） | 项目级 settings 与插件清单；权限规则按路径/工具匹配 |
| 分层覆盖 | `docs/architecture.md` 第 15–37 行：profile 列出 bundle → 逐层应用 bundle、profile 的 `cordis.patch.yml`、home 级、`--patch` overlay，patch 按行 id 替换整段 config | 用户级 `~/.claude/settings.json` → 项目级 `.claude/settings.json`（**未核实优先级细节**） |

DSH 的 `cordis.yml` 允许 `!!js`（非 `!js`）在 plugin `config` 下写 JS 表达式、用 overlay 做条件组合（见根 `AGENTS.md`「Secrets / .env」节），这是 Claude Code 的 JSON 配置不具备的**可编程组合**能力。

## 权限与审批

**DSH —— capability + policy + presets，审批是显式接缝**，三层机制（见[交互与安全](/components/interaction)）：

1. **工具管线的拦截扩展点**：`tools/pre-execute` / `tools/post-execute` 是 waterfall，监听器返回 typed 决策（allow/deny/ask），`ctx.tools.guard()` 提供最终单调拒绝（`docs/cookbook/adding-a-tool.md`、`packages/core/tools`）。
2. **审批接缝 `ctx.approval`**（`packages/interaction/user-approval`）：`ApprovalOutcome` 是闭集且 fail-closed——只有 `allowed-once` 放行，`rejected`/`cancelled`/`unavailable` 一律拒绝；每会话策略 `ApprovalPolicy` 为 `ask`（默认，委托给 answerer 链）或 `never`（确定性拒绝，面向 CI/无人值守）。`docs/subsystems/approval.md` 第 20–47 行。ACP 自动化客户端可作为 answerer 提供一次性机器决策（`packages/acp/acp`）。
3. **permission-presets 与 sandbox-policy**：`packages/interaction/permission-presets`、`packages/sandbox/sandbox-policy` 把权限与沙箱模式作为 preset 层可配置项。

**Claude Code —— permission rules + 权限模式**：`settings.json` 里的 permission rules 对每条规则给出 `allow`/`ask`/`deny` 处置，按工具名/路径匹配；另有权限模式（default、acceptEdits、plan、bypassPermissions）切换整体行为（来源：官方 [Permissions](https://code.claude.com/docs/en/permission-modes) 与 [permission-modes 页面](https://code.claude.com/docs/en/permission-modes)；`ask` 模式即规则处置为 `ask` 时向用户提问）。

差异：DSH 把「审批」做成可替换接缝（answerer 可以是 UI、也可以是 ACP 机器决策，还能配 `never` 硬关闭），并把 fail-closed 作为默认语义；Claude Code 的 permission rules 是声明式规则引擎。

## Hooks：事件映射与降级

DSH 不发明第三套 hooks 协议，而是提供兼容桥 `dsh-hooks-claude-code`（Claude Code 方言），共享解析/执行在 `dsh-hook-protocol`。桥的定位见 `.agents/notes/implemented/feature/2026-06-30-hook-bridges.md`：「a bridge is a compatibility adapter, not a power tool」。

### 事件映射表（9 事件 vs DSH 扩展点）

Claude Code 官方 hooks 事件共 9 个：`SessionStart`、`UserPromptSubmit`、`PreToolUse`、`PostToolUse`、`Notification`、`Stop`、`SubagentStop`、`SessionEnd`、`PreCompact`。DSH 的 CC 桥实现其中 7 个（`packages/hooks/hooks-claude-code/src/config.ts` 第 11–19 行的 `CLAUDE_EVENTS`），未桥接 `Notification`、`SessionEnd`、`PreCompact`。

| Claude Code 事件 | DSH 扩展点（`packages/hooks/*` 源码） | DSH 决策映射 |
| --- | --- | --- |
| `SessionStart` | `agent/session-start`（emit，detached） | `additionalContext` → `agent.inject()` |
| `UserPromptSubmit` | `agent/pre-step`（waterfall） | `deny`→`reject`；仅附加上下文时不 veto，`next()` 后折叠进 `enter` |
| `PreToolUse` | `tools/pre-execute`（waterfall，matcher 主题 = 工具名） | `deny`→`deny`、`ask`→`ask` |
| `PostToolUse` | `tools/post-execute`（waterfall，matcher 主题 = 工具名） | `deny`→`block`+feedback；仅上下文时折叠 |
| `Stop` | `agent/turn-stopping`（serial） | 阻塞型 Stop → 转向下一步（`agent.steer`） |
| `SubagentStart` | `subagent/start`（emit，detached） | `additionalContext` → 注入到进程内子 agent |
| `SubagentStop` | `subagent/end`（emit，detached） | 仅观测 |
| `Notification` | — | 未实现 |
| `SessionEnd` | — | 未实现 |
| `PreCompact` | — | 未实现 |

映射证据：`packages/hooks/hooks-claude-code/src/index.ts` 第 206–295 行注册了 7 个 `ctx.on` 监听（含 CC 决策映射）。CC 的 `ask` 结果进入真实权限路径——`dsh-tools` 通过审批接缝解析，无 answerer 时 fail-closed 到 `deny`（`.agents/notes/implemented/feature/2026-06-30-hook-bridges.md` 第 34 行）。

### deny / ask 语义

- `PreToolUse`：CC `deny`→DSH `deny`、CC `ask`→DSH `ask`；`ask` 走审批接缝，无 answerer 时 fail-closed 到 `deny`。
- `UserPromptSubmit`：CC `deny`→DSH `reject`。
- `PostToolUse`：CC `deny`→DSH `block`+feedback。

### hookSpecificOutput 与退出码

Claude Code 的 hooks 输出含 `hookSpecificOutput`，其与退出码的精确语义见官方 [hooks 参考](https://code.claude.com/docs/en/hooks)（具体字段与退出码语义**未核实**）。DSH 侧把输出归一化为中性 `HookOutput`：解析「退出码 + stdout JSON + stderr」，得到 `decision`（`approve`/`allow`/`block`/`deny`/`ask`）、`continue`/`stopReason`、`additionalContext`、`systemMessage`、`updatedInput`（`packages/hooks/hook-protocol/src/types.ts` 第 89–137 行）；每个钩子执行写一对 `hook/invoked` / `hook/result` 会话事件（含 `decision`、`exitCode`、`stderrSummary`、`durationMs`，第 8–41 行）。

### 方言差异与未实现降级清单

- **Matcher**：CC 在模式为纯 `[A-Za-z0-9_|]+` 时按字面（`|` 为精确匹配并列），否则按正则（`packages/hooks/hook-protocol/src/types.ts` 第 73–79 行的 `MatcherMode`）。
- **Payload 命名**：camelCase（`hook_event_name`、`tool_name`、`tool_input`、`tool_use_id`、`tool_response`、`session_id`、`transcript_path`、`cwd`）。
- **stdin 换行**：写尾部换行（`trailingNewline: true`）。
- **命令替换**：支持 `${CLAUDE_PLUGIN_ROOT}`/`${CLAUDE_PROJECT_DIR}` 替换并导出 `CLAUDE_PROJECT_DIR`。
- **hook 类型子集**：只跑 `type: 'command'`，跳过 `prompt`/`agent`/`http`/`mcp_tool` 等（`packages/hooks/hooks-claude-code/src/config.ts`）。
- **未实现/降级**：`updatedInput` 与 `systemMessage` 目前只记日志并告警、不生效（`packages/hooks/hooks-claude-code/src/index.ts` 中的 warn 分支）；`continue:false` 硬停也未落地（`TODO(hook-continue-false)`）；`Notification`/`SessionEnd`/`PreCompact` 未桥接。

## 沙箱

| | DSH | Claude Code |
| --- | --- | --- |
| Linux | `bwrap`（优先 bubblewrap）→ `landlock` 链，fail-closed | bubblewrap，默认文件系统只读 + 禁用网络 |
| macOS | `seatbelt`（`sandbox-exec` + SBPL profile） | Seatbelt（`sandbox-exec`） |
| Windows | `windows-acl`（受限 token runner） | 未提及（以 macOS/Linux 为主） |
| 失败语义 | 探测失败即抛 `SandboxUnavailableError`，命令绝不裸跑 | 官方精确实现**未核实** |

Claude Code 的 Bash 沙箱在 macOS 上基于 Seatbelt（`sandbox-exec`），在 Linux 上基于 bubblewrap，默认文件系统只读 + 禁用网络（web 检索到 `@anthropic-ai/sandbox-runtime` npm 包与第三方 [sandbox-native 指南](https://github.com/FlorianBruniaux/claude-code-ultimate-guide/blob/main/guide/security/sandbox-native.md)；官方精确实现**未核实**）。DSH 把沙箱抽象成 `ctx.sandbox` 接缝（`PLATFORM_CHAINS` 见 `packages/sandbox/sandbox-local/src/index.ts` 第 159–166 行、`confine` 第 316–333 行）并额外覆盖 Windows ACL 受限 token，且对「探测失败即 fail-closed」有显式契约与测试。见[交互与安全](/components/interaction)。

## 会话与日志

| 维度 | DSH | Claude Code |
| --- | --- | --- |
| 存储 | append-only `SessionEvent` 日志 + 内存 store（`packages/core/session`），持久化后端可选 JSONL 或 SQLite（`packages/session/session-persistence-sqlite`） | `~/.claude/projects/<编码cwd>/<session-id>.jsonl`（JSONL 转写） |
| 派生视图 | `session-projection` 投影单元 + 缓存；telemetry（`packages/session/session-projection*`、`session-telemetry*`） | 会话恢复按项目 |
| 不变式 | 模型可见 ⟺ 已日志（`docs/architecture.md` 第 92–96 行） | 转写即会话 |

DSH 的 SQLite 后端（`packages/session/session-persistence-sqlite/src/index.ts`、`schema.ts`）使会话可做结构化查询（`session-query-sqlite`），这一点在 Claude Code 的 JSONL 文件方案上需另行索引（见[会话日志与持久化](/architecture/sessions)）。

## 子代理

- **DSH 把 Claude Code 当 provider**：`subagent-claude-code`（`packages/subagent/subagent-claude-code`）调用官方 `@anthropic-ai/claude-agent-sdk`（`run.ts` 第 17 行 import），把 SDK 启动的真实 `claude` CLI 进程交给共享的 `ctx.subprocess` owner 管理；`persistSession: false`、`disallowedTools: ['AskUserQuestion']`（`run.ts` 第 177–195 行），用严格的成功判定（`subtype === 'success'` 且非 error、非空）映射成共享的 `SubagentResult`。注册进 `ctx.subagents`（`docs/capability-seams.md` 第 458 行）。
- **反方向不成立**：Claude Code 的 subagents 是「在 Claude Code 内部定义并运行的子 agent」（`.claude/agents/*.md` 或插件 agents），**不能**把另一个竞品的 CLI 当子代理（见[编排与委派](/components/orchestration)）。

## SDK / 集成

| 维度 | DSH | Claude Code |
| --- | --- | --- |
| TypeScript SDK | `@deepseek-ai/dsh-sdk-client`（`packages/sdk/client`）：spawn `dsh-jsonrpc-agent` 运行时为子进程，走 stdio JSON-RPC；`DeepSeekHarness` 高层 run API + `HarnessClient` 低层协议客户端 | Claude Agent SDK `@anthropic-ai/claude-agent-sdk`（TS + Python），Query API 流式消息 |
| Python SDK | `deepseek-harness` / `deepseek_harness`（`python/sdk`）+ 捆绑运行时 `deepseek-harness-runtime-bin`（`python/sdk-runtime`） | `claude-agent-sdk`（Python，**未核实确切包名**） |
| 协议库 | `@deepseek-ai/dsh-sdk-protocol`（`packages/sdk/protocol`）共享 JSON-RPC 帧/关联 | 无公开对应 |

DSH 的 SDK 是「库驱动子进程运行时」：SDK 本身是纯库、不注册任何 Cordis 上下文，spawn 出的运行时是一个由自身 `cordis.yml` 完整配置的 harness（`packages/sdk/client/src/index.ts` 第 1–10 行）。除 SDK 外，DSH 还提供 ACP（Agent Client Protocol）server `packages/acp/acp` 作为面向自动化的集成面。Claude Code 的 Agent SDK 是对其产品的编程接口（见[API / SDK](/components/api-sdk)）。

## 来源清单

**本地事实（仓库内证据路径）**

- 定位/许可：`package.json`（`"license": "MIT"`、`"version": "0.1.0-rc.5"`）、`README.md`、`docs/architecture.md`。
- 插件/自修改：`README.md` 第 7 行、`docs/architecture.md` 第 11–13 行、`packages/extensions/tool-cordis/src/index.ts`。
- hooks 桥：`packages/hooks/hooks-claude-code/src/{index.ts,config.ts}`、`packages/hooks/hook-protocol/src/{types.ts,matcher.ts,runner.ts}`、`.agents/notes/implemented/feature/2026-06-30-hook-bridges.md`。
- 子代理：`packages/subagent/subagent-claude-code/src/{index.ts,run.ts,process.ts}`、`packages/subagent/subagent/src/index.ts`。
- 沙箱：`packages/sandbox/sandbox-local/src/{index.ts,profiles.ts}`、`packages/sandbox/sandbox-policy/src/index.ts`。
- 审批：`docs/subsystems/approval.md`、`packages/interaction/user-approval/src/index.ts`、`packages/interaction/permission-presets`。
- SDK：`packages/sdk/client/src/index.ts`、`packages/sdk/protocol/src/index.ts`、`python/README.md`。

**外部事实（URL，均经 web 检索；标注「未核实」处未直接打开官方页面）**

- Claude Code hooks 参考（事件、`hookSpecificOutput`、退出码语义）：<https://code.claude.com/docs/en/hooks>（另见 <https://code.claude.com/docs/en/agent-sdk/hooks>）。9 事件清单由任务书给定并以此页为准；`SessionEnd`/`PreCompact`/`Notification` 的精确语义**未核实**。
- Claude Code 插件参考（`.claude-plugin`、commands/agents/skills/hooks/mcp、marketplace）：<https://code.claude.com/docs/en/plugins-reference>。具体字段名**未核实**。
- Claude Code 权限模式：<https://code.claude.com/docs/en/permission-modes>（web 检索命中）。`ask` 处置与规则引擎细节**未核实**。
- Claude Code 沙箱（macOS seatbelt / Linux bubblewrap）：第三方指南 <https://github.com/FlorianBruniaux/claude-code-ultimate-guide/blob/main/guide/security/sandbox-native.md> 与 npm 包 <https://www.npmjs.com/package/@anthropic-ai/sandbox-runtime>；官方实现**未核实**。
- Claude Code Agent SDK：<https://code.claude.com/docs/en/agent-sdk/hooks>（及 DSH 源码中对 `@anthropic-ai/claude-agent-sdk` 的真实 import 佐证）。

## DSH 的独特价值与诚实性说明

**独特价值一句话**：DSH 是「造 agent 的乐高」，Claude Code 是「已经拼好的成品」——而 DSH 的 hooks 兼容桥与 `subagent-claude-code` provider 又让它能「把成品当乐高块」：在 DSH 里原样跑 Claude Code 的 hooks、或直接把 Claude Code CLI 当子代理调用。

**诚实性说明**：Claude Code 的精确字段级细节（settings 优先级、插件清单字段、permission mode 枚举、hooks 完整事件集、MCP 配置键）在无法直接打开官方页面核对的前提下，均已标注「未核实」，未做推测性断言；DSH 侧全部事实来自本仓库源码与文档，路径可复核；hooks 桥的「未实现/降级」清单（`updatedInput`、`systemMessage`、`continue:false`、`Notification`/`SessionEnd`/`PreCompact`）是**当前实现状态**而非设计目标，随仓库迭代可能变化。
