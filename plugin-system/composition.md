# 组合、配置与作用域

DSH 不把「装哪些插件」写死在代码里：`dsh --profile <name>` 从分层 patch 拼出生效配置树，`agent-presets` 与 `scope` 再把 per-session 组合施加到每个 agent。本页讲清 profile/bundle/patch 三层组合、`cordis.yml` 的 entry 语法、以及 scope 作用域语义。术语精确定义见[术语表](/appendix/glossary)。

## profile、bundle 与 patch 分层

### 三个名词

| 词 | 定义 | 证据 |
| --- | --- | --- |
| **profile** | `$DSH_HOME/profiles/<name>` 下的命名组合目录：`package.json`（`dsh.profile.bundles` 有序列表 + 树外插件依赖）加一份用户自己的 `cordis.patch.yml`。`web` 与 `headless` 随仓库附带 | `packages/boot/app-boot/src/profile.ts:5-13` |
| **bundle** | npm 包，manifest 用 `"dsh": { "bundle": { "patch": "./cordis.patch.yml" } }` 指向其 patch 层；`dsh-base` 是每个 profile 的第一层 | `packages/boot/app-boot/src/profile.ts:41-45`、`packages/bundle/base/package.json:36-40` |
| **patch（补丁层）** | 按行 `id` 整体替换某行的 `config`，或用 `insert` 插入新行；逐层施加，后层同 `id` 胜出 | `packages/bundle/base/cordis.patch.yml:1-13` |

### 分层施加顺序

生效树以空列表为根，按以下顺序施加（后层胜出，逐行）：

| 序 | 层 | 读取方式 |
| --- | --- | --- |
| 1 | bundle 层，按 `dsh.profile.bundles` 顺序 | `loadProfile` 解析每个 bundle 的 `dsh.bundle.patch`（缺失 throw）`packages/boot/app-boot/src/profile.ts:388-397` |
| 2 | profile 自身的 `cordis.patch.yml` | `loadOptionalPatches`（缺失=无层，坏文件 throw）`packages/boot/app-boot/src/profile.ts:398-401` |
| 3 | home 级 `$DSH_HOME/cordis.patch.yml`（机器本地偏好，作用于所有 profile，故优先于逐 profile 层） | `loadOptionalPatches` `apps/cli/src/profile-boot.ts:147` |
| 4 | `--patch <path>` 覆盖，按 argv 顺序 | `loadOverlayPatches`（缺失 throw）`apps/cli/src/profile-boot.ts:148` |

最后再叠 shipped agent-presets root 与 telemetry 开关（`apps/cli/src/profile-boot.ts:159-169`）。整体铺平成一次 `composeEntries([bundlePatches, profile.patches, homePatches, overlays])`（`apps/cli/src/profile-boot.ts:149-151`）；`composeEntries` 委托 include 的 `applyEntryPatches([], ...)`，因此组合、flag 推导与 `--dump-config` 三者不会与真实挂载漂移（`packages/boot/app-boot/src/profile.ts:413-420`）。profile 目录里的根 `cordis.yml` 每次启动都重写为 `[]`——整个组合就是 patch 层，防止 Loader 写回把已组合行烘焙进该文件（`apps/cli/src/profile-boot.ts:67,98-103`）。

### patch 的施加语义

`applyEntryPatches(data, patches, warn)` 是唯一的 patch 语义实现（`vendor/include/src/index.ts:58-128`）：

- `structuredClone(data)`；无 patch 直接返回。
- 建立 `entryMap`（递归 group 的 `config` 数组）。
- `insert`：带 `id` 时插入目标 group 的 `config`（目标必须是 group，否则 warn）；不带则插入顶层。
- **插入后立即 `buildMap(insert)`**，让同一列表里靠后的 patch 能命中靠前刚插入的行。
- 非 `insert` 必须带 `id`；`name` 不匹配 warn 跳过，其余键整体 override 写入目标行。

关键性质：patch 是**整行替换 `config`**（不是深合并键），可插入新行（`apps/cli/reference/README.md:9`）。`insert` 行以引用进树、后续 id-targeted patch 就地改对象，故 live recompose 每代都 `structuredClone`（`apps/cli/src/profile-boot.ts:235-245`）。

## 三个随仓库附带的 bundle

| bundle | 构成 | 差异 |
| --- | --- | --- |
| **`dsh-base`** | 无运行时 API（`src/index.ts` 纯 `export {}`）；实质是 `cordis.patch.yml`，由 `dsh.bundle.patch` 声明 | 每个 profile 的第一层：一个 `insert:` 块铺在空根上 |
| **`dsh-web-app`** | 覆盖 `dsh-base` 之上的 web patch 层 + 运行时胶水插件 `web-app`（frontend dist、web-surface prompt、bash 变量、URL 行） | 挂 host/传输层 + 浏览器 roster；把模型可见行大面积 `disabled` 让位给 preset |
| **`dsh-headless`** | 覆盖 `dsh-base` 之上的一次性直驱层 | 无 Host/HTTP/浏览器；`headless-runner` 直接建 Agent 跑一次任务 |

