# 组件地图

本页是 DeepSeek Harness 全仓库 219 个 npm 包的组件地图：先给 50 个包组的导航表，再按组列出 219 包的一句话职责，最后是读图顺序建议。

## 导航表（50 个包组）

| 包组 | 包数 | 一句话职责 | 详解页面 |
|---|---|---|---|
| core | 8 | Agent 骨架（session/system-prompt/tools/agent/loop） | [核心骨架](/components/core) |
| shell | 9 | bash 执行器 seam（Definition/local、pwsh Provider、工具） | [执行能力](/components/execution) |
| subprocess | 2 | 子进程能力 seam + 本地 provider | [执行能力](/components/execution) |
| terminal | 3 | 持久 PTY 会话 + bash 后端 + 六个工具 | [执行能力](/components/execution) |
| e2b | 3 | E2B 沙箱（生命周期 + fs/subprocess 适配器） | [执行能力](/components/execution) |
| code-runtime | 2 | 代码执行 seam + worker-thread 实现 | [执行能力](/components/execution) |
| sandbox | 4 | 进程沙箱（bwrap/landlock/seatbelt/ACL + 策略） | [执行能力](/components/execution) |
| fs | 7 | 文件系统 seam + 策略 + 读写/搜索工具 | [执行能力](/components/execution) |
| workspace | 1 | workspace 注册表（`ctx.workspaceRegistry`） | [执行能力](/components/execution) |
| llm | 5 | LLM 能力（接口 + Provider + retry + token 计量） | [智能能力](/components/intelligence) |
| lsp | 3 | LSP 能力 + stdio provider + 工具 | [智能能力](/components/intelligence) |
| mcp | 1 | MCP 客户端桥 | [智能能力](/components/intelligence) |
| web | 6 | web 能力（search/fetch provider + 工具） | [智能能力](/components/intelligence) |
| skill | 4 | 技能注册表 + 本地实现 + 工具 | [智能能力](/components/intelligence) |
| compaction | 4 | 压缩能力 + provider + 命令/剪枝 | [智能能力](/components/intelligence) |
| subagent | 11 | 子代理（seam + provider + 委派工具） | [编排与委派](/components/orchestration) |
| workflow | 4 | workflow 能力 + worker-thread 引擎 + 工具 | [编排与委派](/components/orchestration) |
| schedule | 1 | agent 级持久化定时提醒 | [编排与委派](/components/orchestration) |
| jobs | 3 | 后台任务注册表 + 控制工具 | [编排与委派](/components/orchestration) |
| todo | 1 | `todo_write` 工具 | [编排与委派](/components/orchestration) |
| goal | 4 | same-session goal + round driver + 工具 | [编排与委派](/components/orchestration) |
| interaction | 5 | 审批/交互、权限预设、命令、ask-user | [交互与安全](/components/interaction) |
| guard | 2 | loop 卫生 + 工具超时策略 | [交互与安全](/components/interaction) |
| hooks | 3 | Claude Code/Codex hook 桥 + 线协议 | [交互与安全](/components/interaction) |
| acp | 1 | 自动化 Agent Client Protocol server | [交互与安全](/components/interaction) |
| attachment | 2 | 不可变附件存储 + local 实现 | [交互与安全](/components/interaction) |
| credentials | 2 | 凭据引用 + env/.env provider | [交互与安全](/components/interaction) |
| settings | 2 | 用户设置 + file provider | [交互与安全](/components/interaction) |
| plan | 1 | 日志化的 plan mode | [交互与安全](/components/interaction) |
| feedback | 2 | 会话/消息反馈 + 命令 | [交互与安全](/components/interaction) |
| context | 4 | 请求上下文（AGENTS.md/time/tmux/引用） | [交互与安全](/components/interaction) |
| api | 2 | 远程 BFF 组装 + Typert RPC 网关 | [API / SDK / Typert / Host](/components/api-sdk) |
| sdk | 3 | JSON-RPC 协议 + server + TS 客户端 | [API / SDK / Typert / Host](/components/api-sdk) |
| typert | 4 | 类型图生成器 + loader + 注册表 + 协议 | [API / SDK / Typert / Host](/components/api-sdk) |
| host | 8 | Web GUI host（webserver/apiproxy/目录/清单/静态） | [API / SDK / Typert / Host](/components/api-sdk) |
| boot | 2 | app-bin 引导胶水（.env/loader/snapshot） | [API / SDK / Typert / Host](/components/api-sdk) |
| client | 39 | Web 客户端（runtime/modules/connection + ui-* 面） | [客户端与 Web 前端](/components/frontend) |
| session | 13 | 持久会话数据（持久化/投影/标题/遥测） | [会话日志与持久化](/architecture/sessions) |
| storage | 4 | 存储 hub + domain 数据形态 | [会话日志与持久化](/architecture/sessions) |
| session-query | 4 | 会话查询（FTS5 + 导出 + 工具） | [会话日志与持久化](/architecture/sessions) |
| spill | 3 | 溢出存储 + 结果溢出策略 | [会话日志与持久化](/architecture/sessions) |
| identity | 1 | 匿名用户身份 | [会话日志与持久化](/architecture/sessions) |
| bundle | 3 | `dsh --profile` patch-layer bundle | [插件体系](/plugin-system/) |
| preset | 2 | preset cordis.yml 每会话组合 | [插件体系](/plugin-system/) |
| extensions | 4 | 动态双半插件包 + 自修改工具 | [插件体系](/plugin-system/) |
| runtime-diagnostics | 1 | 运行时不变量注册表 | [工程化](/engineering) |
| util | 7 | 零依赖工具（brand/atomic-write/timeout） | [工程化](/engineering) |
| test-support | 6 | 测试基础设施（快照/replay/mock） | [工程化](/engineering) |
| examples | 3 | 演示 bundle（agent-spine/ACP/JSON-RPC） | [工程化](/engineering) |
| python / native | — | Python SDK 与 Landlock（顶层，不在 219 包内） | [Python SDK 与 Landlock](/components/python-native) |

