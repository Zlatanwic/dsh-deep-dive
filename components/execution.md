# 执行能力

本页覆盖 DSH 的「执行世界」：shell、subprocess、终端、E2B 远程沙箱、文件系统与代码运行共 8 个包组。它们围绕一个共同事实组织——**fs 与 subprocess 共享同一执行世界**，换一个 Provider（本地换 E2B）即整体迁移，Bash、PTY 随行（见[能力接缝与服务地图](/architecture/capability-seams)）。

## 执行能力总览

| 包组 | `ctx` key | Service Definition | Provider | Consumer | 职责 |
| --- | --- | --- | --- | --- | --- |
| shell | `ctx.shell` / `ctx.shellEnv` | `dsh-shell`、`dsh-shell-env` | `bash-local` / `bash-sandbox` / `pwsh-local` / `pwsh-sandbox` | `tool-bash` / `tool-bash-persistent` / `tool-pwsh` | 抽象 shell 执行器 + 托管 `DSH_*` 快照 |
| subprocess | `ctx.subprocess` | `dsh-subprocess` | `subprocess-local` / `subprocess-e2b` | bash、PTY、LSP、进程外子代理 | 进程树、stdio、终端、kill 升级 |
| terminal | `ctx.terminals` | `dsh-terminal` | `terminal-bash` | `tool-terminal` | 持久 PTY 会话 + 精确 Agent 身份 |
| e2b | `ctx.e2b` | `dsh-e2b` | —（SDK owner） | `fs-e2b` / `subprocess-e2b` | 共享 E2B 句柄、远程目录、最终处置 |
| code-runtime | `ctx.codeRuntime` | `dsh-code-runtime` | `code-runtime-worker-thread` | `ctx.tools`（Code Mode） | 模型写程序 + host 异步绑定 |
| sandbox | `ctx.sandbox` / `ctx.sandboxPolicy` | `dsh-sandbox`、`dsh-sandbox-policy` | `sandbox-local`（含 `sandbox-windows-acl`） | `bash-sandbox` / `terminal-bash` / `fs-sandbox` | 精确 argv 包裹 + 平台 runner 链 |
| fs | `ctx.fs` | `dsh-fs` | `fs-local` / `fs-sandbox` / `fs-e2b` | `tool-fs` / `tool-str-replace-editor` / `tool-fs-search` | 文件操作集 + 观测门 + 三 Provider |
| workspace | `ctx.workspaceRegistry` | `dsh-workspace` | — | `apiproxy` | 持久 workspace 实体（uuid 品牌 id） |

## ctx.shell 与 shell 执行器

### Definition 与显式解析模板

`ShellExecutor extends Service`，`super(ctx, 'shell')`（`packages/shell/shell/src/index.ts:65-67`）。抽象方法 `resolve(request): ShellExecSpec`（补默认/钳上限）、`run(spec): Promise<ShellRunResult>`（前台）、`start(spec): ShellProcess`（后台句柄）（`index.ts:85-100`）。`get sandboxMode()` 默认 `undefined`，沙箱版覆写。

`request → resolve(request): Spec → run(spec)` 是「显式 > 隐式」模板（`packages/shell/shell/src/types.ts`）：(1) Consumer 只填 `command` 与可选 `workdir`/`timeoutMs`/`signal`/`stdin`/`env`/`dshEnv`/`sandboxPolicy`，缺省留空；(2) Provider 在 `resolve` 写默认值/cap，产出字段齐全的 `ShellExecSpec`，默认值绝不藏在 `run()` 里；(3) `run`/`start` 只吃 spec；(4) 归一为 `ShellRunResult`（`exitCode` 信号死亡 `null`、互斥 `timedOut`/`aborted`、可选 `sandbox`）。

### shell-env：托管 `DSH_*` 快照

`ShellEnvRegistry`（`packages/shell/shell-env/src/index.ts:89`）挂 `ctx.shellEnv`。`BashEnvContributor` 预先声明全部 `DSH_*` 键 + per-execution `resolve(execution)`；`register()` 校验键与保留键 `DSH_HOME`/`DSH_SHELL`/`DSH_SESSION_ID`、去重。`collect()` 产出冻结快照：内置 `DSH_HOME`（默认 `~/.dsh`）、`DSH_SHELL='1'`、`DSH_SESSION_ID`（`agent.session.header.id`），按贡献者字典序合并；内置贡献者另声明 `DSH_SESSION_JSONL`。

