---
layout: home
title: DeepSeek Harness 深度剖析

hero:
  name: DeepSeek Harness
  text: 深度剖析
  tagline: 一个"一切皆插件"的 AI 编码 Agent 框架 —— 全仓库源码级解析
  actions:
    - theme: brand
      text: 开始阅读
      link: /overview
    - theme: alt
      text: 插件体系深潜
      link: /plugin-system/
    - theme: alt
      text: 对比 Claude Code / Codex
      link: /comparison/

features:
  - icon: 🧩
    title: 一切皆插件
    details: 模型适配器、工具注册表、会话日志、甚至 Agent 主循环本身都是插件。运行在 vendor 化的 Cordis 框架之上，任何部件都能从配置层面被替换。
    link: /plugin-system/
  - icon: 🔍
    title: 源码级细节
    details: 覆盖全部 219 个 npm 包、9 个 vendored Cordis 包、Python SDK 与 Landlock 原生模块，细化到协议常量、事件名、默认值与取消语义。
    link: /components/
  - icon: ⚖️
    title: 有据可查的对比
    details: 与 Claude Code、OpenAI Codex 的逐维度对比，每一条结论都标注仓库内证据路径或外部来源链接。
    link: /comparison/
  - icon: 🗂️
    title: 服务与事件目录
    details: 全部 ctx.* 服务、能力接缝三角色、SessionEventMap 事件与扩展点速查表，作为日常开发的案头手册。
    link: /appendix/service-catalog
---

# 关于本站

本站是对 **DeepSeek Harness（DSH）** 全代码库的一次独立深度剖析，基于仓库 `D:\deepseek-harness`（版本 0.1.0-rc.5，MIT 许可）的源码与文档整理而成。它**不是**官方文档的镜像——官方文档站位于仓库的 `website/` 与 `docs/`；本站的目标是：

- **把"整体结构"讲清楚**：仓库分层、两种编译 face、profiles/bundles 组合模型、一轮 agent 请求从入队到落盘的完整生命周期；
- **把"插件"这个特色讲透**：Cordis 内核的源码级解析（Context / Service / 事件派发 / waterfall 语义 / 生命周期与隔离）、DeepSeek 在 vendored 版本上做的 18 条本地加固、以及"agent 可以修改自己的运行时"这套自修改机制；
- **把组件细节挖到最细**：每个包组的 Service / Provider / Consumer 三角色、工具 schema、协议常量、事件流、错误与取消语义；
- **给出与 Claude Code / Codex 的严谨对比**：包括三者插件模型、权限模型、hooks、沙箱、会话存储与子代理机制的同与不同。

## 阅读路径建议

| 你的目标 | 建议路径 |
| --- | --- |
| 快速建立全貌 | [导读](/overview) → [架构总览](/architecture/) → [组件地图](/components/) |
| 研究插件体系 | [插件体系总论](/plugin-system/) → [Cordis 内核源码解析](/plugin-system/cordis) → [运行时自修改](/plugin-system/self-modification) |
| 落地开发 | [组件详解](/components/) 各页 + [ctx.* 服务目录](/appendix/service-catalog) + [包速查索引](/appendix/packages-index) |
| 选型评估 | [对比总览](/comparison/) → 与 [Claude Code](/comparison/claude-code) / [Codex](/comparison/codex) 的逐维度对比 |

## 重要声明

- 仓库处于 **pre-release（0.1.0-rc.5）** 阶段，作者明确声明"以正确的地基优先于兼容包袱"，接口可能在没有兼容层的情况下重命名。本站内容以当前检出的源码为准。
- 文中所有仓库内引用（如 `packages/core/agent-loop/src/driver.ts`）均为相对仓库根的**源码路径**，请以源码为准核对行号与细节。
- 对比章节中关于 Claude Code 与 Codex 的外部事实均标注来源；无法核实之处明确标注"未核实"。
