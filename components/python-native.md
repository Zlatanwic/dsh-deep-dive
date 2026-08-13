# Python SDK 与 Landlock

Python SDK 是纯 Python 的 JSON-RPC 客户端，通过 stdio 上的 NDJSON 驱动一个独立的子进程运行时；`native/landlock-run` 是 Linux-only 的 Landlock LSM 沙箱启动器（独立静态 musl C 可执行），作为主仓库 `sandbox-local` 在 `bwrap` 不可用时的第二档。

## Python SDK：公开 API 面

分发包 `deepseek-harness-sdk`，import 模块名 `deepseek_harness`，`requires-python = ">=3.10"`，MIT 许可，运行时依赖仅 `pydantic>=2.12,<3` 与 `deepseek-harness-runtime-bin==0.0.0.dev0`（`python/sdk/pyproject.toml:13-16`）。

`deepseek_harness` 的 `__all__` 导出 12 个符号（`python/sdk/src/deepseek_harness/__init__.py:6-19`）：

| 层 | 符号 |
| --- | --- |
| 高层 turns API | `DeepSeekHarness`、`DeepSeekHarnessConfig`、`Session`、`RunResult` |
| 低层客户端 | `HarnessClient`、`HarnessConfig` |
| 异常 | `SdkProtocolError` |
| wire 模型 | `IncomingRequest`、`InitializeResponse`、`JsonObject`、`Notification`、`ServerInfo` |

异常层级（`python/sdk/src/deepseek_harness/errors.py`）：`HarnessError` 为基类，派生 `TransportClosedError`（运行时进程退出或 stdout 关闭）、`SdkProtocolError`（协议外数据）、`JsonRpcError`（JSON-RPC error，字段 `code`/`message`/`data`）。后三者未进 `__all__`，经 `deepseek_harness.errors` 触及。

### 会话、工具与流式

- **会话**：`DeepSeekHarness.start_session()` 生成 `Session`（id 形如 `session-<uuid4hex>`）；`Session.run()` 通过 `subagent.started` 边维护子代理后代树，`RunResult.notifications` 聚合整棵会话树、`events` 只收根会话事件（`client.py:460-504`）。
- **工具**：SDK 自身不提供工具调用 API——工具是运行时 Cordis 组合里的插件（`bash`/`fs`/`web`/`todo` 等），Python 只把 prompt 交给 agent，工具活动以 `session.event` 事件流回传。
- **流式**：无独立 stream 类型。SDK 是「订阅 + 队列」模型：`on_notification` 回调与 `NotificationSubscription.next()/drain()` 以通知为粒度逐条推送；`Session.run` 阻塞至 `session.status == idle` 一次性聚合。它是通知流，而非 token 级 LLM 流——SSE/token 流在运行时进程内部消化，不回传 Python。

`Session.run` 的终止条件是 `session.status` 且 `status == "idle"`（`api.py:169-174`）；`final_response` 倒序取最后一条根会话 `assistant/message` 的 text block，`finish_reason` 倒序取最后一条 `turn/end` 的 `data.reason.kind`（非字符串抛 `SdkProtocolError`，`api.py:225-242`）。两者描述「自有活动区间」而非对 prompt 的因果指派。

## 库驱动子进程运行时模型

Python SDK 不 import 任何 TS 产物：`client.py` 用标准库 `subprocess`/`json`/`queue`/`threading` 直接实现 NDJSON JSON-RPC over stdio，`models.py` 仅用 pydantic `BaseModel` 做响应反序列化校验。它驱动的是「由 TS 编译出的独立子进程运行时」，启动方式按优先级 `runtime_bin` → `bridge_bin` → `resolve_bundled_launch_args`（`client.py:424-436`）。

`sdk-runtime` 打包了主仓库运行时闭包：`python/sdk-runtime/package.json` 的 `dependencies` 是约 110 个 `@deepseek-ai/*` workspace 依赖（含 `@deepseek-ai/dsh-sandbox-local`，`python/sdk-runtime/package.json:56`），这份 manifest 的依赖闭包就是被打进单文件 exe 的插件集。

### 与 TS SDK 的关系

Python SDK 与 TS 客户端 `@deepseek-ai/dsh-sdk-client` 是**同一 wire 协议的两个语言实现**，互为镜像。共享协议定义在 `packages/sdk/protocol/src/types.ts`：三对 request/result（`initialize`、`session/prompt`、`shutdown`）与四个通知（`session.event`、`session.status`、`subagent.started`、`subagent.finished`），并固定 `serverInfo.name == "deepseek-harness-sdk-runtime"`。TS 侧 `packages/sdk/client/src/api.ts` 顶部注释直接声明「Mirrors the Python SDK's `DeepSeekHarness`/`Session` pair」。详见 [API / SDK / Typert / Host](/components/api-sdk)。