### 四个 Provider 差异

bash 与 pwsh 两对互为「call-for-call 镜像」，POSIX 用 bash-*、win32 换 pwsh-*（同挂两个 fail loud）。

| 维度 | bash-local | bash-sandbox | pwsh-local | pwsh-sandbox |
| --- | --- | --- | --- | --- |
| 基类 | `ShellExecutor` | `LocalBashExecutor` | `ShellExecutor` | `PwshLocalExecutor` |
| inject | `['subprocess']` | `['subprocess','sandbox','sandboxPolicy']` | `['subprocess']` | `['subprocess','sandbox','sandboxPolicy']` |
| argv | `bash -c <cmd>` | `sandbox.confine(['bash','-c',cmd], policy)` | `pwsh -NoLogo -NoProfile -NonInteractive -Command <preamble+cmd>` | `sandbox.confine(argv(spec), policy)` |
| `TERM=dumb` | 有 | 有 | 无 | 无 |
| `sandboxMode` | `undefined` | `ctx.sandboxPolicy.defaultMode` | `undefined` | `ctx.sandboxPolicy.defaultMode` |
| `sandboxPolicy` 来源 | `request.sandboxPolicy` | `request ?? ctx.sandboxPolicy.resolve()` | `request.sandboxPolicy` | `request ?? ctx.sandboxPolicy.resolve()` |

环境合并序统一：`{...ENV_OVERRIDES, ...spec.env, ...spec.dshEnv}`——subprocess 先 scrub 掉 ambient `DSH_*`，托管 `dshEnv` 最后合并、必胜。`ENV_OVERRIDES`：bash 有 `NO_COLOR=1`/`TERM=dumb`/`PAGER=cat`/`GIT_PAGER=cat`；pwsh 无 `TERM=dumb`。bash-local 默认 `timeoutMs=120_000`、`maxTimeoutMs=600_000`、`maxOutputBytes=64_000`、`maxSpillBytes=64 MiB`、`graceMs=3000`；pwsh 额外 `pwshPath?`（`%ProgramFiles%\PowerShell\7\pwsh.exe` → PATH → 5.1 兜底），`ENCODING_PREAMBLE` 钉死 UTF-8。

### 超时 / 输出捕获 / 错误码归一

- **超时与取消共用一个 fused deadline**：`deadline(spec.signal, spec.timeoutMs, 'BASH_TIMEOUT')`，`timedOut` 与 `aborted` 互斥、先发生者赢；后台忽略 `timeoutMs`。
- **输出捕获**：stdout 按 `stdoutMaxBytes` 内存尾窗，溢出 spill 到私有临时文件（cap `maxSpillBytes`），`CollectedOutput = {text, truncated, spillPath}` 保留**尾部**。
- **错误码归一**：非零退出 = 报告（`[exit code: N]` marker），非 isError；只有 spawn/基础设施失败（reject）与 abort 才 isError。沙箱 runner 失败抛 `SandboxUnavailableError`（前台）或落 `sandbox.runnerFailed`（后台），与 policy denial 区分。

### tool-bash / tool-pwsh / tool-bash-persistent

`tool-bash` 与 `tool-pwsh` 互为镜像，注入 `['tools','shell','systemPrompt','shellEnv']`。输入 schema：`command`/`description` 必填，`timeoutMs`、`workdir`、`run_in_background`、`sandbox_permissions`（enum `['workspace-write','danger-full-access']`，仅 confining executor 挂载时广告）+ `justification` 配对。execute：校验 → 解析 per-session `sandboxPolicy` → 可选审批升级 → 解析 workdir → `shellEnv.collect` → `resolve(request)` → 前台 `run` / 后台 `ctx.jobs.start({kind:'bash'|'pwsh', ...})`。输出 `oneOf`：background `{kind, jobId}` / foreground `{kind, exitCode, signal, timedOut, aborted, timeoutMs, stdout, stderr, sandbox}`。

