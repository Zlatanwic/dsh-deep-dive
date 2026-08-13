# 工程化

DeepSeek Harness 的工程化以「两个编译 face + 门禁树 + 五条测试车道 + 生成器/校验器对」为骨架：`tsc -b` 管类型、`tsdown` 管运行时 bundle，`run-gates.ts` 把全部校验组织成 DAG，文档与 Agent Notes 由机器强制新鲜度与双语配对。

## 构建体系

### tsc -b 项目引用与双 face

根 `package.json:20-24` 的构建链：

```
build = build:lib:host + build:lib:client + build:web
build:lib:host = tsc -b tsconfig.host.json && tsdown --env.DSH_BUILD_FACE host
build:lib:client = tsc -b tsconfig.client.json && tsdown --env.DSH_BUILD_FACE client
```

「face（编译面）」是 host/client 两个互斥的 `ts.Program`。拆分的唯一原因是 cordis `Context` 的同名 declaration merge 会在一个 program 内冲突（`tsconfig.json:1-15` 注释）。`tsconfig.json` 是 solution 根：`files: []`（program-less）、`references` 只指向两个 face 聚合，注释强调 **NEVER flatten 成一个 ts.Program**。

- `tsconfig.host.json` 引用 ~180 个 host 包，排除 `packages/client/*/src` 与 `*.client.*` 测试；
- `tsconfig.client.json` extends `tsconfig.base.client.json`，覆盖 `packages/client/*/tests` 与 `packages/*/*/tests/**/*.client.*`；
- `api/remotes` 是唯一 Host/Client 双 tsconfig 的 split 包（`docs/development.md:62`）。

`tsconfig.base.json` 三重职责：共享 compilerOptions（`strict`、`noUncheckedIndexedAccess`、`exactOptionalPropertyTypes`、`composite`、`incremental`）、源平面 `paths` 映射（每个 `@deepseek-ai/dsh-*` 解析到 `src`）、vitest resolution facade。

### tsdown 运行时 bundle

构建顺序：`tsc -b tsconfig.host.json` → `tsdown --env.DSH_BUILD_FACE host` → `tsc -b tsconfig.client.json` → `tsdown --env.DSH_BUILD_FACE client` → `build:web`。两次 tsdown 使用同一个完整 workspace match；包级 `tsdown.config.ts` 按 `DSH_BUILD_FACE` 选 entry——普通 Client 插件在 Client 阶段同时产出 Node loader 与 browser bundle，`api-remotes` 用 `hostPhase: true` 在 Host 阶段提前产出 Host entry。tsdown 只消费前序 tsc emit 到 `lib/types` 的 JS；Typert 只在 Host tsdown 运行。

### 源码启动契约

`dsh` CLI 源码启动走 `node --import tsx/esm apps/cli/src/bin.ts`（`package.json:136`）——tsx 的 ESM-only hook，被触达的模块必须保持 ESM（无 CJS-only exports），因为 Node 原生 TS 模式在 engines 范围（`^22.19 || >=24`）内不可用。`dev:web`（`package.json:141`）= `tsx scripts/dev-web.ts --poll`，用 tsdown JS API watch 所有 `manifest.dsh.client.platform === 'web'` 的插件包。

### clean.ts

`scripts/clean.ts` 先 plan 再删，规划校验所有目标后才删除任何东西（`clean.ts:58-63`）。算法：删根级 `.typecheck` 与 `*.tsbuildinfo`；`buildOutputDirectories` 从 Project Reference 图 DFS，凡 `outDir` 以 `/types` 结尾的取 `dirname`（即 `lib/`）删除——因为 parent lib 同时持有运行时 bundle；遍历 `packages/<group>/<pkg>`，无 `package.json` 的目录仅当其剩余条目都属于 `knownOrphanEntries`（`['node_modules','lib','.typecheck']`）才删，含未知文件整体拒绝。`addIfPresent` 经 realpath + `assertDescendant` 保证删除目标不越过仓库边界。

## 门禁树

### run-gates.ts

`scripts/run-gates.ts` 是公共聚合名的执行器。`Mode` 联合 14 个 mode：`ci-primary`、`ci-linux-primary`、`ci-static`、`ci-lint-contracts-ready`、`ci-coverage`、`ci-snapshot`、`ci-artifacts`、`ci-consumers`、`ci-windows-blocking`、`ci-windows-complete`、`ci-windows-observational`、`node-compat`、`check-all`、`doc-sync`。

