# ad-filter-hub 验证记录

## v1.0.16 石墨/薄荷诊断面板

- 右侧小型入口打开 560px 面板，包含概览、审计、规则、关于四个页签。
- 面板使用 `afh-scope` token、暗色/浅色、`:focus-visible`、`aria-live`、Tab 循环、Esc/遮罩关闭和 reduced-motion。
- 面板 DOM 标记 `data-afh-ui="1"`，健康基线统计排除面板文本、链接和控件。
- jsdom 面板交互回归与 Chrome 本地夹具截图复核通过；当前 98 断言全绿。

## v1.0.15 事件驱动重构

- 架构图：`.archify/ad-filter-hub-architecture.svg`，Archify showcase 校验通过；自动检查报告 1 条返回边交叉，仅影响阅读路线建议，不影响节点或关系完整性。
- 代码改为 FilterContext → Decision → Action Executor 的事件驱动流程；规则引擎区分 ALLOW、BLOCK、HIDE、DEFUSE、OBSERVE。
- `xen.wtos.top`、`bxs.lozhy.top`、`lso.lozhy.top` 默认 SAFE：不注入 DOM CSS、不启动 DOM 观察器、不隐藏疑似广告节点。
- jsdom 回归覆盖：明确广告 script/iframe/popup 阻断、普通 script/iframe/链接放行、可逆隐藏、事务回滚、健康熔断、SAFE 站点点零 DOM 修改、增量观察器与诊断接口。
- 当前自动化：87 断言全绿；`check_comments --strict`、`check_ui --strict`、`check_svg` 通过。

以下为历史验证记录。

## 自动化

- `node --check ad-filter-hub/ad-filter-hub.user.js`：通过。
- `node ad-filter-hub/test/test.js`：PASS 98 / FAIL 0。
- `node .skills/js-design-system/scripts/check_svg.js .archify/ad-filter-hub-architecture.svg`：通过，无文字溢出。

## Chrome DevTools 页面验证

用 `navigate_page` 的 `initScript` 在首帧前注入 `buildStyle` 选择器集，复扫代表页面：

- 51视频网分类页：22 个 `article.ad-item` 计算样式为 `none`，30 个正常 `article:not(.ad-item)` 可见。
- 荔枝原创分类页：8 个 `.ad-configured`、16 个 `.ad-placement`、16 个 `.ad-placement__image` 为 `none`，42 个正常内容卡可见。
- Qinav 播放页：6 个广告 `iframe[srcdoc]` 归入 JS-only 路径，CSS 前置阶段不隐藏；`/embed/` 播放 iframe 与视频节点保留。
- 漫畫大濕详情页：无广告选择器命中，22 个漫画内容链接可见。

弱语义规则由 JS 分类阶段处理，并由 jsdom 单测与变异反证覆盖。

## QPv 手机与桌面复验

- 手机视口 390x844：40 个外部 GIF 广告、41 个广告容器可见数归零；48 个视频内容块与 48 个 JPG 封面保留。
- 桌面视口 1536：35 个外部 GIF 广告、6 个外链按钮可见数归零；11 个 JPG 内容图保留。

## 全站复核矩阵

Chrome DevTools 对已渲染页面逐站注入站点规则并统计可见节点：

| 站点 | 广告可见数 | 正常内容 |
| --- | --- | --- |
| 51视频网 | `ad-item` 22→0，赞助链接 19→0 | 30/30 正常文章可见 |
| Qinav | `srcdoc` 广告 iframe 6→0 | 播放器、embed、JPG 均可见 |
| xanimu | 原生广告 8→0，广告 iframe 4→0 | video 与 5 张内容图可见 |
| 黄果短剧 | 悬浮广告 1→0，赞助链接 61→0 | 10 个内容块可见 |
| 辣妹 | 轮播与悬浮件 2→0，渠道外链 12→0 | 6 个内容入口可见 |
| 荔枝短剧 | 广告位 16→0，配置广告 8→0，广告图 16→0 | 42 个内容卡可见 |
| 每日大赛 | 广告卡 20→0，赞助链接 44→0，弹窗 1→0 | 40 个内容卡可见 |
| 肉漫屋 | `tsyndicate` iframe 1→0 | 158 个书籍入口与 28 张图可见 |
| 优质粉嫩鲍 | 外部 GIF 35→0，外链按钮 6→0 | 11 张 JPG 内容图可见 |
| 91动漫 / 91热爆 / OmoFun / 橙果 / 大鸟 / 漫畫大濕 | 无广告规则命中 | 视频、播放器、漫画链接均保留 |

403 与浏览器连接失败的目标没有参与矩阵。

## QPv 白色占位修复复验

- 根因：广告 GIF 被隐藏后，外层 `/000/flink/url.php` 链接锚点仍占据布局，形成白色空块。
- 桌面首页：36 个广告占位锚点可见数归零，35 个外部 GIF 可见数归零，12 张 JPG 内容图保留；空白白块只剩搜索输入框。
- 手机首页 390px：36 个广告占位锚点可见数归零，35 个外部 GIF 可见数归零，37 张 JPG 内容图保留；空白白块只剩搜索输入框。

## 混合内容与不可达站点说明