`tool-bash-persistent` 是**旁路**——不消费 `ctx.shell`，直接消费 `ctx.terminals`（owner-scoped PTY）。会话身份 = owner `Agent` 对象（`live: Map<Agent, TerminalSessionId>` + `pending: WeakMap`），`serialized(owner, op)` per-owner Promise 队列串行化。命令包装为单物理行 `printf '<start>'; eval -- <cmd>; printf '<end>$status'`（marker 用 `randomUUID()` nonce 防伪造）；轮询 `readOutput` 到命中 `marker.end` 或 timeout/exit。schema 只有 `command`，无 sandbox/approval/超时参数（超时来自 config `timeoutMs=300_000`）。

hooks 桥（`hooks-claude-code`/`hooks-codex`）经 `dsh-hook-protocol` 的 `runHook(ctx.shell, ...)` 调 `bash.run(bash.resolve(request))` 执行 hook，复用凭证 scrub、进程组取消与超时，JSON payload 写 stdin。

## ctx.subprocess：进程树与终端

`SubprocessRuntime` 抽象（`packages/subprocess/subprocess/src/index.ts:102-140`），抽象方法 `resolveExecutable`/`spawn`/`spawnTerminal`。本 seam **不套默认值**，spawn 是 fully-specified `SubprocessSpawnSpec`；`resolveExecutable` 校验绝对路径、拒绝含分隔符的相对路径。

- **进程树**：每个 `spawn` 返回 `SubprocessHandle`（独立进程树为根的活子进程）。POSIX `detached: true` 得自有 process group；Windows `taskkill /T`。`done` 在 close 时以 `SubprocessOutcome {exitCode, signal}` resolve，只有 spawn 级失败 reject；`waitForExit` 观察整棵树退出。
- **stdio 三态**：`stdin` = `'ignore' | 'pipe' | {data}`（batch 写完即 close）；`stdout`/`stderr` = `'pipe' | 'inherit' | SubprocessCollect`。`SubprocessCollect = {maxBytes, spill?{maxBytes}}` tail-keep：溢出丢头部，以 `'wx'`+`0o600` 在私有 `0700` tmpdir 建 spill。
- **终端**：`spawnTerminal` → `SubprocessTerminalHandle`（`write`/`inspectForeground`/`signalForeground`/`terminate`）。本地实现 node-pty（PTY 名 `'dumb'`），以 `{pid, started}` 防 PID 复用误杀，拒绝 `SIGKILL` 落 shell 自身。
- **kill 升级链**：`terminate()` 是唯一终止动词——`SIGTERM` → 等 `graceMs` → `SIGKILL`，全程树级。POSIX 发 `-pid`（group），group 消失回退直接子进程；Windows `taskkill /PID <pid> /T /F`。spec 的 `signal`（AbortSignal）触发同一升级；升级 timer 不被直接子进程 settle 清除。
- **取消/清理**：spawn 前 `signal.aborted` 直接 throw；运行时 abort 触发 terminate。服务 disposal 先 `terminate()` 再 `waitForExit()` 等整树 quiescence；host `exit` 同步阶段 `terminateForHostExit()` 直接树级 SIGKILL。环境 scrub：`SENSITIVE_ENV_PATTERN = /KEY|PASSWORD|SECRET|TOKEN/i` + 剔除全部 `DSH_*`；显式 `undefined` 是删除 ambient 条目的 tombstone。

## ctx.terminals：持久 PTY 会话

`TerminalSessionService`（`packages/terminal/terminal/src/index.ts:105,115-118`）挂 `ctx.terminals`。backend 拥有终端机制，service 拥有 id、publication、authorization、awaited cleanup。