### `dsh-base` 第一层内容清单

`packages/bundle/base/cordis.patch.yml:15` 起的一个 `insert:` 块。行序不携带加载语义（激活由 service 可用性驱动，`:12`）；值因模式而异的行不放这里，归各 mode bundle 重述（`:6-10`）。分类如下：

| 类别 | 代表性行 `id` |
| --- | --- |
| 框架/工具服务 | `timer`、`hmr` |
| 核心脊柱 | `llm`、`session`、`typert`、`typert-loader`、`typert-gateway`、`agent`、`agent-default-model`、`agent-loop`、`tools`、`system-prompt` |
| LLM 适配器 | `llm-deepseek`、`llm-pi-ai`（dormant，零路由直到 settings 提供 profile）、`llm-retry` |
| 会话持久化/标题/查询/投影 | `session-persistence-jsonl`、`session-title`(-`llm`)、`session-query-sqlite`、`session-projection`、`session-telemetry-otel` |
| 设置/凭据/附件/问答 | `settings`、`credentials`、`attachment-local`、`user-questions` |
| 沙箱与权限 | `sandbox`、`sandbox-policy`、`bash-sandbox`、`pwsh-sandbox`、`approval`、`permission`、`shell-env` |
| 工具集 | `tool-bash`、`tool-pwsh`、`tool-jobs`、`tool-fs`、`tool-fs-search`、`fs-observation-policy`、`tool-todo`、`tool-str-replace-editor`、`tool-web`、`web`、`web-search-deepseek` |
| 技能/命令/目标/计划 | `skill`、`skill-filesystem`、`skill-badge`(disabled)、`tool-skill`、`commands`、`command-feedback`、`goal`、`goal-round-driver`、`command-goal`、`plan-mode`、`command-compact` |
| 压缩/令牌/守卫 | `token-meter`、`compaction-basic`、`tool-result-pruner`、`timeout-policy`、`spill-local`、`spill-policy`、`session-checkpoint-policy`、`repeat-tool-reminder` |
| 子代理/工作流 | `subagent`、`subagent-spawn-in-process`、`subagent-fork-in-process`、`tool-subagent`(-`control`/-`list-agents`/-`fork`/-`report`)、`workflow-worker-thread`、`tool-workflow`、`tool-ralph` |
| 文件沙箱 | `fs-sandbox` |

### `dsh-web-app` 与 `dsh-headless` 的差异

| 维度 | `dsh-web-app`（`packages/bundle/web-app/cordis.patch.yml`） | `dsh-headless`（`packages/bundle/headless/cordis.patch.yml`） |
| --- | --- | --- |
| 覆盖 base 行 | `system-prompt` persona、`hmr` disabled、`tools` mode、`session-query-sqlite` `openAt: never` | 同 `system-prompt` persona、`hmr` disabled、`tools` mode |
| `insert` 行 | host/传输层（`webserver`、`api-gateway`、`connection`、`api-remotes`、`modules`、`cordis-host-runner`、`cordis-client-runner`、`web-runtime`…）与 `ui-*` 浏览器 roster、`agent-presets`（`default: standard`） | `code-runtime`、`headless-startup`、`headless-runner`（`inject: [headlessStartup]`，`task: !!js ctx.headlessStartup.task`） |
| 对模型可见行 | 把大量 `tool-*`/`skill`/`goal`/`plan-mode`/`subagent`/`workflow` 行 `disabled: true`，让位给 per-session preset | 保留 base 的 TUI 行（单会话，进程级组合） |
| host 平面保留 | `shell-env`、`tool-jobs`/`skill`/`subagents`/`goals` 注册表、`token-meter` 等「被外部行注入或读取的服务」留在 host 平面 | — |

web-app 关闭行而非删除是刻意的：base 是共享层，缺行会在重新排序组合时悄悄复活（`packages/bundle/web-app/cordis.patch.yml:283-285`）。host-plane 归属判据见该文件 `:276-409` 的注释与 `scripts/verify-cordis-config.ts:147-171`。

## `cordis.yml` 的 loader 与 entry 行

### entry 行字段

`EntryOptions`（`vendor/loader/src/config/entry.ts:9-22`，`isolate`/`intercept` 由 `isolate.ts:5-14` 合并进来）：

