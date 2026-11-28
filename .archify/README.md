# `.archify` 架构图目录

所有新生成的脚本架构图统一放在这里，并使用仓库相对路径引用。

## 文件命名

```text
<脚本名>-architecture.svg       # 必需：版本化架构合同
<脚本名>-architecture.json      # 可选：Archify 源规范
<脚本名>-architecture.html      # 可选：交互预览
```

示例：

```text
.archify/zhihu-enhance-architecture.svg
.archify/netdisk-hub-architecture.svg
```

## 规则

- `.svg` 必须与脚本 `@version` 同步。
- `json`、`html` 必须和对应 SVG 使用同一基础文件名。
- 文档、测试、命令和链接只使用相对路径。
- 路径统一使用 `/`。
- 禁止盘符路径、用户目录、`file:///` 和本机绝对路径。
- 旧 `architecture-diagram-svg/` 仅保留历史图，新图不再放入。

## 校验

从仓库根目录执行：

```sh
node .skills/js-design-system/scripts/check_svg.js .archify/<脚本名>-architecture.svg
```

校验器只接受 `.archify/` 下的相对路径。