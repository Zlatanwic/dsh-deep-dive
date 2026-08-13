import { defineConfig } from 'vitepress'
import { withMermaid } from 'vitepress-plugin-mermaid'

const nav = [
  { text: '导读', link: '/overview' },
  { text: '架构', link: '/architecture/' },
  { text: '插件体系', link: '/plugin-system/' },
  { text: '组件详解', link: '/components/' },
  { text: '对比研究', link: '/comparison/' },
  { text: '工程化', link: '/engineering' },
  { text: '附录', link: '/appendix/service-catalog' },
]

const sidebar = {
  '/architecture/': [
    {
      text: '架构总览',
      items: [
        { text: '全景与分层', link: '/architecture/' },
        { text: '一轮的生命周期', link: '/architecture/turn-flow' },
        { text: '会话日志与持久化', link: '/architecture/sessions' },
        { text: '能力接缝与服务地图', link: '/architecture/capability-seams' },
      ],
    },
  ],
  '/plugin-system/': [
    {
      text: '插件体系',
      items: [
        { text: '为什么"一切皆插件"', link: '/plugin-system/' },
        { text: 'Cordis 内核源码解析', link: '/plugin-system/cordis' },
        { text: '组合、配置与作用域', link: '/plugin-system/composition' },
        { text: '运行时自修改', link: '/plugin-system/self-modification' },
      ],
    },
  ],
  '/components/': [
    {
      text: '组件详解',
      items: [
        { text: '组件地图（219 包）', link: '/components/' },
        { text: '核心骨架', link: '/components/core' },
        { text: '执行能力', link: '/components/execution' },
        { text: '智能能力', link: '/components/intelligence' },
        { text: '编排与委派', link: '/components/orchestration' },
        { text: '交互与安全', link: '/components/interaction' },
        { text: 'API / SDK / Typert / Host', link: '/components/api-sdk' },
        { text: '客户端与 Web 前端', link: '/components/frontend' },
        { text: 'Python SDK 与 Landlock', link: '/components/python-native' },
      ],
    },
  ],
  '/comparison/': [
    {
      text: '对比研究',
      items: [
        { text: '对比总览', link: '/comparison/' },
        { text: '与 Claude Code 对比', link: '/comparison/claude-code' },
        { text: '与 Codex 对比', link: '/comparison/codex' },
      ],
    },
  ],
  '/appendix/': [
    {
      text: '附录',
      items: [
        { text: 'ctx.* 服务目录', link: '/appendix/service-catalog' },
        { text: '包速查索引', link: '/appendix/packages-index' },
        { text: '术语表', link: '/appendix/glossary' },
        { text: '参考来源', link: '/appendix/sources' },
      ],
    },
  ],
}

export default withMermaid(defineConfig({
  lang: 'zh-CN',
  title: 'DeepSeek Harness 深度剖析',
  description: 'DeepSeek Harness（DSH）全代码库深度解析：架构、插件体系（Cordis）、219 个包的组件细节，以及与 Claude Code / Codex 的对比。',
  base: '/dsh-deep-dive/',
  cleanUrls: true,
  srcExclude: ['raw/**'],
  lastUpdated: false,
  head: [['link', { rel: 'icon', href: '/dsh-deep-dive/favicon.svg' }]],
  themeConfig: {
    nav,
    sidebar,
    outline: { level: [2, 3], label: '本页目录' },
    search: {
      provider: 'local',
      options: {
        translations: {
          button: { buttonText: '搜索', buttonAriaLabel: '搜索' },
          modal: {
            displayDetails: '显示详情',
            resetButtonTitle: '重置',
            backButtonTitle: '返回',
            noResultsText: '无结果',
            footer: { selectText: '选择', navigateText: '跳转', closeText: '关闭' },
          },
        },
      },
    },
    docFooter: { prev: '上一页', next: '下一页' },
    lastUpdatedText: '最后更新',
    returnToTopLabel: '回到顶部',
    sidebarMenuLabel: '目录',
    darkModeSwitchLabel: '主题',
    lightModeSwitchTitle: '切换到浅色',
    darkModeSwitchTitle: '切换到深色',
  },
  markdown: {
    lineNumbers: true,
  },
  mermaid: {
    // 详见 vitepress-plugin-mermaid 文档
  },
  mermaidPlugin: {
    class: 'mermaid',
  },
}))
