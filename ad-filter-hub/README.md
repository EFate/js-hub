# 通用广告无感过滤助手

版本：`1.0.14`

`ad-filter-hub` 面向 js-hub 调研过的那类高置信广告：插屏弹窗、悬浮广告球、信息流赞助卡、海报广告位、跨域联盟 iframe、导航广告墙与隐藏广告容器。它在 `document-start` 阶段只对叶子/资源级广告注入安全样式；文章卡、赞助链接、轮播、应用外壳和 `iframe[srcdoc]` 统一交给 JS 内容优先判定，避免广告容器包住正文时整块白屏。

## 功能

- **无感过滤**：图片、广告 iframe、悬浮件等安全规则早于页面主体；容器规则在 MutationObserver 的同一轮微任务内处理。
- **站点规则包**：覆盖调研中的 51视频网、Qinav、xanimu、黄果短剧、荔枝短剧、每日大赛、辣妹、肉漫屋、肉色屋、优质粉嫩鲍等站点；QPv 同时覆盖桌面与手机模板。
- **高置信泛化**：仅处理显式广告命名与广告外链，例如 `ad-item`、`ad-placement`、`xqbj-component-ssp-`、`hg-ssp-`、`exo-native-widget-item`、`sponsored`、`HereByAD`、`tsyndicate`。
- **内容保护**：`html`、`body`、`main`、应用外壳、`video`、播放器、多链接 `srcdoc` iframe、剧集目录、章节列表、小说正文和正常内容卡受白名单保护。
- **弹窗拦截**：仅阻止命中广告域名模式的 `window.open`，不影响正常链接。
- **零 UI**：没有面板、悬浮球、提示条和全局快捷键。

## 安装

1. 安装 Tampermonkey 或 Violentmonkey。
2. 打开 `ad-filter-hub/ad-filter-hub.user.js`。
3. 脚本管理器识别后安装。
4. 刷新目标页面。

## 行为说明

- 内容优先于容器规则：带 `ad-item`、`sponsored`、`flink` 的节点若包含正文、视频、播放器或多交互内容，不会整块隐藏，只处理其中的纯广告子节点。
- 年龄门、地址公告、APP 下载入口单独归类，不按商业广告处理。
- 跨域图片或视频 CDN 本身不算广告，必须同时命中广告容器名或广告外链。
- 动态插入节点由 `MutationObserver` 复扫，使用 `data-afh-hidden` 幂等标记；保护祖先会移除误标记并恢复可见。
- 架构图：`.archify/ad-filter-hub-architecture.svg`

## 测试

```sh
node --check ad-filter-hub/ad-filter-hub.user.js
node ad-filter-hub/test/test.js
```

## 限制

- 本版不拦截广告落地页，不处理登录与付费区。
- 肉色屋这类外部脚本注入广告只隐藏可见容器，脚本请求本身保留。
- 站点改版后规则包可能需要更新。

## 隐私

零网络请求，零数据收集，无本地存储依赖。

## Author

**EFate**

## 许可证

本项目采用 [MIT License](../LICENSE) 授权。

你可以自由使用、复制、修改、合并、发布、分发、再许可和销售本脚本；再分发时必须保留原始版权声明和许可声明。脚本按“现状”提供，不附带任何明示或暗示担保。
