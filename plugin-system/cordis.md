# Cordis 内核源码解析

本页逐文件拆解 vendored Cordis 内核（`vendor/cordis`）：`Context` 的 Proxy 服务容器、依赖注入与 `Fiber` 生命周期、四种事件派发的源码实现、可逆注册、`isolate` realm，以及 DeepSeek 在 vendored 版本上做的 18 条本地加固。所有行号相对 `D:\deepseek-harness`。

## 模块地图

入口 `vendor/cordis/src/index.ts:1-14` 只做 re-export。内核由七个源码文件加一个被 `context.ts` 内引的 `reflect.ts` 组成：

| 文件 | 职责 | 关键位置 |
| --- | --- | --- |
| `context.ts` | `Context` 代理化服务容器、`extend`/`isolate`/`intercept` | `vendor/cordis/src/context.ts:42-146` |
| `service.ts` | 具名服务基类 `Service`、`provide` 与 config 合并 | `vendor/cordis/src/service.ts:11-115` |
| `events.ts` | 事件总线与五种派发模式、`internal/*` 内建事件 | `vendor/cordis/src/events.ts:131-319` |
| `fiber.ts` | 插件运行时实例 `Fiber`、生命周期状态机 | `vendor/cordis/src/fiber.ts:184-754` |
| `registry.ts` | 插件注册 `RegistryService`、`Inject` 声明 | `vendor/cordis/src/registry.ts:195-337` |
| `reflect.ts` | 服务解析、`Context` proxy trap、`mixin` 平铺 | `vendor/cordis/src/reflect.ts:135-206` |
| `logger.ts` | 结构化日志 `Logger`/`LoggerService` | `vendor/cordis/src/logger.ts:194-270` |
| `utils.ts` | `DisposableList`、`symbols`、`createCallable` 等 | `vendor/cordis/src/utils.ts:5-40` |

**版本事实**：`vendor/cordis/package.json:4` 声明 `version 4.0.1`，但 `vendor/README.md:17` 的清单表仍写 `4.0.0-rc.7`——manifest 表未随本地 manifest 再生成同步（`raw/01-plugin-substrate.md`「发现与要点」第 1 条）。该包把 `loader`/`include` 声明为 optional peerDependency（`vendor/cordis/package.json:35-46`），依赖 `@standard-schema/spec` 与 `@deepseek-ai/cosmokit`。

## Context：Proxy 化的服务容器

`class Context`（`vendor/cordis/src/context.ts:42-146`）构造时用 `new Proxy(this, ReflectService.handler)` 包装自身（`context.ts:74`），先建 root fiber 再初始化 `reflect`/`registry`/`events`/`logger` 四个 `*Service`，最后清空 root fiber 的 effect 记录（`context.ts:82`）。**构造函数返回的是 proxy 而非 `this`**。

`get`/`set` 的完整语义由 `ReflectService.handler`（`vendor/cordis/src/reflect.ts:135-206`）给出：

| 操作 | 语义 |
| --- | --- |
| special property 读 | symbol、`prototype`/`then`、数字串、`_` 开头直读，不走服务解析（`reflect.ts:136-171`，`isSpecialProperty` 在 `reflect.ts:86-91`） |
| 普通属性读 | 先查 `reflect.props[prop]`；accessor 直接调 `def.get`；否则走 `internal/get` waterfall，默认行为沿 `fiber.store` 找 impl（`reflect.ts:136-171`） |
| 缺失报错 | `inject` 声明了但不可得时抛 `cannot get required service "X" in inactive context`；隔离边界不符也报错，错误信息被 `enhanceError` 拼上调用栈（`reflect.ts:73-78`） |
| 属性写 | special 直写；无 `provide` 声明且非 root fiber 抛 `cannot set property "X" without provide`；accessor 走 `def.set`；服务写走 `internal/set` waterfall（`reflect.ts:173-197`） |
| `has` | special 直查；否则 `Reflect.has(target, prop) \|\| !!reflect.props[prop]`（`reflect.ts:199-205`） |