### PyPI 发布流

发布流（`python/development.md:48-69`）：纯 SDK wheel（`py3-none-any`）一次、每平台 runtime wheel 一次。根 `package.json` 的 `version` 是两个 Python 分发的权威版本；`build-python-release.py` 的 `stage_sdk`/`stage_runtime` 把两处 `0.0.0.dev0` 与 runtime pin 一起重写为仓库版本（`build-python-release.py:190-203`），`pep440_version` 把 `1.2.3-rc.1` 拼为 `1.2.3rc1`，`validate_release_tag` 要求 `python-v<version>` 与仓库版本一致（`build-python-release.py:131-138`）。发布走 tag + 环境审批与 PyPI Trusted Publishing（OIDC），公开 attestation 禁用。

## sdk-runtime：运行时载体

分发包 `deepseek-harness-runtime-bin`，模块 `deepseek_harness_runtime`。职责是「定位被打进 wheel 的运行时二进制 + 附默认配置」，不含任何运行时实现。

三种载体（`python/sdk-runtime/README.md:7-14`）：

| 载体 | 内容 | 进入 wheel？ |
| --- | --- | --- |
| exe（生产） | 单文件 Node 可执行 `dsh-jsonrpc-agent-pkg-<platform>-<arch>`，macOS 附 `-spawn-helper` | 是，唯一载体 |
| node（仅开发） | `runtime/node/` 完整部署闭包，需系统 Node ≥22.19 | 否（`exclude`，`pyproject.toml:22-24`） |
| 默认配置 | 检入的 `runtime/cordis.yml`（8 插件） | 是 |

`platforms.json` 固定三平台：`linux-x64`→`manylinux_2_28_x86_64`、`linux-arm64`→`manylinux_2_28_aarch64`、`macos-arm64`→`macosx_14_0_arm64`。不发布 sdist（`hatch_build.py:55-58` 抛 wheel-only）。

### build-exe-for-python-sdk.ts 管线

`scripts/build-exe-for-python-sdk.ts` 的 `main`（L512-525）顺序：`verifyClosure`（→ `pnpm run verify-runtime-closure`）→ `build`（`pnpm run build`，可 `--skip-build`）→ `deployStaging`（`pnpm --filter dsh-jsonrpc-agent-pkg deploy --legacy --prod ...`，补 legacy hoist、物化 symlink）→ `injectPkgConfig`（注入 `{ bin, pkg.assets }`）→ `pack`（`pnpm dlx @yao-pkg/pkg@6.21.0 --sea --targets node24-<platform>-<arch>`）→ `syncToPythonRuntime`（拷回 `runtime/` 并保留可执行位）。`@yao-pkg/pkg@6.21.0` 与 `node24` 常量 pin 保证可复现（`build-exe-for-python-sdk.ts:23-25`）。

### verify-runtime-closure

`scripts/verify-runtime-closure.ts`（默认读 `python/sdk-runtime/package.json`）用 BFS 校验这份 manifest 提供了所有必需 workspace peer，缺 peer 报错退出 1（L67-71）。这是「可执行 deploy manifest 漏一个必需 peer 会在 Cordis 加载打包插件时才炸」的提前失败门。

## landlock-run：Landlock 沙箱启动器

源包名 `@deepseek-ai/node-addon-landlock-run`。**纠正认知**：它**不是 N-API addon**，而是「独立静态 musl C 可执行 + JS entry 解析层」，仅沿用 Node addon 生态的 per-platform 打包布局（`docs/architecture.md:3`「adapted from Node addons to standalone static executables」）。许可证 `BSD-3-Clause`，版本 `0.1.1`，npm 家族 = 1 个 entry JS 包 + 2 个 per-platform 二进制包（`linux-x64`、`linux-arm64`，均零 JS，`os`/`cpu` 字段让安装器只取匹配平台包）。

### Landlock UAPI 自实现

`packages/entry/src/main.c`（298 行 C11）逐字自实现内核 UAPI（作为审计记录）：

- 结构体 `struct landlock_ruleset_attr { uint64_t handled_access_fs; }`、`struct landlock_path_beneath_attr { uint64_t allowed_access; int32_t parent_fd; }`（packed，L58-65）；
- 常量 `LANDLOCK_CREATE_RULESET_VERSION (1U<<0)`、`LANDLOCK_RULE_PATH_BENEATH 1`（L67-68）；
- syscall 号 `__NR_landlock_create_ruleset=444`、`__NR_landlock_add_rule=445`、`__NR_landlock_restrict_self=446`（L101-105）。

### 规则类型

