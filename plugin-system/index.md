# 插件体系总论

DSH 运行在 vendored Cordis 之上，奉行「一切皆插件」：模型适配器、工具注册表、会话日志、agent loop 本身都是插件，没有需要打补丁的特权核心。本页给出插件体系的定位、Cordis 的五个思想与事件派发契约，并交代深潜路线。

## 一句话定位：没有特权核心

根 `README.md:7` 写明「everything is a plugin」；`docs/architecture.md:11-13` 进一步说明模型适配器、工具注册表、会话日志、乃至 agent loop 本身都是插件，因此「从配置即可替换任何一部分」，且「没有需要打补丁的特权核心」。

| 通常被视为"核心"的部件 | 在 DSH 中的形态 | 证据 |
| --- | --- | --- |
| 模型适配器 | `ctx.llm` 接缝，内置 DeepSeek providers，可换其他适配器 | `docs/architecture.md:11-13` |
| 工具注册表 | `ctx.tools` 服务；每个工具经 `ctx.effect()` 注册、卸载即撤走 | `docs/architecture.md:13` |
| 会话日志 | `ctx.sessions` 只追加的 `SessionEvent` 流，持久化后端可选 JSONL / SQLite | `docs/architecture.md:11-13` |
| agent loop 本身 | 唯一的具体循环插件，扩展包依赖它的事件与服务而非包本身 | `docs/architecture.md:11-13` |

「注册即副作用」是这一切的物理基础：任何贡献都走 `ctx.effect()` / `ctx.on()`，插件卸载时其 effect 反向回卷（见 [Cordis 内核](/plugin-system/cordis)）。「没有特权核心」因此不是修辞，而是每个注册都自带可逆性的直接后果。

## Cordis 的五个思想

以下五条整理自 `docs/cordis-primer.md:7-13`，是读懂本主题的入口。

| 思想 | 含义 |
| --- | --- |
| **插件是实现 Service 的对象** | 可以是一个带 `inject` 与 `apply(ctx)` 字段的函数，也可以是一个 `Service` 子类，其生命周期被 Cordis 挂载进当前 context |
| **context 是服务仓库** | 服务在 context 上认领稳定的 `ctx.<key>`（如 `ctx.tools`、`ctx.llm`、`ctx.sessions`）；其他插件按键找服务，而非 import 一个具体实现 |
| **用 `inject` 声明服务依赖** | 声明了所需服务的插件会等到这些服务存在才激活，加载顺序由服务需求表达，而非手工 boot 顺序 |
| **用 typed events 通信** | 服务经 TypeScript 声明合并声明事件名，再按 `emit` / `waterfall` / `parallel` / `serial` 派发，取决于监听者是观察、包裹、扇出还是依次执行 |
| **注册是可逆副作用** | 提示词段、工具 schema、适配器、provider、监听器都经 `ctx.effect()` 或 `ctx.on()` 安装，重载与卸载可预期地回卷它们 |

## 事件与派发模式

DSH 插件之间主要靠 typed events 协作：事件名经 TypeScript 声明合并扩充 `SessionEventMap` 或 `Context` 接口（`vendor/cordis/src/events.ts:329-352`），每个事件恰好用一种模式派发。四种模式来自 `docs/cordis-primer.md:19-24`：

| 模式 | 是否 await | 派发顺序 | 有返回值？ |
| --- | --- | --- | --- |
| `emit` | 否 | 监听者按注册顺序观察 | 否 |
| `waterfall` | 否 | 监听者按注册顺序观察（around-middleware） | 是 |
| `parallel` | 是 | 所有监听者并行观察 | 否 |
| `serial` | 是 | 监听者按注册顺序观察 | 是 |

派发模式是事件公开契约的一部分。新 harness 事件用 `@mode` 标签记录它，生成的目录据此检查声明与派发点是否一致（`docs/cordis-primer.md:26`）。

> 源码里还有第五种 `bail` 模式（同步顺序、`isBailed` 即返回，`vendor/cordis/src/events.ts:32`、`events.ts:217-222`），当前只被内建事件 `internal/listener` 使用，未进入上面的公开四模式表。

## waterfall 契约：around-middleware

`ctx.waterfall` 是 around-middleware（`docs/cordis-primer.md:28-34`、`vendor/cordis/src/events.ts:234-243`）。DSH 的 `agent/*`、`tools/*`、`llm/stream`、`internal/*` 均以此为契约（`docs/architecture.md:84`）。

| 规则 | 语义 |
| --- | --- |
| 监听者收到 `(...args, next)` | `next` 是最内层的默认行为 |
| 调 `next()` | 委托给下一个服务，返回值向上传播 |
| 不调 `next()` 直接返回 | 短路（veto），下游监听者看不到 |
| `prepend: true` | 仅当监听者必须跑在普通注册之前才用（`docs/cordis-primer.md:32`） |
| 单决策事件 | 短路本身就是设计：拥有决策的策略监听者在持有该决策时直接返回，只标注/观察的监听者必须委托 |

协作式监听者通常改写一个共享的请求或决策对象再委托；也可以整体替换结果，替换之后下游只见替换值。写监听器时谨记 AGENTS.md 的硬规则：**waterfall 监听者必须调 `next()` 才委托，直接返回即短路**。

## 为什么"插件"是 DSH 的第一特色

三者的扩展面都叫「插件」，但性质不同（详见[对比研究](/comparison/)）：

| 维度 | DSH | Claude Code | Codex |
| --- | --- | --- | --- |
| 插件模型 | Cordis「一切皆插件 + 运行时自修改」 | 清单式插件（`.claude-plugin/plugin.json` 声明 commands/agents/skills/hooks/mcp，装到 `~/.claude/plugins`，经 marketplace 分发） | 实验性插件 |
| 运行时可变 | agent 能检查、定义、运行、停止、移除自己的插件 | 声明式、静态，运行时不会改写清单并热挂载 | 仍标注为实验性 |
| 插件在系统中的位置 | 运行时骨架本身（卸载即撤走其 effect） | 宿主程序上的一组可加载组件 | 宿主程序上的一组可加载组件 |

DSH 最尖锐的差异是**运行时自修改**：`packages/extensions/tool-cordis/src/index.ts:42-379` 暴露七个模型可见工具——`cordis_inspect_list` / `cordis_inspect_query` / `cordis_inspect_self` / `cordis_define` / `cordis_run` / `cordis_stop` / `cordis_undefine`，根 `package.json` 的 `demo:cordis` 脚本名即「the agent modifies its own runtime」。机制细节见[运行时自修改](/plugin-system/self-modification)。

## 深潜路线图

| 顺序 | 页面 | 回答的问题 |
| --- | --- | --- |
| 1 | 本页 | 插件体系是什么、为什么它是 DSH 的第一特色 |
| 2 | [Cordis 内核源码解析](/plugin-system/cordis) | `Context` / `Service` / 事件派发 / 生命周期 / 隔离 / vendored 18 条加固的源码级细节 |
| 3 | [组合、配置与作用域](/plugin-system/composition) | cordis.yml、profile/bundle/patch 分层、`isolate` realm 与逐会话 preset 组合 |
| 4 | [运行时自修改](/plugin-system/self-modification) | Host/Client 双半、`node:vm` 沙箱、`cordis_define`/`cordis_run` 的完整回路 |
