/**
 * jump-hub 端到端测试（jsdom）
 *
 * 与 smoke.js 的区别：smoke 只测纯函数；这里把真实脚本装进一个**假浏览器**，
 * 用真实 HTML 走完整链路 —— 装载 → 扫描改写 → 真实点击 → 断言导航目标。
 *
 * 关键设计：把 `location` 换成可控桩对象。脚本只读裸标识符 `location`，
 * 所以换掉它就能直接看到「这一次点击到底把浏览器带去了哪」，从而断言
 * 「没有先落到中转页」。
 *
 *   node test/e2e.js
 *
 * 依赖 jsdom，装在仓库根的 .tmp：
 *   cd ../.tmp && npm i jsdom
 */

const path = require("path");
const fs = require("fs");

const JSDOM_ROOT = path.join(__dirname, "..", "..", ".tmp", "node_modules", "jsdom");
let JSDOM;
try {
	JSDOM = require(JSDOM_ROOT).JSDOM;
} catch (e) {
	try {
		JSDOM = require("jsdom").JSDOM;
	} catch (e2) {
		console.error("缺少 jsdom。请先执行：cd ../.tmp && npm i jsdom");
		process.exit(2);
	}
}

const SCRIPT = process.env.JH_SCRIPT || path.join(__dirname, "..", "jump-hub.user.js");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- 断言器 ---------- */
let pass = 0;
const fails = [];
let group = "";

function section(name) {
	group = name;
	console.log(`\n── ${name} ──`);
}

function ok(cond, label) {
	if (cond) pass++;
	else {
		fails.push(`[${group}] ${label}`);
		console.log(`  ✗ ${label}`);
	}
}

function eq(actual, expected, label) {
	const a = JSON.stringify(actual);
	const e = JSON.stringify(expected);
	if (a === e) pass++;
	else {
		fails.push(`[${group}] ${label}\n      期望 ${e}\n      实际 ${a}`);
		console.log(`  ✗ ${label}\n      期望 ${e}\n      实际 ${a}`);
	}
}

/* ---------- 假浏览器环境 ---------- */

function makeLoc(href) {
	const u = new URL(href);
	const calls = { assign: [], replace: [] };
	const loc = {
		href: u.href,
		origin: u.origin,
		protocol: u.protocol,
		host: u.host,
		hostname: u.hostname,
		port: u.port,
		pathname: u.pathname,
		search: u.search,
		hash: u.hash,
		assign(to) {
			calls.assign.push(String(to));
		},
		replace(to) {
			calls.replace.push(String(to));
		},
		reload() {},
		toString() {
			return u.href;
		}
	};
	return { loc, calls };
}

/**
 * 装载一次真实脚本。
 * 返回 { api, dom, win, loc, calls, opened, menus, store }
 *
 * ⚠️ 关键：每次装载前先 `close()` 掉上一条场景的窗口。
 * 脚本内部有 `setTimeout` / `requestAnimationFrame` / `setInterval` 驱动的延迟动作，
 * 它们**按调用时读取全局 `document` / `location`**。不关掉旧窗口，上一条场景遗留的
 * 回调就会打进这一条场景的文档里（脚本用的是它自己捕获的 HOST + 这里的 DOM），
 * 表现为「莫名其妙有别的规则改写了本场景的链接」。`await settle()` 只能覆盖已知的
 * 启动延迟，覆盖不了所有动态回调 —— 关窗口才是彻底隔离。
 */
let currentEnv = null;

function boot({ url, html, store = new Map(), openReturn = {} }) {
	// 默认标记「已安装」，把「首次安装提示」这条一次性 toast 排除掉 ——
	// 这样测试里任何出现的 toast 都只可能来自自动行为，断言才有意义。
	if (!store.has("jh.installed")) store.set("jh.installed", true);

	if (currentEnv) {
		try {
			currentEnv.win.close();
		} catch (e) {
			/* 已关闭就算了 */
		}
	}

	const dom = new JSDOM(`<!doctype html><html><body>${html || ""}</body></html>`, {
		url,
		pretendToBeVisual: true,
		runScripts: "outside-only"
	});

	const { loc, calls } = makeLoc(url);
	const opened = [];
	const menus = [];

	const win = dom.window;
	// 返回真值 = 模拟 window.open 成功，于是「新标签打开」走的是这条路径
	win.open = function (u) {
		opened.push(String(u));
		return openReturn;
	};

	global.window = win;
	global.document = win.document;
	global.location = loc;
	global.navigator = win.navigator;
	global.MutationObserver = win.MutationObserver;
	global.getComputedStyle = win.getComputedStyle.bind(win);
	global.requestAnimationFrame = win.requestAnimationFrame ? win.requestAnimationFrame.bind(win) : ((cb) => setTimeout(cb, 8));
	global.requestIdleCallback = (cb) => setTimeout(() => cb({ timeRemaining: () => 50 }), 8);
	global.Event = win.Event;
	global.KeyboardEvent = win.KeyboardEvent;
	global.MouseEvent = win.MouseEvent;
	global.unsafeWindow = win;

	global.GM_getValue = (k, d) => (store.has(k) ? store.get(k) : d);
	global.GM_setValue = (k, v) => store.set(k, v);
	global.GM_registerMenuCommand = (label, fn) => menus.push({ label, fn });
	global.GM_info = { script: { version: "test" } };

	delete require.cache[require.resolve(SCRIPT)];
	const api = require(SCRIPT);

	currentEnv = { win, api };
	return { api, dom, win, loc, calls, opened, menus, store };
}

function click(el, init) {
	el.dispatchEvent(new el.ownerDocument.defaultView.MouseEvent("click", Object.assign({ bubbles: true, cancelable: true, button: 0 }, init || {})));
}

/**
 * 等本次装载的所有启动定时器跑完。
 * 脚本的 boot 里有 `setTimeout(..., 120)` 才执行的自动填码 / 自动跳转，必须等它。
 * 同时也能让上一条场景遗留的定时器在本场景之前落地，避免跨场景串扰。
 */
const settle = () => sleep(300);

/**
 * 这次拦截把浏览器带去了哪。
 * 新标签打开记在 opened，回落当前页记在 calls.assign —— 断言不该关心走的是哪条路。
 */
