# js-hub

一组面向日常网页体验的 Tampermonkey / Violentmonkey 用户脚本。

**先看脚本目录：** [打开可视化脚本页](./index.html)

---

## 脚本一览

| 脚本 | 版本 | 用途 | 脚本文件 | 说明 |
| --- | ---: | --- | --- | --- |
| **Copilot 增强助手** | `1.2.8` | Microsoft Copilot 地区标记处理、附件上传重试 | [`copilot-enhance.user.js`](./copilot-enhance/copilot-enhance.user.js) | [README](./copilot-enhance/README.md) |
| **GitHub 加速 & 增强助手** | `1.5.11` | GitHub 镜像加速、Release 文件分组与信息增强 | [`github-accelerate.js`](./github-accelerate/github-accelerate.js) | [README](./github-accelerate/README.md) |
| **链接直跳助手** | `1.3.10` | 跳过中转页、网盘提取码联动、新标签页直达 | [`jump-hub.user.js`](./jump-hub/jump-hub.user.js) | [README](./jump-hub/README.md) |
| **网盘直链下载助手** | `1.5.20` | 百度 / 阿里云 / 移动云 / 天翼 / 迅雷 / 光鸭 / 夸克 / UC / 123 云盘直链、IDM / Aria2 下载调度 | [`netdisk-hub.user.js`](./netdisk-hub/netdisk-hub.user.js) | [README](./netdisk-hub/README.md) |
| **贴吧清爽净化助手** | `1.0.4` | 贴吧广告净化、侧栏精简、阅读增强 | [`tieba-enhance.user.js`](./tieba-enhance/tieba-enhance.user.js) | [README](./tieba-enhance/README.md) |
| **知乎阅读增强助手** | `1.5.6` | 知乎净化、阅读宽度、图片增强、夜间模式 | [`zhihu-enhance.user.js`](./zhihu-enhance/zhihu-enhance.user.js) | [README](./zhihu-enhance/README.md) |
| **通用广告无感过滤助手** | `1.0.16` | 事件决策、资源拦截、可逆 DOM、站点降级、健康熔断与诊断面板 | [`ad-filter-hub.user.js`](./ad-filter-hub/ad-filter-hub.user.js) | [README](./ad-filter-hub/README.md) |

## 安装

1. 浏览器安装 [Tampermonkey](https://www.tampermonkey.net/)；Violentmonkey 等兼容管理器也可以。
2. 在上表中打开需要的脚本文件。
3. 脚本管理器识别用户脚本头后选择安装；若打开的是源码页，复制全文到“新建脚本”保存。
4. 回到目标网站刷新一次。

已安装脚本会通过各自文件头中的 `@updateURL` / `@downloadURL` 检查更新。

## 开发参考脚本

外部参考脚本按目标脚本放在 `.ref_js/` 对应目录中，不混入 js-hub 自有脚本：

- 本地参考目录：`.ref_js/README.md`
- 本地参考地址表：`.ref_js/sources.tsv`
- 一键更新：双击 `.ref_js/update.cmd`
- 开发前更新指定脚本：`.\.ref_js\update.ps1 zhihu-enhance`

同一目标有多个参考时，直接在该目标目录放多个 `.user.js`。

## 仓库结构

```text
js-hub/
├─ README.md                         # 总目录：安装、版本、导航
├─ LICENSE                           # MIT 许可证全文
├─ index.html                        # 可视化脚本页：搜索、分类、快速入口
├─ .ref_js/                            # 外部参考脚本：按目标分组，一键更新
├─ copilot-enhance/                  # 单个脚本的独立发布单元
│  ├─ copilot-enhance.user.js        # 可安装脚本（raw 更新地址基准）
│  ├─ README.md                      # 面向使用者的功能说明
│  ├─ update.md                      # 版本与变更记录
│  └─ test/                          # 回归测试
├─ github-accelerate/
├─ jump-hub/
├─ netdisk-hub/
├─ tieba-enhance/
├─ zhihu-enhance/
├─ .archify/                         # 新架构图统一目录（相对路径）
├─ .skills/js-design-system/         # 当前设计规范、UI、测试与交付流程
├─ architecture-diagram-svg/         # 历史架构图
└─ js-hub-design-system/             # 历史规范镜像
```

一个脚本目录就是一个独立发布单元。脚本文件不搬到根目录，是为了保持既有 `@updateURL` / `@downloadURL` 地址稳定，避免已安装用户失去更新；根目录用 README 和可视化页面承担统一导航。

## 新增脚本约定

```text
<脚本名>/
├─ <脚本名>.user.js
├─ README.md
├─ update.md
└─ test/
```

- 目录、命名统一使用 kebab-case。
- 脚本头必须包含 `@name`、`@namespace js-hub/<目录名>`、`@version`、`@author EFate`、`@license MIT`、`@updateURL`、`@downloadURL`。`README.md` 必须链接根 `LICENSE` 并写明 MIT 授权摘要。
- 新架构图放在 `.archify/<脚本名>-architecture.svg`，所有引用使用相对路径。
- 新增或改名后同步更新根 README、`index.html` 和脚本自己的文档。
- 详细设计流程见 [`.skills/js-design-system/SKILL.md`](./.skills/js-design-system/SKILL.md)。

---

## Author

**EFate**

## 许可证

本项目采用 [MIT License](./LICENSE) 授权。

你可以自由使用、复制、修改、合并、发布、分发、再许可和销售本脚本；再分发时必须保留原始版权声明和许可声明。脚本按“现状”提供，不附带任何明示或暗示担保。
