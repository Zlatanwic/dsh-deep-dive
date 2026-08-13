# 能力接缝与服务地图

接缝（seam）是一种可替换能力，由三角色构成：Service Definition 声明接口、Service Provider 实现它、Consumer 消费它——单独一个角色不构成接缝。本页解释三角色、provider 迁移的「换一即换全体」原理、三种形态与显式解析模式；完整服务表见附录。

## 三角色定义

| 角色 | 是什么 | 例子 |
| --- | --- | --- |
| Service Definition | 拥有 `ctx.<key>` 与词汇类型的 Cordis `Service`；抽象类（如 `ShellExecutor`）或具体注册表（如 `WebRuntime`），绝不用 TypeScript `interface` | `packages/shell`、`packages/llm`、`packages/subagent` |
| Service Provider | 实现接口、在 `ctx` 上 provide 的插件 | `bash-local`、`bash-sandbox`、`llm-deepseek`、`subprocess-e2b` |
| Consumer | 注入该服务的插件，通常是模型可见工具 | `tool-bash`、`tool-web`、`agent-loop`（消费 `ctx.llm`） |

规则（`docs/glossary.md`、`docs/architecture.md:98-102`）：

- 角色通常在独立演进时分属不同包，但一个包可身兼多角色（`dsh-llm` 同时是 Definition 与 Consumer）。
- 接缝是完整能力，绝非一个角色；措辞时按角色/类/服务/契约/扩展点指名，而不是「半个 seam」。

## 为什么换一个 provider 就换整个产品

文件系统与 subprocess 两个 provider 共享同一执行世界：`ctx.subprocess` 的消费者涵盖 bash 执行器（`bash-local` / `bash-sandbox`）、PTY 后端（`terminal-bash`）、LSP host（`lsp-stdio`）以及进程外子代理后端（`subagent-acp` / `subagent-codex` / `subagent-claude-code`）。把它们指向远程沙箱（E2B）时，Bash、PTY、LSP 随行迁移，无需 fork 任何 provider（`docs/architecture.md:102`）。

`ctx.e2b` 正是这一迁移的「世界句柄」：一个共享 E2B SDK 句柄 + 远程工作目录 + 最终沙箱处置，让 `fs-e2b` 与 `subprocess-e2b` 两个 provider 同住一个 Linux 运行时（`docs/capability-seams.md` 的 `ctx.e2b` 行）。

subagent providers 同样在同一个 `ctx.subagents` 接口背后差异巨大：`subagent-spawn-in-process`、`subagent-fork-in-process`、`subagent-acp`、`subagent-codex`、`subagent-claude-code`、`subagent-dsh-sdk`——从一个新鲜子 agent 到另一个产品里的一次委托 turn（`docs/architecture.md:102`）。消费者 `tool-subagent`、`tool-subagent-control`、`tool-ralph` 不变。

## 接缝的三种形态

| 形态 | 特征 | 实例 |
| --- | --- | --- |
| 抽象类型 + 单 provider/context | 抽象 `Service` 子类，子类实现抽象方法后作为插件挂载；一个 context 一个实现，第二个抛重复注册 | `ShellExecutor`（`packages/shell/shell/src/index.ts:65`，注册为 `ctx.shell`） |
| 具体注册表 + 多命名 provider | 具体 `Service`，provider 调 `register*` 注册进去，选择在运行期解析 | `WebRuntime`（`ctx.web`，`registerSearchProvider`/`registerFetchProvider`）、`LlmRuntime`（`ctx.llm`，`registerAdapter`） |
| 无命名注册表的单实例 seam | 每上下文一个引擎，无命名 provider 注册表 | `ctx.workflowEngine`（「one engine per context, as in bash」） |

`ShellExecutor` 的形态：`abstract class ShellExecutor extends Service`，构造 `super(ctx, 'shell')`，抽象方法 `resolve` / `run` / `start`，`sandboxMode` getter 默认 `undefined`（`packages/shell/shell/src/index.ts:65-100`）。`WebRuntime` / `LlmRuntime` 则是具体类，内部持有 `Map`（`WebRuntime` 的 `searchProviders`/`fetchProviders`，`LlmRuntime` 的 `adapters`），provider 经注册方法加入、随注册 fiber 卸载而 disposer 移除。

## 请求 / 规格显式解析模式

`dsh-shell` 的 request/spec 拆分是跨包边界「显式优于隐式」的模板：默认值是拥有实现里一次显式的 `resolve(request): Spec` 步骤，绝不藏在 `run()` 内部的 `?? default`（仓库根 `AGENTS.md`）。

| 类型 | 视角 | 字段 |
| --- | --- | --- |
| `ShellExecRequest` | 调用方/模型视角，可选字段由实现填充 | `command` 必填；`workdir?`、`timeoutMs?`、`stdoutMaxBytes?`、`signal?` 等可选（`packages/shell/shell/src/types.ts:38`） |
| `ShellExecSpec` | 完全解析后的规格，交给 `run`/`start` | `command`、`workdir`、`timeoutMs`、`stdoutMaxBytes` 必填；`sandboxPolicy` 已解析（`packages/shell/shell/src/types.ts:86`） |

`resolve(request): ShellExecSpec` 在 execute 前施加实现自有默认值与上限（缺省字段补默认、有上限字段 clamp）；`run()` 与 `start()` 只收 spec、绝不吃裸 request（`packages/shell/shell/src/index.ts:85-100`）。这保证默认选择与封顶逻辑在实现里显式可见、可审计、可测试。

## 完整服务表

全部 `ctx.*` 服务、其角色（seam / core / bundle）、拥有者包、Provider 与主要直接消费者，见[ctx.* 服务目录](/appendix/service-catalog)。其中可替换的 seam 覆盖 LLM（`ctx.llm`）、进程（`ctx.subprocess`）、shell（`ctx.shell`）、文件系统（`ctx.fs`）、沙箱（`ctx.sandbox`）、持久化（`ctx.sessionPersistence`）、web（`ctx.web`）、LSP（`ctx.lsp`）、子代理（`ctx.subagents`）、工作流引擎（`ctx.workflowEngine`）等；少数 core 服务（`ctx.sessions`、`ctx.tools`、`ctx.systemPrompt`、`ctx.agents`、`ctx.agentLoop`）是产品脊柱，不可替换但可被事件与策略环绕。

生成式来源与完整 Mermaid 图见仓库内 `docs/capability-seams.md`；事件生产/消费矩阵见 `docs/event-producer-consumer.md`。
