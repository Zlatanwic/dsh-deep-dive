# ctx.* 服务目录

本页是 DSH 全部 Cordis 服务的速查目录，整理自 `docs/capability-seams.md`（该文件由 `scripts/gen-doc-graphs.ts` 从 Cordis 服务声明自动生成，并带完整性守卫）。角色列含义：**seam** = 可替换能力接缝（Definition + Provider + Consumer 三角色齐全）；**core** = 核心脊柱服务（单一所有者、不可替换）；**bundle** = 组合/装配点。

想了解"接缝"方法论本身，先读[能力接缝与服务地图](/architecture/capability-seams)。

## 服务总表

| `ctx` key | 角色 | 拥有者包 | 实现包（Provider） | 主要直接消费者 | 一句话职责 |
| --- | --- | --- | --- | --- | --- |
| `ctx.attachments` | seam | `packages/attachment/attachment` | `attachment-local` | `host-runtime`、`llm-pi-ai` | 持久化二进制附件存储；host 在会话事件前提交已接受的图片，Provider 适配器把受权引用解析为 Provider 原生内容 |
| `ctx.llm` | seam | `packages/llm/llm` | `llm-deepseek`、`llm-pi-ai`、`llm-replay`(测试) | `agent-loop`、`compaction-basic` | LLM 适配器注册表；loop 与 compaction 调用与 Provider 无关的流式服务 |
| `ctx.tokenMeter` | core | `packages/llm/token-meter` | — | `compaction-basic` | 隔离的 per-session 回放折叠；压力消费者共享不可变修订版测量值 |
| `ctx.toolResultPruner` | core | `packages/compaction/compaction-tool-result-pruner` | — | `compaction-basic` | 在摘要压缩前，用可回放的单节点表面替换重写过大的工具结果 |
| `ctx.sessions` | core | `packages/core/session` | — | `agent-loop`、`agent`、`session-persistence`、`session-query`、`subagent-inprocess`、`invariants`、`message-feedback` | 只追加的 Session 实例库，发出持久会话事件流 |
| `ctx.invariants` | core | `packages/runtime-diagnostics/invariants` | — | `session`、`agent`、`scope`、`agent-loop` | 包级不变量注册表；服务负责选择、唯一性、子 fiber 与按包归因的失败 |
| `ctx.typert` | core | `packages/typert/registry` | — | `typert-loader`、`api-gateway` | 运行时类型注册表：插件直接注册 zod 贡献或经 typert-loader；网关消费调用描述符 |
| `ctx.typertGateway` | core | `packages/api/gateway` | — | — | 把生成的 Remote 描述符与活的 Cordis 服务关联，经共享 Connection RPC 载体暴露 unary 调用 |
| `ctx.sessionPersistence` | seam | `packages/session/session-persistence` | `session-persistence-jsonl`、`session-persistence-sqlite` | `agent-loop`、`tool-bash`、两个 hooks 桥、`session-query`、`message-feedback` | 持久化同一套 SessionEvent 词汇；应用在组合时选择后端 |
| `ctx.settings` | seam | `packages/settings/settings` | `settings-file` | `llm-deepseek`、`llm-pi-ai`、`apiproxy` | 用户设置：插件注册命名空间 schema 并解析分层值；LLM 适配器把自己的入口配置注册为用户区组合基座 |
| `ctx.credentials` | seam | `packages/credentials/credentials` | `credentials-local` | `llm-deepseek`、`llm-pi-ai`、`apiproxy` | 配置携带对秘密的**引用**，Provider 持有值；按操作解析，轮换凭据下一次请求即生效；web 网关暴露无值视图与只写存储 |
| `ctx.sessionTelemetry` | seam | `packages/session/session-telemetry` | `session-telemetry-otel` | —（输出离开进程） | 捕获、脱敏会话记录并交给一个后端 |
| `ctx.storage` | seam | `packages/storage/storage` | `storage-json`、`storage-sqlite` | `storage-domain` | 非会话存储枢纽：后端按名并存注册；domain 数据形态把类型化操作翻译成 KV 单元原语 |
| `ctx.storageDomain` | core | `packages/storage/storage-domain` | — | `workspace`、`message-feedback` | 等齐所有后端后发布一个生命周期绑定的领域形态服务 |
| `ctx.messageFeedback` | core | `packages/feedback/message-feedback` | — | — | 本地 per-assistant-message 反馈，生命周期与目标校验、逐项 CAS；不进入 Session 历史或遥测 |
| `ctx.workspaceRegistry` | core | `packages/workspace/workspace` | — | `apiproxy` | WorkspaceId 品牌记录；稳定 sessionIds 账户驱动 Host RPC 与 GUI 投影 |
| `ctx.sessionQuery` | seam | `packages/session-query/session-query` | `session-query-sqlite` | `session-reference`、`tool-session-query` | 会话读取/过滤/追踪；SQLite 后端加全文检索、排序、摘要与游标 |
| `ctx.sessionReferenceResolver` | core | `packages/context/session-reference` | — | — | 把有界的当前表面会话快照投影为持久的非可信消息上下文 |
| `ctx.sessionTitle` | seam | `packages/session/session-title` | `session-title-first-prompt-llm`、`session-title-all-prompts-llm` | — | 标题生成：确定性回退 + latest-title 折叠 + 唯一可选异步 Provider 注册 |
| `ctx.systemPrompt` | core | `packages/core/system-prompt` | — | `agent-loop`、`tools`、`tool-fs`、`tool-terminal`、`tool-web` | 为每个 step 收集提示词段与模型可见工具 schema |
| `ctx.tools` | core | `packages/core/tools` | — | `agent-loop`、`tool-ask-user`、`tool-bash`、`tool-cordis`、`tool-fs`、`tool-terminal`、`tool-skill`、`tool-subagent`、`tool-todo`、`tool-web` | 工具注册表 + 受守护的执行管线（pre 策略 → 单调 guard → around 派发 → post 策略 → 终局结果观察），并拥有 Code Mode 传输 |
| `ctx.userQuestions` | seam | `packages/interaction/user-questions` | — | `tool-ask-user` | 人类问答接缝；UI 前端提供活动的人类应答 Provider，tool-ask-user 在 ask() 承诺上暂停工具调用 |
| `ctx.planMode` | core | `packages/plan/plan-mode` | — | — | 计划模式：折叠日志化的 plan/mode 状态、在轮边界冲刷用户选择、注册 `/plan` |
| `ctx.agentPresets` | core | `packages/preset/agent-presets` | — | — | 发现可信/用户根目录下的 preset 目录，在 agent scope 下挂载一个 preset cordis.yml；拒绝永不激活或发布进根服务域的配置行 |
| `ctx.commands` | core | `packages/interaction/commands` | — | — | 人类斜杠命令注册表，不经模型即派发 |
| `ctx.sessionProjections` | core | `packages/session/session-projection` | — | `tool-todo`、`session-title`、`host-apiproxy` | 领域注册的状态驱动折叠单元；急切驱动维护 per-session watermark |
| `ctx.sessionProjectionCache` | core | `packages/session/session-projection-cache` | — | `host-apiproxy` | 每会话持久化检查点投影单元状态（节流 + turn/end/detach 强制点）；冷读阶梯 = 缓存行 + 持久化尾部重放，列表页永不载入全量日志 |
| `ctx.skills` | seam | `packages/skill/skill` | `skill-badge`、`skill-filesystem` | `tool-skill` | 合并 Provider 技能目录；tool-skill 渲染会话前缀目录并加载完整技能体 |
| `ctx.agents` | core | `packages/core/agent` | — | `agent-loop`、`acp`、`subagent-inprocess` | 活的 Agent 句柄库、create/resume 工厂接缝、进程内发起者传播 |
| `ctx.agentDefaultModel` | core | `packages/core/agent-default-model` | — | `headless`、`host-apiproxy` | 经 settings 分层默认 ModelSelection，直接与 Host 入口共享一个状态所有者 |
| `ctx.agentLoop` | bundle | `packages/core/agent-loop` | — | `agent-spine-demo` | 唯一的具体循环插件；扩展包依赖 `dsh-agent` 的事件与服务，而非此包 |
| `ctx.goals` | core | `packages/goal/goal` | — | — | 从会话日志折叠修订版目标状态；进程内延续激活（armed/disarmed） |
| `ctx.e2b` | core | `packages/e2b/e2b` | — | `fs-e2b`、`subprocess-e2b` | 一个共享 E2B SDK 句柄、远程工作目录与最终沙箱处置，让两个 E2B Provider 同住一个 Linux 运行时 |
| `ctx.subprocess` | seam | `packages/subprocess/subprocess` | `subprocess-local`、`subprocess-e2b` | `bash-local`、`bash-sandbox`、`terminal-bash`、`lsp-stdio`、`subagent-acp`、`subagent-codex`、`subagent-claude-code` | 进程坐标、树/会话生命周期、stdio 处置、终端机制与 kill 升级；bash 执行器、PTY 后端、LSP host、进程外子代理后端都经它 spawn |
| `ctx.shell` | seam | `packages/shell/shell` | `bash-local`、`bash-sandbox`、`pwsh-local` | `tool-bash`、`tool-pwsh`、两个 hooks 桥 | 模型可见 shell 工具与 hook 桥的消费接缝；换沙箱/远程/PowerShell 执行器不需要动它们 |
| `ctx.shellEnv` | core | `packages/shell/shell-env` | — | `tool-bash`、`tool-pwsh` | 插件声明 effect 作用域的 DSH_* 环境事实；每个 shell 工具每次执行收集一份受信快照 |
| `ctx.terminals` | seam | `packages/terminal/terminal` | `terminal-bash` | `tool-terminal` | 持久 PTY 会话注册表，拥有精确的 Agent 会话身份与清理；tool-terminal 暴露 owner 作用域模型工具 |
| `ctx.sandbox` | seam | `packages/sandbox/sandbox` | `sandbox-local` | `bash-sandbox`、`terminal-bash` | 消费者交出即将 spawn 的精确 argv；同世界后端按 per-call 策略包装并报告执行情况 |
| `ctx.sandboxPolicy` | core | `packages/sandbox/sandbox-policy` | — | `bash-sandbox`、`fs-sandbox`、`terminal-bash` | 部署默认模式 + 工作区根的唯一归属地；bash 与 fs 两个执行家族都读它，杜绝各自禁锢到不同根 |
| `ctx.approval` | seam | `packages/interaction/user-approval` | `acp`（桥接自己的 agent） | `tools`、`tool-bash` | 一次性权限决定经 `approval/request` waterfall 派发；应答者是监听器；缺席即失败关闭为 `unavailable` |
| `ctx.permissionPresets` | core | `packages/interaction/permission-presets` | — | — | 用户可见预设表（`workspace-write` / `danger-full-access`），捆绑沙箱模式与审批策略两个旋钮，切换即写 `permission/preset` 事件到两个旋钮事件 |
| `ctx.codeRuntime` | seam | `packages/code-runtime/code-runtime` | `code-runtime-worker` | `tools`（Code Mode） | 跑一个模型写的程序 + host 提供的异步绑定；后端按基质与语言区分 |
| `ctx.fs` | seam | `packages/fs/fs` | `fs-local`、`fs-sandbox`、`fs-e2b` | `tool-fs` | tool-fs 的读写改都经 ctx.fs；fs-sandbox 按共享沙箱模式设栅栏；fs-observation-policy 经 fs/* 事件门贡献观测状态检查 |
| `ctx.compaction` | seam | `packages/compaction/compaction` | `compaction-basic` | `compaction-basic` | 后端消费 step 后压力与 request-error 恢复事件；没有模型可见的 compact 工具 |
| `ctx.subagents` | seam | `packages/subagent/subagent` | `spawn-in-process`、`fork-in-process`、`acp`、`codex`、`claude-code`、`dsh-sdk` | `tool-subagent`、`tool-subagent-control`、`tool-ralph` | Provider 实现传输；服务还拥有可选 Activation 延续编排；tool-subagent 选一次性或可延续委派 |
| `ctx.jobs` | seam | `packages/jobs/jobs` | `jobs-local` | `tool-bash`、`tool-terminal`、`tool-subagent`、`tool-jobs` | 后台工作注册表：生产者（后台 bash、PTY 发送、子代理委派）登记在跑的工作；tool-jobs 是模型可见的读取/列表/kill 控制器 |
| `ctx.web` | seam | `packages/web/web` | `web-search-exa`、`web-search-perplexity`、`web-search-deepseek`、`web-fetch-http` | `tool-web` | 搜索与 fetch Provider 注册进一个 ctx.web；tool-web 拥有稳定的模型可见名字 |
| `ctx.spillStore` | seam | `packages/spill/spill` | `spill-local` | `spill-policy` | 后端保存过大的工具文本，返回模型可见的定位符 + 检索提示；spill-policy 是决定何时溢出的 tools/post-execute 消费者 |
| `ctx.directoryPicker` | seam | `packages/host/directory-picker` | `directory-picker-native`、`directory-picker-browse` | `apiproxy` | 工作区目录选择：native 开 OS 选择器；browse 提供列表/创建原语供应用内浏览器 |
| `ctx.webServer` | core | `packages/host/webserver` | — | `connection`、`modules`、`hmr` | 纯 `node:http` 载体：命名路由注册表、index 变换、静态 dist 回退 |
| `ctx.clientModules` | core | `packages/client/modules` | — | `hmr` | 从增量 `dsh.client` 扫描组装 `__DSH_BOOT__` 入口图，服务插件 bundle，通知重建/图变化订阅者 |
| `ctx.workflowEngine` | seam | `packages/workflow/workflow` | `workflow-worker-thread` | `tool-workflow`、`tool-ralph` | 每个上下文一个引擎（同 bash，无命名 Provider 注册表）；其 agent() 调用经 ctx.subagents 扇出 |
| `ctx.lsp` | seam | `packages/lsp/lsp` | `lsp-local` | `tool-lsp` | Provider 注册与选择 + 恰好四种操作的规范化查询；接缝不提供协议逃生舱 |
| `ctx.apiProxy` | core | `packages/host/apiproxy` | — | `connection` | 传输无关的 host 网关面：派发浏览器 API 调用；每条打开的 host 流订阅它转发的事件 |
| `ctx.dynamicCordisRunner` | core | `packages/extensions/cordis-host-runner` | — | `tool-cordis` | 内存定义注册表、host 半边的 vm 沙箱、request-run 往返；浏览器页经 remote 命名空间走线上同一服务 |
| `ctx.cordisInspect` | core | `packages/extensions/cordis-host-runner` | — | `tool-cordis` | 注册 host inspect Provider，镜像 client Provider 清单，经动态 Cordis 传输路由 client 查询 |

## 观察

- **纯 seam 数量远多于 core**：可替换点覆盖了 LLM、进程、文件系统、沙箱、持久化、遥测、web、技能、子代理、工作流引擎——这正是"一切皆插件"的落地形态。
- **少数 core 服务是脊柱**：`ctx.sessions`、`ctx.tools`、`ctx.systemPrompt`、`ctx.agents`、`ctx.agentLoop` 构成产品 API 脊柱，不可替换但可被事件与策略环绕。
- **`ctx.subprocess` 是"最忙"的 seam**：bash、PTY、LSP、以及 ACP/Codex/Claude Code 三个进程外子代理后端全部经它 spawn——换一个 Provider（如 E2B）即整体迁移执行世界。
- 完整的事件生产/消费关系见仓库内 `docs/event-producer-consumer.md`；本页的生成源 `docs/capability-seams.md` 同时包含 Mermaid 图。