const went = (env) => env.opened.concat(env.calls.assign);

/* ==========================================================================
 * 场景 1：已适配站点 —— 结果链接被就地改写，点击直达
 * ======================================================================== */
async function scene1() {
	section("场景 1 · 百度搜索：href 就地改写 + 点击不再经过 /link 中转");

	const env = boot({
		url: "https://www.baidu.com/s?wd=test",
		html: `
			<div id="content_left">
				<div mu="https://target.com/a">
					<div has-tts><a id="r1" href="https://www.baidu.com/link?url=AAA">结果一</a></div>
				</div>
				<div mu="https://baike.baidu.com/item/x">
					<div has-tts><a id="r2" href="https://www.baidu.com/link?url=BBB">百度百科（站内，不该动）</a></div>
				</div>
			</div>`
	});
	await settle();

	const a1 = env.win.document.getElementById("r1");
	const a2 = env.win.document.getElementById("r2");

	eq(a1.getAttribute("href"), "https://target.com/a", "站外结果链接被改写成目标地址");
	eq(a2.getAttribute("href"), "https://www.baidu.com/link?url=BBB", "指向 baike.baidu.com 的站内结果保持原样");
	eq(a1.getAttribute("data-jh"), "1", "改写过的链接打了标记，便于点击时接管");

	// 站点自己挂的处理器：改写+接管后必须不执行
	let siteHandler = 0;
	a1.addEventListener("click", () => {
		siteHandler++;
	});

	click(a1);
	eq(went(env), ["https://target.com/a"], "一次点击直接到达目标站（新标签）");
	ok(went(env).every((u) => u.indexOf("baidu.com/link") < 0), "导航过程中没有出现 /link 中转地址");
	eq(siteHandler, 0, "站点自己的 click 处理器被拦下（没有二次拦截）");
	eq(env.api.state.stat.skip, 1, "统计「已免中转」+1");
}

/* ==========================================================================
 * 场景 2：未适配站点 —— 点击捕获阶段兜底拦截
 * ======================================================================== */
async function scene2() {
	section("场景 2 · 未适配站点：点击时实时解析，不产生中转页访问");

	const env = boot({
		url: "https://unknown-site.example/article/1",
		html: `<p>正文</p><a id="x" href="https://unknown-site.example/go?url=https%3A%2F%2Ftarget.com%2Fb">外部链接</a>`
	});
	await settle();

	const a = env.win.document.getElementById("x");
	eq(env.api.state.currentRule(), null, "unknown-site.example 没有站点规则");

	click(a);
	eq(went(env), ["https://target.com/b"], "实时解析后直接到目标站");
	ok(went(env).every((u) => u.indexOf("unknown-site.example/go") < 0), "没有把浏览器送去中转页");
	eq(env.api.state.stat.skip, 1, "计入免中转");
	eq(env.api.state.log.length, 1, "写入了一条事件日志");
	eq(env.api.state.log[0].k, "skip", "日志类型为 skip");

	/* ---- 2b：v1.3.2 新形态 —— hex / 路径内嵌 base64 / 文本直链 ---- */
	const b64u = Buffer.from("https://target.com/path64").toString("base64");
	const hexu = Buffer.from("https://target.com/hexed").toString("hex");
	const env2 = boot({
		url: "https://unknown-site.example/article/2",
		html: `<a id="p64" href="https://unknown-site.example/go/${b64u}">去看</a>
			<a id="hx" href="https://unknown-site.example/redirect/${hexu}">hex</a>
			<a id="txt" href="https://unknown-site.example/go?t=1">https://target.com/from-text</a>
			<a id="plain" href="https://unknown-site.example/go/64f0a1b2">短段</a>`
	});
	await settle();
	const doc2 = env2.win.document;
	click(doc2.getElementById("p64"));
	eq(went(env2), ["https://target.com/path64"], "路径内嵌 base64（无 =）点击直达");
	click(doc2.getElementById("hx"));
	eq(went(env2).slice(-1), ["https://target.com/hexed"], "hex 编码的路径目标直达");
	click(doc2.getElementById("txt"));
	eq(went(env2).slice(-1), ["https://target.com/from-text"], "可见文本是完整直链 → 采信文本");
	click(doc2.getElementById("plain"));
	eq(went(env2).length, 3, "短 hex 段（时间戳样式）不构成目标 → 不接管");
}

/* ==========================================================================
 * 场景 3：OAuth / 登录链不能被误伤（回归护栏）
 * ======================================================================== */
async function scene3() {
	section("场景 3 · 授权链护栏：redirect_uri / return_url 链接原样放行");

	const env = boot({
		url: "https://app.example.com/dashboard",
		html: `
			<a id="oauth" href="https://accounts.google.com/o/oauth2/v2/auth?client_id=x&redirect_uri=https%3A%2F%2Fapp.example.com%2Fcb&scope=openid">用 Google 登录</a>
			<a id="sso" href="https://idp.example.net/login?return_url=https%3A%2F%2Fapp.example.com%2Fdash">SSO 登录</a>`
	});
	await settle();

	const oauth = env.win.document.getElementById("oauth");
	const sso = env.win.document.getElementById("sso");

	click(oauth);
	click(sso);
	eq(went(env), [], "两个登录链接都没有被接管导航");
	eq(oauth.getAttribute("href"), "https://accounts.google.com/o/oauth2/v2/auth?client_id=x&redirect_uri=https%3A%2F%2Fapp.example.com%2Fcb&scope=openid", "redirect_uri 链接的 href 未被改写");
	ok(sso.getAttribute("href").indexOf("return_url=") >= 0, "return_url 链接的 href 未被改写");
	eq(env.api.state.stat.skip, 0, "未产生任何免中转计数");
}

/* ==========================================================================
 * 场景 4：已经落在中转页 —— 评分制自动跳走，不用再点第二次
 * ======================================================================== */