`Gate` 接口 = `id / label / displayCommand / command / args / needs? / env? / allowFailure?`（`run-gates.ts:35-44`）。`needs` 构成 DAG，`validateGateGraph` 拒绝重复 id、未知依赖、依赖环；`runGates` 做有界 in-process 调度（`needs` 任一 failed 则下游标 `skipped`，`allowFailure: true` 不改变退出码）。

并发默认：`check-all`/`doc-sync` 本地 cap 到 `min(4, available)`（多个 doc gate 各自构建完整 ts.Program），其余用 `availableParallelism()`；`DSH_GATE_CONCURRENCY` 可覆盖。

`doc-sync` 叶子（`docSyncLeafGates`）是文档门禁完整清单：doc-typecheck、cordis-catalog、client-catalog、export-jsdoc、tool-catalog、config-catalog、persistence-catalog、doc-graphs、scoped-events、markdown-wrap、markdown-links、public-repository-links、doc-refs、package-paths、config-source-ownership、package-readme-model-experience、mermaid、agent-note-classification、agent-note-format、archived-agent-notes、type-equivalence、skill-invocation-metadata、translation-prompt、translation-pairing、doc-budgets、docs-site-projection、docs-site-build、package-readme-limitations。

### verify-* 一句话职责表

| 脚本 | 职责 |
| --- | --- |
| `verify-runtime-closure` | BFS 校验运行时依赖闭包的 peer 完整性 |
| `verify-cordis-config` | Raw/Web `cordis.yml` 的 bare 插件必须出现在 resolver manifest 的 `dependencies` |
| `verify-md-wrap` | 强制「一段一个物理行」 |
| `verify-md-links` | 拒绝缺失目标与死 `#fragment` 锚点 |
| `verify-dsh-package-licenses` | 校验 dsh 包 license |
| `verify-package-invariants` / `verify-built-package-invariants` | 校验每个包拥有 `./invariant` companion / 在构建产物上校验 |
| `verify-mermaid` | 校验 Mermaid 图 |
| `verify-agent-note-format` / `verify-agent-note-classification` / `verify-archived-agent-notes` | Agent Note in-file 格式 / class 树闭合 / archived 三件套与冻结 manifest |
| `verify-type-equiv` | `ts type-equiv` / `ts public-api` 粘贴块与源码声明一致 |
| `verify-translation-pairing` | 英中 pair 完整、结构一致、git blob hash 记录 |
| `verify-doc-budgets` | 词数天花板 |
| `verify-export-jsdoc` | 每个导出有 JSDoc（`@param`/`@returns`） |
| `verify-node-next-types` | 用临时 NodeNext consumer 校验构建出的声明 |
| `verify-vendored-links` | vendored 名在 lock 解析为 workspace `link:` 且无 registry 副本 |

### gen-* 生成器表

| 脚本 | 产物 | 机制 |
| --- | --- | --- |
| `gen-tool-catalog` | `docs/tool-catalog.md` | boot 每个 tool 插件收集 computed schema（运行时注册是唯一真源） |
| `gen-config-catalog` | `docs/config-catalog.md` | 从 entry/config 类型/JSDoc/静态 Schemastery schema 生成，每包必须分类 |
| `gen-persistence-catalog` | `docs/persistence-catalog.md` + `known-event-types.ts` | 从 `SessionEventMap` merge 提取 durable-record 词汇 |
| `gen-cordis-catalog` | `docs/subsystems/*` GENERATED 区域 + `cordis-api/inherited.md` | 从 Typert catalog 投影，字节一致注入双语两侧 |
| `gen-doc-graphs` | 关系图层 | source 可枚举事实 + manifest 政策 + curated 图 |
| `gen-module-graph` | `docs/module-graph.md` | 从 in-repo `peerDependencies` 生成 Mermaid + 依赖表 |
| `gen-scoped-events` | `packages/core/scope/src/scoped-events.generated.ts` | 从 TS Program 生成 invariant resolver map |
| `gen-client-catalog` | `cordis-client-runner/src/client/slot-catalog.ts` | 词法扫 web bundle 的 slot 声明 |
| `gen-third-party-notices` | `THIRD_PARTY_NOTICES.md` | 从 workspace/vendor/pyproject/patch 清单生成 |

### generator --check 模式

所有 `gen-*` 统一约定「默认写入、`--check` 校验新鲜度」，package.json 里 `verify-*` 即 `<gen> --check`。`gen-cordis-catalog` 的生成区域嵌 `file:line` source pointer，在记录符号之上插入行会使产物 stale，失败表现为「byte-for-byte 复现每个已提交 catalog」测试不通过。

## 测试策略

### vitest 多配置