- bxs.lozhy.top 在本机浏览器与 curl 均返回 nginx 403，无法直接读取页面 DOM。
- cn8.91short.com 在本机浏览器返回 HTTP2 协议错误，curl 连接被重置，无法直接读取页面 DOM。
- 针对这两个站点的同类结构，`1.0.3` 增加：含 video/播放器的广告容器不整块隐藏、Shadow DOM 遍历、跨站宽幅绝对定位图片兜底、广告占位锚点 `/flink/url.php` 清理，以及子 frame 注入覆盖。
- 单元与 jsdom 验证：90 断言全绿，覆盖混合容器保留、Shadow DOM 广告隐藏、静态 JPG 封面保留。

## v1.0.4 混合视频广告兜底

- 新增高覆盖外链媒体浮层识别：高层级、覆盖大面积视口、包含跨站图片或 iframe 的浮层按广告处理。
- 含 `video`、播放器或播放 iframe 的容器继续受保护，只清理其中的广告子节点。
- bxs.lozhy.top 本机仍返回 403，无法读取真实 DOM；该规则用于覆盖无法直接抓取的混合播放器广告结构。

## 用户实测样本规则

- cn8 广告样本：`img.lazy.imgad33[data-id="ad33"][data-cover*="dd.frcfwb.cn"]`，由 `img.imgad33` 与 `img[data-id^="ad"]` 前置隐藏。
- lozhy 广告样本：无 src 的 `iframe[srcdoc]`，由 `lozhy.top` 子域规则隐藏；`/embed/` 播放 iframe 保留。
- 对应的 jsdom 测试覆盖广告图命中、普通封面保留、srcdoc 广告 iframe 命中、embed 播放 iframe 保留。

## v1.0.6 iframe 通用识别修正

- 移除 lozhy 子域对全部 `iframe[srcdoc]` 的死规则，解决真实视频 iframe 被隐藏导致全屏白屏。
- 先识别 iframe 内容：含 `video`、`m3u8`、`.mp4`、`dplayer`、`videojs`、`jwplayer`、`hls`、`source` 或 `blob:` 的 srcdoc 判为内容。
- 仅在 srcdoc 含广告/弹窗/点击跳转/外部 href 标记，或小尺寸无内容标记时判为广告。
- `img[class*="imgad"]` 与 `img[data-id^="ad"]` 改为通用规则。

## v1.0.7 通用性与防白屏

- 参考 uBlock Origin：通用 cosmetic filter 不应命中 `html` / `body`，否则整页白屏；本版加入根节点保护。
- 参考 Brave third-party cosmetic filtering：隐藏前区分内容与第三方广告，避免隐藏第一方正常界面。
- 参考 AdGuard ExtendedCss：复杂广告识别需要内容、属性和上下文组合，而不是单一属性死规则。
- 新增大 iframe 保护：覆盖大部分视口的 iframe 只有强广告域或强弹窗标记时才隐藏。
- jsdom 回归：104 断言全绿，包含 app 根节点保留、大 iframe 弱链接保留、小 iframe 广告隐藏。

## v1.0.8 应用外壳保护

- `isContentRoot` 现在识别多导航、多区块、多交互控件的应用外壳；此类节点不参与广告隐藏。
- `isFloatingAdOverlay` 不再仅凭高 z-index 和外部图片判定，必须同时具备广告命名或广告/关闭标签。
- 覆盖：app 外壳保留、无标签高层浮层不误杀、有广告标签浮层仍隐藏。
- 参考 uBlock Origin 的根节点保护、Brave 的内容/第三方广告区分、AdGuard ExtendedCss 的多信号组合思路。

## v1.0.9 frame 白屏兜底

- 用户反馈内容与广告共存在同一个 frame 内；旧逻辑会在 frame 层整块隐藏，导致白屏。
- 现在大尺寸 iframe（宽度不低于视口 80%、高度不低于视口 50%）永不整块隐藏，即使 srcdoc 内出现广告脚本。
- 广告过滤继续在 frame 内部节点层执行；小尺寸广告 iframe 仍可隐藏。
## v1.0.10 容器安全与 frame 防白屏

- 根因：旧版把 `article.ad-item`、`a[rel~="sponsored"]`、`/flink/url.php` 等可能包裹内容根的容器选择器直接放进 document-start CSS，CSS 在 JS 内容判定之前执行，容器一旦包住正文或 frame 就会整块白屏。
- 拆分 `CSS_SAFE_SELECTORS` 与 `JS_ONLY_SELECTORS`：前置 CSS 只保留图片、广告 iframe、悬浮件、显式广告位等叶子/资源级规则；文章卡、赞助链接、轮播、构建器容器与应用外壳一律交给 JS。
- `classify` 改为内容优先：先检查 `html/body/main/#app/#root`、应用外壳、video/player、多链接/多区块内容，再检查广告选择器。
- `hideElement` 与 `sweep` 增加二次内容保护；保护祖先会移除 `data-afh-hidden` 并恢复可见，避免残留白块。
- `iframe[srcdoc]` 的内容识别扩展到 `main/article/nav/form/audio/canvas`、多链接、多控件和长文本应用界面；大 frame 永不整块隐藏。
- 宽幅外链图片兜底改为短横幅比例门槛，降低正常主视觉被误判风险。
- jsdom 回归：120 断言全绿，覆盖赞助链接包裹内容根、纯 `article.ad-item` 仍可隐藏、srcdoc 应用外壳保留、CSS 不包含容器规则。
- 真实站点边界：`xen.wtos.top` 与 `bxs.lozhy.top` 在本次 Chrome DevTools 复验中仍返回 nginx 403，无法读取真实 DOM；本版结论基于用户样本结构、通用规则与确定性 jsdom 回归，不声称完成该站点的像素级实测。
