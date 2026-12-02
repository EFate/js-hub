# 网盘直链下载助手（netdisk-hub）

版本：`1.5.20`

一个油猴脚本（Tampermonkey / Violentmonkey / ScriptCat）：在网盘页面勾选文件 → 换取直链 → 推送给 Aria2 / IDM / 浏览器下载。

## 支持范围

| 网盘 | 页面支持 | 取链方式 | 下载请求头 |
|---|---|---|---|
| 百度网盘 | 内页 / 分享页 | OAuth token + filemetas / sharedownload | UA `pan.baidu.com`，不带 Referer / Cookie |
| 阿里云盘 | 我的文件列表 | 页面 token + `get_download_url` | Referer |
| 中国移动云盘 | 我的文件列表 | 授权 Cookie + 签名接口 | 按接口返回 |
| 天翼云盘 | 我的文件 / 分享页 | accessToken + MD5 签名 | 按接口返回 |
| 迅雷云盘 | 我的文件列表 | 本地登录凭证 + 文件接口 | 按接口返回 |
| 光鸭云盘 | 我的文件 / 分享页 | 本地登录凭证 + 分享 token | 按接口返回 |
| 夸克网盘 | 列表页 / 分享页 | 客户端接口 + 分享参数 | 客户端 UA + Referer + Cookie |
| UC 网盘 | 列表页 / 分享页 | 客户端接口 + 分享参数 | 客户端 UA + Referer + Cookie |
| 123 云盘 | 列表页 / 分享页 | authorToken + 下载调度接口 | 123 客户端 UA |

> 文件夹不参与取链；请进入文件夹后勾选其中的文件。分享页不支持直取的网盘，请先转存到「我的文件」。

## 快速用法

1. 安装脚本管理器。
2. 新建脚本并粘贴 `netdisk-hub.user.js`。
3. 打开受支持的网盘页面，勾选要下载的文件。
4. 点击宿主工具栏里的「下载助手」，或从脚本管理器菜单打开面板。
5. 选择出口：Aria2 / 直接下载 / 复制直链 / IDM / 命令行。

## 入口规则

- 入口嵌入宿主工具栏，不做悬浮球、不注册全局快捷键。
- 宿主改版导致入口失效时，脚本管理器菜单仍可打开面板。
- 面板「关于」页会显示当前网盘、页面类型、注入结果和尝试过的选择器。

## 下载出口

| 出口 | 说明 |
|---|---|
| Aria2 | JSON-RPC 推送，支持保存目录、密钥、接口路径 |
| 直接下载 | 浏览器原生下载；部分网盘要求特殊 UA / Referer，可能不适合直接打开 |
| 复制直链 | 复制单条或批量直链 |
| IDM | 通过本地捕获端口推送，需较新版本 IDM |
| 命令行 | 生成 `aria2c` 命令，自动带请求头 |

## 各网盘注意事项

- **百度**：大文件直链要用 `pan.baidu.com` UA；浏览器直接打开常见 `31326`，优先走 Aria2 或命令行。
- **阿里云盘**：请在列表视图勾选；网格视图会提示先切换。
- **移动云盘**：分享页先转存到我的文件，再从文件列表获取。
- **天翼**：令牌异常时刷新页面重试；分享文件会带分享 ID 参与签名。
- **迅雷**：依赖当前页面登录凭证；验证过期时刷新页面重试。
- **光鸭**：分享页需要可用的提取码；未登录或分享令牌失效时会给出提示。
- **夸克 / UC**：直链校验客户端 UA、Referer 与 Cookie，混用两家的 UA 或接口会失败。
- **123 云盘**：依赖 `authorToken` 与 `LoginUuid`；本月流量不足时会提示开通会员。

## Aria2 配置

| 字段 | 默认值 | 说明 |
|---|---|---|
| 服务器地址 | `http://localhost:6800` | Motrix 常用 `http://localhost:16800` |
| 密钥 | 空 | 对应 `rpc-secret` |
| 保存目录 | 空 | 留空使用 Aria2 默认目录 |
| 接口路径 | `/jsonrpc` | 一般无需改动 |

## 目录结构

```text
netdisk-hub/
├── netdisk-hub.user.js
├── preview.html
├── README.md
├── update.md
└── test/
    ├── smoke.js
    ├── e2e.js
    ├── providers.js
    └── preview.js
```

## 测试

```bash
node --check netdisk-hub.user.js
node test/smoke.js
node test/e2e.js
node test/providers.js
node test/preview.js
```

`e2e.js` 需要仓库根 `.tmp` 下的 jsdom：

```bash
mkdir -p ../.tmp && cd ../.tmp && npm i jsdom
```

## 已知限制

- 文件夹无法换取直链，会从请求中剔除。
- 分享页能力因网盘接口而异；不支持直取的分享页会提示先转存。
- 直链有时效，换取后尽快推送。
- 浏览器直接下载可能受网盘 UA / Referer 限制，优先使用 Aria2 或命令行。
- 网盘接口或页面结构变更可能导致单个适配器失效；管理器菜单仍可打开面板查看诊断。

## Author

**EFate**

## 许可证

本项目采用 [MIT License](../LICENSE) 授权。

你可以自由使用、复制、修改、合并、发布、分发、再许可和销售本脚本；再分发时必须保留原始版权声明和许可声明。脚本按“现状”提供，不附带任何明示或暗示担保。