## 全部 219 包一句话职责

### acp（1）

| 包 | 职责 |
|---|---|
| dsh-acp | 自动化 ACP server（JSON-RPC stdio 驱动 agent） |

### api（2）

| 包 | 职责 |
|---|---|
| dsh-api-gateway | Typert Remote Host 调度器 + Client API 端点 |
| dsh-api-remotes | 远程 BFF 组装 + Host Agent/Session 查找策略 |

### attachment（2）

| 包 | 职责 |
|---|---|
| dsh-attachment | 不可变附件存储 seam |
| dsh-attachment-local | 内容寻址 DSH_HOME 附件存储 |

### boot（2）

| 包 | 职责 |
|---|---|
| dsh-app-boot | app bin 引导胶水（.env/Loader/snapshot） |
| dsh-cmdline | 不可变命令行交接（launcher → app） |

### bundle（3）

| 包 | 职责 |
|---|---|
| dsh-base | 共享 core profile bundle（首个 patch 层） |
| dsh-headless | 一次性 bundle（core Agent/Session runner） |
| dsh-web-app | 浏览器面 bundle（web patch 层 + 胶水） |

### client（39）

| 包 | 职责 |
|---|---|
| dsh-client-connection | HTTP up / WebSocket down 客户端 + 重连 |
| dsh-client-hmr | dev 热重载驱动 |
| dsh-client-locale | zh/en 语言插件 + 类型化字典 |
| dsh-client-modules | 模块系统双面（`__DSH_BOOT__` 图 / lazy-CJS） |
| dsh-client-runtime | SlotRegistry、SessionRuntime |
| dsh-client-schema-form | 设置编辑器 schema/draft 模型 |
| dsh-client-ui-agent-preset | agent-preset 面 + 组合编辑器 |
| dsh-client-ui-attachment | 附件 React atom |
| dsh-client-ui-commands | 命令面（'/' 源、popupSelect） |
| dsh-client-ui-conversation | 对话域（chat flow + composer） |
| dsh-client-ui-deliverables | 产物文件 turn tail 与引用 |
| dsh-client-ui-directory-picker-browse | 应用内目录浏览面 |
| dsh-client-ui-directory-picker-native | 原生目录选择器面（renderless） |
| dsh-client-ui-goal | 会话 goal 面（GoalBar） |
| dsh-client-ui-input-trigger | '/' 与 '@' 触发管线 |
| dsh-client-ui-jobs | 会话头后台任务列表 |
| dsh-client-ui-layout | 三列 AppFrame + `ctx.layout` |
| dsh-client-ui-message-feedback | 逐消息反馈控件 |
| dsh-client-ui-model-selection | /model popupSelect |
| dsh-client-ui-permission-presets | 权限预设面 |
| dsh-client-ui-plan | plan-mode composer 控件 |
| dsh-client-ui-primitives | 纯 React atom |
| dsh-client-ui-settings-general | General 设置 + onboarding |
| dsh-client-ui-settings-models | 模型设置 + 共享对话框 |
| dsh-client-ui-settings-plugin-inventory | 只读 Loader 清单 tab |
| dsh-client-ui-settings-plugins | 插件设置段 |
| dsh-client-ui-settings | 设置域基础插件 |
| dsh-client-ui-sidebar | 会话树 + 搜索 + 分组 |
| dsh-client-ui-skill | skill 引用 + 工具行 |
| dsh-client-ui-slots | Slot 注册表纯核心 |
| dsh-client-ui-subagent | 子代理目录 + 续作路由 |
| dsh-client-ui-theme | 主题插件（ThemeRuntime + token） |
| dsh-client-ui-tool | 工具调用树渲染器 |
| dsh-client-ui-trajectory | 轨迹账本 + 时序总览 |
| dsh-client-ui-user-questions | `ask_user_question` 面 |
| dsh-client-ui-workflow-run | workflow-run 节点 |
| dsh-client-ui-workspace | 工作区选择器 |
| dsh-client-web-react | React 胶水（createSlotRenderer/useInvoke） |
| dsh-client-web | Web shell 内核（bootWebShell） |

