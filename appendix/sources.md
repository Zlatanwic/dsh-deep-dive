# 参考来源

本页说明本站全部事实的来源：仓库内证据一律指向 `D:\deepseek-harness`（版本 `0.1.0-rc.5`，MIT）的源码与文档；对比章节的外部事实来自 web 检索，并标注核实状态。所有结论均可沿下述路径复核。

## 本站内容来源

本站是对仓库 `D:\deepseek-harness` 的一次独立源码级剖析，事实直接读自 `packages/`、`vendor/`、`python/`、`native/`、`docs/` 与根级配置。写作过程的中介产物是 30 份 raw 探索报告（`raw/`），本页各章节由它们汇总而成：

| raw 报告 | 覆盖范围 | 规模（行） |
| --- | --- | --- |
| `raw/01-plugin-substrate.md` | 插件基座：vendored Cordis 内核 + boot/preset/bundle/extensions/workspace | 514 |
| `raw/02-core-spine.md` | 核心骨架：`packages/core` 8 包 | 517 |
| `raw/03-execution-seams-part1.md` | 执行接缝总表 + shell 组概览 | 53 |
| `raw/03a-shell-1.md` | shell 组：包清单 + Service Definition（shell/shell-env） | 96 |
| `raw/03a-shell-2.md` | shell 组：四个 Provider | 87 |
| `raw/03a-shell-3.md` | shell 组：工具 Consumer 与其余 | 149 |
| `raw/03b-proc-1.md` | 进程/终端/E2B/代码运行：包清单 | 51 |
| `raw/03b-proc-2.md` | 进程/终端/E2B/代码运行：第 2 部分 | 71 |
| `raw/03b-proc-3.md` | 进程/终端/E2B/代码运行：第 3 部分 | 90 |
| `raw/03c-fs-1.md` | 沙箱组：`packages/sandbox` 4 包 | 57 |
| `raw/03c-fs-2.md` | fs 接缝：Service Definition + 三个 Provider | 64 |
| `raw/03c-fs-3.md` | fs 工具：tool-fs / str-replace-editor / fs-search | 66 |
| `raw/04-intel-seams.md` | 智能/IO 接缝：llm / lsp / mcp / web / skill / compaction | 535 |
| `raw/05-orchestration.md` | 编排：subagent / workflow / schedule / jobs / todo | 577 |
| `raw/06-persistence.md` | 持久化：session / storage / session-query / spill / identity | 778 |
| `raw/07-interaction-safety.md` | 交互 / 审批 / 安全 / 钩子 | 957 |
| `raw/08-api-sdk-host.md` | API 网关 / SDK / Typert / 宿主服务 | 446 |
| `raw/09-client-frontend-part1.md` | 客户端：包清单总表 + 基础四包 | 92 |
| `raw/09a-runtime-1.md` | 客户端运行时基座：第 1 部分 | 50 |
| `raw/09a-runtime-2.md` | 客户端运行时基座：第 2 部分 | 41 |
| `raw/09a-runtime-3.md` | 客户端运行时基座：第 3 部分 | 44 |
| `raw/09b-ui-1.md` | 会话/工具 UI：第 1 部分 | 65 |
| `raw/09b-ui-2.md` | 会话/工具 UI：第 2 部分 | 64 |
| `raw/09b-ui-3.md` | 会话/工具 UI：第 3 部分 | 55 |
| `raw/09c-ui-1.md` | 设置 UI / web 壳：第 1 部分 | 62 |
| `raw/09c-ui-2.md` | 设置 UI / web 壳：第 2 部分 | 56 |
| `raw/09c-ui-3.md` | 设置 UI / web 壳：第 3 部分 | 53 |
| `raw/10-python-native.md` | Python SDK + 原生（Landlock）模块 | 486 |
| `raw/11-engineering.md` | 工程化/元系统：构建、门禁、测试、util、test-support | 540 |
| `raw/12-comparison.md` | 对比研究：Claude Code / Codex CLI | 219 |

## 官方文档清单（`docs/`）

仓库自带的官方文档（每个主题均有 `.zh.md` 双语变体；下表按主题给一句话）：

| 文档 | 主题一句话 |
| --- | --- |
| `docs/architecture.md` | 整体架构：分层、profiles/bundles/patches、事件、turn flow、capability seams |
| `docs/cordis-primer.md` | Cordis 内核入门：Context/Service/事件/waterfall 语义/loader 配置 |
| `docs/glossary.md` | 术语表：capability seam、agent-scope 等规范定义 |
| `docs/capability-seams.md` | 能力接缝目录（由 `scripts/gen-doc-graphs.ts` 自动生成，含 Mermaid 图） |
| `docs/agent-lifecycle.md` | agent 生命周期与所有权契约 |
| `docs/tool-execution-pipeline.md` | 工具执行管线：pre 策略 → guard → around 派发 → post 策略 |
| `docs/persistence-catalog.md` | 持久化目录：session/storage/spill 各后端 |
| `docs/testing.md` | 测试策略：五车道、coverage gate、key 策略 |
| `docs/development.md` | 开发约定：TS 项目布局、双 face、TODO 语义 |
| `docs/api-gateway.md` | API 网关/Typert RPC：remotes→gateway→connection→webserver |
| `docs/config-catalog.md` | 配置目录：cordis.yml 配置项 |
| `docs/defensive-patterns.md` | 防御性模式：生命周期/并发/子进程/teardown |
| `docs/event-producer-consumer.md` | 事件生产者-消费者关系 |
| `docs/graph-atlas.md` | 依赖图图谱 |
| `docs/module-graph.md` | 模块图 |
| `docs/rescope.md` | vendored 包 rescope 映射 |
| `docs/tool-catalog.md` | 工具目录 |
| `docs/web-styling.md` | Web 样式规范 |