| 车道 | 命令 | 说明 |
| --- | --- | --- |
| unit | `pnpm run test` | `vitest run`，thread-safe + process-bound 双 project |
| coverage | `pnpm run test:coverage` | per-file 100%（statements/branches/functions/lines 全 100） |
| e2e | `pnpm run test:e2e` | 真实 API，无 key 自 skip，`retry: 2` |
| snapshot | `pnpm run test:snapshot` | keyless 重放，`DSH_SNAPSHOT` 三态 |
| web | `pnpm run test:web` | build + 浏览器 snapshot（串行，`testTimeout: 180_000`） |

所有配置经 `vite-tsconfig-paths` 指向 `tsconfig.base.json`，bare workspace import 解析到 `src` 而非 `lib/`（source plane only，`docs/testing.md:37-39`）。

### per-file 100% 覆盖率门

`test:coverage`（不是 `test`）是 CI 的 coverage gate。`coverage.include: ['packages/*/*/src/**/*.{ts,tsx}']`，`exclude` 掉 `types.ts`/`bin.ts`/`worker.ts`、self-modification、client GUI 债务（`TODO(gui)`）、typert/generator、Windows-only、pwsh-only 等（`vitest.config.ts:169-268`）。CI 额外挂 `coverage-uncovered-locations.cjs` reporter 打印精确 `path:line:col`。

### keyless snapshot 重放

| 组件 | 职责 |
| --- | --- |
| `llm-replay` | fixture 即持久化 session log：`assistant/chunk` 事件按 `(turn, step)` 分组重建每个 `stream()` 的 chunk 序列；`replay.override.json` sidecar 覆盖不可重建的纯抛错/cancel；`&#123;&#123;fromRequest:&lt;regex&gt;&#125;&#125;` 占位符 |
| `llm-mock-server` | 可脚本化 OpenAI 兼容 HTTP/SSE 服务器，FIFO `--sequence`（`stream_disconnect`/`rate_limit`/`success` 等） |
| `acp-snapshot` | 四层：launcher（tsx 源 / plain Node lib）、harness（`runScenario` 驱动 ACP + harvest session log）、normalizers（id/UUID/header scrub）、factory（`defineAcpSnapshotSuite` 注册 describe/it 树） |

`DSH_SNAPSHOT` 三态：`replay`（默认，keyless）/ `record`（真实 API）/ `refresh`。replay 并行（`DSH_SNAPSHOT_MAX_CONCURRENCY`，默认 `min(5, cpu)`），record/refresh 串行。

### 环境变量

`DSH_GATE_CONCURRENCY`（gate 并发）、`DSH_COVERAGE_MAX_WORKERS`、`DSH_E2E_MAX_WORKERS`、`DSH_SNAPSHOT_MAX_CONCURRENCY`、`DSH_EXAMPLE_MODE=lib`、`DSH_SNAPSHOT`、`DSH_HOME`、`DSH_NODE_COMPAT_SKIP_TYPECHECK`、`DSH_DOC_TYPECHECK_USE_BUILD_OUTPUT`、`DEEPSEEK_API_KEY`/`DEEPSEEK_BASE_URL`。

## 文档体系

### tiers

`docs/AGENTS.md:19-32` 的「one home per fact」分层：

| 层 | 内容 |
| --- | --- |
| 根/子树 `AGENTS.md` | 常驻命令，1-3 行/条，链到 home |
| `architecture.md` | 有序地图，改 `packages/` 前读 |
| `subsystems/` | 每子系统一页 reference + 生成的 Cordis API |
| Agent Notes | 活跃决策记录（why / what-given-up） |
| `postmortem/` | 事故故事（唯一允许 war-story 叙述的层） |
| `cookbook/` | 带编号 verify 步骤的分步 how-to |
| Package README | 每包契约（config/语义/限制/扩展点/Model Experience） |
| Generated reference | tool/config/persistence/module 等 catalog，从 source 重生成 |

### 双语配对与 doc budgets

英文 `foo.md`、中文 `foo.zh.md`、一致性记录 `foo.i18n.yaml` 三者同居；**不**建 `zh-CN/` locale 目录——`foo.zh.md` 投影到根路由、`foo.md` 投影到 `/en/`。`verify-translation-pairing` 强制完整 pair、结构一致、每个 in-scope 文档记录 git blob hash；CLI `--list`/`--write`/`--cached`。

`verify-doc-budgets` 按 `scripts/doc-budgets.manifest.json` 设词数天花板（根 `AGENTS.md` 1900、`docs/architecture.md` 2400 等）；超限先 relocate → 再 condense → 最后才 raise。

### catalog 生成器