### code-runtime（2）

| 包 | 职责 |
|---|---|
| dsh-code-runtime | 抽象代码执行 seam（`ctx.codeRuntime`） |
| dsh-code-runtime-worker-thread | worker-thread 实现 |

### compaction（4）

| 包 | 职责 |
|---|---|
| dsh-compaction | 压缩服务 seam（`ctx.compaction`） |
| dsh-compaction-basic | token-meter 策略 + LLM 摘要后端 |
| dsh-compaction-tool-result-pruner | 免模型工具结果剪枝 |
| dsh-command-compact | 会话压缩 slash 命令 |

### context（4）

| 包 | 职责 |
|---|---|
| dsh-agent-instructions | AGENTS.md/CLAUDE.md 指令加载器 |
| dsh-session-reference | 跨会话引用 + 不可信模型上下文 |
| dsh-time-context | 当前时间/耗时 per-step 上下文 |
| dsh-tmux-context | tmux 位置 per-step 上下文 |

### core（8）

| 包 | 职责 |
|---|---|
| dsh-session | 事件源会话存储（append-only 日志 + 内存 store） |
| dsh-system-prompt | 系统提示词组装注册表 |
| dsh-tools | 工具注册表 + 守卫式执行管线 |
| dsh-agent | `Agent` 接口、registry、initiator scope、事件词表 |
| dsh-agent-loop | 实现 `Agent` 接口的默认 driver |
| dsh-scope | per-agent scoped-registration 原语 |
| dsh-agent-default-model | 无显式 model 的默认模型选择 |
| dsh-agent-tool-presentation | presentation 选择器（Code Mode/native/both） |

### credentials（2）

| 包 | 职责 |
|---|---|
| dsh-credentials | 凭据 seam（`ctx.credentials`） |
| dsh-credentials-local | `$DSH_HOME/.env` 文件凭据 provider |

### e2b（3）

| 包 | 职责 |
|---|---|
| dsh-e2b | 共享 E2B 沙箱生命周期 |
| dsh-fs-e2b | E2B 文件系统实现 |
| dsh-subprocess-e2b | E2B 子进程实现 |

### examples（3）

| 包 | 职责 |
|---|---|
| dsh-acp-demo | ACP 自动化 server app |
| dsh-agent-spine-demo | 默认 executor-less/UI-less spine |
| dsh-sdk-jsonrpc-demo | stdio JSON-RPC SDK bin |

### extensions（4）

| 包 | 职责 |
|---|---|
| dsh-cordis-client-runner | 双半插件包的浏览器半 |
| dsh-cordis-host-runner | 动态包定义注册表 + host 半 |
| dsh-tool-cordis | 自指 cordis 工具集（挂载/卸载插件） |
| dsh-client-ui-cordis | `cordis_define` 工具卡片 |

### feedback（2）

