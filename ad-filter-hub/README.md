# 通用广告无感过滤助手

版本：`1.0.16`

`ad-filter-hub` 是运行在 `document-start` 的移动网页干扰过滤内核。它不冒充完整网络防火墙，而是在 UserScript 能触达的四类入口工作：页面 JavaScript API、动态资源插入、用户点击后的弹窗/跳转，以及进入 DOM 的广告元素。

## 功能

- **事件决策**：统一 `FilterContext`，综合 URL、资源类型、当前站点、第三方关系、创建方式和用户手势后返回 `Decision`。
- **页面行为拦截**：拦截明确广告弹窗、无用户操作的第三方弹窗、同一次点击产生的额外弹窗和明确广告链接导航。
- **动态资源拦截**：在资源插入前阻断高置信广告 script、iframe、image、fetch 和 beacon；不按第三方来源或 URL 中的普通 `ad` 字样粗暴拦截。
- **可逆 DOM 修饰**：隐藏只写入 `data-afh-state`、`data-afh-rule`、`data-afh-processed`，不修改网站原始内联样式，不清空 `iframe` 或 `srcdoc`。
- **增量处理**：MutationObserver 只处理新增节点和有限子树，不做全文档 `querySelectorAll("*")`。
- **健康熔断**：记录页面基线，在正文、链接、主内容或播放器异常消失时撤销最近事务并切换 SAFE。
- **站点隔离**：`#banner`、`.popup-container`、`.home-banner-carousel` 等选择器只存在于对应站点 Profile，不进入全局规则池。
- **诊断面板**：右下角小型入口打开石墨底 + 薄荷强调面板，提供概览 KPI、审计、规则和关于页签；零网络请求。

## 站点模式

- `NORMAL`：启用精确资源规则、行为拦截和站点精确元素规则。
- `CONSERVATIVE`：只启用明确资源规则、弹窗拦截和已验证的站点选择器。
- `SAFE`：只保留明确广告域和弹窗拦截，不处理 DOM 容器。`xen.wtos.top`、`bxs.lozhy.top`、`lso.lozhy.top` 默认使用该模式。
- `BYPASS`：当前站点完全跳过。

## 规则结构

- 允许规则优先于阻断规则。
- 主文档、视频、音频、播放器 iframe、样式表和字体默认放行。
- 广告域名规则优先按 hostname 匹配，路径规则只作为明确补充。
- 模糊类名、尺寸、固定定位、外部 GIF、小 iframe 等弱证据不参与自动隐藏。
- 站点规则包包含 `allowResources`、`blockResources`、`hideSelectors`、`cssSelectors`、`protectSelectors`、`behaviorRules`、`disabledModules` 和 `healthCriteria`。

## 安装

1. 安装 Tampermonkey 或 Violentmonkey。
2. 打开 `ad-filter-hub/ad-filter-hub.user.js`。
3. 脚本管理器识别后安装。
4. 刷新目标页面。

## 诊断

面板提供只读诊断；也可以在控制台读取：

```js
AD_FILTER_HUB.diagnostics()
AD_FILTER_HUB.getRuntime()?.audit?.recent(20)
```

诊断对象包含当前模式、站点 Profile、能力降级、阻止/隐藏/恢复统计、最近审计和健康基线。

## 测试

```sh
node --check ad-filter-hub/ad-filter-hub.user.js
node ad-filter-hub/test/test.js
node .skills/js-design-system/scripts/check_comments.js ad-filter-hub/ad-filter-hub.user.js --strict
node .skills/js-design-system/scripts/check_ui.js ad-filter-hub/ad-filter-hub.user.js --strict
node .skills/js-design-system/scripts/check_release.js ad-filter-hub/ad-filter-hub.user.js --base HEAD
node .skills/js-design-system/scripts/check_svg.js .archify/ad-filter-hub-architecture.svg
```

## 限制

- UserScript 处在页面环境，拿不到扩展 `webRequest` 的完整网络拦截能力；只能覆盖页面 API 和动态资源入口。
- 同域内联广告、服务端直出广告和与业务脚本打包在一起的广告仍需要站点精确规则或 DOM 兜底。
- SAFE 站点优先保证页面可用，可能保留部分广告。
- 站点改版后，站点 Profile 需要重新核验。

## 隐私

零网络请求，零数据收集，无本地存储依赖。

## Author

**EFate**

## 许可证

本项目采用 [MIT License](../LICENSE) 授权。

你可以自由使用、复制、修改、合并、发布、分发、再许可和销售本脚本；再分发时必须保留原始版权声明和许可声明。脚本按“现状”提供，不附带任何明示或暗示担保。
