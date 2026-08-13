# 对比研究总览

本节把 DeepSeek Harness（下称 DSH）与 Claude Code、Codex CLI 放到同一坐标系做选型对比。三者都面向「AI 编码 agent」，但处于不同产品层：DSH 是通用 agent harness/框架，后两者是产品化编码 CLI。

## 定位判断

| | 定位 | 依据（摘自素材摘要） |
| --- | --- | --- |
| DSH | **通用 agent harness/框架** | 基于 vendored Cordis、「一切皆插件」、模型无关，通过 capability seam 与 `cordis.yml` preset 组合出任意形态 agent；甚至能把 Claude Code、Codex CLI 本身当子代理 provider 调用；当前处于 developer preview（版本 `0.1.0-rc.5`，MIT） |
| Claude Code | **产品化编码 CLI** | 绑定 Anthropic 的 Claude 模型，有成熟的插件/扩展面、权限审批、hooks、沙箱与会话存储，但**不是**可任意重组运行时、把其他产品当 provider 的框架 |
| Codex CLI | **产品化编码 CLI** | 绑定 OpenAI 模型，同样有插件/扩展面、权限审批、hooks、沙箱与会话存储，但**不是**可任意重组运行时、把其他产品当 provider 的框架 |

## 三者概况表

| 维度 | DeepSeek Harness (DSH) | Claude Code | Codex CLI / Codex |
| --- | --- | --- | --- |
| 发布方 | DeepSeek AI | Anthropic | OpenAI |
| 许可 | MIT（仓库 `package.json` 的 `"license": "MIT"`；`README.md` 的 License 段） | 产品本体专有、不开源（npm 分发 `@anthropic-ai/claude-code`）；Agent SDK 的开源许可**未核实** | 开源，GitHub `openai/codex`（Apache-2.0，具体条款**未核实**） |
| 主要语言 | TypeScript（ESM），另含 Python SDK 与 native Rust addon（Landlock launcher，`native/landlock-run`） | TypeScript / Node 为主 | Rust 核心（`codex-rs`）+ TypeScript/Node 前端 |
| 开源度 | 全量开源（本仓库即源码），developer preview | 核心闭源 | 核心开源 |
| 模型绑定 | 模型无关：`ctx.llm` 是接缝，内置 DeepSeek providers，可换其他模型适配器 | 绑定 Claude 模型（经 Anthropic API，另支持 Bedrock/Vertex 网关，**未核实细节**） | 默认绑定 OpenAI 模型，`config.toml` 可配自定义 provider/API 端点（**未核实细节**） |
| 形态 | 库 + `dsh` CLI + Web UI + ACP server + TS/Python SDK，可 headless 或 Web | 交互式编码 CLI + Agent SDK | 交互式编码 CLI（`codex`）+ `codex app-server` + SDK |

DSH 一行全部来自本地仓库（`package.json`、`README.md`、`docs/architecture.md`）；Claude Code、Codex 各行为 web 检索结论，标注了未核实项。

## 扩展模型：一句话对比

三者最尖锐的对比点在**扩展模型**：

- **DSH —— 运行时一等公民插件**：可以挂载、检查、甚至由模型自己在运行时定义/挂载/卸载（见[插件体系](/plugin-system/)与[运行时自修改](/plugin-system/self-modification)）。
- **Claude Code —— 清单式插件**：`.claude-plugin/plugin.json` 声明 commands/agents/skills/hooks/mcp，声明式、静态。
- **Codex —— 实验性插件**：experimental plugins 机制，官方细节**未核实**。

## 两条兼容桥（预告）

DSH 额外提供两类「兼容桥」，把 Claude Code / Codex 的能力接入 DSH 运行时：

| 桥 | 实现 | 作用 |
| --- | --- | --- |
| hooks 桥 | `dsh-hooks-claude-code`、`dsh-hooks-codex` | 把用户已有的 `hooks.json` 命令钩子**原样**跑到 DSH 的拦截扩展点上 |
| 子代理 provider | `subagent-claude-code`、`subagent-codex` | 把 Claude Code CLI / `codex app-server` 当作 DSH 的子代理直接调用 |

hooks 桥的定位是「a bridge is a compatibility adapter, not a power tool」——桥只跑外部命令钩子的受支持子集，原生的 typed 插件能力更强（`.agents/notes/implemented/feature/2026-06-30-hook-bridges.md`）。两条桥的逐维度细节分别见[与 Claude Code 对比](/comparison/claude-code)与[与 Codex 对比](/comparison/codex)。

## DSH 差异化十条（每条附仓库证据路径）