- **精确 Agent 会话身份**：`SessionRecord` 携带 `owner: Agent`；`TerminalSessionId` 是 `Branded<'TerminalSessionId'>`，service 铸发 `pty-${++nextId}`。每次 read/send/signal/kill 都过 `expectOwned`：未知 session 抛 `NO_SESSION`、跨 owner 抛 `FOREIGN_SESSION`。`TerminalErrorCode` 含 `DUPLICATE_BACKEND/NO_BACKEND/SEND_ACTIVE/OWNER_NOT_LIVE/SERVICE_DISPOSING` 等。
- **清理**：owner 首次 spawn 在 `owner.ctx.effect` 注册 detach 回调，dispose 时 close 其所有 session；`kill` 幂等；`disposeAll` 置 disposing、abort 全部 pending + close 全部 session。
- **PTY 机制（terminal-bash）**：`spawn` 走 `ctx.subprocess.spawnTerminal`（node-pty 不在本包）。argv 默认 `/bin/bash --noprofile --norc -i`，非 full-access 经 `ctx.get('sandbox').confine` 包裹。环境 overlay 叠 `TERM=dumb, PS1=dsh> , PROMPT_COMMAND=..., DSH_SHELL=1, DSH_SESSION_ID, DSH_PTY_SESSION_ID`。readiness 由 `pollReadiness` 轮询：`TerminalWaitReason = 'stdin_read' | 'inferred_idle' | 'timeout' | 'session_exit'`。`TerminalSanitizer` 流式剥离 CSI/OSC 转义、折叠 `\r\n`。
- **tool-terminal**：六工具 owner 一律取 `exec.agent`，经 `ctx.terminals` owner 校验隔离作用域：`terminal_open`/`terminal_send`（前台 `{viewport, waitReason, sessionStatus, truncated}` 或后台 `{kind:'background', jobId}`）/`terminal_read`/`terminal_signal`（白名单 `SIGINT/SIGTERM/SIGKILL/SIGTSTP/SIGHUP`）/`terminal_close`/`terminal_list`。

## ctx.e2b：远程执行世界

`E2BRuntime`（`packages/e2b/e2b/src/index.ts:74,90-91`）挂 `ctx.e2b`。`open()` 用 `Sandbox.create({apiKey, timeoutMs, secure:true, lifecycle:{onTimeout:'kill'}})`；`ready` 惰性单例，`getSandbox()` 在 `disposed` 时 throw；disposal 或 timeout 时 `sandbox.kill()`。`cwd` 默认 `/home/user/workspace`，`runtimeRoot = .dsh-e2b`，open 时校验非 symlink + `chmod 700`；`apiKey` 缺省读 `E2B_API_KEY`，绝不传入沙箱。最终处置：`ctx.effect` 注册 teardown `sandbox.kill()`，`lifecycle.onTimeout:'kill'` 保证 expiry 必删。

**fs-e2b 与 subprocess-e2b 复用同一 Linux runtime**：两者 `static inject=['e2b']`，经 `getSandbox()` 落同一沙箱。`fs-e2b` 实现 `FileSystem`：`resolve` 用 `realpath -mz | base64 -w0` 得 canonical path；写用随机 staging `chmod 700` + `ln -T`/`rename`；version = `e2b:` + sha256(metadata)。`subprocess-e2b` 实现 `SubprocessRuntime`：`resolveExecutable` 绝对路径 `test -f -a -x`、裸名 `command -v`；bootstrap 用 `env -i` + `setsid --wait` + `bash -c`；kill 升级 `kill -TERM -- -pgid` → grace 轮询 → `kill -KILL + handle.kill()`。

## ctx.sandbox 与 ctx.sandboxPolicy

### argv 契约与模式枚举

`SandboxProvider.confine(argv, policy): ConfinedArgv`（`packages/sandbox/sandbox/src/index.ts:175`）：`argv` 是「调用方即将 spawn 的**精确 argv**」，不是 shell 字符串——shell 型消费方传 `['bash','-c',command]`。`SandboxMode = 'read-only' | 'workspace-write' | 'danger-full-access'`；`ConfinedSandboxMode` 排除 `danger-full-access`。策略**按调用携带**、provider 不自行 default。`ConfinedArgv` 附带 `enforcement`/`denialSignatures`/`runnerFailureRules`。

### 平台链与机制

`PLATFORM_CHAINS`（`sandbox-local/src/index.ts:159-166`）：linux `['bwrap','landlock']`、darwin `['seatbelt']`、win32 `['windows-acl']`。多候选按序探测仲裁，唯一候选不探测、执行期拒绝即 fail-closed。

- `bwrap`：`--ro-bind / / --dev /dev --proc /proc --die-with-parent`，workspace-write 追加 `--tmpfs /tmp` + bind workspaceRoot。
- `landlock`：`readOnly:['/']` + readWrite 放行 `/dev/null`（workspace-write 追加 `/tmp`/workspaceRoot）。
- `seatbelt`：SBPL `(deny file-write*)` + 允许 `/dev/null`，workspace-write 追加 `(subpath …)`。
- `windows-acl`（受限令牌）：`CreateRestrictedToken` + `DISABLE_MAX_PRIVILEGE | LUA_TOKEN | WRITE_RESTRICTED`（`0x1|0x4|0x8`）；restricting SID read-only `[logonSid, Everyone]`、workspace-write 追加 `...writeSids`；写 SID 由 sha256 派生。runner argv 契约 `[node, runner.js, --workspace, --temp, --mode, [--write-sid...], '--', argv...]`，子进程**永不**以非限制令牌 spawn。

