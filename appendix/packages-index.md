# 包速查索引

本页索引 `packages/` 下全部 219 个包，按包组列出；职责一句话整理自 raw 深潜报告的「包清单表」，「—」表示暂无资料。完整目录结构与各包组描述见[组件地图](/components/)。

包名省略 `@deepseek-ai/` scope；`client`、`host` 组前缀分别为 `dsh-client-`、`dsh-host-`。个别目录名 ≠ npm 名（如 `guard/timeout-policy` 实为 `dsh-tool-call-timeout-policy`），以表内包名为准。

## 核心、装配与协议

### core

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-session` | 事件源会话日志（append-only 事件 + 内存 store） |
| `dsh-system-prompt` | prompt-section 与 tool-schema 组装注册表 |
| `dsh-tools` | 工具注册表 + 守卫式执行管线 |
| `dsh-agent` | Agent 接口、live registry、事件词表 |
| `dsh-agent-loop` | 实现 Agent 接口的默认 driver |
| `dsh-scope` | per-agent scoped-registration 原语（纯库） |
| `dsh-agent-default-model` | 无显式 model 时的默认模型选择 |
| `dsh-agent-tool-presentation` | 工具 presentation 选择器（Code Mode/native/both） |

### boot

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-app-boot` | app bin 共享 boot 胶水 |
| `dsh-cmdline` | 命令行与 appExit 服务 |

### bundle

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-base` | 共享核心 profile bundle |
| `dsh-headless` | 一次性直驱 Agent runner |
| `dsh-web-app` | 浏览器表面 bundle 胶水插件 |

### preset

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-agent-presets` | 每 session 从 preset cordis.yml 组合插件集 |
| `dsh-persona` | 作用域 persona 行 |

### api

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-api-gateway` | Host 端 Typert 分发 + Client 端 `ctx.remote` |
| `dsh-api-remotes` | identity 策略 + 显式 `$mount` Remote |

### typert

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-typert-protocol` | 装饰器、Gateway 绑定、协议 map |
| `dsh-typert-generator` | 构建期分析 `ts.Program` 生成工件 |
| `dsh-typert-registry` | 运行时注册表（schema/反射/invocation） |
| `dsh-typert-loader` | 自动 import `./typert` 注册进 `ctx.typert` |

### sdk

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-sdk-protocol` | stdio JSON-RPC 线协议 |
| `dsh-sdk-jsonrpc-server` | JSON-RPC→Cordis 服务端插件 |
| `dsh-sdk-client` | TS 客户端：spawn 子进程 + 高层 API |

## 能力接缝（Definition / Provider / Consumer）

### llm

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-llm` | LLM 接缝 Definition + Consumer 词汇 |
| `dsh-llm-deepseek` | DeepSeek 官方路由 Provider |
| `dsh-llm-pi-ai` | 多路由 pi-ai Provider |
| `dsh-llm-retry` | `request-error` 恢复层 Consumer |
| `dsh-token-meter` | token 计量 core 服务 |

### e2b

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-e2b` | E2B 沙箱生命周期 owner |
| `dsh-fs-e2b` | E2B 上的 FS Provider |
| `dsh-subprocess-e2b` | E2B 上的 subprocess Provider |

### shell

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-shell` | shell 接缝 Definition（`ctx.shell`） |
| `dsh-shell-env` | 托管 `DSH_*` 环境注册表 |
| `dsh-bash-local` | 本地 bash Provider |
| `dsh-bash-sandbox` | 经 `ctx.sandbox` 包装的 Provider |
| `dsh-pwsh-local` | PowerShell 本地 Provider |
| `dsh-pwsh-sandbox` | PowerShell 沙箱 Provider |
| `dsh-tool-bash` | bash 工具（含后台 job） |
| `dsh-tool-bash-persistent` | 持久 bash 会话工具 |
| `dsh-tool-pwsh` | PowerShell 工具 |

### subprocess

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-subprocess` | subprocess 接缝 Definition |
| `dsh-subprocess-local` | 本地 Provider（node-pty） |

### terminal

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-terminal` | 持久 PTY 会话注册表 |
| `dsh-terminal-bash` | bash PTY 后端 Provider |
| `dsh-tool-terminal` | 模型可见终端工具 |