| 包 | 职责 |
|---|---|
| dsh-command-feedback | 仅日志会话反馈 + slash 命令 |
| dsh-message-feedback | 逐消息评分与 note sidecar |

### fs（7）

| 包 | 职责 |
|---|---|
| dsh-fs | 文件系统 seam（`ctx.fs`） |
| dsh-fs-local | 本地实现 |
| dsh-fs-observation-policy | 文件上下文策略（版本守卫写） |
| dsh-fs-sandbox | 沙箱实现（按 mode 栅栏写/编辑） |
| dsh-tool-fs | read/write/edit 工具 |
| dsh-tool-fs-search | glob/grep 工具（ripgrep） |
| dsh-tool-str-replace-editor | view/create/replace/insert 工具 |

### goal（4）

| 包 | 职责 |
|---|---|
| dsh-goal | 事件源 same-session goal 状态服务 |
| dsh-goal-round-driver | race-fenced goal-round driver |
| dsh-command-goal | goal slash 命令 |
| dsh-tool-goal | goal 工具（授权检查） |

### guard（2）

| 包 | 职责 |
|---|---|
| dsh-repeat-tool-reminder | 重复工具调用 guard |
| dsh-tool-call-timeout-policy | 工具超时策略（`TOOL_TIMEOUT`） |

### hooks（3）

| 包 | 职责 |
|---|---|
| dsh-hook-protocol | 共享 hook 线协议（matcher/codec/merge） |
| dsh-hooks-claude-code | Claude Code hooks.json 桥 |
| dsh-hooks-codex | Codex hooks.json 桥 |

### host（8）

| 包 | 职责 |
|---|---|
| dsh-host-apiproxy | API 网关（`ctx.apiProxy`） |
| dsh-host-directory-picker | 目录选择 seam（`ctx.directoryPicker`） |
| dsh-host-directory-picker-auto | 自适应目录选择器 |
| dsh-host-directory-picker-browse | 应用内浏览后端 |
| dsh-host-directory-picker-native | 原生 OS chooser 后端 |
| dsh-host-frontend-static | SPA dist server |
| dsh-host-plugin-inventory | 只读插件状态投影 |
| dsh-host-webserver | Web 路由注册插件 |

### identity（1）

| 包 | 职责 |
|---|---|
| dsh-anonymous-user-id | 共享匿名用户身份 |

### interaction（5）

| 包 | 职责 |
|---|---|
| dsh-commands | 人类命令注册表 |
| dsh-permission-presets | 权限预设（`ctx.permissionPresets`） |
| dsh-tool-ask-user | `ask_user_question` 工具 |
| dsh-user-approval | 用户审批 seam（`ctx.approval`） |
| dsh-user-questions | 用户提问 seam（`ctx.userQuestions`） |

### jobs（3）

| 包 | 职责 |
|---|---|
| dsh-jobs | 后台任务注册表（`ctx.jobs`） |
| dsh-jobs-local | 进程本地实现 |
| dsh-tool-jobs | job_output/job_list/job_kill 工具 |

### llm（5）

| 包 | 职责 |
|---|---|
| dsh-llm | provider 中立 LLM 服务接口 |
| dsh-llm-deepseek | DeepSeek chat-completions 适配器 |
| dsh-llm-pi-ai | pi-ai 后端 DeepSeek 适配器 |
| dsh-llm-retry | provider 路由重试策略 |
| dsh-token-meter | 可回放 token 计量（`ctx.tokenMeter`） |

### lsp（3）

| 包 | 职责 |
|---|---|
| dsh-lsp | LSP seam（`ctx.lsp`） |
| dsh-lsp-stdio | 通用 stdio language-server provider |
| dsh-tool-lsp | 只读 lsp 工具（四操作） |

### mcp（1）

| 包 | 职责 |
|---|---|
| dsh-mcp-client | MCP 客户端桥（工具注册到 `ctx.tools`） |

### plan（1）

| 包 | 职责 |
|---|---|
| dsh-plan-mode | 日志化 per-agent plan mode |

### preset（2）

| 包 | 职责 |
|---|---|
| dsh-agent-presets | 从 preset cordis.yml 做每会话组合 |
| dsh-persona | 组合署名的部署 persona 段 |

### runtime-diagnostics（1）

| 包 | 职责 |
|---|---|
| dsh-invariants | 包拥有的运行时不变量注册表 |

### sandbox（4）

