# 术语表

DSH 的领域词汇严格一词一义（canonical term），以下术语直接整理自 `docs/glossary.md` 并补充少量必要解释。术语后标注的是 DSH 的官方定义。

## capability-seam（能力接缝）

- **seam（接缝）** — 一种*可替换能力*，由三个角色组成：**Service Definition**（拥有 `ctx.<key>` 与词汇类型的 Cordis `Service`——抽象类如 `ShellExecutor`，或具体注册表如 `WebRuntime`，**绝不用 TypeScript `interface`**）、一个或多个 **Service Provider**、一个或多个注入该服务的 **Consumer**。典型例子：`packages/shell`（Definition）、`packages/shell/bash-local` / `bash-sandbox`（Provider）、`packages/shell/tool-bash`（Consumer）。
- 一个包可以身兼多个角色（如 `dsh-llm` 同时是 Definition 与 Consumer）；**单独一个角色不构成接缝**。详见[能力接缝与服务地图](/architecture/capability-seams)。

## agent-scope（Agent 作用域）

- **scope（作用域）** — 按 Agent 注册的单元：一个贡献（工具、提示词段、变量、限制、监听器）要么**全局**（所有 agent 可见），要么**scoped**（恰好属于一个 scope key）。只有两层、扁平：scoped 注册不向下继承给子代理；子树行为用 lineage 数据表达，而非 scope 结构。
- **scope key** — scope 的标识，按对象身份比较。DSH 惯例：一个活着的 agent 就是自己 scope 的 key。
- **agent context（`agent.ctx`）** — 该 agent 的 scoped 上下文；通过它注册的贡献既是 scope 可见的也是 scope 生命周期的（一个事实驱动两者），其上的监听器参与该 agent 的 scope 过滤派发。
- **scope carrier** — scope 过滤派发携带的 `thisArg`；过滤器放行未标记的监听器 + 主体自己的监听器。
- **scoped dispatch（过滤派发规则）** — 关于某 agent 活动的事件，带着该 agent 的 carrier 派发；关于注册表本身的事件（如"一个工具被添加"）保持不过滤。
- **shadowing（遮蔽）** — 同名就近取胜：scoped 工具/提示词段/变量在该 scope 内替换同名的全局版本。这就是 per-agent persona 与 per-agent 工具变体的机制。
- **restriction / scope-local registration** — 限制（`tools.restrict`）按交集过滤某个 scope 的全局工具集；scope 本地注册在过滤之后合并。被过滤掉的全局工具在提示词中消失、执行也被拒绝，与不存在无异。
- **setup window（装配窗口）** — 创建者组装 agent scoped 世界的槽位（`CreateAgentOptions.setup`）：scope 与 agent 对象已存在、但 agent/session 尚未发布之前。装配只注册，不驱动 agent。
- **lineage（谱系）** — 父子事实以数据承载（`parentSession`、持久化的 `delegationDepth`、运行时 `subagentDepth`）；永不改变可见性。

## goal（目标）

- **goal** — 附着在既有会话上的一个持久完成目标，带修订号与 `active` / `paused` / `blocked` / `complete` 相位以及 goal-round 上限；`blocked` 保留策略代码与解释。goal 是**状态**，不是调度器或独立会话；会话日志仍是其事实来源。
- **goal round** — 为当前 goal 准入的一轮延续。同一会话中不相关的人类轮次不消耗 goal-round 额度。
- **goal activation** — 进程内许可，控制延续消费者能否再准入一个 goal round。只有 `armed` / `disarmed` 两态；故意不进入持久化回放，因此 resume 与 fork 需要一次经人类授权的 resume 变更（`/goal` 命令或模型工具）。

## human command（人类命令）

- **human command** — 以斜杠开头、由面向人类的适配器经 `ctx.commands` 解释执行的指令，**不成为模型消息**。与模型可见工具、以及经 `ctx.shell` 的 shell 执行均不同。
- **command plane（命令面）** — 发现、解析、派发、取消与结果渲染，由 UI 适配器与命令插件拥有。命令输出是 UI 状态，除非处理器另行修改持久领域。
- **goal command** — `dsh-command-goal` 贡献的 `/goal` 命令。

## loop hierarchy（循环层级）

- **turn（轮）** — 一次对已准入输入的整体排空，以模型与工具停止或终局策略介入为结束。
- **step（步）** — 一次模型请求 + 其响应引发的工具执行；一轮包含零到多个 step。
- **round** — 包裹一轮的外层策略迭代，如 goal round 或一次 fresh-agent Ralph 尝试。round 计数属于该策略，不统计会话中的每一轮。

## Ralph

- **Ralph loop** — 朝一个不可变目标的一次前台 fresh-agent workflow 运行。它是用 workflow 与 subagent 原语组合出的模型可见工具策略，**不是**同会话 goal、agent-loop 模式、调度器或通用 workflow 脚本功能。
- **Ralph round** — Ralph loop 中的一个 fresh 子会话。子会话拿不到父会话或此前子会话的对话种子；跨轮状态只靠共享工作区 + 一份有界的 Ralph handoff 传递。
- **Ralph handoff** — 从一轮 Ralph 传给下一轮的规范化有界结构化报告（状态、摘要、证据、下一步、阻塞文本）。它补充共享工作区，而非取代其权威地位。

## 其他常用词

| 词 | 含义 |
| --- | --- |
| **profile** | 存于 Harness home 的命名组合：列出其堆叠的 bundles、持有树外插件安装、保存用户自己的 `cordis.patch.yml`。`web` 与 `headless` 随仓库附带。 |
| **bundle** | Cordis 配置行 + 所挂载代码的分发格式，`package.json` 中 `dsh.bundle` 字段指向 patch 文件。`dsh-base` 是每个 profile 的第一层。 |
| **patch（补丁层）** | 按行 id 整体替换某行配置或插入新行；按 profile 内 bundle 顺序 → profile patch → home patch → `--patch` 覆盖逐层施加。 |
| **face（编译面）** | host 与 client 两个 TypeScript 编译面：静态门禁与测试经 tsconfig paths 解析到 `src`；消费 `lib/` 的产物门禁声明其依赖。 |
| **waterfall** | Cordis 的 around-middleware 派发模式；监听器收到 `(...args, next)`，调用 `next()` 委托，直接 return 即短路（见[Cordis 内核](/plugin-system/cordis)）。 |
| **SessionEventMap** | 会话事件类型经 TypeScript 声明合并扩展的映射；默认 required-on-read，未知类型的构建会拒绝读取该日志（除非事件带 `ignorable: true` 信封）。 |
| **Branded\<B\>** | 跨边界不透明 id 的品牌类型（`dsh-brand`），绝不用裸 `string`。 |
| **Agent Note** | `.agents/notes/` 下的决策记录：为什么、放弃了什么、如何验证；`implemented/` 描述已落地的现实（现在时），归档的笔记冻结、不再是当前权威。 |