### fs

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-fs` | fs 接缝 Definition（resolve/stat/读写改） |
| `dsh-fs-local` | 本地 Provider（原子写/字面编辑） |
| `dsh-fs-sandbox` | 写/编辑加沙箱栅栏的 Provider |
| `dsh-fs-observation-policy` | 先读后改检查（`fs/*` 事件门） |
| `dsh-tool-fs` | read/write/edit/read_image 工具 |
| `dsh-tool-fs-search` | glob/grep 工具（打包 ripgrep） |
| `dsh-tool-str-replace-editor` | str_replace 编辑器工具 |

### sandbox

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-sandbox` | 进程隔离接缝 Definition |
| `dsh-sandbox-local` | 按平台选 runner 链的 Provider |
| `dsh-sandbox-policy` | 部署默认 + 会话级模式解析 |
| `dsh-sandbox-windows-acl` | Windows ACL 令牌后端 |

### lsp

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-lsp` | LSP 接缝 Definition |
| `dsh-lsp-stdio` | stdio 语言服务器 Provider |
| `dsh-tool-lsp` | `lsp` 工具 Consumer |

### skill

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-skill` | skill 接缝 Definition |
| `dsh-skill-filesystem` | 本地目录 Provider |
| `dsh-skill-badge` | bundled `dsh-badge` Provider |
| `dsh-tool-skill` | `skill` 工具 + catalog 注入 |

### web

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-web` | web 接缝 Definition |
| `dsh-web-fetch-http` | HTTP 抓取 Provider |
| `dsh-web-search-deepseek` | DeepSeek 搜索 Provider |
| `dsh-web-search-exa` | exa 搜索 Provider |
| `dsh-web-search-perplexity` | perplexity 搜索 Provider |
| `dsh-tool-web` | `web_search`/`web_fetch` 工具 |

### mcp

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-mcp-client` | 连接 MCP server 并注册其工具 |

### compaction

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-compaction` | compaction 接缝 Definition |
| `dsh-compaction-basic` | LLM 摘要式压缩 Provider |
| `dsh-compaction-tool-result-pruner` | 工具结果剪枝 core 服务 |
| `dsh-command-compact` | `/compact` 命令 |

## 上下文与编排

### context

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-agent-instructions` | AGENTS/CLAUDE.md 发现与渲染 |
| `dsh-session-reference` | 跨会话只读快照 |
| `dsh-time-context` | 时钟 + 时区注入 |
| `dsh-tmux-context` | tmux 位置注入 |

### subagent

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-subagent` | subagent 接缝 Definition + 续聊编排 |
| `dsh-subagent-in-process-driver` | 进程内 one-shot 驱动 |
| `dsh-subagent-spawn-in-process` | `spawn`（全新子代理）Provider |
| `dsh-subagent-fork-in-process` | `fork`（继承父前缀）Provider |
| `dsh-subagent-acp` | ACP 子进程 Provider |
| `dsh-subagent-claude-code` | Claude Agent SDK + CLI Provider |
| `dsh-subagent-codex` | `codex app-server` Provider |
| `dsh-subagent-dsh-sdk` | SDK 驱动子运行时 Provider |
| `dsh-tool-subagent` | `subagent` 委托工具 |
| `dsh-tool-subagent-control` | `send_message`/`interrupt_agent`/`list_agents` 工具 |
| `dsh-tool-subagent-report` | `report` 回报通道 |

### workflow

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-workflow` | workflow 接缝 Definition |
| `dsh-workflow-worker-thread` | worker_thread 引擎 Provider |
| `dsh-tool-workflow` | `workflow` 工具 + 持久化记录 |
| `dsh-tool-ralph` | `ralph`（fresh-agent 循环）工具 |

### schedule

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-schedule` | 定时/周期提醒（单包） |

### jobs

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-jobs` | jobs 接缝 Definition |
| `dsh-jobs-local` | 进程内注册表 Provider |
| `dsh-tool-jobs` | `job_output`/`job_list`/`job_kill` 工具 |

### todo

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-tool-todo` | `todo_write` 工具 + 投影 |

### plan

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-plan-mode` | logged plan state |

### goal

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-goal` | 事件溯源 goal（CAS + activation） |
| `dsh-goal-round-driver` | 自动续轮调度器 |
| `dsh-tool-goal` | `get_goal`/`create_goal`/`update_goal` 工具 |
| `dsh-command-goal` | `/goal` 命令 |

### guard

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-repeat-tool-reminder` | 重复工具调用提醒 |
| `dsh-tool-call-timeout-policy` | 工具超时 deadline → `TOOL_TIMEOUT` |

## 会话、存储与身份

### session

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-session-persistence` | 持久化 Definition + coordinator |
| `dsh-session-persistence-jsonl` | JSONL 后端（zstd 帧/明文） |
| `dsh-session-persistence-sqlite` | SQLite 后端（一事件一行） |
| `dsh-session-checkpoint-policy` | 语义检查点（flush 边界） |
| `dsh-session-projection` | 投影注册表 + 驱动器 |
| `dsh-session-projection-cache` | 投影状态持久化缓存 |
| `dsh-session-stats` | sessionStats 投影单元 |
| `dsh-session-telemetry` | 遥测 Definition（capture 侧） |
| `dsh-session-telemetry-otel` | OTel 遥测后端 |
| `dsh-session-title` | 标题 Service |
| `dsh-session-title-llm` | 模型标题策略库 |
| `dsh-session-title-first-prompt-llm` | 首个 prompt 标题 provider |
| `dsh-session-title-all-prompts-llm` | 全部 prompt 标题 provider |

### session-query

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-session-query` | 会话查询 Definition |
| `dsh-session-query-sqlite` | SQLite FTS5 检索实现 |
| `dsh-session-log-export` | `/export` 命令 + ZIP 下载 |
| `dsh-tool-session-query` | 5 个会话自省工具 |

### storage

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-storage` | 存储 hub（backend 注册表） |
| `dsh-storage-json` | JSON KV 后端 |
| `dsh-storage-sqlite` | SQLite KV 后端 |
| `dsh-storage-domain` | 领域数据 form |

### spill

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-spill` | 溢出存储 Definition |
| `dsh-spill-local` | 本地溢出后端 |
| `dsh-spill-policy` | 溢出策略插件 |

### identity

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-anonymous-user-id` | 匿名用户 id |

### settings

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-settings` | 用户设置（schema/分层/redact） |
| `dsh-settings-file` | settings 文件后端 |

### credentials

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-credentials` | 凭据引用 seam（不存值） |
| `dsh-credentials-local` | `.credentials.yaml` + env 分层 |

## 交互、安全与钩子

### acp

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-acp` | automation-only ACP 服务器 |

### interaction

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-user-approval` | 一次性只读审批 |
| `dsh-permission-presets` | 权限预设（沙箱+审批） |
| `dsh-user-questions` | 工具暂停等待人类回答 |
| `dsh-tool-ask-user` | `ask_user_question` 工具 |
| `dsh-commands` | slash 命令注册表 |

### feedback

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-message-feedback` | 逐消息 feedback |
| `dsh-command-feedback` | `/feedback` 命令 |

### attachment

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-attachment` | 二进制附件存储 Definition |
| `dsh-attachment-local` | 内容寻址本地后端 |

### hooks

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-hook-protocol` | 匹配/执行/合并协议库 |
| `dsh-hooks-claude-code` | Claude Code `hooks.json` 桥 |
| `dsh-hooks-codex` | Codex `hooks.json` 桥 |

## 宿主、客户端与运行

### code-runtime

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-code-runtime` | code 执行接缝 Definition |
| `dsh-code-runtime-worker-thread` | worker_thread 后端 Provider |

### extensions

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-cordis-client-runner` | 动态插件浏览器 half |
| `dsh-cordis-host-runner` | 动态插件 Host half（`node:vm` 沙箱） |
| `dsh-tool-cordis` | Cordis 检视/定义/运行/停止工具 |
| `dsh-ui-cordis` | `cordis/*` 浏览器表面 |

### host

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-host-webserver` | `node:http` 服务器 + 路由服务 |
| `dsh-host-apiproxy` | 统一 API 网关 |
| `dsh-host-frontend-static` | SPA dist 静态托管 |
| `dsh-host-plugin-inventory` | 插件条目只读 Remote |
| `dsh-host-directory-picker` | directoryPicker 接缝 Definition |
| `dsh-host-directory-picker-auto` | 挂载 native/browse 对 |
| `dsh-host-directory-picker-browse` | browse 后端 |
| `dsh-host-directory-picker-native` | native 后端（OS 选择器） |

### client

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-client-connection` | browser↔host RPC 与事件流 |
| `dsh-client-modules` | 客户端模块系统（lazy CJS table） |
| `dsh-client-hmr` | 开发期插件热替换 |
| `dsh-client-locale` | i18n 偏好与字典 |
| `dsh-client-schema-form` | JSON Schema 草稿表单 |
| `dsh-client-runtime` | 会话/工作区/UI 组合服务 |
| `dsh-client-web` | 引导浏览器壳 |
| `dsh-client-web-react` | runtime→React 渲染桥接 |
| `dsh-client-ui-primitives` | 共享 React 控件/图标/渲染器 |
| `dsh-client-ui-layout` | 主应用区域布局 |
| `dsh-client-ui-sidebar` | 工作区与会话导航 |
| `dsh-client-ui-theme` | 色彩主题 + 设计 token |
| `dsh-client-ui-slots` | UI slot 注册/组合模型 |
| `dsh-client-ui-conversation` | 活跃会话与输入面 |
| `dsh-client-ui-trajectory` | agent 轨迹视图 |
| `dsh-client-ui-message-feedback` | 消息反馈 |
| `dsh-client-ui-user-questions` | 交互式问题 |
| `dsh-client-ui-tool` | Tool call 树视图 |
| `dsh-client-ui-jobs` | 后台任务列表 |
| `dsh-client-ui-workflow-run` | workflow run 回放 |
| `dsh-client-ui-subagent` | 子 agent 导航/转写 |
| `dsh-client-ui-goal` | goal 展示与管理 |
| `dsh-client-ui-plan` | plan 模式状态 |
| `dsh-client-ui-deliverables` | 交付物展示 |
| `dsh-client-ui-input-trigger` | 内联命令与引用建议 |
| `dsh-client-ui-attachment` | 附件展示原子 |
| `dsh-client-ui-commands` | 会话感知命令派发 |
| `dsh-client-ui-settings` | 设置界面宿主 |
| `dsh-client-ui-settings-general` | 通用设置页 |
| `dsh-client-ui-settings-models` | 模型配置 + DeepSeek 引导 |
| `dsh-client-ui-settings-plugins` | 插件设置页 |
| `dsh-client-ui-settings-plugin-inventory` | 只读插件清单 tab |
| `dsh-client-ui-permission-presets` | 权限预设切换 |
| `dsh-client-ui-model-selection` | 模型选择 |
| `dsh-client-ui-agent-preset` | preset 选择与编排 |
| `dsh-client-ui-directory-picker-browse` | 目录浏览选择器 |
| `dsh-client-ui-directory-picker-native` | 原生目录选择器 |
| `dsh-client-ui-skill` | skill 内联引用 |
| `dsh-client-ui-workspace` | 工作区选择/创建 |

### workspace

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-workspace` | 持久化 workspace 注册表 |

### runtime-diagnostics

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-invariants` | 运行时不变量注册表 |

## 工程与支撑

### examples

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-agent-spine-demo` | agent-spine bundle |
| `dsh-acp-demo` | ACP 应用 bundle |
| `dsh-sdk-jsonrpc-demo` | JSON-RPC runtime |

### test-support

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-acp-snapshot` | keyless snapshot 共享机器 |
| `dsh-agent-loop-testkit` | agent-loop 测试挂载 kit |
| `dsh-client-test-runtime` | jsdom slot 测试运行时 |
| `dsh-llm-mock-server` | OpenAI 兼容 mock 服务器 |
| `dsh-llm-replay` | LLM 重放 provider |
| `dsh-loader-smoke` | smoke 子进程 harness |

### util

| 包名 | 一句话职责 |
| --- | --- |
| `dsh-atomic-write` | 原子写 + 文件锁 |
| `dsh-brand` | 品牌化 ID 类型（`Branded<B>`） |
| `dsh-home-paths` | `$DSH_HOME` 路径解析 |
| `dsh-launch-environment` | launch 环境快照 |
| `dsh-native-command` | 无 shell `execFile` runner |
| `dsh-output-retention` | 输出 retention 库 |
| `dsh-timeout` | 超时算术/信号融合库 |