| 包 | 职责 |
|---|---|
| dsh-sandbox | 进程沙箱 seam（`ctx.sandbox`） |
| dsh-sandbox-local | 本地后端（bwrap/landlock/seatbelt/ACL） |
| dsh-sandbox-policy | 每调用沙箱策略解析器 |
| dsh-sandbox-windows-acl | Windows ACL 写限制后端 |

### schedule（1）

| 包 | 职责 |
|---|---|
| dsh-schedule | agent 级持久化 after/at/fixed-rate 提醒 |

### sdk（3）

| 包 | 职责 |
|---|---|
| dsh-sdk-protocol | 线协议（JSON-RPC stdio + 命名类型） |
| dsh-sdk-jsonrpc-server | stdio JSON-RPC server 插件 |
| dsh-sdk-client | TS 客户端 SDK |

### session-query（4）

| 包 | 职责 |
|---|---|
| dsh-session-query | 会话查询服务契约 |
| dsh-session-query-sqlite | SQLite FTS5 搜索后端 |
| dsh-session-log-export | Web 日志导出命令 |
| dsh-tool-session-query | 工作区授权的历史搜索工具 |

### session（13）

| 包 | 职责 |
|---|---|
| dsh-session-persistence | 持久化 seam（`ctx.sessionPersistence`） |
| dsh-session-persistence-jsonl | JSONL 后端 |
| dsh-session-persistence-sqlite | SQLite 后端 |
| dsh-session-checkpoint-policy | 语义持久性检查点 |
| dsh-session-projection | 投影 seam（`ctx.sessionProjections`） |
| dsh-session-projection-cache | 投影缓存（`ctx.sessionProjectionCache`） |
| dsh-session-stats | 对话计数/墙钟投影 |
| dsh-session-telemetry | 遥测 seam（捕获/投影/脱敏） |
| dsh-session-telemetry-otel | OpenTelemetry 后端 |
| dsh-session-title | 会话标题服务 + provider 注册表 |
| dsh-session-title-llm | 标题 LLM 生成策略 |
| dsh-session-title-first-prompt-llm | 首消息 LLM 标题 provider |
| dsh-session-title-all-prompts-llm | 全消息 LLM 标题 provider |

### settings（2）

| 包 | 职责 |
|---|---|
| dsh-settings | 用户设置 seam（`ctx.settings`） |
| dsh-settings-file | settings.yaml 文件后端 |

### shell（9）

| 包 | 职责 |
|---|---|
| dsh-shell | bash 执行器 seam（`ctx.shell`） |
| dsh-shell-env | 托管 `DSH_*` 环境注册表 |
| dsh-bash-local | 本地 subprocess bash 实现 |
| dsh-bash-sandbox | 经 `ctx.sandbox` 的 bash 实现 |
| dsh-pwsh-local | 本地 PowerShell 实现 |
| dsh-pwsh-sandbox | 沙箱 PowerShell 实现 |
| dsh-tool-bash | bash 工具（background job + 升级） |
| dsh-tool-bash-persistent | 持久 Bash 工具（PTY 服务） |
| dsh-tool-pwsh | pwsh 工具 |

### skill（4）

| 包 | 职责 |
|---|---|
| dsh-skill | 技能提供注册表 |
| dsh-skill-filesystem | 本地文件系统技能 provider |
| dsh-skill-badge | badge 技能 provider |
| dsh-tool-skill | 技能加载工具 |

### spill（3）

| 包 | 职责 |
|---|---|
| dsh-spill | 溢出存储 seam（`ctx.spillStore`） |
| dsh-spill-local | 本地实现 |
| dsh-spill-policy | 工具结果溢出策略 |

### storage（4）

| 包 | 职责 |
|---|---|
| dsh-storage | 存储 hub（`ctx.storage`） |
| dsh-storage-domain | 领域数据形态（schema 校验 KV 域） |
| dsh-storage-json | JSON 文件 KV 后端 |
| dsh-storage-sqlite | SQLite 后端（kv facet） |

### subagent（11）