`ReflectService` 构造器（`reflect.ts:213-223`）用 `mixin` 把核心方法平铺到 `ctx`，这正是 `ctx.on`/`ctx.effect`/`ctx.plugin` 的来源：

| 来源服务 | 平铺到 `ctx` 的方法 |
| --- | --- |
| `reflect` | `get`/`set`/`provide`/`accessor`/`mixin` |
| `fiber` | `runtime`/`effect` |
| `registry` | `inject`/`plugin` |
| `events` | `on`/`once`/`parallel`/`emit`/`serial`/`bail`/`waterfall` |

## 依赖注入：inject → Service → Fiber

**`inject` 声明**（`vendor/cordis/src/registry.ts:19-89`）：`Inject<M>` 是 `(keyof M)[]` 或 `{[K]?: M[K]}`；`@Inject` 装饰器把声明记进 class 元数据，`Inject.resolve` 归一化数组/对象/继承元数据到 name→config 映射。

**`ctx.plugin()`**（`registry.ts:316-336`）：`resolve` 出 function 或 `{apply}`，首次注册建 `Runtime`，`new Fiber(...)` 后返回 `Object.create(fiber)` 且 `wrapped.then = () => fiber.await().then(...)`——**`ctx.plugin()` 返回可 await 的 thenable fiber**。`inject(inject, callback)`（`registry.ts:300-302`）是 `plugin({inject, apply: callback})` 的简写。

**`Service` 基类**（`vendor/cordis/src/service.ts:42-59`）：构造器里 `name ??= this.constructor['provide']`，随后 `self.ctx.reflect.provide(name, self, this[symbols.check])`——**服务随所属 fiber 自动卸载**。`[symbols.filter]`（`service.ts:61-63`）做隔离判定：同 scope label 才可见。`[symbols.resolveConfig]`（`service.ts:86-102`）沿 intercept 原型链收集该服务名的 intercept（离 root 越近越先），再合并——这是「intercept config 合并」的单一实现。

**生命周期状态机**（`FiberState` 是 `const enum`，`vendor/cordis/src/fiber.ts:147-154`）：

| 状态 | 含义 |
| --- | --- |
| `PENDING`(0) | 构造后、依赖尚未齐备 |
| `LOADING`(1) | 依赖已齐、正在 `_execute` 跑 apply |
| `ACTIVE`(2) | 正常运行 |
| `FAILED`(3) | apply 抛错 |
| `DISPOSED`(4) | 已卸载 |
| `UNLOADING`(5) | 正在卸载（重载的中间态） |

`const enum` 无运行时对象，所以 `packages/boot/app-boot/src/index.ts:671-673` 用字面量 `0/2/3` 镜像。激活的判定链是：`_checkImpl(name)`（`fiber.ts:597-609`）用 `reflect._getImpl(name, true)` 检查每个 inject 的 impl，缺失即 `delete this._store[name]`；`_refresh()`（`fiber.ts:611-623`）遍历 inject，任一 impl 缺失则 `epoch = INACTIVE`，否则 `epoch += ':' + impl.fiber.uid`；`_setEpoch`（`fiber.ts:625-639`）在 epoch 变化时 `_reload`（LOADING）或 `_unload`（UNLOADING）。

**`internal/plugin` 发布时机**（`fiber.ts:299-319`）：构造器末尾先 `emit('internal/plugin', this)` 发布（同步观察者可能 dispose 本 fiber 或父 fiber），再在 uid 未被清且父非 UNLOADING 时 `_checkImpl` 每个 inject 名并 `_refresh()`。

**config 解析**（`fiber.ts:641-644` 的 `_resolveConfig`）：先 `context.waterfall(this, 'internal/config', config, () => config)`，再 `resolveConfig(runtime, config)`——后者走 Standard Schema（`runtime.Config['~standard'].validate`，`fiber.ts:50-62`），异步校验直接 `TypeError('Async config validation is not supported')`。