1. **一切皆插件 + 运行时自修改**：模型适配器、工具注册表、会话日志、agent loop 本身都是插件，且 agent 能在运行时检查/定义/运行/停止/移除自己的插件。证据：`README.md` 第 7 行；`docs/architecture.md` 第 11–13 行；`packages/extensions/tool-cordis/src/index.ts`（`cordis_inspect_*`、`cordis_define`、`cordis_run`、`cordis_stop`、`cordis_remove`）；根 `package.json` 的 `demo:cordis`。
2. **把 Claude Code / Codex 本身当子代理 provider**：`packages/subagent/subagent-claude-code/src/run.ts`（官方 `@anthropic-ai/claude-agent-sdk` + 真实 CLI 进程）、`packages/subagent/subagent-codex/src/run.ts` 与 `wire.ts`（真实 `codex app-server --stdio` + 0.147.0 协议适配器），注册进 `ctx.subagents`（`docs/capability-seams.md` 第 458 行）。见[编排与委派](/components/orchestration)。
3. **Claude Code / Codex hooks 兼容桥**：原样运行用户已有的 `hooks.json` 命令钩子，含方言差异（matcher 模式、payload 命名、换行、替换）与事件映射。证据：`packages/hooks/hooks-claude-code/src/{index.ts,config.ts}`、`packages/hooks/hooks-codex/src/{index.ts,config.ts}`、`packages/hooks/hook-protocol/src/{types.ts,matcher.ts,runner.ts}`、`.agents/notes/implemented/feature/2026-06-30-hook-bridges.md`。
4. **capability seam 三段式（Service Definition / Provider / Consumer）**：一次 provider 替换全局生效（文件系统 + 子进程共享同一执行世界，换沙箱即联动 Bash/PTY/LSP）。证据：`docs/capability-seams.md`、`docs/architecture.md` 第 98–102 行。见[能力接缝与服务地图](/architecture/capability-seams)。
5. **多平台 fail-closed 沙箱链，含 Windows ACL 受限 token**：Linux `bwrap→landlock`、macOS `seatbelt`、Windows `windows-acl`，探测失败即抛错、命令不裸跑。证据：`packages/sandbox/sandbox-local/src/index.ts`（`PLATFORM_CHAINS` 第 159–166 行、`confine` 第 316–333 行）、`profiles.ts`、`packages/sandbox/sandbox-windows-acl/src/{token.ts,runner.ts,acl.ts}`。
6. **模型可见 ⟺ 已日志的不变式 + append-only 会话日志 + SQLite + 投影**：`docs/architecture.md` 第 92–96 行；`packages/session/session-persistence-sqlite/src/index.ts`、`packages/session/session-projection/src/index.ts`；`packages/hooks/hook-protocol/src/types.ts` 的 `hook/invoked`/`hook/result` 即此原则在 hooks 上的体现。见[会话日志与持久化](/architecture/sessions)。
7. **preset 逐会话组合 + 隔离 realm**：每个 agent 由 preset 组合，preset 服务可 `isolate`；子 agent 继承父 preset 的同一 standing composition（bind 而非重新 mount）。证据：`packages/preset/agent-presets/src/{index.ts,preset.ts,mount.ts}`；`docs/architecture.md` 第 15–37 行。
8. **审批接缝（ask/never + ACP 机器 answerer + fail-closed）**：`ApprovalOutcome` 闭集、`never` 确定性拒绝、无 answerer 时 fail-closed。证据：`docs/subsystems/approval.md` 第 20–47 行；`packages/interaction/user-approval/src/index.ts`；`packages/acp/acp`。见[交互与安全](/components/interaction)。
9. **TS + Python 双 SDK，均以「库驱动子进程运行时」为模型**：`packages/sdk/client/src/index.ts`（TS `@deepseek-ai/dsh-sdk-client`）、`python/README.md`（`deepseek-harness` + 捆绑运行时）。DSH 的 SDK 是纯库，spawn 一个由自身 `cordis.yml` 完整配置的 harness 子进程。见[API / SDK](/components/api-sdk)。
10. **MCP 客户端桥 + ACP 服务端双协议面**：`packages/mcp/mcp-client`（stdio/Streamable HTTP，`mcp__<server>__<tool>` 命名）、`packages/acp/acp`（自动化 ACP server）。两者并存，使 DSH 既能「消费外部 MCP 工具」也能「作为 ACP 客户端被外部编辑器驱动」。

## 阅读指引

- 细读[与 Claude Code 对比](/comparison/claude-code)：插件模型、配置与 agent 组合、权限审批、hooks 事件映射、沙箱、会话日志、子代理、SDK 的逐维度对比。
- 细读[与 Codex 对比](/comparison/codex)：概况、插件、配置与 AGENTS.md、approval modes、hooks、沙箱、会话存储、子代理、SDK 与 MCP/ACP 的逐维度对比。