| 字段 | 含义 |
| --- | --- |
| `id` | 行 id，patch 定位目标 |
| `name` | 插件模块（裸包名 / 相对 specifier / `cordis:` 前缀内建） |
| `group` | `true` 时是嵌套组（`cordis:group`），其 `config` 是子行数组 |
| `config` | 传给插件的配置（可含 `!!js`） |
| `disabled` | 是否挂载（可含 `!!js`） |
| `inject` | 覆盖插件声明的注入服务 |
| `isolate` / `intercept` | 隔离 realm / 拦截配置 |

### `!!js` 的懒解析

`!!js` 是 YAML 的 `tag:yaml.org,2002:js`（不是 `!js`，`vendor/include/src/index.ts:9-15`）。运行时求值是 `new Function('ctx','expr','with(ctx){ return eval(expr) }')`（`vendor/loader/src/config/utils.ts:5-9`）：

- 插件的 `config` 里的 `!!js`：在 **activation 时**（该 fiber 的 injections 激活后）对该插件自身 ctx 求值（`vendor/loader/src/index.ts:92-101`）。
- `disabled` 里的 `!!js`：在**每次 mount 决策**时对 entry ctx（loader ctx）求值并 `Boolean` 化（`vendor/loader/src/config/entry.ts:104-108`）。
- 其余元数据（`name`/`group`/`inject`/`intercept`/`isolate`）**保持字面**；tree carrier（`Group`/`Include`）的 `config` 也保持字面，嵌套行的 `!!js` 属于各自 fiber（`vendor/loader/src/index.ts:98-99`、`vendor/include/src/index.ts:182`）。

`dshHomePath` 在 `boot()` 里被 provide 成普通 ctx 属性，故 `!!js` 表达式可用 `ctx.dshHomePath(...)`（`packages/boot/app-boot/src/index.ts:770`）。

### isolate realm

`isolate` entry 选项（`vendor/loader/src/config/isolate.ts:71-173`）：`isolate: true` → `LocalRealm`（suffix `'#' + entry.id`），字符串 → `GlobalRealm`（suffix `'@' + label`）。`loader/patch-context` 七步：生成新 isolate map、算服务 diff、`Object.setPrototypeOf` 到父级表、swap、`reflect.notify` 唤醒隔离范围变化、清理 delim。服务可见性由 `Service[symbols.filter]` 判定——同 scope label 才可见（`vendor/cordis/src/service.ts:61-63`）。

## 五个 vendor 插件

| 插件 | 职责 | 关键点 |
| --- | --- | --- |
| `include`（`vendor/include`） | 文件 include 与 patch overlay | `applyEntryPatches` 是 patch 语义单一实现；顶层必须是数组否则 `ConfigFileError`；写入先 `.tmp` 再 `rename`，`EACCES/EBUSY/EPERM` 有界退避（`vendor/include/src/index.ts:323-342`）；`ENOENT` 且有 `config.initial` 才写初始文件 |
| `group`（`vendor/group`） | 嵌套插件组 `cordis:group` | `Group extends EntryGroup`，`static initial=[]`，`EntryGroup.key` tree-carrier；`internal/update` 时 `this.update(config)`（`vendor/loader/src/config/group.ts:116-129`） |
| `timer`（`vendor/timer`） | 可 dispose 定时器 | `ctx.timeout/interval/throttle/debounce`；全部是 fiber effect，随卸载自动清理（`vendor/timer/src/index.ts:12-145`） |
| `hmr`（`vendor/hmr`） | 插件模块热替换 + 配置热刷新 | 事件 `hmr/change`、`hmr/reload`、`hmr/config-update-failed`(parallel)；强制要求 `loader.internal`（`--expose-internals`）（`vendor/hmr/src/index.ts:20-31,120-122`） |
| `logger-console`（`vendor/logger-console`） | 控制台日志 exporter | `ConsoleExporter` 注册为 `ctx.logger.exporter`；Config `colors/maxLength/levels/showDiff/showTime/label`（`vendor/logger-console/src/shared.ts:31-42`） |

## per-session 组合：agent-presets 与 persona

### agent-presets

`packages/preset/agent-presets`：`SETTINGS_NAMESPACE='agent-presets'`，Config `default`(required)/`roots`/`includeUserRoot`（`packages/preset/agent-presets/src/index.ts:40,82-93`）。核心是 **standing mount**——同一 preset 的插件/工具/prompt section 实例全局唯一，agent 经 `dsh-scope` 的 `bindScopeParent` join（不是每 session 一份组合）（`packages/preset/agent-presets/src/index.ts:1-21`、`mount.ts:275-288,316-325`）：