四类 catalog 见上表：`gen-tool-catalog`（运行时注册为真源）、`gen-config-catalog`（每包分类 `config/no-config/seam/library`）、`gen-persistence-catalog`（`SessionEventMap` merge → durable-record 词汇）、`gen-cordis-catalog`（Typert 投影 → `docs/subsystems/*` GENERATED 区域），统一 `--check` 新鲜度门。

## Agent Notes

`{lifecycle}/{class}/yyyy-mm-dd-topic-title.md` 两轴编码（`.agents/notes/README.md:9-17`）：

| 轴 | 值 |
| --- | --- |
| lifecycle | `proposed`（实现前评审）/ `implemented`（已落地）/ `rejected`（仅当理由仍防止诱惑性错误）/ `archived`（冻结历史） |
| class | `feature` / `bug-fix` / `simplification` / `architecture` / `process` / `testing`（闭合集，`refactor` 刻意不存在） |

- **何时写**：每个非平凡变更必须在同一 PR 加/更新至少一条 Note；纯机械/局部编辑豁免；更新已拥有该决策的 note 即满足。
- **in-file 格式**：前三行 `# Agent Note: <title>` + 空行 + `Status:`，正文以 `## Problem` 开头，`## Alternatives considered` 对每个 note 强制。
- **归档冻结**：`archived/{class}/` 只收 implemented；归档移动完整英/中/sidecar 三件套、插入 `Archived: YYYY-MM-DD`、re-record sidecar；封存后永久冻结，gate 跳过 archived 源，绝不 edit 或视为当前权威。

## vendoring 与本地修改日志

`vendor/` 是 9 个 Cordis 生态包的 pinned 源拷贝，manifest 记录上游 SHA（`vendor/README.md`）。更新走 sync 流程，re-apply 或 retire 已记录的本地修改（18 项），再 `pnpm run test && pnpm run build`。`verify-vendored-links` 断言每个 vendored 名解析为 workspace `link:`。`patches/` 目前只有一项 `node-pty@1.1.0.patch`。

## CI workflows 清单

| workflow | 职责 |
| --- | --- |
| `ci.yml` | 主门禁矩阵：node-24 静态/coverage/consumers + node-compat（22.19/26）+ python-sdk/runtime + windows（Wine）+ windows-native + `all-checks-passed` 聚合 |
| `e2e.yml` | 真实 DeepSeek API e2e（preflight 强校验 key 防自 skip 假绿） |
| `docs-pages.yml` | `doc-sync` 后 deploy Pages |
| `release.yml` / `release-vendor.yml` | dsh/vendor 两段式发布（每 PR pack 证明 + tag 单点 publish） |
| `sandbox.yml` | keyless 真实内核 confinement 证明（bwrap/Landlock OS×runner 矩阵） |
| `issue-policy.yml` / `issue-lifecycle.yml` | 议题/PR 元数据校验 + ProjectV2 状态机 |
| `landlock-run.yml` / `landlock-run-release.yml` | native OS/arch 矩阵 + 发布 |
| `build-exe-for-python-sdk.yml` / `python-release.yml` | Python SDK 单文件构建 / 发布 |

`all-checks-passed` 是单一稳定必需检查：`needs: [node-24, node-24-coverage, node-24-consumers, node-compat, python-sdk, python-runtime, windows]`，`if: always()` 是 load-bearing（否则 skipped 必需检查被 GitHub 算通过）；`windows-native` 刻意缺席 `needs`。

## 常用命令速查表

```sh
pnpm install                # workspaces + lefthook 安装
pnpm run clean              # 删构建输出 + 安全残留
pnpm run build              # tsc -b host/client + tsdown + build:web
pnpm run typecheck          # build:lib:host + tsc -b tsconfig.client.json
pnpm run lint               # build:lib:host + run-oxlint .
pnpm run duplication        # jscpd 克隆检测
pnpm run test               # vitest unit（双 project）
pnpm run test:coverage      # per-file 100% 门禁
pnpm run test:e2e           # 真实 API，无 key 自 skip
pnpm run test:snapshot      # keyless snapshot（-t <name> 过滤）
pnpm run test:snapshot:record  # 重录 expected（需 key）
pnpm run test:web           # 浏览器 snapshot（DSH_SNAPSHOT=replay）
pnpm run doc-sync           # 全部文档门禁叶子
pnpm run hygiene            # knip + publint + constraints + licenses + invariants + …
pnpm run check:all          # 本地综合门禁（check-all mode）
pnpm dsh --profile headless "task"   # 从源码跑一个任务（需 DEEPSEEK_API_KEY）
```

## 延伸阅读

- [导读](/overview) · [组件地图](/components/) · [架构总览](/architecture/) · [Python SDK 与 Landlock](/components/python-native)