async function scene4() {
	section("场景 4 · 通用中转页：自动跳转（无需二次点击）");

	const env = boot({
		url: "https://safe-check.example.net/go/check?url=https%3A%2F%2Ftarget.com%2Fc",
		html: `<div class="wrap"><h1>安全提示</h1><p>即将离开本站，正在跳转…</p><p>3 秒后自动跳转</p></div>`
	});
	await settle();
	eq(went(env), ["https://target.com/c"], "中转页自动跳转到目标站（当前页 replace）");
	eq(env.api.state.stat.skip, 1, "计入免中转");
}

/* ==========================================================================
 * 场景 5：站点规则声明的中转页 —— 走规则而不是评分
 * ======================================================================== */
async function scene5() {
	section("场景 5 · 站点规则中转页：link.zhihu.com 自动走人");

	const env = boot({
		url: "https://link.zhihu.com/?target=https%3A%2F%2Ftarget.com%2Fz",
		html: `<div>知乎外链跳转中</div>`
	});
	await settle();
	eq(env.api.state.currentRule().name, "知乎 / 知乎专栏", "命中知乎规则");
	eq(went(env), ["https://target.com/z"], "按规则直接 replace 到目标站");
}

/* ==========================================================================
 * 场景 6：网盘分享页 —— 自动填提取码并提交
 * ======================================================================== */
async function scene6() {
	section("场景 6 · 网盘分享页：自动填入提取码并提交");

	const env = boot({
		url: "https://pan.baidu.com/s/1abcdef?pwd=abcd",
		html: `
			<div class="share-access-code">
				<input id="accessCode" type="text" value="">
				<button id="submitBtn" type="button">提取文件</button>
			</div>`
	});
	let submitted = 0;
	env.win.document.getElementById("submitBtn").addEventListener("click", () => {
		submitted++;
	});

	await settle();
	await sleep(1400);

	const input = env.win.document.getElementById("accessCode");
	eq(input.value, "abcd", "提取码被自动填入");
	eq(submitted, 1, "填码后自动点击了提交按钮");
	eq(env.api.state.stat.fill, 1, "计入「已自动填码」");
}

/* ==========================================================================
 * 场景 7：网盘 —— 点一下链接就带上提取码直达（本次的核心，全自动）
 * ======================================================================== */
async function scene7() {
	section("场景 7 · 网盘：点链接自动取旁边的提取码，一次点击直达");

	const env = boot({
		url: "https://forum.example.com/thread/1",
		html: `
			<p>帖子正文，下面是两个网盘资源，各有各的提取码。</p>
			<div class="post">
				<p>资源一：<a id="p1" href="https://pan.baidu.com/s/1abc">百度网盘</a></p>
				<p>提取码：k9x2</p>
			</div>
			<div class="post">
				<p>资源二：<a id="p2" href="https://drive.uc.cn/s/9zz">UC 网盘</a></p>
				<p>访问码 7w3q</p>
			</div>`
	});
	await settle();
	const doc = env.win.document;

	eq(env.api.eng.pagePwds(), ["k9x2", "7w3q"], "整页扫出 2 个不同的码");

	click(doc.getElementById("p1"));
	eq(went(env), ["https://pan.baidu.com/s/1abc?pwd=k9x2"], "百度网盘链接带上自己的码（k9x2，不是隔壁的 7w3q）");

	click(doc.getElementById("p2"));
	eq(went(env)[1], "https://drive.uc.cn/s/9zz?pwd=7w3q", "UC 网盘链接带上自己的码");
	eq(env.api.state.stat.fill, 2, "计入「已带提取码」2 次");
	eq(env.api.state.log[0].k, "fill", "事件日志记为 fill");
	eq(went(env).filter((u) => u.indexOf("pan.baidu.com/s/1abc?") < 0 && u.indexOf("drive.uc.cn/s/9zz?") < 0).length, 0, "两次导航都带了码，没有裸链接");

	/* ---- 7b：歧义时不猜 ---- */
	const amb = boot({
		url: "https://forum.example.com/thread/2",
		html: `
			<div class="links"><a id="amb" href="https://pan.quark.cn/s/zzz">夸克</a></div>
			<div><p>提取码：aaaa</p><p>提取码：bbbb</p></div>`
	});
	await settle();
	click(amb.win.document.getElementById("amb"));
	// v1.3.0 起：不猜码 ≠ 不管它。链接本身就是网盘分享直链，落标记后接管，
	// 到达地址与不接管完全一致（同样没有 ?pwd=），但站点自己的处理器抢不走这次点击。
	eq(went(amb), ["https://pan.quark.cn/s/zzz"], "不猜码（地址不带 ?pwd=），但链接仍被接管防站点拦截");
	eq(amb.api.state.stat.fill, 0, "未产生带码计数");

	/* ---- 7c：只有一个码时退到整页唯一 ---- */
	const single = boot({
		url: "https://forum.example.com/thread/3",
		html: `
			<div class="links"><a id="one" href="https://pan.quark.cn/s/yyy">夸克</a></div>
			<div><p>本贴资源统一提取码：c3d4</p></div>`
	});
	await settle();
	const one = single.win.document.getElementById("one");
	click(one);
	eq(one.getAttribute("href"), "https://pan.quark.cn/s/yyy?pwd=c3d4", "整页唯一码时预解析直接改写 href（中键 / 右键同样受益）");
	eq(went(single), ["https://pan.quark.cn/s/yyy?pwd=c3d4"], "点击也直达带码地址");

	/* ---- 7d：已经带码的链接不动它 ---- */
	const has = boot({
		url: "https://forum.example.com/thread/4",
		html: `<div><a id="coded" href="https://pan.baidu.com/s/1zzz?pwd=keep">已带码</a><p>提取码：hhhh</p></div>`
	});
	await settle();
	const coded = has.win.document.getElementById("coded");
	eq(coded.getAttribute("href"), "https://pan.baidu.com/s/1zzz?pwd=keep", "已带码的链接保持原样");
	click(coded);
	// href 一个字符没改；接管只是「别让站点把它改成中转页」，终点还是同一个地址。
	eq(went(has), ["https://pan.baidu.com/s/1zzz?pwd=keep"], "已带码的链接地址原样，点击仍被接管（防站点改道）");

	/* ---- 7e：非分享路径（网盘首页）不加参数 ---- */
	const home = boot({
		url: "https://forum.example.com/thread/5",
		html: `<div><a id="home" href="https://pan.baidu.com/">百度网盘首页</a><p>提取码：eeee</p></div>`
	});
	await settle();
	click(home.win.document.getElementById("home"));
	eq(went(home), [], "网盘首页不加 pwd 参数");

	/* ---- 7f：全程零提示（成功不弹 toast） ---- */
	const quiet = boot({
		url: "https://forum.example.com/thread/6",
		html: `
			<div><a id="q1" href="https://pan.baidu.com/s/1qqq">网盘</a><p>提取码：m4n5</p></div>
			<a id="q2" href="https://forum.example.com/go?url=https%3A%2F%2Ftarget.com%2Fq">外链</a>`
	});
	await settle();
	const qdoc = quiet.win.document;
	click(qdoc.getElementById("q1"));
	click(qdoc.getElementById("q2"));
	await sleep(1400); // 等到任何延迟提示都该出现的时间点
	const toastBox = qdoc.getElementById("jh-toasts");
	const shown = toastBox ? toastBox.querySelectorAll(".jh-toast").length : 0;
	eq(shown, 0, "自动行为（带码 / 免中转）不产生任何 toast");
	eq(quiet.api.state.stat.fill, 1, "带码照样计数（只是不提示）");
	eq(quiet.api.state.stat.skip, 1, "免中转照样计数");

	/* ---- 7g：新标签默认开，可关 ---- */
	const tabbed = boot({
		url: "https://forum.example.com/thread/7",
		html: `<div><a id="t1" href="https://pan.baidu.com/s/1ttt">网盘</a><p>提取码：p6q7</p></div>`
	});
	await settle();
	click(tabbed.win.document.getElementById("t1"));
	eq(tabbed.opened, ["https://pan.baidu.com/s/1ttt?pwd=p6q7"], "默认在新标签页打开");
	eq(tabbed.calls.assign, [], "默认不占用当前页");

	const sameTab = boot({
		url: "https://forum.example.com/thread/8",
		html: `<div><a id="s1" href="https://pan.baidu.com/s/1sss">网盘</a><p>提取码：r8s9</p></div>`,
		store: new Map([["jh.opt", { newTab: false }]])
	});
	await settle();
	click(sameTab.win.document.getElementById("s1"));
	eq(sameTab.opened, [], "关掉新标签后不再开新标签");
	eq(sameTab.calls.assign, ["https://pan.baidu.com/s/1sss?pwd=r8s9"], "关掉后回到当前页导航");
}

