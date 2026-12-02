/**
 * 生成 preview.html —— 面板界面静态预览
 *
 * 不手写 HTML，而是把真实脚本装进 jsdom 跑一遍，把**真实渲染出来的面板 DOM**
 * 连同 `ui.css` 一起导出。这样预览和脚本永远不会漂移。
 *
 *   node test/preview.js
 */

const path = require("path");
const fs = require("fs");

const JSDOM_ROOT = path.join(__dirname, "..", "..", ".tmp", "node_modules", "jsdom");
let JSDOM;
try {
	JSDOM = require(JSDOM_ROOT).JSDOM;
} catch (e) {
	JSDOM = require("jsdom").JSDOM;
}

const SCRIPT = path.join(__dirname, "..", "jump-hub.user.js");
const OUT = path.join(__dirname, "..", "preview.html");

/* ---------- 假浏览器（与 e2e 同构，仅取所需） ---------- */
const URL_ = "https://www.baidu.com/s?wd=%E7%9B%B4%E9%93%BE";
const dom = new JSDOM(`<!doctype html><html><body><div id="content_left"><div mu="https://example.com/a"><div has-tts><a href="https://www.baidu.com/link?url=AAA">示例结果</a></div></div></div></body></html>`, {
	url: URL_,
	pretendToBeVisual: true,
	runScripts: "outside-only"
});

const u = new URL(URL_);
const loc = {
	href: u.href, origin: u.origin, protocol: u.protocol, host: u.host, hostname: u.hostname,
	port: u.port, pathname: u.pathname, search: u.search, hash: u.hash,
	assign() {}, replace() {}, reload() {}, toString: () => u.href
};

const win = dom.window;
win.open = () => null;
global.window = win;
global.document = win.document;
global.location = loc;
global.navigator = win.navigator;
global.MutationObserver = win.MutationObserver;
global.getComputedStyle = win.getComputedStyle.bind(win);
global.requestAnimationFrame = (cb) => setTimeout(cb, 8);
global.requestIdleCallback = (cb) => setTimeout(() => cb({}), 8);
global.Event = win.Event;
global.KeyboardEvent = win.KeyboardEvent;
global.MouseEvent = win.MouseEvent;
global.unsafeWindow = win;

/* 预置一份统计与事件日志，让预览不是空壳 */
const now = Date.now();
const store = new Map([
	["jh.stat", { skip: 128, resolve: 1476, fill: 24 }],
	[
		"jh.log",
		[
			{ t: now - 22000, k: "fill", from: "百度网盘", to: "k9x2" },
			{ t: now - 47000, k: "skip", from: "https://www.baidu.com/s?wd=x", to: "https://github.com/EFate/js-hub" },
			{ t: now - 96000, k: "fill", from: "UC 网盘", to: "7w3q" },
			{ t: now - 168000, k: "skip", from: "https://weibo.com/1/abc", to: "https://example.com/post/2026" },
			{ t: now - 240000, k: "skip", from: "https://www.zhihu.com/question/1", to: "https://pan.baidu.com/s/1abcdef?pwd=k9x2" }
		]
	]
]);
global.GM_getValue = (k, d) => (store.has(k) ? store.get(k) : d);
global.GM_setValue = (k, v) => store.set(k, v);
global.GM_registerMenuCommand = () => {};
global.GM_info = {};

const api = require(SCRIPT);

/* ---------- 驱动真实面板，逐 Tab 取真实 DOM ---------- */
api.ui.open("overview");
const shots = {};
shots.overview = document.getElementById("jh-panel").outerHTML;

api.ui.open("opt");
shots.opt = document.getElementById("jh-panel").outerHTML;

/* ---------- 组装静态页面 ---------- */
const baseCss = api.ui.css
	.replace(/#jh-panel/g, ".jh-panel-demo")
	.replace(/#jh-overlay/g, ".jh-overlay-demo")
	.replace(/#jh-toasts/g, ".jh-toasts-demo");

function polish(raw, light) {
	return raw
		.replace(/<div id="jh-panel" class="([^"]*)"/, (m, cls) => {
			const set = new Set(String(cls).split(/\s+/).filter(Boolean));
			set.add("jh-open");
			set.add("jh-panel-demo");
			if (light) set.add("jh-light");
			return `<div class="${Array.from(set).join(" ")}"`;
		})
		.replace(/\s*id="jh-panel"/g, "");
}

const cards = [
	["概览", "打开面板就能看到当前页命中的规则、三项累计数字与最近事件；「怎么用」一栏写明：什么都不用做，直接点链接。", shots.overview, false],
	["设置", "5 个功能开关、49 条站点规则的逐条停用、不处理名单，以及数据清理。", shots.opt, false],
	["浅色主题", "面板跟随宿主明暗自动切换，浅色下同样是一套变量。", shots.overview, true]
];

const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>链接直跳助手 · 界面预览</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body {
    margin: 0; padding: 32px 24px 64px;
    background: #0b0f14; color: #e6edf3;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif;
  }
  .page-head { max-width: 1120px; margin: 0 auto 28px; }
  .page-head h1 { margin: 0 0 6px; font-size: 22px; font-weight: 650; letter-spacing: -.01em; }
  .page-head p { margin: 0; color: #8b949e; font-size: 13px; line-height: 1.7; }
  .page-head code { background: #161b22; border: 1px solid #30363d; border-radius: 4px; padding: 1px 5px; font-size: 12px; }
  .grid { max-width: 1120px; margin: 0 auto; display: grid; gap: 24px; grid-template-columns: repeat(auto-fill, minmax(480px, 1fr)); }
  .cell { background: #10151c; border: 1px solid #21262d; border-radius: 14px; padding: 16px; }
  .cell h2 { margin: 0 0 4px; font-size: 14px; font-weight: 620; color: #e6edf3; }
  .cell .cap { margin: 0 0 14px; font-size: 12px; color: #8b949e; line-height: 1.6; min-height: 38px; }
  .stage { padding: 16px; border-radius: 10px; background: #0d1117; display: flex; justify-content: center; overflow: hidden; }
  .stage.light { background: #ffffff; }

  /* 静态预览覆盖：把固定居中的弹窗变成文档流里的卡片 */
  .jh-panel-demo {
    position: relative !important; left: auto !important; top: auto !important;
    transform: none !important; opacity: 1 !important; pointer-events: auto !important;
    width: 520px; max-width: 100%; max-height: none; margin: 0;
  }
  .jh-panel-demo .jh-body { max-height: 520px; }
</style>
<style>${baseCss}</style>
</head>
<body>
  <div class="page-head">
    <h1>链接直跳助手 · 界面预览</h1>
    <p>这一页由 <code>node test/preview.js</code> 生成：面板 DOM 是真实脚本在 jsdom 里渲染出来的，样式直接取脚本里的 <code>ui.css</code>，所以预览不会和脚本漂移。</p>
  </div>
  <div class="grid">
${cards
	.map(
		([title, cap, html, light]) => `    <div class="cell">
      <h2>${title}</h2>
      <p class="cap">${cap}</p>
      <div class="stage${light ? " light" : ""}">${polish(html, light)}</div>
    </div>`
	)
	.join("\n")}
  </div>
</body>
</html>
`;

fs.writeFileSync(OUT, html, "utf8");
console.log(`✅ 已生成 ${path.relative(process.cwd(), OUT)}（${(html.length / 1024).toFixed(1)} KB，${cards.length} 张面板）`);