- `ensureStanding(preset)`：单飞 `standing` Map；`compositionStamp`（mtimeMs+size）变了起下一代；否则 `createScope(selfCtx, {agentPreset:id})` + `mountPreset(scope.ctx, preset)`，失败删除并 `scope.dispose()`（`index.ts:491-534`）。
- `mountPreset` 两道守卫（`mount.ts:332-381`）：`inactiveRows`（enabled 行 fiber 缺 inject 服务）非空抛错；`leakedServices`（服务泄漏到 root realm）非空抛错——**preset 服务必须落在 isolate realm 或移到 host 平面**（`mount.ts:189-203,283-301`）。这正对应[服务目录](/appendix/service-catalog)里「拒绝永不激活或发布进根服务域的配置行」。
- `PresetTree extends Include`：`import` 把裸包名从 harness base 解析；`write()` 空实现（preset 是输入不是持久化目标，杜绝会话结束把 shipped 组合截断成 `[]`）（`mount.ts:57-112`）。
- 会话侧 `resolveSessionPreset` 倒序找最后一个 `agent-preset/selected`，否则取 `header.agentPreset`——因为 preset 决定模型可见的 tool schema/prompt section，必须可重放（model-visible ⟺ logged）（`session.ts:48-54`）。

### persona

`packages/preset/persona`：`name='persona'`、`inject=['systemPrompt']`，Config `text`(required)/`complete`(默认 false)/`includeRuntimeContext`(默认 true)（`packages/preset/persona/src/index.ts:28-52`）。`apply` 注册 `systemPrompt.section(PERSONA_SECTION, PERSONA_ORDER, text)`。它**作用域内覆盖 `deployment:persona`**；全局挂载会与注册表自身注册冲突 fail loud（`packages/preset/persona/src/index.ts:4-13`）。

## scope 体系

两层层级、扁平，术语定义见[术语表](/appendix/glossary)。源码在 `packages/core/scope/src/index.ts`：

| 概念 | 语义 | 证据 |
| --- | --- | --- |
| **scope key** | `ScopeKey = object`，opaque、按对象身份比较；DSH 惯例：一个活着的 agent 就是自己 scope 的 key | `packages/core/scope/src/index.ts:14-15` |
| **两层层级** | 贡献要么全局，要么恰好属于一个 scope key；scoped 注册**不向下继承**给子代理，子树行为用 lineage 数据表达而非 scope 结构 | [术语表](/appendix/glossary) |
| **`agent.ctx`** | 该 agent 的 scoped 上下文；经它注册的贡献既 scope 可见也 scope 生命周期，其监听器参与 scope 过滤派发 | [术语表](/appendix/glossary) |
| **`createScope` / `bindScopeParent`** | 铸 scope（继承铸造插件的依赖 API）；父链绑定一次性、带环检测 | `packages/core/scope/src/index.ts:137-147,72-82` |
| **`scopeTarget`** | 事件**沿链向上流、从不下流**：ancestor 监听器收到 descendant 事件 | `packages/core/scope/src/index.ts:170-185` |
| **shadowing（遮蔽）** | 同名就近取胜：scoped 工具/提示词段/变量在该 scope 内替换全局同名版本 | [术语表](/appendix/glossary) |
| **restriction** | `tools.restrict` 按交集过滤 scope 的全局工具集；scope 本地注册在过滤后合并 | [术语表](/appendix/glossary) |
| **setup window（装配窗口）** | `CreateAgentOptions.setup`：scope 与 agent 对象已存在、agent/session 尚未发布；只注册不驱动 agent | [术语表](/appendix/glossary) |
| **lineage（谱系）** | `parentSession`、`delegationDepth`、`subagentDepth` 以数据承载，永不改变可见性 | [术语表](/appendix/glossary) |

## 关键配置门：verify-cordis-config

`scripts/verify-cordis-config.ts` 是 hygiene 链的一环（`package.json:128`），校验 Loader entry 元数据与插件解析：

- **裸插件必须进 resolver manifest 的 `dependencies`**（`scripts/verify-cordis-config.ts:342-364`）：examples 从 `examples/package.json`，app overlay 从 `apps/cli/package.json` + 各 bundle manifest；本地 workspace 包还须经 `tsconfig.base.json` 的 `paths` 解析到 `.ts/.tsx` 源（`:300-340`）。
- **元数据必须完全静态**：`metadataFields = ['id','name','group','inject','intercept','isolate']`（`:41`）；这些字段里出现 `!!js` 节点即报「`!!js is not interpolated here`」（`:416-438`）。
- **`disabled` 是唯一被插值的元数据字段**（`:431-453`）：其自身的 `!!js` 允许且必须可解析（仅编译不执行，`:462-472`）；`disabled` 下嵌套的表达式保持 truthy 数据，必须字面。
- **preset 平面分离**（`:147-171`）：shipped preset 的 `agent.cordis.yml` 行不得重复 host 组合仍在跑的行——「一行恰好属于一个平面」。
- **client 半声明**（`:115-128`）：`packages/client/*` 包 `exports "./client"` 当且仅当声明 `dsh.client`，否则浏览器半永远不被服务。