此外还有 `docs/AGENTS.md`（文档写作规范）、`docs/subsystems/`（约 40 份逐子系统深度文档）与 `docs/cookbook/`（扩展指南，见[延伸阅读](#延伸阅读)）。

## 官方 website 与 README

- **`website/`**：VitePress 文档站，是 `docs/` 精选双语文档的投影（`website/docs.ts` 管理映射）。本站不镜像它。
- **`README.md`**：仓库总览，声明「everything is a plugin」定位、GitHub 地址 `github.com/deepseek-ai/deepseek-harness` 与 MIT 许可。

## 对比研究外部来源（`raw/12-comparison.md` §4.2）

以下 URL 均经 web 检索；标注「未核实」处未直接打开官方页面核对字段。

### Claude Code 官方文档

- [hooks 参考](https://code.claude.com/docs/en/hooks)（另见 [Agent SDK hooks](https://code.claude.com/docs/en/agent-sdk/hooks)）
- [插件参考](https://code.claude.com/docs/en/plugins-reference)（`.claude-plugin`、commands/agents/skills/hooks/mcp）
- [权限模式](https://code.claude.com/docs/en/permission-modes)

### Codex 仓库 / 文档

- [Codex CLI 主仓库](https://github.com/openai/codex)
- [架构镜像（mintlify.wiki）](https://mintlify.wiki/openai/codex/architecture/overview)
- [沙箱文档](https://mintlify.wiki/openai/codex/architecture/sandboxing)、[仓库 sandbox.md](https://github.com/openai/codex/blob/main/docs/sandbox.md)
- [hooks 事件定义源码](https://github.com/openai/codex/blob/main/codex-rs/hooks/src/lib.rs)

### 第三方指南

- [Claude Code 沙箱指南](https://github.com/FlorianBruniaux/claude-code-ultimate-guide/blob/main/guide/security/sandbox-native.md)
- [npm 包 @anthropic-ai/sandbox-runtime](https://www.npmjs.com/package/@anthropic-ai/sandbox-runtime)
- [Codex Rust 重写说明](https://codex.danielvaughan.com/2026/03/28/codex-rs-rust-rewrite-architecture/)
- [Codex hooks 第三方汇总](https://github.com/mehmetbaykar/codex-docs-skill/blob/main/skills/codex-docs/references/hooks.md)

### issue

- [codex#8714](https://github.com/openai/codex/issues/8714)（`CODEX_SANDBOX=seatbelt`、`approval_policy=on-request`）
- [codex#3545](https://github.com/openai/codex/issues/3545)（`approval_policy` 不一致）

## 诚实性说明

- **外部精确字段未核实**：Claude Code 与 Codex 的字段级细节（settings 优先级、插件清单字段、approval mode 枚举、hooks 完整事件集、MCP 配置键）在无法直接打开官方页面的前提下均标注「未核实」，未做推测性断言。
- **DSH 侧全部可复核**：所有 DSH 事实来自本仓库源码与文档，路径可复核；其中 hooks 桥的「未实现/降级」清单（`updatedInput`、`systemMessage`、`continue:false`、`Notification`/`SessionEnd`/`PreCompact`）是当前实现状态而非设计目标。
- **pre-release 立场**：仓库处于 pre-release（`0.1.0-rc.5`），作者声明「以正确的地基优先于兼容包袱」，接口可能无兼容层地重命名（如 `guard/timeout-policy` 与包名 `dsh-tool-call-timeout-policy` 的不一致）。本站以当前检出源码为准，随仓库迭代可能过时。

## 延伸阅读

- **Agent Notes**（`.agents/notes/`）：仓库的架构决策记录，按 `proposed/implemented/rejected/archived` 四个生命周期存放。与本站相关的精选：`implemented/architecture/2026-06-11-event-sourced-sessions.md`（事件源会话）、`2026-06-13-capability-seams.md`（能力接缝）、`2026-07-19-gui-web-client-architecture.md`（Web 客户端架构）、`2026-07-10-single-file-executable-sdk-runtime-distribution.md`（SDK 单文件分发）、`2026-06-30-hook-bridges.md`（hooks 桥）。
- **Cookbook 入口**：`docs/cookbook/extension-cookbook.md`（扩展总览），以及 `adding-a-tool.md`、`adding-an-llm-adapter.md`、`adding-a-package.md`、`adding-a-vendored-package.md` 等分主题指南。

相关站内页：详见[组件地图](/components/)、[能力接缝与服务地图](/architecture/capability-seams)、[ctx.* 服务目录](/appendix/service-catalog)与[术语表](/appendix/glossary)。