### enforcement 回传与 fail-closed

`STATIC_ENFORCEMENT`：bwrap/landlock/seatbelt 为 `full`；`windows-acl` 恒 `partial`（WRITE_RESTRICTED 需 Everyone 进限制表、NTFS 硬链接跨路径别名）。denial 方言：bwrap `['read-only file system']`、landlock `['permission denied']`、seatbelt `['operation not permitted']`、windows-acl `['access is denied', ...]`。无可用 runner 抛 `SANDBOX_UNAVAILABLE`/`SandboxUnavailableError`；windows-acl 每个 Win32 调用失败即抛 `Win32Error`——fail-open 被根除。

### ctx.sandboxPolicy：模式解析与防分裂

`SandboxPolicyService`（`packages/sandbox/sandbox-policy/src/index.ts:91-152`）：部署默认 `mode='read-only'`（fail-safe，workspace 可写需显式 opt-in）；`workspaceRoot` 回退 `process.cwd()` 并规范化。`resolve(request)` 优先级：`request.mode`（批准升级）> 会话 `sandbox/mode` override（log-only，取最后一条）> 部署默认；`workspaceRoot = session.header.cwd ?? this.workspaceRoot`——**workspace 根的唯一归属是会话不可变 cwd**。防分裂：bash 与 fs 在每个执行点都调同一 `resolve()`；`writableRoots(policy)` 是 allow-list 唯一归属（read-only → `[]`；workspace-write → 去重规范化 `[workspaceRoot, '/tmp', tmpdir()]`），Seatbelt profile 与 fs-sandbox 栅栏都从它派生。

## ctx.fs：文件系统

`FileSystem extends Service`（`packages/fs/fs/src/index.ts:86-88`）挂 `ctx.fs`。操作集：`resolve`（相对路径按 `opts.cwd`，同文件同 `targetKey`）、`processPath`、`fileUrl`、`contains`、`stat`（仅元数据）、`lstat`（不跟随末级链接）、`readText`/`streamText`/`readBytes`（含 `FS_TOO_LARGE`）、`listDir`、`writeText`（原子创建/替换）、`editText`（原子字面编辑）、`get sandboxMode()`。类型词汇：`FsTargetKey`/`FsVersion` 品牌化；`FsWriteIntent = {kind:'createIfAbsent'} | {kind:'replaceIfVersion';version}`；`FsErrorCode` 13 码（`FS_NOT_FOUND`…`FS_AMBIGUOUS_EDIT`/`FS_EDIT_NOT_FOUND`/`FS_ABORTED`）。事件门：`fs/write-intent`、`fs/edit-intent`（waterfall 单槽）、`fs/observed`（emit）。

### 三个 Provider 差异

| 维度 | fs-local | fs-sandbox | fs-e2b |
| --- | --- | --- | --- |
| inject | — | `['sandboxPolicy']` | `['e2b']` |
| targetKey | `realpath`（缺失时 realpath 最近存在祖先 + 追加缺失后缀） | 继承 | 远程 `realpath -mz \| base64 -w0` |
| version | `${dev}:${ino}:${size}:${mtimeNs}:${ctimeNs}` | 继承 | `e2b:` + sha256(metadata) |
| 写原子性 | 私密 staging `0o700`/`0o600` + `wx` + rename；createIfAbsent 用硬链接 | 继承 | 远程 staging + `ln -T`/`rename` |
| 沙箱 | 无（裸后端） | 只对 `writeText`/`editText` 加栅栏，读透传 | 不做栅栏（隔离归远程 sandbox） |

`fs-sandbox` 的 `checkedTarget`：`danger-full-access` 原样委托；`read-only` 抛 `FS_SANDBOX_DENIED`；`workspace-write` 重新 resolve fresh 目标再用 `writableRoots` + `isPathUnder` 判包含——checked identity 即 mutated identity，无 check-here-write-there TOCTOU。栅栏是「可信代码对模型控制路径的策略检查」，非内核边界。