## EventsService：四种派发的源码级实现

`EventsService`（`vendor/cordis/src/events.ts:131-319`）的派发实现在 `events.ts:183-243`：

| 模式 | 源码行为 |
| --- | --- |
| `emit` | 同步跑，忽略返回值，不 await（`events.ts:194-196`） |
| `parallel` | `Promise.allSettled` 并发跑，全部 settle 后若有用 `AggregateError` 聚合 rejected（`events.ts:183-187`） |
| `serial` | 顺序 `await`，遇到 `isBailed(result)` 即返回（`events.ts:204-209`） |
| `bail` | 同步顺序，`isBailed` 即返回（`events.ts:217-222`） |
| `waterfall` | `const inner = args.pop()` 取最内层 `next` 默认行为；`next()` 逐层 `cbs.shift() ?? inner`，最外层先跑；**不调 `next()` 即短路**；返回值是最外层返回值（`events.ts:234-243`） |

`dispatch`（`events.ts:165-175`）对非 `internal/` 事件先 `emit('internal/dispatch', ...)`（`internal/*` 不触发，避免递归），用 `thisArg?.[Context.filter]` 做上下文过滤。**listener 存储与 dispose**：`on(name, listener, options)`（`events.ts:288-302`）先 `fiber.assertActive()`、`ctx.reflect.bind(listener)` 绑 trace、再 `bail('internal/listener', ...)` 允许拦截替换；`register`（`events.ts:254-260`）用 `fiber.effect` 把 `{ctx, callback, ...options}` push/unshift 进数组，disposer 调 `unregister`——**监听器是 fiber effect，随 fiber 卸载自动移除**。`once`（`events.ts:312-318`）包装一层，首次调用先 `dispose()` 再执行。

## 可逆注册：ctx.effect 与 ctx.on

`effect(execute, label?)`（`vendor/cordis/src/fiber.ts:415-561`）是全部可逆性的核心：

- `assertActive()`，且 `state === UNLOADING` 也拒绝（`fiber.ts:420-422`）——`PENDING`/`LOADING` 仍合法；
- disposer 单次触发、**反向顺序** `runDisposable`（`fiber.ts:427-442`）；
- owner wrapper 在 setup body 运行前就注册进 `_disposables`（本地修改 #6），同步 setup 失败会回滚已 collect 的 cleanup；
- `wrapper.then` 实现 `await effect(...)` 语义（`fiber.ts:555-559`）；`effectInertia` WeakMap 支持「另一调用者已开始的 cleanup 被 join」（`fiber.ts:112-117`）。

`DisposableList.clear()` 返回**反向**数组（`vendor/cordis/src/utils.ts:5-40`），`_unload`（`fiber.ts:675-696`）据此把 `_disposables` 反向逐个 `runDisposable`，错误单独 `logger.error` 做 containment——这就是「卸载回卷顺序」的落点：后注册的先撤销。

## 隔离：isolate realm

`loader/src/config/isolate.ts` 是 `isolate`/`intercept` entry 选项的运行时落地。`isolate(ctx)`（`isolate.ts:71-173`）监听三个 loader 事件：

| 事件 | 行为 |
| --- | --- |
| `loader/entry-init`（`isolate.ts:91-94`） | 给每个 entry 的 `[Context.intercept]`/`[Context.isolate]` 建自有拷贝 |
| `loader/patch-context`（`isolate.ts:96-153`） | 七步：生成新 isolate map → 算服务 diff → `Object.setPrototypeOf` 到父级表并 swap → `await next()` 重载 fiber → 替换服务实现符号 → `reflect.notify` → 清理 delim |
| `loader/partial-dispose`（`isolate.ts:155-172`） | 按 legacy isolate 回收无引用的 `GlobalRealm`（realm GC） |