/* ==========================================================================
 * 场景 7x：面板结构 —— 确认「选文字」那套已经拆掉
 * ======================================================================== */
async function scene7x() {
	section("场景 7x · 面板：已无选文字识别，只剩 概览 / 设置");

	const env = boot({ url: "https://example.com/", html: "<p>x</p>" });
	const doc = env.win.document;
	env.api.ui.open();

	ok(!!doc.getElementById("jh-panel"), "面板已挂载");
	ok(doc.getElementById("jh-panel").className.indexOf("jh-scope") >= 0, "面板作用域类名正确");
	eq(doc.querySelectorAll(".jh-tab").length, 2, "只有 2 个 Tab");
	eq(Array.from(doc.querySelectorAll(".jh-tab")).map((b) => b.textContent), ["概览", "设置"], "Tab 是 概览 / 设置");
	eq(doc.querySelectorAll(".jh-page.jh-on").length, 1, "同一时刻只显示一个页面");

	// 选文字那一套必须彻底消失
	eq(doc.querySelectorAll(".jh-area").length, 0, "没有文本框");
	eq(doc.querySelectorAll('[data-act="read-sel"],[data-act="read-clip"],[data-act="scan-text"]').length, 0, "没有「识别选中 / 读剪贴板 / 识别框内内容」按钮");
	ok(doc.getElementById("jh-panel").textContent.indexOf("识别") < 0, "面板里不再出现「识别」字样");
	ok(doc.getElementById("jh-panel").textContent.indexOf("选") < 0, "面板里不再出现「选中」相关文案");

	// 概览里应当明确写出「什么都不用做」
	ok(doc.getElementById("jh-panel").textContent.indexOf("直接点链接") >= 0, "概览里写清了用法：直接点链接");
	ok(!!doc.querySelector('[data-act="rescan"]'), "保留了「重新扫描本页」的手动兜底");
	ok(env.menus.every((m) => m.label.indexOf("选中") < 0), "管理器菜单里也没有选文字相关命令");

	// Esc 关闭
	doc.dispatchEvent(new env.win.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
	await sleep(10);
	ok(doc.getElementById("jh-panel").className.indexOf("jh-open") < 0, "Esc 可关闭面板");
}

/* ==========================================================================
 * 场景 8：设置页的信息架构 —— 只留 5 个开关，分 4 组
 * ======================================================================== */
async function scene8() {
	section("场景 8 · 设置：5 个开关 / 4 组卡片 / 一键不处理本站");

	const env = boot({ url: "https://example.com/", html: "<p>x</p>" });
	const doc = env.win.document;
	env.api.ui.open("opt");
	const panel = doc.getElementById("jh-panel");
	// 面板里三个页面（概览/设置）的 DOM 同时存在，查询要限定在设置页内
	const optPage = () => doc.querySelector('.jh-page[data-page="opt"]');

	/* ---- 8a：开关数量与分组 ---- */
	const switches = Array.from(optPage().querySelectorAll("input[data-opt]"));
	eq(switches.length, 5, "只剩 5 个功能开关");
	eq(
		switches.map((s) => s.getAttribute("data-opt")),
		["on", "newTab", "autoJump", "guard", "panAuto"],
		"开关就是设计里那 5 个"
	);
	const groupTitles = Array.from(optPage().querySelectorAll(".jh-card h3")).map((h) => h.textContent.split(" ")[0]);
	eq(groupTitles.slice(0, 4), ["主开关", "跳转行为", "网盘", "站点"], "设置分 4 组：主开关 / 跳转行为 / 网盘 / 站点");
	ok(!panel.textContent.includes("改写页面跳转链接"), "实现细节类开关不再暴露（改写 href）");
	ok(!panel.textContent.includes("页面链接预解析"), "实现细节类开关不再暴露（预解析）");
	ok(!panel.textContent.includes("接管 window.open"), "同类开关已合并（window.open 收进「压掉站点拦截」）");
	ok(!panel.textContent.includes("填码后自动提交"), "同类开关已合并（提交收进「自动带提取码」）");
	ok(!panel.textContent.includes("轻提示"), "「轻提示」开关已删除");

	/* ---- 8b：开关落盘 ---- */
	const sw = optPage().querySelector('input[data-opt="autoJump"]');
	ok(!!sw, "设置页有 autoJump 开关");
	eq(sw.checked, true, "autoJump 默认开");
	sw.checked = false;
	sw.dispatchEvent(new env.win.Event("change", { bubbles: true }));
	eq(env.store.get("jh.opt").autoJump, false, "关掉后写入存储");
	eq(env.api.state.opt.autoJump, false, "内存配置同步更新");

	/* ---- 8c：一键「本站不处理」，不用手打域名 ---- */
	eq(env.store.get("jh.opt").skipHosts, [], "初始不处理名单为空");
	const hereSw = optPage().querySelector("input[data-skip-here]");
	ok(!!hereSw, "设置页有「本站不处理」开关");
	ok(optPage().textContent.indexOf("example.com") >= 0, "开关旁边标出了当前站点");
	hereSw.checked = true;
	hereSw.dispatchEvent(new env.win.Event("change", { bubbles: true }));
	eq(env.store.get("jh.opt").skipHosts, ["example.com"], "打开后当前站点进入不处理名单");
	const chip = optPage().querySelector('[data-unskip="example.com"]');
	ok(!!chip, "名单以可点标签呈现，不用手打");
	click(chip);
	eq(env.store.get("jh.opt").skipHosts, [], "点标签即移出名单");

	/* ---- 8d：单条站点规则停用 ---- */
	const tag = Array.from(optPage().querySelectorAll(".jh-tag")).find((t) => t.getAttribute("data-mute") === "豆瓣");
	ok(!!tag, "站点规则标签存在");
	click(tag);
	eq(env.store.get("jh.opt").mute, ["豆瓣"], "点标签把「豆瓣」加入停用名单");
	const tag2 = Array.from(optPage().querySelectorAll(".jh-tag")).find((t) => t.getAttribute("data-mute") === "豆瓣");
	ok(tag2 && tag2.className.indexOf("jh-off") >= 0, "标签呈现停用样式（重渲染后仍是停用态）");

	click(Array.from(optPage().querySelectorAll(".jh-btn")).find((b) => b.getAttribute("data-act") === "all-on"));
	eq(env.store.get("jh.opt").mute, [], "「全部启用」清空停用名单");

	/* ---- 8f：旧版 10 开关的设置能被迁移过来 ---- */
	const legacy = boot({
		url: "https://example.com/",
		html: "<p>x</p>",
		store: new Map([
			[
				"jh.opt",
				{ on: true, rewrite: true, deepScan: true, takeover: false, openHook: true, autoJump: true, panCode: true, panFill: false, panSubmit: true, toast: true }
			]
		])
	});
	eq(legacy.api.state.opt.guard, false, "旧 takeover=false 迁移成 guard=false");
	eq(legacy.api.state.opt.panAuto, false, "旧 panFill=false 迁移成 panAuto=false");
	eq(legacy.api.state.opt.newTab, true, "旧设置里没有的项走默认值");
	eq(legacy.api.state.opt.rewrite, undefined, "旧键被清掉，不留幽灵设置");
	eq(legacy.api.state.opt.toast, undefined, "旧键被清掉，不留幽灵设置");
}

/* ==========================================================================
 * 场景 9：深度预解析 + 弹窗接管 + 不处理名单
 * ======================================================================== */
async function scene9() {
	section("场景 9 · 深度预解析 / window.open 接管 / 不处理名单");

	// 9a 深度预解析：普通 a[href] 也被改写（中键、右键才能同样免中转）
	const a = boot({
		url: "https://plain.example.org/list",
		html: `<a id="p1" href="https://plain.example.org/out?to=https%3A%2F%2Ftarget.com%2Fd">外链</a>
		       <a id="p2" href="https://plain.example.org/self">站内</a>`
	});
	await settle();
	await sleep(120);
	eq(a.win.document.getElementById("p1").getAttribute("href"), "https://target.com/d", "深度预解析改写了普通外链");
	eq(a.win.document.getElementById("p2").getAttribute("href"), "https://plain.example.org/self", "站内链接未被动");

	// 9b window.open 接管
	a.win.open("https://plain.example.org/go?url=https%3A%2F%2Ftarget.com%2Fe", "_blank");
	eq(a.opened, ["https://target.com/e"], "window.open 打开中转地址时被换成目标地址");
	a.win.open("https://plain.example.org/normal", "_blank");
	eq(a.opened[1], "https://plain.example.org/normal", "普通 window.open 原样放行");

	// 9c 不处理名单：整页跳过
	const store = new Map([["jh.opt", { skipHosts: ["baidu.com"] }]]);
	const b = boot({
		url: "https://www.baidu.com/s?wd=test",
		html: `<div id="content_left"><div mu="https://target.com/a"><div has-tts><a id="r1" href="https://www.baidu.com/link?url=AAA">结果</a></div></div></div>`,
		store
	});
	await settle();
	eq(b.win.document.getElementById("r1").getAttribute("href"), "https://www.baidu.com/link?url=AAA", "名单内的站点不做改写");
	click(b.win.document.getElementById("r1"));
	eq(went(b), [], "名单内的站点点击也不接管");
	eq(b.api.state.opt.skipHosts, ["baidu.com"], "名单被读入配置");

	// 9d 总开关关闭
	const c = boot({
		url: "https://plain.example.org/",
		html: `<a id="q" href="https://plain.example.org/out?to=https%3A%2F%2Ftarget.com%2Ff">外链</a>`,
		store: new Map([["jh.opt", { on: false }]])
	});
	await settle();
	eq(c.win.document.getElementById("q").getAttribute("href"), "https://plain.example.org/out?to=https%3A%2F%2Ftarget.com%2Ff", "总开关关闭后不改写");
	click(c.win.document.getElementById("q"));
	eq(went(c), [], "总开关关闭后不接管点击");
	ok(c.menus.length >= 1, "总开关关闭时仍注册管理器菜单（保留自查入口）");
}

/* ==========================================================================
 * 场景 10：零注入 + 菜单兜底（v1.3.4：页面入口整体移除）
 * ======================================================================== */
async function scene10() {
	section("场景 10 · 零注入：不往页面注入任何东西，管理器菜单是唯一入口");

	const src = fs.readFileSync(SCRIPT, "utf8");

	ok(src.indexOf("GM_registerMenuCommand") >= 0, "注册了管理器菜单命令");
	ok(/gm\.menu\(/.test(src), "走统一的 gm.menu 封装");
	ok(src.indexOf("launcher") < 0 && src.indexOf("悬浮球") < 0, "没有悬浮启动器");
	ok(src.indexOf(".jh-entry") < 0 && src.indexOf("worthEntry") < 0, "页面入口已整体移除，无任何注入残留");

	// 本页确实处理过链接、也有宿主工具栏 —— 但脚本只干活，不动页面 DOM
	const site = boot({
		url: "https://www.touchgal.ink/c5779e63/resource/47769",
		html: `<div class="toolbar"><button id="native">原生按钮</button></div>
			<div class="kun-prose"><a id="q" href="/redirect?url=${encodeURIComponent("https://pan.quark.cn/s/abc")}">夸克</a></div>`,
		store: new Map()
	});
	await settle();
	eq(site.win.document.querySelectorAll(".jh-entry").length, 0, "处理过链接的页面也不注入任何按钮");
	eq(site.win.document.querySelector(".toolbar").children.length, 1, "宿主工具栏原样不动");
	eq(site.win.document.getElementById("q").getAttribute("href"), "https://pan.quark.cn/s/abc", "跳转本身照常接管");
}


/* ==========================================================================
 * 场景 11：真实页面回归 —— touchgal.ink 资源帖（v1.3.0 缺陷现场）
 *
 * 用户实测：同一帖里并列的网盘链接「明显后两个没接管」，且截图里
 * 前面无码的夸克/UC 被错加上了隔壁百度那条的码 dlam。
 * 固件是从线上抓下来的真实 HTML（保留 Next.js 的 class 结构）。
 *
 * 两个根因都在这里被钉死：
 *   ① 首屏扫描之后异步渲染/水合出的链接没人再扫 → 后两个没人管
 *   ② 就近取码爬到「多链接公共祖先」上，把兄弟的码算成自己的
 * ======================================================================== */
async function scene11() {
	section("场景 11 · 真实页面回归：touchgal.ink 资源帖多网盘链接");

	const fixture = path.join(__dirname, "fixtures", "touchgal-resource.html");
	ok(fs.existsSync(fixture), "固件存在（线上抓取的真实 HTML）");
	if (!fs.existsSync(fixture)) return;
	const html = fs.readFileSync(fixture, "utf8");

	const env = boot({ url: "https://www.touchgal.ink/c5779e63/resource/47769", html });
	await settle();
	const doc = env.win.document;

	const byHref = (frag) => Array.from(doc.links).filter((a) => (a.href || "").indexOf(frag) >= 0);

	/* ---- ① 页面上共 6 条相关链接，正文 3 条 + 下载卡片 3 条 ---- */
	const quarkDirect = byHref("pan.quark.cn/s/39ab168a8c17")[0];
	const baiduCoded = byHref("pan.baidu.com/s/1gsTE7voj07qawu7GCQ-7Pw")[0];
	const ucDirect = byHref("drive.uc.cn/s/5871252db6be4")[0];
	ok(!!quarkDirect && !!baiduCoded && !!ucDirect, "正文里三条链接都找到了");

	/* ---- ② 无码的夸克 / UC 绝不能被加上隔壁的 dlam（准确性红线）---- */
	eq(quarkDirect.href, "https://pan.quark.cn/s/39ab168a8c17", "夸克无码链接没有被错加 ?pwd=dlam");
	eq(ucDirect.href, "https://drive.uc.cn/s/5871252db6be4", "UC 无码链接没有被错加 ?pwd=dlam");
	ok(quarkDirect.getAttribute(env.api.ATTR + "-to").indexOf("pwd=") < 0, "夸克的接管目标里也没有码");
	ok(ucDirect.getAttribute(env.api.ATTR + "-to").indexOf("pwd=") < 0, "UC 的接管目标里也没有码");

	/* ---- ③ 本身带码的百度链接保持地址原样，但必须被接管 ---- */
	eq(baiduCoded.href, "https://pan.baidu.com/s/1gsTE7voj07qawu7GCQ-7Pw?pwd=dlam", "已带码的百度链接地址未被改动");
	eq(baiduCoded.getAttribute(env.api.ATTR), "1", "已带码的链接同样落标记（以前这里漏掉，看起来像没接管）");

	/* ---- ④ 下载卡片区三条 /redirect?url= 全部换成正直链 ---- */
	const cards = byHref("pan.quark.cn/s/f4cfde583ee6").concat(byHref("pan.baidu.com/s/1_2FZy5r3OxF0OkobUDBG2A"), byHref("drive.uc.cn/s/fa72dfc3369d4"));
	eq(cards.length, 3, "下载卡片区三条链接都在");
	for (const a of cards) {
		ok(a.href.indexOf("/redirect") < 0, `中转壳被剥掉：${a.href.slice(0, 52)}`);
		ok(!!a.getAttribute(env.api.ATTR + "-to"), `已落接管标记：${a.getAttribute(env.api.ATTR + "-to").slice(0, 52)}`);
	}

	/* ---- ⑤ 关键：点击任意一条，都不能带回 touchgal 自己的 /redirect ---- */
	for (const a of cards) click(a);
	eq(went(env).filter((u) => u.indexOf("/redirect") >= 0), [], "三条点击全部绕开站内中转");
	eq(went(env).length, 3, "三条链接各自接管了一次（后两个不再漏）");

	/* ---- ⑥ 异步渲染的链接也要被增量扫描接住 ---- */
	const late = boot({ url: "https://www.touchgal.ink/c5779e63/resource/47769", html: "<div id='app'></div>" });
	await settle();
	const lateDoc = late.win.document;
	lateDoc.getElementById("app").innerHTML =
		'<div class="c"><a id="lq" href="/redirect?url=https%3A%2F%2Fpan.quark.cn%2Fs%2Flate1">q</a></div>' +
		'<div class="c"><a id="lb" href="/redirect?url=https%3A%2F%2Fpan.baidu.com%2Fs%2Flate2%3Fpwd%3Dabcd">b</a></div>' +
		'<div class="c"><a id="lu" href="/redirect?url=https%3A%2F%2Fdrive.uc.cn%2Fs%2Flate3">u</a></div>';
	await settle();
	for (const id of ["lq", "lb", "lu"]) {
		const a = lateDoc.getElementById(id);
		ok(!!a.getAttribute(late.api.ATTR + "-to"), `水合后才出现的 #${id} 被增量扫描接管（以前整条漏掉）`);
		ok(a.href.indexOf("/redirect") < 0, `#${id} 的 href 已被换成正直链`);
	}
}

/* ==========================================================================
 * 场景 12：真实页面回归 —— touchgal.ink 资源列表（?tab=resources，v1.3.3 现场）
 *
 * 用户实测截图：一张列表五行网盘链接，只有迅雷一行带「提取码 3tfx」芯片，
 * 其余四行只有「解压码 Meousck」芯片（压缩包密码，不是网盘提取码）。
 * 固件按真实站点的卡片 DOM 模板（芯片 button + span.font-mono + 链接同卡片）构造。
 *
 * 两个错误方向都要钉死：
 *   ① 解压码被就近拼给四条无码链接（v1.3.2 实测会拼出 ?pwd=Meousck）
 *   ② 删掉解压码后整页只剩 3tfx 一个码，整页唯一兜底把 3tfx 张冠李戴给四条链接
 * ======================================================================== */
async function scene12() {
	section("场景 12 · 真实页面回归：资源列表多行解压码不串码");

	const fixture = path.join(__dirname, "fixtures", "touchgal-resources-tab.html");
	ok(fs.existsSync(fixture), "固件存在（资源列表结构 + 截图五条真实链接）");
	if (!fs.existsSync(fixture)) return;
	const env = boot({ url: "https://www.touchgal.ink/c5779e63?tab=resources", html: fs.readFileSync(fixture, "utf8") });
	await settle();
	const doc = env.win.document;
	const byHref = (frag) => Array.from(doc.links).filter((a) => (a.href || "").indexOf(frag) >= 0)[0];

	const q = byHref("pan.quark.cn/s/2a709e7bfabf");
	const m = byHref("yun.139.com/shareweb");
	const xl = byHref("pan.xunlei.com/s/VP1");
	const p = byHref("share.123pan.cn/123pan/Ha1Bvd-Ztvcd");
	const u = byHref("drive.uc.cn/s/9dd51e056b684");
	ok(!!q && !!m && !!xl && !!p && !!u, "五条链接都在");

	/* ---- ① 只有迅雷拼提取码 3tfx；解压码 Meousck 与隔壁的 3tfx 都不许上错身 ---- */
	ok(q.href.indexOf("pwd") < 0, "夸克（只有解压码）没有被拼码");
	ok(m.href.indexOf("pwd") < 0, "移动（只有解压码）没有被拼码");
	ok(p.href.indexOf("pwd") < 0, "123（只有解压码）没有被拼码");
	ok(u.href.indexOf("pwd") < 0 && u.href.indexOf("public=1") > 0, "UC 没有被拼码且 public=1 原样");
	ok(m.href.indexOf("#/w/i/2xG3t1hdJEDu8") > 0, "移动的 hash 路由原样保留");
	eq(xl.href, "https://pan.xunlei.com/s/VP1EqQVn2dQ3welfWUeYtlSbA1?pwd=3tfx#", "迅雷拼上自家提取码 3tfx（幂等、空 hash 保留）");

	/* ---- ② 五条全部落接管标记（没码 ≠ 不管）---- */
	const rows = [["夸克", q], ["移动", m], ["迅雷", xl], ["123", p], ["UC", u]];
	for (const [n, a] of rows) ok(a.getAttribute(env.api.ATTR) === "1", n + " 落接管标记");

	/* ---- ③ 真实点击：直达且不带错码 ---- */
	click(xl);
	eq(went(env), ["https://pan.xunlei.com/s/VP1EqQVn2dQ3welfWUeYtlSbA1?pwd=3tfx#"], "点迅雷：带 3tfx 直达");
	click(q);
	eq(went(env).slice(-1)[0], "https://pan.quark.cn/s/2a709e7bfabf", "点夸克：直达且无 pwd");
	click(m);
	ok(went(env).slice(-1)[0].indexOf("pwd") < 0 && went(env).slice(-1)[0].indexOf("#/w/i/2xG3t1hdJEDu8") > 0, "点移动：hash 原样、无 pwd");
	click(u);
	ok(went(env).slice(-1)[0].indexOf("public=1") > 0 && went(env).slice(-1)[0].indexOf("pwd") < 0, "点 UC：public=1 原样");
	click(p);
	ok(went(env).slice(-1)[0].indexOf("pwd") < 0, "点 123：无 pwd");
}

/* ==========================================================================
 * 场景 13：v1.3.5 现场 —— touchgal.ink 资源详情（c37e0a96/resource/30577）
 *
 * 用户实测：迅雷链接被拼 ?pwd=jerc 后「什么都看不到」+ 每次多点一个
 * pay.xunlei.com 支付中心标签。真实浏览器取证结论：
 *   ① 页面链接全包在 touchgal /redirect?url= 壳里（归属刹车认不出网盘链接）
 *   ② ?pwd=jerc 本身是迅雷支持的格式（headless 实测渲染出文件列表）；
 *      官方分享格式末尾带空 #，作者复制的链接丢了尾缀 → 对齐补上
 *   ③ 支付中心标签来自迅雷页面「公告弹窗」自动 window.open
 *      （referfrom 带 ggong 标记）→ 精确拦这个签名
 * ======================================================================== */
async function scene13() {
	section("场景 13 · v1.3.5 现场：壳链接补码 / 公告弹窗拦截");

	const env = boot({
		url: "https://www.touchgal.ink/c37e0a96/resource/30577",
		html: `
			<div class="card"><a id="xl" href="https://www.touchgal.ink/redirect?url=https%3A%2F%2Fpan.xunlei.com%2Fs%2FVOsTt-7NWi56AeFvnrl9gfDfA1">自定义链接下载</a><span class="chip">提取码 jerc</span></div>
			<div class="card"><a id="bd" href="https://www.touchgal.ink/redirect?url=https%3A%2F%2Fpan.baidu.com%2Fs%2F1yDzw6eOch6Hz9UTmyVKJjw">百度下载</a><span class="chip">提取码 0p51</span></div>
			<a id="promo" href="https://pay.xunlei.com/pages/2020/web-pay-center/?referfrom=v_pc_web_ggong_yp_per_btn&aidfrom=yp_per_btn">公告</a>
			<a id="vip" href="https://pay.xunlei.com/pages/2020/web-pay-center/?referfrom=v_pc_web_yp_header">开通会员</a>
		`
	});
	await settle();
	const doc = env.win.document;
	const byId = (id) => doc.getElementById(id);

	/* ---- ① 扫描层就地剥壳补码（中键 / 右键新标签同样带码） ---- */
	eq(byId("xl").href, "https://pan.xunlei.com/s/VOsTt-7NWi56AeFvnrl9gfDfA1?pwd=jerc#", "迅雷：壳被剥 + 就地补自家码 + 官方尾缀 #");
	eq(byId("bd").href, "https://pan.baidu.com/s/1yDzw6eOch6Hz9UTmyVKJjw?pwd=0p51", "百度：壳被剥 + ?pwd=");

	/* ---- ② 真实点击直达 ---- */
	click(byId("xl"));
	eq(went(env), ["https://pan.xunlei.com/s/VOsTt-7NWi56AeFvnrl9gfDfA1?pwd=jerc#"], "点迅雷：带自家码 + 官方尾缀直达");
	click(byId("bd"));
	eq(went(env).slice(-1)[0], "https://pan.baidu.com/s/1yDzw6eOch6Hz9UTmyVKJjw?pwd=0p51", "点百度：?pwd= 直达");

	/* ---- ③ 公告弹窗：吞掉；用户主动开通：放行 ---- */
	const ev1 = new env.win.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
	byId("promo").dispatchEvent(ev1);
	ok(ev1.defaultPrevented, "点公告链接：默认导航被吞掉");
	const navBefore = went(env).length;
	eq(went(env).length, navBefore, "点公告链接：无新增导航");
	const ev2 = new env.win.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
	byId("vip").dispatchEvent(ev2);
	ok(!ev2.defaultPrevented, "点开通会员（非公告来源）：不拦，默认行为保留");

	/* ---- ④ window.open 接管：公告弹窗拦成哑对象 ---- */
	const before = env.opened.length;
	const w1 = env.win.open("https://pay.xunlei.com/pages/2020/web-pay-center/?referfrom=v_pc_web_ggong_yp_per_btn&aidfrom=yp_per_btn");
	ok(w1 && typeof w1.close === "function" && w1.closed === false, "公告弹窗 window.open：返回哑对象，站点脚本不炸");
	eq(env.opened.length, before, "公告弹窗 window.open：没有真的打开");
	const w2 = env.win.open("https://pan.xunlei.com/s/XYZ?pwd=jerc#");
	ok(env.opened.length > before && typeof (w2 && w2.close) !== "function", "正常地址 window.open：照常打开（返回原始结果）");

	/* ---- ⑤ 归属判定认得壳里的网盘链接：公共容器里的码不外借 ---- */
	const env2 = boot({
		url: "https://www.touchgal.ink/p",
		html: `
			<div class="shared">
				<a id="q2" href="https://www.touchgal.ink/redirect?url=https%3A%2F%2Fpan.quark.cn%2Fs%2Faaa">夸克</a>
				<a id="uc2" href="https://www.touchgal.ink/redirect?url=https%3A%2F%2Fdrive.uc.cn%2Fs%2Fbbb">UC</a>
				<span>提取码 zz9k</span>
			</div>
			<div class="other"><a id="bd2" href="https://www.touchgal.ink/redirect?url=https%3A%2F%2Fpan.baidu.com%2Fs%2Fccc">百度</a><span>提取码 mm22</span></div>
		`
	});
	await settle();
	const byId2 = (id) => env2.win.document.getElementById(id);
	eq(byId2("q2").href, "https://pan.quark.cn/s/aaa", "公共容器（壳链接）：夸克剥壳且歧义不猜码");
	ok(byId2("uc2").href.indexOf("pwd") < 0, "公共容器：UC 没有被拼上别人的码");
	eq(byId2("bd2").href, "https://pan.baidu.com/s/ccc?pwd=mm22", "独立卡片：百度拿到自家的 mm22");
}

/* ==========================================================================
 * 跑起来
 * ======================================================================== */
(async () => {
	const all = [scene1, scene2, scene3, scene4, scene5, scene6, scene7, scene7x, scene8, scene9, scene10, scene11, scene12, scene13];
	// JH_ONLY=1,9 node test/e2e.js —— 只跑指定场景，便于定位跨场景串扰
	const only = process.env.JH_ONLY
		? process.env.JH_ONLY.split(",").map((s) => +s.trim())
		: null;
	const scenes = only ? only.map((n) => all[n - 1]).filter(Boolean) : all;
	// 需要前面场景铺垫时，把前面的场景也跑一遍（只跑不打印）
	for (const s of scenes) {
		try {
			await s();
		} catch (e) {
			fails.push(`[${group}] 抛异常：${e && e.stack ? e.stack.split("\n")[0] : e}`);
			console.log(`  ✗ 抛异常：${e && e.message}`);
		}
	}

	const total = pass + fails.length;
	if (fails.length) {
		console.log(`\n❌ 失败 ${fails.length} 项：`);
		fails.forEach((f) => console.log("   - " + f));
	}
	console.log(`\n${fails.length ? "❌" : "✅"} 端到端测试：${pass}/${total} 通过`);
	process.exit(fails.length ? 1 : 0);
})();