### 路径安全与 fs-observation-policy

`targetKey` 恒为 realpath 身份，symlink 别名共享 stale guard；写穿过 symlink 更新其目标而非替换链接；`lstat`/`probeNoFollow` 让信任边界规则在 resolve 前拒绝链接。

`fs-observation-policy`（`packages/fs/fs-observation-policy/src/index.ts`）是纯事件插件，维护 `WeakMap<owner, Map<targetKey, FsObservation>>`，实现「先读后改」：`fs/write-intent` 已观察 → `{replaceIfVersion, version}`、unseen → `{createIfAbsent}`；`fs/edit-intent` unseen → 抛 `FS_NOT_OBSERVED`、absent → `FS_NOT_FOUND`、present → `{version}` CAS 基线；`fs/observed` 同步记录 present/absent。真正的原子新鲜度/防覆盖仍在 provider 锁内 CAS（`FS_STALE_VERSION`/`FS_NOT_OBSERVED`），本插件只把观测状态换算成 guard intent。

## fs 工具

- **tool-fs**：`read`/`write`/`edit`（`read_image` 仅在 attachments 挂载时）。默认值：`readLimit=2000`、`readMaxLineLength=2000`、`readMaxBytes=50*1024`、`readStreamMinSize=10MiB`。`read` 参数 `file_path` + `offset`(1-based，默认 1) + `limit`(默认/上限 readLimit)；`write` `file_path`+`content`（空 content 合法）；`edit` `file_path`+`old_string`+`new_string`+`replace_all`(默认 false)；confining 时追加 `sandbox_permissions`+`justification`。write/edit 先走 `waterfall('fs/write-intent'|'fs/edit-intent')` 再提交，成功 emit `fs/observed`。错误补救：`FS_STALE_VERSION` → `— re-read the file, then retry`、`FS_NOT_OBSERVED` → `— read the file, then retry`。
- **tool-str-replace-editor**：四命令 `view`/`create`/`str_replace`/`insert`。匹配是**整文件逐字 `indexOf` 统计 + 唯一性**——无上下文锚定、无行号重锚：0 匹配 → `FS_EDIT_NOT_FOUND`、>1 → `FS_AMBIGUOUS_EDIT`（附行号），命中后 `before.slice` 拼装 + `replaceIfVersion` CAS 提交。
- **tool-fs-search**：`glob`/`grep`，spawn **打包的 `@vscode/ripgrep`**（无系统 rg、无 shell 层），**故意不 inject `fs`**、直接走 `ctx.subprocess`。前置 `--no-config` 防 `RIPGREP_CONFIG_PATH` 注入 `--pre`；`grep` 用 `rg --json` 逐行 NDJSON 解析。退出：exit 0=有结果、1=零结果、其余 `classifyRunFailure` → `SEARCH_INVALID_PATTERN`/`SEARCH_FAILED`。常量：`RAW_OUTPUT_MAX_BYTES=20_000_000`、`SEARCH_TIMEOUT_MS=30_000`、`GLOB_MAX_RESULTS=100`、`GREP_MAX_MATCHES=250`。

## ctx.codeRuntime：模型写程序 + host 异步绑定

`CodeRuntime`（`packages/code-runtime/code-runtime/src/index.ts:102,121-123`）挂 `ctx.codeRuntime`。执行模型：**模型写程序 + host 异步绑定**——程序作为 async function body 运行，host 经 `CodeBindingNamespace` 暴露可调用函数，顶层 `await`/`return` 合法，`return` 值成为 `CodeRunResult.value`。`run(request)` 把程序、预算、abort、substrate 失败都 resolve 进 `error` 字段，只有契约误用才 reject。`CodeRunFailure.kind` 六类：`'exception' | 'timeout' | 'abort' | 'worker-exit' | 'invalid-output' | 'output-limit'`；可移植性契约 `RESERVED_BINDING_GLOBALS`/`RESERVED_ERROR_MEMBERS`/`DUNDER_MEMBER`/`PORTABLE_RESERVED_WORDS`（ECMAScript ∪ Python 关键字）保证同一 namespace 跨后端可移植。