`Realm`（`isolate.ts:26-46`）经 `access(key, create)` 返回 `Symbol(key + suffix)`：`LocalRealm` suffix 是 `'#' + entry.options.id`（`isolate.ts:49-57`），`GlobalRealm` suffix 是 `'@' + label`（`isolate.ts:60-68`）。`Context.isolate(name, label?)`（`context.ts:121-125`）在 context 层拷贝隔离表并写入 `shadow[name] = label ?? Symbol(name)`，同一 label 传两次即「join」两个 scope。entry 树的 `Entry`（`loader/src/config/entry.ts:52-303`）以 `static key = Symbol.for('cordis.entry')` 标记，嵌套时用 `EntryTree.sep`（`':'`）拼父 entry id（`entry.ts:75-81`）。

## vendored 18 条本地加固

全部改动记录在 `vendor/README.md:33-50`。总览：

| # | 范围 | 精要 |
| --- | --- | --- |
| 1 | `hmr` | 删掉 i18n/locales 导入（依赖未 vendor 的 `@cordisjs/unyaml`） |
| 2 | 全部 `package.json` | 重新生成：`private:true`、精确 `files`/`exports`、去 devDeps/scripts |
| 3 | 全部 `tsconfig.json` | 重新生成，extend 根 `tsconfig.base.json`、emit 到 `lib/types` |
| 4 | vendored TS 内部 specifier | 改为显式 `.ts`，使 NodeNext 声明安全 |
| 5 | `schemastery`/`logger-console` tsdown 配置 | 自建 dual ESM+CJS 构建形态 |
| 6 | `cordis/src/fiber.ts` | 生命周期加固（详见下） |
| 7 | `cordis/src/*.ts` | JSDoc 补全（网站 API 生成器对未文档成员硬报错） |
| 8 | Loader/Include | 事务性配置调和（详见下） |
| 9 | `hmr` | 精确 config watch（详见下） |
| 10 | vendored TS | 标记 erased imports，避免 Node 原生 TS 把类型当运行时导出 |
| 11 | `include` | 导出 `applyEntryPatches`（详见下） |
| 12 | `include`/`hmr` | 串行化 child-tree 变更 + `ignoreInitial`（详见下） |
| 13 | `include` `writeTask` 类型 | 加宽为 `NodeJS.Timeout \| undefined`（`exactOptionalPropertyTypes`） |
| 14 | `include` | 耐久防抖写（详见下） |
| 15 | `cordis`/`loader`/`include`/`hmr` | 惰性 config 解析（详见下） |
| 16 | `cordis/package.json` | 发布 `src`，匹配 `./src/*` export |
| 17 | 全部 vendored manifest | `@deepseek-ai` 重作用域（`Symbol.for('schemastery')` 等上游标识不变） |
| 18 | `loader/src/config/entry.ts` | `disabled: !!js` 每次 mount 决策求值、写回保留 `!!js` 形式 |

重点展开七条：

**#6 fiber 生命周期加固（重入 dispose 三缺口）**：effect 的 owner wrapper 在 setup body 运行**前**注册，使从 setup 内部开始的卸载能等齐 setup 与所有已 collect 的 cleanup；同步 setup 失败移除 wrapper 并回滚 cleanup；异步 cleanup 保持 owner 可见直到 quiescence。这三点堵住的是「卸载快照建立时正在注册/清理的 effect 逃逸出快照」的重入窗口（`vendor/README.md:38`）。

**#8 事务性 Loader/Include 配置调和**：Loader 在 dispose 前先 import 变更后的 entry 名，候选应用失败时恢复旧插件或 config；Group 更新并发启动候选、等齐每个结果、在活体更新失败时撤销新增与改动；Include 读取并校验分离的候选内容、对 clone 施加 patch、调和树、成功后才提交缓存（`vendor/README.md:40`）。

**#15 惰性 config 解析**：port 自 cordiverse/cordis#41。保留原始 fiber config，只在声明的 injections 激活后经 `internal/config` 解析；provider 替换会重解析原始表达式，`!!js` 在 activation 时（非 parse 时）对 entry 自身 ctx 求值（`vendor/README.md:47`、`raw/01-plugin-substrate.md`「发现与要点」第 3 条）。