| 包 | 职责 |
|---|---|
| dsh-subagent | 子代理 seam（`ctx.subagents`） |
| dsh-subagent-in-process-driver | in-process run driver |
| dsh-subagent-spawn-in-process | spawn 后端（全新子 agent） |
| dsh-subagent-fork-in-process | fork 后端（父日志前缀 seed） |
| dsh-subagent-acp | out-of-process ACP 后端 |
| dsh-subagent-dsh-sdk | out-of-process SDK 后端 |
| dsh-subagent-claude-code | 一次性 Claude Code provider |
| dsh-subagent-codex | 一次性 Codex provider |
| dsh-tool-subagent | 子代理委派工具 |
| dsh-tool-subagent-control | send_message/interrupt/list 工具 |
| dsh-tool-subagent-report | 子作用域 report 工具 |

### subprocess（2）

| 包 | 职责 |
|---|---|
| dsh-subprocess | 子进程 seam（`ctx.subprocess`） |
| dsh-subprocess-local | 本地实现 |

### terminal（3）

| 包 | 职责 |
|---|---|
| dsh-terminal | 持久 PTY 会话 seam |
| dsh-terminal-bash | 持久 shell PTY 后端 |
| dsh-tool-terminal | 六个持久 PTY 工具 |

### test-support（6）

| 包 | 职责 |
|---|---|
| dsh-acp-snapshot | ACP 快照 kit |
| dsh-agent-loop-testkit | agent-loop 测试挂载 |
| dsh-client-test-runtime | jsdom slot 测试运行时 |
| dsh-llm-mock-server | HTTP/SSE 故障 mock server |
| dsh-llm-replay | replay LLM 插件（keyless 快照） |
| dsh-loader-smoke | Loader 冒烟 harness |

### todo（1）

| 包 | 职责 |
|---|---|
| dsh-tool-todo | `todo_write` 工具 |

### typert（4）

| 包 | 职责 |
|---|---|
| dsh-typert-protocol | Remote 元数据 + provider 协议 |
| dsh-typert-generator | TS 项目分析器 + artifact 生成器 |
| dsh-typert-loader | 生成包贡献的 Loader 集成 |
| dsh-typert-registry | 反射与 Zod schema 运行时注册表 |

### util（7）

| 包 | 职责 |
|---|---|
| dsh-brand | `Branded<B>` nominal-typing 原语 |
| dsh-atomic-write | 原子文件替换（`writeFileAtomic`） |
| dsh-home-paths | 文件系统路径 helper |
| dsh-launch-environment | 不可变启动环境记录 |
| dsh-native-command | 无 shell execFile runner |
| dsh-output-retention | 有界保留原语 |
| dsh-timeout | timeout/deadline 原语 |

### web（6）

| 包 | 职责 |
|---|---|
| dsh-web | web 访问 seam（`ctx.web`） |
| dsh-web-fetch-http | 匿名公共 HTTP(S) fetch provider |
| dsh-web-search-deepseek | DeepSeek 搜索 provider |
| dsh-web-search-exa | Exa 搜索 provider |
| dsh-web-search-perplexity | Perplexity 搜索 provider |
| dsh-tool-web | web_search/web_fetch 工具 |

### workflow（4）

| 包 | 职责 |
|---|---|
| dsh-workflow | workflow seam（`ctx.workflowEngine`） |
| dsh-workflow-worker-thread | worker-thread 引擎 |
| dsh-tool-workflow | workflow 工具（JS 编排脚本） |
| dsh-tool-ralph | fresh-agent Ralph loop 工具 |

### workspace（1）

| 包 | 职责 |
|---|---|
| dsh-workspace | 持久化 workspace 注册表（`ctx.workspaceRegistry`） |

## 读图顺序建议

1. 先读 [核心骨架](/components/core)，弄清 `Session` 事件日志、系统提示词组装、工具管线与主循环。
2. 再读 [一轮的生命周期](/architecture/turn-flow)，把 core 部件串成一次请求的端到端流程。
3. 按依赖顺序读 [执行能力](/components/execution) → [智能能力](/components/intelligence) → [编排与委派](/components/orchestration)。
4. 读 [交互与安全](/components/interaction) 与 [会话日志与持久化](/architecture/sessions)。
5. 读 [API / SDK / Typert / Host](/components/api-sdk) 与 [客户端与 Web 前端](/components/frontend)。
6. 最后读 [插件体系](/plugin-system/)、[Python SDK 与 Landlock](/components/python-native) 与 [工程化](/engineering)。
7. 查具体服务或包用 [ctx.* 服务目录](/appendix/service-catalog) 与 [包速查索引](/appendix/packages-index)。
