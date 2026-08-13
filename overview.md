# 导读：DeepSeek Harness 全景

## 它是什么

DeepSeek Harness（下文简称 **DSH**）是 DeepSeek 开源的**插件式 AI 编码 Agent 框架**（MIT 许可，版本 `0.1.0-rc.5`）。它不是一个写死的聊天机器人，而是一个**可组合的 agent 运行时**：模型适配器、工具注册表、会话日志、系统提示词、审批策略、沙箱、甚至 Agent 主循环本身，全部是插件，全部可以从配置文件（`cordis.yml`）中替换或叠加。

它同时提供三种运行形态，共享同一套插件内核：

- **Web 应用**：一个完整的浏览器 GUI（会话、审批卡片、插件清单、设置页），由 `apps/web` + `packages/client/*` 构成；
- **Headless 单发执行器**：`dsh --profile headless "task"`，无服务器、一次任务即退出，适合 CI 与自动化；
- **程序化接口**：ACP（Agent Client Protocol）服务端、JSON-RPC 网关、TypeScript SDK、Python SDK，适合把 agent 能力嵌入任意宿主。

它的技术底座是 **Cordis**——一个以"一切皆插件"为纲领的插件框架，被 DSH **源码级 vendor 进仓库**（见 [Cordis 内核源码解析](/plugin-system/cordis)），从而完全拥有、可审计、可加固自己的框架层。这正是 DSH 与 Claude Code、Codex 最根本的差异之一（见[对比研究](/comparison/)）。

## 仓库数字

| 维度 | 数值 |
| --- | --- |
| npm 包总数 | **219** 个（`@deepseek-ai/dsh-*`，pnpm workspaces） |
| 包组（packages/\<group\>） | 50 个 |
| vendored Cordis 生态包 | 9 个（rescope 为 `@deepseek-ai/*`） |
| 运行时语言 | TypeScript（strict，全 ESM），Node ≥ 22.19 / ≥ 24 |
| 附加 SDK | Python SDK + bundled runtime（`python/`） |
| 原生模块 | Node 原生插件 `landlock-run`（Linux Landlock LSM 沙箱，`native/`） |
| 构建体系 | `tsc -b`（类型）+ `tsdown`（运行时 bundle），host / client 双 face |
| 质量门禁 | 单元测试 per-file 100% 覆盖率门槛、keyless 快照回放、双语文档配对、knip/publint 等 |

## 顶层目录地图

| 目录 | 职责 |
| --- | --- |
| `vendor/` | vendored Cordis 框架与基础库（含 manifest 与 18 条本地加固记录） |
| `packages/` | 全部 219 个 npm 包，按 50 个能力组归类（见[组件地图](/components/)） |
| `apps/` | `cli`（`dsh` 命令入口）与 `web`（浏览器应用装配壳） |
| `python/` | Python SDK（`sdk`）与打包好的运行时（`sdk-runtime`） |
| `native/` | `landlock-run` Node 原生插件的 source of record |
| `examples/` | 可直接运行的 `cordis.yml` 叶子（agent-spine / ACP / JSON-RPC demo） |
| `docs/` | 官方文档体系：架构、术语表、能力接缝图、生成式 catalog、双语配对 |
| `website/` | 官方 VitePress 文档站投影（与本站无关，本站位于 `deep-dive/`） |
| `.agents/` | Agent Notes（决策记录）与 dsh-* 技能库 |
| `scripts/` | 仓库门禁（gates）、生成器、发布脚本 |

## 核心设计信条（每一条都可在源码中验证）

1. **一切皆插件，注册即副作用。** 每个贡献都通过 `ctx.effect()` / `ctx.on()` 安装，卸载时自动回滚——包括模型适配器、工具注册表和 Agent 主循环本身（`architecture.md`）。
2. **能力接缝 = Service Definition + Provider + Consumer 三角色。** 换个 Provider（例如把本地 fs/subprocess 换成远程 E2B 沙箱）即整体切换执行世界，Bash、PTY、LSP 随行移动，无需 fork（见[能力接缝](/architecture/capability-seams)）。
3. **模型可见 ⟺ 已落日志。** 任何进入模型请求的内容必须能从会话日志重建，由运行时不变量断言。这是会话可回放、可 fork、可审计的根基（见[会话日志与持久化](/architecture/sessions)）。
4. **事件即扩展点，分三个域。** 会话事件（`session/event`，持久事实）、Agent 事件（`agent/*`，在途协调）、能力事件（`fs/*`、`tools/*` 等，策略挂载点）。事件按 `emit` / `waterfall` / `parallel` / `serial` 四种模式派发，模式是事件的公开契约（见[一轮的生命周期](/architecture/turn-flow)）。
5. **显式优于隐式，失配要响亮失败。** 跨包边界的默认值必须是一次显式的 `resolve(request): Spec` 步骤；配置错误在装载时或最早可解析点失败，绝不静默跳过。
6. **扩展走插件，不改循环。** 新行为挂在文档化的扩展点上；修改 `agent-loop` 本身需要同步更新架构文档（`architecture.md` 的扩展点表）。

## 快速事实

- 一轮（turn）= 零到多个 step（一次模型请求 + 其触发的工具执行）；一轮从认领收件箱输入开始，到"不再欠任何东西"结束（见[一轮的生命周期](/architecture/turn-flow)）。
- 会话事实以 JSONL 追加日志 + SQLite 双后端持久化，`SESSION_FORMAT_VERSION = 0`，SQLite 走单调递增的 `SCHEMA_VERSION` 迁移。
- 权限预设有 `workspace-write`（推荐）与 `danger-full-access` 两档，聚合了沙箱模式与审批策略两个旋钮（见[交互与安全](/components/interaction)）。
- 子代理（subagent）是能力接缝：同一个 `ctx.subagents` 接口下，provider 可以是进程内 fork/spawn、ACP 会话、**对 Claude Code CLI / Codex CLI / DSH SDK 的委托**——DSH 可以把这两个产品当作自己的子代理来调（见[编排与委派](/components/orchestration)）。
- hooks 桥接层把 Claude Code 与 Codex 的 hook 事件映射进 DSH 的 shell/会话事件体系，两个生态的 hooks 脚本可复用（见[交互与安全](/components/interaction)）。

## 下一步

- 想理解骨架：读[架构总览](/architecture/)；
- 想研究"插件"：读[插件体系](/plugin-system/)；
- 想逐个看包：读[组件地图](/components/)；
- 想选型：读[对比研究](/comparison/)。