**#14 include 耐久防抖写（Windows）**：串行化并追踪 config 写，对瞬时 `EACCES`/`EBUSY`/`EPERM` rename 失败做有界退避重试（`WRITE_RETRY_LIMIT=10`、`WRITE_RETRY_DELAY_MS=50`，`vendor/include/src/index.ts:35-36`）。Windows 在 Loader 子进程 dispose 后可能短暂持有目标句柄，上游 fire-and-forget rename 会变成未处理拒绝并丢失持久化的 `disabled` 状态；终端失败留在队列上，`Include.stop()` 会 rethrow 而非静默宣称完成（`vendor/README.md:46`）。

**#9 hmr 精确 watch**：`registerConfig()` 只 watch 一条绝对 config 路径（含缺失父目录下），串行并合并 refresh，返回关闭 watcher 并排空在途工作的异步 disposer；模块 watch realpath 其现存 base 目录，精确 config watch realpath 最深现存祖先并恢复缺失后缀——这些 native 路径防止 Windows 短名别名与长格式 libuv 事件路径冲突（`vendor/README.md:41`）。

**#11 patch 语义导出 `applyEntryPatches`**：把私有 `applyPatches` 体提取为导出的纯函数 `applyEntryPatches(data, patches, warn)`，并导出 `!!js` YAML dialect 为 `entryListSchema`，使 `dsh --dump-config` 不 boot 树就能精确复现 include 的挂载结果。同时 `applyEntryPatches` 对每个 `insert` 行即时建索引，让同一 patch 列表里靠后的 patch 能命中靠前插入的行——上游只建一次索引，插入行静默不可 patch（`vendor/README.md:43`）。

**#12 串行化 child-tree 变更死锁修复**：每个 Include 的 child-tree 变更（初始 apply、refresh、`internal/update` patch 重应用）走一条 per-Include 队列，因为 group 的事务性 `update` 不可重入——两个并发 apply 会在同一行上交错 create 与 rollback，使 Include fiber 永不 settle。HMR 主 watcher 传 `ignoreInitial: true`：初始扫描会重播 boot 刚消费的文件，其 `add` 在 Include 初始 apply 中途触发 refresh；串行化后，失败的初始 apply 回滚会 dispose HMR，而 HMR teardown drain 又等那条排在同一个 apply 后面的队列刷新——死锁、exit 13 无诊断（`vendor/README.md:44`）。

**为什么这些改动说明 DSH 把 Cordis 当生产级内核维护**：上游 Cordis 的 `fiber.ts`/`include`/`hmr` 面向通用插件框架，其重入卸载、并发写配置、HMR 初始扫描等路径在单进程 CLI 里鲜少触发。DSH 把它们跑在「agent 运行时自修改 + Windows 桌面 + 持久化 `disabled` 写回 + 启动竞态」的负载下，于是逐条补齐了重入快照、事务回滚、Windows 句柄竞争、死锁退出 13 等只有在生产长跑里才暴露的缺口。18 条加固不是特性添加，而是把内核推到了 DSH 需要的正确性水位；这也是仓库「vendored 而非 npm 依赖」的直接收益——可审计、可 patch、可固定（`vendor/README.md:3`）。

## 延伸阅读

- [插件体系总论](/plugin-system/)：五个思想、派发模式契约、为什么插件是 DSH 第一特色
- [组合、配置与作用域](/plugin-system/composition)：cordis.yml、profile/bundle/patch、`isolate` 的逐会话落地
- [运行时自修改](/plugin-system/self-modification)：`node:vm` 沙箱与 `cordis_define`/`cordis_run` 回路
- [术语表](/appendix/glossary)：`waterfall`、`capability-seam`、`scope` 等一词一义
- 仓库内 `docs/cordis-primer.md`（五思想与 loader 配置）、`vendor/README.md`（manifest 与 sync 程序）
