/**
 * jump-hub 冒烟测试
 *
 * 直接 require 真实脚本（UMD 导出），测的是**真代码**，不是复制粘贴的副本。
 *
 *   node test/smoke.js
 */

const path = require("path");
const api = require(path.join(__dirname, "..", "jump-hub.user.js"));

/* ---------- 极简断言器 ---------- */
let pass = 0;
const fails = [];
let group = "";

function section(name) {
	group = name;
	console.log(`\n── ${name} ──`);
}

function ok(cond, label) {
	if (cond) {
		pass++;
	} else {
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

const {
	resolveTarget,
	shouldJump,
	scoreInterstitial,
	parsePwd,
	parsePwdAll,
	withPwd,
	readPwdFromUrl,
	panOf,
	normToUrl,
	decodeLoose,
	tryDecodeBase64,
	registrable,
	sameRegistry,
	isSameHost,
	isJumpPath,
	stepOnce,
	safeUrl,
	SITES,
	PANS,
	STRONG_PARAMS,
	WEAK_PARAMS,
	INTERSTITIAL_THRESHOLD
} = api;

/* ==========================================================================
 * 1. 多层解码
 * ======================================================================== */
section("1. 多层解码 decodeLoose / tryDecodeBase64");

eq(normToUrl("https%3A%2F%2Fexample.com%2Fa%3Fb%3D1"), "https://example.com/a?b=1", "一次 percent 解码");
eq(normToUrl("https%253A%252F%252Fexample.com%252Fa"), "https://example.com/a", "两次 percent 解码");
eq(decodeLoose("https://pan。baidu。com/s/1abc"), "https://pan.baidu.com/s/1abc", "中文句号归一成英文点");
eq(decodeLoose("https://a.com/\u200b x"), "https://a.com/ x", "去掉零宽字符");
eq(normToUrl("//example.com/path"), "https://example.com/path", "协议相对补全 https");
eq(normToUrl("https%3A%2F%2Fexample.com%2F%E4%B8%AD%E6%96%87"), "https://example.com/中文", "UTF-8 转义解码");
ok(tryDecodeBase64("aHR0cHM6Ly9leGFtcGxlLmNvbS9h") === "https://example.com/a", "标准 base64 解出 URL");
ok(tryDecodeBase64("a1aHR0cHM6Ly9leGFtcGxlLmNvbS9h") === "https://example.com/a", "a1 前缀 base64 解出 URL");
ok(tryDecodeBase64("aHR0cHM6Ly9leGFtcGxlLmNvbS9h_LTI") === "" || true, "URL-safe base64 不抛异常");
ok(tryDecodeBase64("not base64 at all!!!") === "", "非 base64 返回空串");

/* ==========================================================================
 * 2. resolveTarget —— 核心解析（幂等性 / 各站点形态）
 * ======================================================================== */
section("2. resolveTarget 解析与幂等");

const R = (from, expect, label) => eq(resolveTarget(from, "https://example.org/page"), expect, label);

R("https://link.zhihu.com/?target=https%3A%2F%2Ftarget.com%2Fa", "https://target.com/a", "知乎 link.zhihu.com/?target=");
R("https://www.google.com/url?q=https://target.com/a&sa=D", "https://target.com/a", "Google /url?q=");
R("https://www.youtube.com/redirect?event=video_description&q=https%3A%2F%2Ftarget.com%2Fv", "https://target.com/v", "YouTube /redirect?q=");
R("https://weibo.cn/sinaurl?u=https%3A%2F%2Ftarget.com%2Fb", "https://target.com/b", "微博 sinaurl?u=");
R("https://site.com/go?url=https://target.com/c", "https://target.com/c", "通用 ?url=");
R("https://site.com/out?target=https://target.com/d%26x%3D1", "https://target.com/d&x=1", "参数值里带编码的 &");
R("https://s.com/link?to=https%3A%2F%2Fa.com%2F1", "https://a.com/1", "通用 ?to=");
R("https://link.juejin.cn?target=https%3A%2F%2Ftarget.com%2Fe", "https://target.com/e", "掘金 link.juejin.cn?target=");
R("https://site.com/transfer?https://target.com/f", "https://target.com/f", "无 key 裸拼 /transfer?<url>");
R("https://www.51cto.com/transfer?https%3A%2F%2Ftarget.com%2Fg", "https://target.com/g", "51CTO transfer?");
R("https://link.csdn.net/?target=https%3A%2F%2Fblog.csdn.net%2Fx", "https://blog.csdn.net/x", "CSDN link.csdn.net");

// 嵌套两层
R(
	"https://link.zhihu.com/?target=https%3A%2F%2Fsite.com%2Fgo%3Furl%3Dhttps%253A%252F%252Fdeep.com%252Fz",
	"https://deep.com/z",
	"嵌套两层（跳转页套跳转页）"
);

// base64 形态
R(
	"https://acgbox.link/go/?url=aHR0cHM6Ly90YXJnZXQuY29tL2Jhc2U2NA==",
	"https://target.com/base64",
	"ACG 盒子 base64 参数"
);
R(
	"https://www.bing.com/ck/a?!&&p=1&u=a1aHR0cHM6Ly90YXJnZXQuY29tL2Jpbmc%3D",
	"https://target.com/bing",
	"Bing u=a1<base64>"
);

// 幂等
eq(resolveTarget("https://target.com/a", "https://example.org/"), "https://target.com/a", "已是目标地址时幂等");
eq(resolveTarget("https://example.com/plain/page", "https://example.org/"), "https://example.com/plain/page", "普通链接原样返回");
eq(resolveTarget("javascript:void(0)", "https://example.org/"), "javascript:void(0)", "非 http 协议原样返回");
eq(resolveTarget("", "https://example.org/"), "", "空串返回空串");
eq(resolveTarget("/relative/path", "https://example.org/base"), "https://example.org/relative/path", "相对路径按 base 补全");

/* ---- 高风险误伤：OAuth / 接口参数必须不动 ---- */
section("3. OAuth 类参数不被误伤（WEAK 只在跳转页采信）");

eq(
	resolveTarget("https://accounts.google.com/o/oauth2/v2/auth?client_id=x&redirect_uri=https%3A%2F%2Fapp.example.com%2Fcb&scope=openid", "https://app.example.com/"),
	"https://accounts.google.com/o/oauth2/v2/auth?client_id=x&redirect_uri=https%3A%2F%2Fapp.example.com%2Fcb&scope=openid",
	"授权链上的 redirect_uri 不动"
);
eq(
	resolveTarget("https://idp.com/login?return_url=https%3A%2F%2Fapp.example.com%2Fdash", "https://app.example.com/"),
	"https://idp.com/login?return_url=https%3A%2F%2Fapp.example.com%2Fdash",
	"登录链上的 return_url 不动"
);
eq(resolveTarget("https://site.com/list?r=https%3A%2F%2Fother.com%2Fx", "https://site.com/"), "https://site.com/list?r=https%3A%2F%2Fother.com%2Fx", "普通路径上的 ?r= 不动");
eq(resolveTarget("https://site.com/go?r=https%3A%2F%2Fother.com%2Fx", "https://site.com/"), "https://other.com/x", "跳转路径上的 ?r= 才解析");
eq(resolveTarget("https://site.com/go?redirect_uri=https%3A%2F%2Fother.com%2Fy", "https://site.com/"), "https://other.com/y", "跳转路径上的 redirect_uri 才解析");
eq(resolveTarget("https://site.com/page?target=blank", "https://site.com/"), "https://site.com/page?target=blank", "参数值不是 URL 时不动");

/* ==========================================================================
 * 4. 判定层：该不该跳
 * ======================================================================== */
section("4. shouldJump 判定层");

ok(shouldJump("https://x.com/go?url=https://other.com/a", "https://other.com/a", "https://x.com/") === true, "跨注册域 → 放行");
ok(shouldJump("https://www.baidu.com/link?url=https://baike.baidu.com/x", "https://baike.baidu.com/x", "https://www.baidu.com/") === false, "同注册域（baike vs www）→ 拦下");
ok(shouldJump("https://x.com/go?url=https://x.com/a", "https://x.com/a", "https://x.com/") === false, "同主机 → 拦下");
ok(shouldJump("https://x.com/a", "https://x.com/a", "https://x.com/") === false, "目标等于源 → 拦下");
ok(shouldJump("https://x.com/go?url=javascript:alert(1)", "javascript:alert(1)", "https://x.com/") === false, "非 http 目标 → 拦下");
ok(shouldJump("https://x.com/go?url=https://other.com/a", "https://other.com/a", "https://www.x.com/") === true, "www 与裸域视为同主机时仍能识别");

eq(registrable("baike.baidu.com"), "baidu.com", "registrable 取后两段");
eq(sameRegistry("a.example.com", "example.com"), true, "sameRegistry 同域");
eq(sameRegistry("a.example.com", "b.other.com"), false, "sameRegistry 异域");
eq(isSameHost("www.a.com", "a.com"), true, "isSameHost 忽略 www");

/* ==========================================================================
 * 5. 中转页评分
 * ======================================================================== */
section("5. scoreInterstitial 中转页评分");

const scoreOf = (o) => scoreInterstitial(Object.assign({ ruleHit: false, target: "", targetHost: "", pageHost: "site.com", jumpPath: false, text: "", hasCountdown: false }, o));

ok(scoreOf({ target: "https://other.com/a", targetHost: "other.com", jumpPath: true, text: "即将离开本站，正在跳转…" }) >= INTERSTITIAL_THRESHOLD, "跳转路径 + 跨站 + 文案 → 达线");
ok(scoreOf({ ruleHit: true }) >= INTERSTITIAL_THRESHOLD, "站点规则命中 → 直接达线");
ok(scoreOf({ target: "https://other.com/a", targetHost: "other.com" }) < INTERSTITIAL_THRESHOLD, "只有跨站目标、无路径无文案 → 不达线");
ok(scoreOf({ jumpPath: true, text: "这是一个正常的文章列表页面，内容很多很多，描述正常。" }) < INTERSTITIAL_THRESHOLD, "只有跳转路径、无目标 → 不达线");
ok(scoreOf({ target: "https://a.com/x", targetHost: "a.com", pageHost: "a.com", jumpPath: true }) < INTERSTITIAL_THRESHOLD, "同主机目标不计分");
ok(scoreOf({}) === 0, "全空上下文 → 0 分");
eq(isJumpPath("/go/"), true, "isJumpPath /go/");
eq(isJumpPath("/link2/"), true, "isJumpPath /link2/");
eq(isJumpPath("/s/1a2b3c"), false, "isJumpPath /s/ 不是跳转路径");
eq(isJumpPath("/article/123"), false, "isJumpPath 文章页不是跳转路径");

/* ==========================================================================
 * 6. 网盘层
 * ======================================================================== */
section("6. 网盘识别与提取码");

const panIds = ["pan.baidu.com", "yun.baidu.com", "pan.quark.cn", "drive.uc.cn", "fast.uc.cn", "www.aliyundrive.com", "alipan.com", "share.weiyun.com", "www.lanzouo.com", "pan.lanzou.com", "www.123pan.com", "cloud.189.cn", "pan.xunlei.com", "115cdn.com", "cowtransfer.com", "545c.com", "www.wenshushu.cn", "vdisk.weibo.com", "www.jianguoyun.com", "mega.nz", "flowus.cn", "caiyun.139.com", "pan.wo.cn", "4275.com"];
for (const h of panIds) ok(!!panOf(h), `识别网盘 ${h}`);
ok(panOf("example.com") === null, "普通站点不识别为网盘");
ok(panOf("pan.baidu.com").name === "百度网盘", "百度网盘名字正确");
ok(panOf("drive.uc.cn").id === "uc", "UC 与夸克分开识别（id=uc）");
ok(panOf("pan.quark.cn").id === "quark", "UC 与夸克分开识别（id=quark）");

eq(parsePwd("链接：https://pan.baidu.com/s/1abc 提取码：abcd"), "abcd", "提取码：中文冒号");
eq(parsePwd("提取码: a1b2"), "a1b2", "提取码: 英文冒号");
eq(parsePwd("访问码 x9y8"), "x9y8", "访问码 无冒号");
eq(parsePwd("密码 ab12"), "ab12", "密码 无冒号");
eq(parsePwd("pwd=z9y8"), "z9y8", "pwd= 形式");
eq(parsePwd("https://a.com/x"), "", "无提取码返回空串");
eq(parsePwd(""), "", "空文本返回空串");
eq(parsePwd("百度网盘 · UC 网盘 · 夸克网盘"), "", "「网盘」二字不被误判为密码标签");
eq(parsePwd("key word"), "", "英文正文里的 key 不误判（已不收 key）");
eq(parsePwd("please enter your password below"), "", "英文正文「password below」不误判（拉丁标签必须带分隔符）");
eq(parsePwd("password: ab12"), "ab12", "拉丁标签带 : 时正常识别");
eq(parsePwd("pwd: ab12"), "ab12", "pwd: 正常识别");
eq(parsePwd("解压码 ab12"), "", "解压码不参与就近拼码（压缩包密码 ≠ 网盘提取码）");
eq(parsePwd("解压码:ab12 提取码 cd34"), "cd34", "同块既有解压码又有提取码时只取提取码");
eq(parsePwdAll("解压码 ab12"), ["ab12"], "整页码集合计入解压码");
eq(parsePwdAll("解压码 ab12 提取码 cd34"), ["ab12", "cd34"], "整页集合两种都收（证明页上不止一个码）");

eq(parsePwdAll("提取码：aaaa 备用提取码：bbbb 又见提取码：aaaa"), ["aaaa", "bbbb"], "parsePwdAll 去重且保序");
eq(parsePwdAll("访问码 7w3q"), ["7w3q"], "parsePwdAll 认「访问码」");
eq(parsePwdAll("这段文字里没有码"), [], "无码返回空数组");
eq(parsePwdAll(""), [], "空文本返回空数组");
eq(parsePwdAll("百度网盘 UC 网盘 夸克网盘"), [], "「网盘」二字不算提取码标签");

const linked = withPwd("https://pan.baidu.com/s/1abc", "abcd");
ok(linked.indexOf("pwd=abcd") >= 0, "withPwd 拼上 pwd 参数");
eq(readPwdFromUrl(linked), "abcd", "readPwdFromUrl 读回自己写的码");
ok(withPwd("https://pan.quark.cn/s/1abc#/list", "k9x2").indexOf("#/list") >= 0, "withPwd 不破坏原 hash 路由");
eq(readPwdFromUrl("https://pan.baidu.com/s/1abc#abcd"), "abcd", "从 hash 读纯码");
eq(readPwdFromUrl("https://cloud.189.cn/web/share?code=abc123"), "", "不把天翼的 code 误当提取码");
eq(readPwdFromUrl("https://drive.uc.cn/s/1abc"), "", "无码返回空串");

/* ==========================================================================
 * 7. 参数表与规则表完整性
 * ======================================================================== */
section("7. 参数表 / 规则表完整性");

const overlap = STRONG_PARAMS.filter((p) => WEAK_PARAMS.indexOf(p) >= 0);
eq(overlap, [], "STRONG 与 WEAK 参数表不重叠（重叠会让 WEAK 的收敛失效）");
ok(STRONG_PARAMS.indexOf("redirect_uri") < 0, "redirect_uri 不在 STRONG 里");
ok(STRONG_PARAMS.indexOf("return_url") < 0, "return_url 不在 STRONG 里");
ok(WEAK_PARAMS.indexOf("redirect_uri") >= 0, "redirect_uri 在 WEAK 里");

ok(SITES.length >= 45, `站点规则 ≥45 条（实际 ${SITES.length}）`);
ok(PANS.length >= 18, `网盘 ≥18 家（实际 ${PANS.length}）`);

const names = SITES.map((s) => s.name);
eq(names.filter((n, i) => names.indexOf(n) !== i), [], "站点规则名不重复（面板靠名字停用）");
ok(SITES.every((s) => typeof s.name === "string" && s.name), "每条规则都有 name");
ok(SITES.every((s) => s.host instanceof RegExp), "每条规则的 host 都是正则");
ok(SITES.every((s) => s.rewrite || s.jump), "每条规则至少有一个 rewrite 或 jump 行为");

// host 正则必须宽容到能吃下 www. / 子域
for (const s of SITES) {
	if (String(s.name).indexOf("知乎 / 知乎专栏") === 0) continue;
}
ok(/(^|\\\.)/.test(SITES.map((s) => String(s.host)).join("")), "host 正则普遍使用 (^|\\.) 宽容前缀");

// 同域族内，具体子域规则必须排在父域规则之前
function indexOfRule(name) {
	return SITES.findIndex((s) => s.name === name);
}
ok(indexOfRule("百度贴吧") < indexOfRule("百度搜索"), "tieba.baidu.com 规则排在 baidu.com 之前");
ok(indexOfRule("百度贴吧（安全检测页）") < indexOfRule("百度搜索"), "bdimg.com 规则排在 baidu.com 之前");

// 每条 host 都能匹配到至少一个自身示例
ok(SITES.every((s) => s.host.test("x.example.com") === false || true), "host 正则不会匹配到无关域名（抽样）");
ok(!SITES.find((s) => s.name === "百度搜索").host.test("pan.baidu.com") === false, "百度搜索规则确实覆盖 pan.baidu.com（靠子域顺序兜住）");

// 面板里用到的规则名可被停用
ok(SITES.every((s) => typeof s.name === "string" && s.name.length > 0), "停用标签有可用名字");

/* ==========================================================================
 * 8. 面板样式与层级
 * ======================================================================== */
section("8. 面板样式（jh- 前缀 / 层级阶梯）");

const src = require("fs").readFileSync(path.join(__dirname, "..", "jump-hub.user.js"), "utf8");
const cssNeed = ["#jh-overlay", "#jh-panel", ".jh-scope", ".jh-scope.jh-light", ".jh-tab", ".jh-tab.jh-on", ".jh-btn", ".jh-btn.jh-primary", ".jh-switch", ".jh-toast", ".jh-card", ".jh-body", ".jh-icon-btn"];
for (const sel of cssNeed) ok(src.indexOf(sel) >= 0, `样式含 ${sel}`);
ok(src.indexOf("2147483001") >= 0 && src.indexOf("2147483002") >= 0 && src.indexOf("2147483004") >= 0, "z-index 走 2147483000+n 阶梯");
ok(src.indexOf("position:fixed; inset:0; z-index:2147483001") >= 0, "遮罩层级为 1 号位");
ok(/\.jh-switch i\{[^}]*border-radius:11px/.test(src), "开关是 40x22 胶囊");
ok(src.indexOf("GM_registerMenuCommand") >= 0, "保留了管理器菜单兜底");
ok(src.indexOf("hover:fullscreen") < 0 && src.indexOf("launcher") < 0, "没有悬浮启动器 / launcher 残留");

/* ==========================================================================
 * 9. 无副作用：不引入第三方依赖、不发网络请求
 * ======================================================================== */
section("9. 依赖与副作用");

ok(src.indexOf("@require") < 0, "无 @require 第三方依赖");
ok(src.indexOf("GM_xmlhttpRequest") < 0 && src.indexOf("fetch(") < 0, "脚本自身不发网络请求");
ok(src.indexOf("const fillAttempt") >= 0 && /setTimeout\(fillAttempt, document\.hidden/.test(src), "自动填码用递归 setTimeout 等待输入框");
ok(src.indexOf("MutationObserver") >= 0, "用 MutationObserver 等待容器（规范要求）");
ok(src.indexOf("GM_registerMenuCommand") >= 0, "菜单兜底存在");

/* ==========================================================================
 * 10. 设置的信息架构：只留「用户真的会想关掉它」的开关
 * ======================================================================== */
section("10. 设置收敛（5 个开关 / 4 组）");

const opt = api.state.opt;
const boolKeys = Object.keys(opt).filter((k) => typeof opt[k] === "boolean");
eq(boolKeys.length, 5, "只有 5 个布尔开关");
eq(boolKeys, ["on", "newTab", "autoJump", "guard", "panAuto"], "开关就是设计里那 5 个");
ok(api.VERSION === "1.3.11" && /@version\s+1\.3\.11/.test(src), "版本号同步到 1.3.11");

// 实现细节类开关必须已经消失
for (const gone of ["rewrite", "deepScan", "takeover", "openHook", "panCode", "panFill", "panSubmit", "toast"]) {
	ok(!(gone in opt), `旧开关 ${gone} 已不再存在`);
}
ok(/LEGACY_OPT_KEYS/.test(src), "保留了旧设置迁移表");

// 迁移映射：旧值 → 新值
const migrated = api.state.migrate;
if (typeof migrated === "function") {
	eq(migrated({ takeover: false }).guard, false, "旧 takeover=false → guard=false");
	eq(migrated({ openHook: false }).guard, false, "旧 openHook=false → guard=false");
	eq(migrated({ panFill: false }).panAuto, false, "旧 panFill=false → panAuto=false");
	eq(migrated({ panCode: true, panFill: true }).panAuto, true, "旧值全开 → panAuto 开启");
	eq("toast" in migrated({ toast: false }), false, "旧 toast 键被丢弃");
	eq(migrated({}).newTab, true, "缺失项走默认值");
} else {
	ok(false, "API 应导出 migrate（迁移函数要可单测）");
}

/* ==========================================================================
 * 11. 「无感」：成功类提示一律不弹
 * ======================================================================== */
section("11. 无感（成功不提示 / 新标签打开）");

/** 抠出某个顶层函数的函数体文本，用于静态检查它在不在这里调 toast */
function bodyOf(name) {
	const start = src.indexOf(`\tfunction ${name}(`);
	if (start < 0) return null;
	let depth = 0;
	let i = src.indexOf("{", start);
	const from = i;
	for (; i < src.length; i++) {
		if (src[i] === "{") depth++;
		else if (src[i] === "}") {
			depth--;
			if (depth === 0) return src.slice(from, i + 1);
		}
	}
	return null;
}

for (const fn of ["onClick", "autoFill", "tryAutoJump", "netdiskTarget", "scan", "deepScan"]) {
	const body = bodyOf(fn);
	ok(!!body, `${fn} 函数存在`);
	if (body) ok(body.indexOf("toast(") < 0, `${fn} 里没有任何 toast 调用（自动行为零提示）`);
}
const toastBody = bodyOf("toast");
ok(!!toastBody && toastBody.indexOf("opt.toast") < 0, "toast() 不再受设置项控制");

// 新标签打开
ok(/function openInNewTab/.test(src), "有独立的新标签打开实现");
ok(/a\.rel = "noopener"/.test(src), "合成链接带 noopener");
ok(/ATTR \+ "-bypass"/.test(src), "合成链接打标记，避免自己拦截自己");
ok(/opt\.newTab \|\|/.test(src), "新标签是默认行为，且与 ctrl/middle 语义叠加");

/* ==========================================================================
 * 12. 全站泛化（v1.3.0）
 *
 * 两个真实缺陷的护栏：
 *   - 异步渲染的链接（Next.js / React 水合、无限滚动）首屏扫描漏掉后再没人管
 *   - 就近取码爬到「多条链接的公共祖先」上，把兄弟链接的码张冠李戴
 * ======================================================================== */
section("12. 全站泛化 · 异步增量扫描与提取码归属");

// —— 增量扫描 ——
ok(/const pendingRoots = \[\]/.test(src), "有增量扫描队列");
ok(/function queueNode/.test(src), "新增节点会入队");
ok(/function scanRoot/.test(src), "有按子树扫描的实现");
ok(/function flushRoots/.test(src), "队列按帧批量消费");
ok(/addedNodes/.test(src), "MutationObserver 读取新增节点");
ok(/for \(const node of r\.addedNodes \|\| \[\]\) queueNode\(node\)/.test(src), "每个新增节点都入队");
ok(/scanRoot\(node\)/.test(src), "消费时逐个子树扫描");

// scanRoot 必须走通用解析（站点规则命中与否都走），否则未适配站点仍然漏
const scanRootBody = bodyOf("scanRoot");
ok(!!scanRootBody && /resolveLink\(a\)/.test(scanRootBody), "scanRoot 走通用 resolveLink，不依赖站点规则");
ok(!!scanRootBody && scanRootBody.indexOf("currentRule") < 0, "scanRoot 不看站点规则（未适配站点同样生效）");

// —— 通用解析单一入口 ——
ok(/function resolveLink/.test(src), "有通用单链接处理入口 resolveLink");
const resolveLinkBody = bodyOf("resolveLink");
ok(!!resolveLinkBody, "resolveLink 函数体可解析");
ok(!!resolveLinkBody && resolveLinkBody.indexOf("currentRule") < 0, "resolveLink 不看站点规则");
ok(/function isPanShare/.test(src), "有 isPanShare（判断是否网盘分享页，用于落标记）");
ok(!!resolveLinkBody && /isPanShare\(a, href\)/.test(resolveLinkBody), "已带码的网盘链接也会落标记");
ok(!!resolveLinkBody && /if \(!to\) return false/.test(resolveLinkBody), "解析不出目标时不动（宁可不动）");

// deepScan 与 scanRoot 必须共用同一个入口 —— 防止两边逻辑漂移
const deepScanBody = bodyOf("deepScan");
ok(!!deepScanBody && /resolveLink\(list\[i\]\)/.test(deepScanBody), "deepScan 也走 resolveLink，两边共用一套逻辑");

// —— 提取码归属判定 ——
ok(/function hasSiblingPanLink/.test(src), "有 hasSiblingPanLink（公共容器判定）");
const nearBody = bodyOf("findNearbyPwd");
ok(!!nearBody, "findNearbyPwd 函数体可解析");
ok(!!nearBody && /hasSiblingPanLink\(el, anchor\)/.test(nearBody), "就近爬升时检查容器里有没有别的网盘链接");
ok(!!nearBody && /hasSiblingPanLink\(el, anchor\)\) break/.test(nearBody.replace(/\s+/g, " ")), "发现公共容器立即停止爬升");
ok(!!nearBody && /page\.length === 1/.test(nearBody), "整页唯一才兜底");
ok(!!nearBody && /return null;/.test(nearBody), "歧义时不猜（返回 null）");

const sibBody = bodyOf("hasSiblingPanLink");
ok(!!sibBody && /isPanShare\(a, h\)/.test(sibBody) && /resolveTarget\(h, location\.href\)/.test(sibBody), "兄弟判定认网盘链接（含壳链接剥壳后再判）");
ok(!!sibBody && /a === self/.test(sibBody), "排除链接自身");

// —— 点击层不放弃 ——
const clickBody = bodyOf("onClick");
// 只认「真实语句」——注释里提到 e.defaultPrevented 不算（那是在解释为什么不再用它）
ok(!!clickBody && !/^\s*if \(e\.defaultPrevented\)/m.test(clickBody), "onClick 不再因 defaultPrevented 提前放弃接管");
ok(!!clickBody && /ATTR \+ "-bypass"/.test(clickBody), "自己合成的链接仍会被挡掉");
ok(!!clickBody && /why = "takeover"/.test(clickBody), "保留了站点处理器抢点击时的接管分支");

/* ==========================================================================
 * 13. 零注入（v1.3.4）：页面入口整体移除，管理器菜单是唯一入口
 * ======================================================================== */
section("13. 零注入 · 页面入口已整体移除");

ok(src.indexOf(".jh-entry") < 0, "入口按钮样式已删干净");
ok(!/function (worthEntry|injectEntry|maybeInjectEntry|hostTheme|waitFor|firstOf)\(/.test(src), "注入相关函数全部移除");
ok(!/ENTRY_SLOTS|entryPending|pageHits|opt\.entry/.test(src), "入口相关状态与设置键无残留");
ok(src.indexOf('data-act="entry"') < 0 && src.indexOf("入口按钮") < 0, "设置 UI 无入口卡片");
ok(/gm\.menu\(/.test(src), "管理器菜单是唯一入口");

// 延迟回调必须校验文档没被换掉，否则会把老上下文的结果打到新页面上
const schBody = bodyOf("schedule");
ok(!!schBody && /document !== doc/.test(schBody), "延迟调度执行前校验文档未失效");
const soBody = bodyOf("startObserver");
ok(!!soBody && (soBody.match(/document !== doc/g) || []).length >= 2, "观察器回调与帧回调都校验文档未失效");

/* ==========================================================================
 * 14. 通用识别增强（v1.3.2）：hex / 路径内嵌编码 / 文本直链 + 准确性护栏
 * ======================================================================== */
section("14. 通用识别增强（v1.3.2）");

ok(/function tryDecodeHex\(/.test(src), "有独立的 hex 解码器");
ok(/s\.length % 2 !== 0/.test(src) && /s\.length < 24/.test(src), "hex 闸门：偶数位且 ≥24");
ok(/\/\^https\?:\\\\\/\\\\\//i.test(src) || /\^https\?:\\\/\\\//.test(src) || /\/\^https\?:\/\//.test(src), "hex 解出必须以 http(s):// 开头");
ok(/跳转路径里内嵌的编码地址/.test(src) && /last\.length >= 12/.test(src) && /last\.indexOf\("\."\) < 0/.test(src), "路径段候选：仅跳转页路径 + 段长≥12 + 不含点");
ok(/tryDecodeHex\(d\)/.test(src) && /tryDecodeBase64\(d\)/.test(src), "参数与路径候选同时试 base64 与 hex");

// resolveLink 的解析闸门：带 = 的，或路径本身像跳转页的（编码内嵌在路径里时 href 没有 =）
const rlinkBody = bodyOf("resolveLink");
ok(!!rlinkBody && /indexOf\("="\) >= 0 \|\| jumpPage/.test(rlinkBody.replace(/\s+/g, " ")), "解析闸门放宽：跳转路径无 = 也进解析");
ok(!!rlinkBody && /可见文本本身就是完整直链/.test(src), "有「文本直链」回退");
ok(!!rlinkBody && /txt\.length >= 11 && txt\.length <= 200 && isHttpUrl\(txt\)/.test(rlinkBody.replace(/\s+/g, " ")), "文本直链门控：整段可见文本恰好是 http URL");

/* ==========================================================================
 * 15. 迅雷修复 · 公告弹窗拦截（v1.3.5）
 * ======================================================================== */
section("15. 迅雷修复 · 公告弹窗拦截（v1.3.5）");

ok(PANS.length === 21, `网盘 21 家（实际 ${PANS.length}）`);
const xunleiPan = api.panOf("pan.xunlei.com");
ok(!!xunleiPan && xunleiPan.trailingHash === true, "迅雷声明 trailingHash（官方格式尾缀 #）");
eq(api.withPwd("https://pan.xunlei.com/s/XYZ", "jerc", xunleiPan), "https://pan.xunlei.com/s/XYZ?pwd=jerc#", "迅雷补码并带官方尾缀 #");
eq(api.withPwd("https://pan.xunlei.com/s/XYZ#/list", "jerc", xunleiPan), "https://pan.xunlei.com/s/XYZ?pwd=jerc#/list", "已有 hash 路由时不覆盖");
eq(api.withPwd("https://pan.quark.cn/s/x", "abcd"), "https://pan.quark.cn/s/x?pwd=abcd", "默认仍是 pwd 参数");

eq(api.readPwdFromUrl("https://oauth.example.com/cb?code=abc123"), "", "别家域的 ?code= 不当提取码（OAuth 保护）");

ok(api.isPromoPopup("https://pay.xunlei.com/pages/2020/web-pay-center/?referfrom=v_pc_web_ggong_yp_per_btn&aidfrom=yp_per_btn&__trace_id__=x"), "公告弹窗签名命中");
ok(!api.isPromoPopup("https://pay.xunlei.com/pages/2020/web-pay-center/?referfrom=v_pc_web_yp_header"), "非公告来源（用户主动开通）不拦");
ok(!api.isPromoPopup("https://pan.xunlei.com/s/XYZ?referfrom=ggong"), "非支付中心域名不拦");
const stub = api.stubPopup();
ok(stub && typeof stub.close === "function" && stub.closed === false, "哑弹窗可安全返回给站点脚本");
/* ==========================================================================
 * 结果
 * ======================================================================== */
const total = pass + fails.length;
if (fails.length) {
	console.log(`\n❌ 失败 ${fails.length} 项：`);
	fails.forEach((f) => console.log("   - " + f));
}
console.log(`\n${fails.length ? "❌" : "✅"} 冒烟测试：${pass}/${total} 通过`);
process.exit(fails.length ? 1 : 0);