16 个 `LL_FS_*` 文件系统访问位按引入 ABI 分组（L71-87）：ABI 1 覆盖 `EXECUTE`/`WRITE_FILE`/`READ_FILE`/`READ_DIR`/`REMOVE_*`/`MAKE_*` 等 13 位，ABI 2 加 `REFER`，ABI 3 加 `TRUNCATE`，ABI 5 加 `IOCTL_DEV`。`fs_mask_for_abi` 以 `LL_ABI1_MASK` 为底，按协商 ABI 累加（`main.c:185-191`）。语义上只有两类 grant：

| grant | 位组合 | 用途 |
| --- | --- | --- |
| `--ro <path>` | `EXECUTE\|READ_FILE\|READ_DIR` | 只读 |
| `--rw <path>` | 协商 ABI 的全量 `handled` | 读写 |

- **`/dev/null` 恒 RW**：`sandbox-local` 的 `landlockProfileArgs` 让 `readWrite` 恒含 `/dev/null`（`profiles.ts:30-36`）。
- **非目录 grant 只保留文件兼容位**（`EXECUTE|WRITE_FILE|READ_FILE|TRUNCATE|IOCTL_DEV`，`main.c:207-209`）——这就是 `--rw /dev/null` 能工作的原因。

### fail-closed：错误码 125 与 fatal 行前缀

所有启动器级失败统一返回 `EXIT_LAUNCHER_FAILURE = 125`（`main.c:112`），fatal 行前缀 `landlock-run: `（`fail` 打印 `landlock-run: <prefix>[: <detail>]`，`main.c:118-125`）。内核不支持时打印 `landlock is not enforced by this kernel (ABI unsupported or disabled)` 且**不 exec 命令**即退出。`open(path, O_PATH|O_CLOEXEC)` 失败也 fail-closed——注释说明「静默收窄本可安全，但让调用方拿到未获得的 profile 不值得歧义」。

### probe 分支

`main` 的 probe 分支（`main.c:269-283`）用 `probe_root="/"` 建**最大 ruleset** 真实限制自身，stdout 打印唯一一行 `landlock: fully enforced` 或 `landlock: partially enforced (older ABI)` 后返回 0。probe 是权威，不是内核版本——内核无 Landlock 或 LSM 禁用时，无论版本都 probe 出 `unusable`。

### JS entry：launcherPath 解析与 unusable 语义

`packages/entry/src/index.ts`（127 行）导出：

- `launcherPath()`（L69-83）：拼 `@deepseek-ai/node-addon-landlock-run-<platform>-<arch>/package.json`，`join(dirname(...), 'bin', LAUNCHER_BIN)`；解析失败返回包边界内的**绝对路径、永不存在的确定性路径**——绝不 cwd-relative，避免 cwd 决定哪个二进制做 confinement。
- `probe(launcher, { timeoutMs })`（L116-127）：`spawnSync(launcher, ['--probe'])`；非 0 退出 → `'unusable'`；stdout 含 `partially enforced` → `'partial'`；否则 `'full'`。同步设计（消费者跑一次并缓存）。
- `grantArgs(grants)`（L94-99）：`[...readOnly.map(r=>['--ro',r]), ...readWrite.map(r=>['--rw',r])]`，read-only 在前、保持调用方顺序。

`LandlockEnforcement = 'full' | 'partial' | 'unusable'`（L41）。设计红线（L12-15）：**无任何环境变量覆盖**，哪个二进制做 confinement 绝不可由环境决定。

## 在整体中的位置

landlock-run 是主仓库**进程沙箱能力**的后端之一，与 Python SDK 无直接依赖（`native/` 与 `python/` 是两条平行子树）。`packages/sandbox/sandbox-local/src/index.ts` 的 `PLATFORM_CHAINS`（L159-166）：

| 平台 | 链 |
| --- | --- |
| `linux` | `['bwrap','landlock']` |
| `darwin` | `['seatbelt']` |
| `win32` | `['windows-acl']` |

Linux 上先 probe `bwrap`，失败（`unusable`）再 probe Landlock 启动器——landlock 是 `bwrap` 不可用时的第二档。`landlockProfileArgs`（`profiles.ts:30-36`）把 `SandboxPolicy` 映射为 `grantArgs({ readOnly: ['/'], readWrite })`，`readWrite` 恒含 `/dev/null`，workspace-write 模式再加 `/tmp` 与 workspace 根。

### 消费者双重判据

因为 exec 成功后的 child 也可能返回 125，消费者 `RUNNER_FAILURE_RULES.landlock` 要求 `allowedExitCodes: [125]` **且** `fatalSignatures: ['landlock-run: ']`（`sandbox-local/src/index.ts:233-237`）；`informationalLines` 单列 partial 提示行避免误判。这与 `docs/cli-contract.md:22-23` 一致。

## 延伸阅读

- [导读](/overview) · [组件地图](/components/) · [执行能力](/components/execution) · [API / SDK / Typert / Host](/components/api-sdk)
