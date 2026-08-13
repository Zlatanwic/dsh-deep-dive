# DeepSeek Harness 深度剖析站

对 DeepSeek Harness（DSH）全代码库（219 个 npm 包、vendored Cordis、Python SDK、Landlock 原生模块）的源码级解析文档站，含与 Claude Code / Codex 的对比研究。基于 VitePress 构建，自动部署到 GitHub Pages。

- 线上地址：<https://zlatanwic.github.io/dsh-deep-dive/>
- 内容基准：仓库检出状态 `0.1.0-rc.5`（pre-release，接口无兼容承诺）；对比章节的外部事实均标注来源，未核实处标注「未核实」。

## 目录结构

```
.
├── index.md                首页
├── overview.md             导读：全景、仓库数字、设计信条
├── architecture/           架构总览 / 一轮生命周期 / 会话持久化 / 能力接缝
├── plugin-system/          插件体系总论 / Cordis 内核解析 / 组合配置 / 运行时自修改
├── components/             组件地图 + 9 个能力组详解页
├── comparison/             与 Claude Code / Codex 对比（3 页）
├── engineering.md          工程化（构建/门禁/测试/文档体系）
├── appendix/               ctx.* 服务目录 / 219 包索引 / 术语表 / 来源
├── public/favicon.svg
└── .github/workflows/deploy.yml   GitHub Pages 自动部署
```

## 本地运行

```sh
npm install          # 生成 package-lock.json 后建议改用 npm ci
npm run dev          # http://127.0.0.1:5173
npm run build        # 产出 .vitepress/dist/
npm run preview
```

## 部署

推送到 `main` 分支后，`.github/workflows/deploy.yml` 自动 `npm ci && npm run build` 并经 `actions/deploy-pages` 发布。
仓库 Pages 需选择 **Source = GitHub Actions**（首次部署时在 Settings → Pages 中开启一次）。

站点 `base` 为 `/dsh-deep-dive/`。若绑定自定义域名，把 `.vitepress/config.mts` 中 `base` 改为 `/`（`head` 中的 favicon 路径同步修改）后重新推送。

## 事实与时效

- 仓库内引用均为相对 DSH 源码仓库根的文件路径（行号以撰写时为准）。
- 本仓库只包含文档站本身，不含 DeepSeek Harness 源码；素材报告保留在本地 `deep-dive/raw/`。