`code-runtime-worker-thread`（`language='typescript'`、`isolation='worker-thread'`）：每次 run 全新 Worker，零 ambient env（`env:{}`、`execArgv:[]`）——containment 而非安全边界（模型代码有 bash 等价信任）。管线：`validateBindings` → type-strip（`STRIP_WRAP` 包 `async function __dsh_program__(){}`）→ spawn Worker。预算：`computeMs`（默认 60s，每 25ms 采样 eventLoopUtilization 计 busy-time）、`maxWallMs`（600s）、`maxOutputBytes`（64MiB）、`maxOldGenerationSizeMb`（512）；abort 直接 `worker.terminate()` 硬停。

**消息协议**（`protocol.ts`）：versionless、structured-clone，host 视入站 hostile。Worker→host：`CallMessage {type:'call', id, global, name, args}`（host 每 id 至多回一次）、`LogMessage`（eager 流式）、`OutputLimitMessage`、`DoneMessage`；host→worker 仅 `ReplyMessage {ok, value|message}`。host 侧逐字段重建、`onCall` 用 `Object.hasOwn` 拒原型链伪装。

**与 workflow-worker-thread 异同**：都走 `node:worker_threads`。code-runtime 协议 versionless union（host 入站 hostile）、无握手、abort 直接 `worker.terminate()`；workflow 是 string enum tag + closed union（host 信任 co-shipped worker）、有 `Ready`→`Go` 启动门、用 `Cancel` 消息 + `disposeGraceMs` force-settle。

Code Mode 由 `ctx.tools` 消费 `ctx.codeRuntime`（`run_code`），`language`/`isolation` 只作 presentation 提示——见[核心骨架](/components/core)与[能力接缝](/architecture/capability-seams)。

## workspace 包

`WorkspaceRegistry`（`packages/workspace/workspace/src/index.ts:67-71`）挂 `ctx.workspaceRegistry`，`static inject=['storageDomain','sessionPersistence']`。`WorkspaceId` 是品牌化的**生成 uuid，不是路径**——「路径规范化会重写路径，引用锚点必须稳定」。registry 在 `init` 打开 `workspace` domain（`version:2`，表 `'workspaces'` + 单例 `WorkspaceDomainState`）；写路径带 `pendingMutation` 两段标记、启动时恢复；`attachSession` 校验 `header.cwd` 规范化后等于 workspace path。它与沙箱在「会话 cwd 即 workspace root」这一事实上汇合。

## UI render intent 与审批

工具 `presentCall`/`presentResult` 卡片类型（`generic`/`terminal`/`diff`、`locations` 由 `args` 决定，是工具的公开设计）：

| 工具 | render intent |
| --- | --- |
| tool-bash / tool-pwsh | 前台 → `terminal`（exit pill 由 `parseExitStatus` 反解 marker）；后台启动 → `generic`（`kind:'execute'`、`rawInput`）；后台确认/错误 → `generic` fenced console |
| tool-bash-persistent | `presentCall` → `terminal`，无 `presentResult` |
| tool-terminal | `terminal_open` generic/execute、`terminal_send` terminal（前台）/generic（后台）、`terminal_read` generic/read、`terminal_signal` generic/execute、`terminal_close` generic/delete、`terminal_list` generic/read |

审批：`tool-bash`/`tool-pwsh`/`tool-fs` 写路径经 `ctx.approval` 的 `approveEscalation`（fail-closed 严格 widening，从 `read-only`/`workspace-write` 向 `danger-full-access` 升级，需 `justification`）；`tool-bash-persistent`、`tool-terminal`、`tool-str-replace-editor`（不广告升级字段）、`tool-fs-search`（只读）不调 `ctx.approval`；审批/预策略在核心 `ctx.tools` 管线统一处理。详见[交互与安全](/components/interaction)。

## 延伸阅读

- [能力接缝与服务地图](/architecture/capability-seams) —— seam 三角色方法论与换 Provider 迁移。
- [ctx.* 服务目录](/appendix/service-catalog) —— 本页全部 `ctx.*` 服务与生产者/消费者关系。
- [核心骨架](/components/core) —— `ctx.tools` 与 Code Mode（`run_code`）。
- [交互与安全](/components/interaction) —— 审批、权限预设、hooks 桥。
- [Python SDK 与 Landlock](/components/python-native) —— landlock 原生模块与 Python 绑定。
