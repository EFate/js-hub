/**
 * 端到端验收：用 jsdom 加载真实脚本，跑通「页面注入 -> 文件扫描 -> 推送 Aria2 -> 连通测试」全链路。
 * 依赖：先在 .tmp 目录执行 npm i jsdom
 * 运行：node test/e2e.js
 */
const path = require("path");
const assert = require("assert");

const JSDOM_PATH = path.resolve(__dirname, "../../.tmp/node_modules/jsdom");
let JSDOM;
try {
	JSDOM = require(JSDOM_PATH).JSDOM;
} catch (e) {
	console.error("未找到 jsdom，请先在 .tmp 目录安装：npm i jsdom");
	process.exit(2);
}

const SCRIPT = path.resolve(__dirname, "../netdisk-hub.user.js");

// 模拟夸克网盘分享页：宿主工具栏容器（内含一个原生按钮）+ 文件列表容器
const PAGE = `<!DOCTYPE html><html><body>
<div class="share-btns" id="hostBar"><button id="nativeBtn">保存到网盘</button></div>
<div class="frame-main"><div class="file-list" id="fileList"></div></div>
</body></html>`;

let pass = 0;
let fail = 0;
const pending = [];
/**
 * 登记一条断言。同步断言当场出结果（保持输出与场景顺序一致）；
 * 异步断言收进 pending，末尾统一等齐 —— 否则失败会被吞掉、出现假绿。
 */
const t = (name, fn) => {
	pending.push((async () => {
		try {
			const r = fn();
			if (r && typeof r.then === "function") await r;
			pass++;
			console.log("  ok   " + name);
		} catch (e) {
			fail++;
			console.log("  FAIL " + name + "  ->  " + e.message);
		}
	})());
};
const tick = (ms) => new Promise((r) => setTimeout(r, ms || 30));

async function main() {
	/* ==================== 场景一：夸克网盘（识别 → 换链 → 推送全链路） ==================== */
	const dom = new JSDOM(PAGE, {
		url: "https://pan.quark.cn/s/abc123def",
		runScripts: "outside-only",
		pretendToBeVisual: true
	});
	const { window } = dom;
	const g = global;

	// ---- 挂载浏览器全局 ----
	g.window = window;
	g.document = window.document;
	g.location = window.location;
	g.Blob = window.Blob;
	g.URL = window.URL;
	g.requestAnimationFrame = window.requestAnimationFrame.bind(window);
	try { g.navigator = window.navigator; } catch (e) { /* 保留宿主 navigator */ }

	// ---- 桩：油猴 API ----
	const storeMap = new Map();
	const menus = [];
	const requests = [];
	const opened = [];
	storeMap.set("nd.opt", { showIdm: true, firstTip: false });

	g.GM_getValue = (k, d) => (storeMap.has(k) ? storeMap.get(k) : d);
	g.GM_setValue = (k, v) => { storeMap.set(k, v); };
	g.GM_deleteValue = (k) => { storeMap.delete(k); };
	g.GM_setClipboard = (text) => { g.__clip = text; };
	g.GM_registerMenuCommand = (label, fn) => { menus.push({ label, fn }); };
	let signSeq = 0;   // 换链签名序号，模拟「每次直链都不同」
	g.GM_xmlhttpRequest = (opt) => {
		requests.push(opt);
		setTimeout(() => {
			const url = String(opt.url || "");
			let body;
			if (/clouddrive\/file\/download/.test(url)) {
				// 刻意让签名每次都变 —— 网盘直链就是这种行为，这是重复条目的来源
				signSeq += 1;
				body = { code: 0, data: [{ file_name: "影片A.mp4", size: 2048, download_url: "https://cdn.quark.cn/dl/abc?sign=s" + signSeq }] };
			} else if (/getVersion/.test(opt.data || "")) {
				body = { id: 1, jsonrpc: "2.0", result: { version: "1.36.0", enabledFeatures: ["Async DNS"] } };
			} else {
				body = { id: 1, jsonrpc: "2.0", result: "2089b05ecca3d829" };
			}
			if (opt.onload) opt.onload({ status: 200, responseText: JSON.stringify(body), response: body, responseHeaders: "" });
		}, 0);
		return { abort() { /* noop */ } };
	};

	// 模拟页面框架（React）内部状态：文件列表组件挂在 .file-list 上，
	// 勾选态存在 props.selectedRowKeys 里 —— 这正是「扫 DOM 扫不到」的原因。
	// 字段刻意用真实夸克的 `file`（false 表示文件夹），而非 `dir`：
	// 早先版本只判 dir，于是文件夹被当成文件送进换链接口，什么也取不回来。
	const compProps = {
		stoken: "st-1",
		list: [
			{ fid: "f1", file_name: "影片A.mp4", size: 2048, file: true, share_fid_token: "tk1" },
			{ fid: "f2", file_name: "未勾选.txt", size: 10, file: true, share_fid_token: "tk2" },
			{ fid: "d1", file_name: "某个文件夹", size: 0, file: false, share_fid_token: "tk3" }
		],
		selectedRowKeys: ["f1", "d1"]
	};
	window.document.getElementById("fileList")["__reactFiber$nd"] = {
		type: "div",
		return: { type: function FileList() {}, stateNode: { props: compProps } }
	};
	// 换链后取回的直链需要带上页面 Cookie，这里造一个非空值以便断言
	window.document.cookie = "nd_test=1";
	window.open = (url) => { opened.push(url); return null; };
	// 脚本不接触 fetch / XMLHttpRequest，无需补桩

	// ---- 加载真实脚本 ----
	delete require.cache[require.resolve(SCRIPT)];
	const mod = require(SCRIPT);

	console.log("\n[加载期]");
	await tick(60);   // 等注入观察器跑完
	t("注册了油猴菜单命令（兜底入口）", () => {
		assert.ok(menus.some((m) => m.label === "打开下载助手"), "应注册「打开下载助手」");
		assert.ok(menus.some((m) => m.label === "Aria2 设置"), "应注册「Aria2 设置」");
	});
	t("懒挂载：未打开面板时不挂载面板容器", () => {
		assert.strictEqual(document.getElementById("nd-scope"), null, "未打开面板时不应挂载容器");
	});
	t("不注入任何悬浮器件", () => {
		assert.strictEqual(document.querySelectorAll('[class*="launcher"]').length, 0, "不应存在启动器");
	});

	console.log("\n[页面注入层]");
	t("入口被注入到宿主工具栏容器内", () => {
		const bar = document.getElementById("hostBar");
		const entry = bar.querySelector(".nd-entry");
		assert.ok(entry, "宿主工具栏内应出现「下载助手」入口");
		assert.strictEqual(entry.closest("#hostBar"), bar, "入口必须嵌在宿主容器内");
	});
	t("入口注入到工具栏最右侧（原生按钮之后）", () => {
		const bar = document.getElementById("hostBar");
		const kids = Array.prototype.filter.call(bar.children, (el) => el.nodeType === 1);
		assert.strictEqual(kids[kids.length - 1].classList.contains("nd-entry"), true,
			"入口应是容器最后一个元素：" + kids.map((k) => k.id || k.className).join(","));
	});
	t("入口未脱离文档流（不是悬浮器件）", () => {
		const entry = document.querySelector(".nd-entry");
		const directChild = Array.prototype.indexOf.call(document.body.children, entry) >= 0;
		assert.ok(!directChild, "入口不应直挂 body");
		assert.ok(!entry.hasAttribute("style"), "入口不应带内联定位样式");
	});
	t("入口样式在注入时即已就位（不依赖面板懒挂载）", () => {
		assert.ok(document.getElementById("nd-entry-style"), "应存在独立的入口样式表");
		assert.strictEqual(document.getElementById("nd-scope"), null, "此时面板仍不应挂载");
	});
	t("入口图标自带内联表现属性（样式缺失也≠实心色块）", () => {
		const svg = document.querySelector(".nd-entry svg");
		assert.ok(svg, "入口应有图标");
		assert.strictEqual(svg.getAttribute("fill"), "none");
		assert.strictEqual(svg.getAttribute("stroke"), "currentColor");
		assert.strictEqual(svg.getAttribute("width"), "14");
	});
	t("按 pathname 识别出当前为分享页（share）", () => {
		assert.strictEqual(mod.providerApi.pageType(mod.providers[2]), "share");
	});
	t("重复注入不会产生第二个入口", () => {
		const bar = document.getElementById("hostBar");
		const before = bar.querySelectorAll(".nd-entry").length;
		mod.inject.mount(mod.providers[0]);
		mod.inject.mount(mod.providers[0]);
		assert.strictEqual(bar.querySelectorAll(".nd-entry").length, before, "不应重复注入");
	});

	// waitFor 的异步行为单独验证（t() 为同步断言）
	const lateHost = document.createElement("div");
	lateHost.className = "late-host";
	let lateHit = null;
	mod.inject.waitFor(".late-host", (el) => { lateHit = el; });
	const notFiredYet = lateHit === null;
	document.body.appendChild(lateHost);
	await tick(60);
	t("容器尚不存在时 waitFor 不触发", () => assert.ok(notFiredYet, "不应提前触发"));
	t("异步渲染出的容器出现后触发注入", () => assert.strictEqual(lateHit, lateHost, "应在容器出现后触发"));
	t("点击注入的入口可打开面板", () => {
		document.querySelector(".nd-entry").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
		const panel = document.getElementById("nd-panel");
		assert.ok(panel && panel.classList.contains("nd-open"), "点击入口后面板应打开");
		assert.strictEqual(panel.getAttribute("aria-hidden"), "false", "打开后应进入可访问树");
	});

	console.log("\n[面板与扫描]");
	mod.ui.open();
	const scope = document.getElementById("nd-scope");
	const panel = document.getElementById("nd-panel");
	// 打开面板就应自动换链，用户不必再点一次按钮
	const autoResolveReq = requests.filter((r) => /clouddrive\/file\/download/.test(String(r.url))).length;

	t("打开面板即自动换取直链（无需手动点按钮）", () => {
		assert.ok(autoResolveReq >= 1, "打开面板时应已发出换链请求，实际 " + autoResolveReq);
	});
	t("换链结果直接呈现在「可用直链」卡内", () => {
		assert.ok(scope.querySelector('[data-el="caught-count"]'), "应有可用直链计数");
		assert.ok(/可用直链/.test(scope.textContent), "卡片标题应为「可用直链」");
	});
	t("菜单唤出后注入面板容器", () => {
		assert.ok(scope, "#nd-scope 应存在");
		assert.ok(panel, "#nd-panel 应存在");
		assert.ok(panel.classList.contains("nd-open"), "面板应处于打开态");
	});
	t("页面中确实没有启动器元素", () => {
		assert.strictEqual(document.querySelectorAll('[class*="launcher"]').length, 0);
		assert.strictEqual(document.getElementById("nd-launcher"), null);
	});
	t("识别到夸克网盘并判定为分享页", () => {
		assert.strictEqual(mod.ui.state.provider.id, "quark", "应识别为夸克网盘");
		assert.strictEqual(mod.providerApi.pageType(mod.providers[2]), "share", "应判定为分享页");
	});
	t("从页面框架状态里读出勾选的文件（而非扫 DOM）", () => {
		const files = mod.ui.state.files;
		assert.strictEqual(files.length, 2, "应读出 2 个勾选项（f1 与 d1）");
		assert.strictEqual(files[0].fid, "f1");
		assert.strictEqual(files[0].name, "影片A.mp4");
		assert.strictEqual(files[1].dir, true, "文件夹应被标记出来");
	});
	t("面板只呈现「可用直链」一张主卡", () => {
		assert.ok(scope.querySelector('[data-el="caught-count"]'), "应有可用直链计数");
		assert.strictEqual(scope.querySelector('[data-el="scan-tip"]'), null, "不应再有统计/说明行");
		assert.strictEqual(scope.querySelector('[data-el="file-list"]'), null, "不应再有勾选文件列表");
		assert.ok(/可用直链/.test(scope.textContent), "主卡标题应为「可用直链」");
	});
	t("没有直链时只给一句可操作的提示，且不做任何统计", () => {
		mod.links.clear();
		mod.ui.renderCaught();
		const empty = scope.querySelector('[data-el="caught-list"] .nd-empty');
		assert.ok(empty, "应有空态提示");
		assert.ok(empty.textContent.trim().length > 8, "提示不应为空：" + empty.textContent);
		assert.ok(!/\d+\s*个文件/.test(empty.textContent), "提示里不应出现统计：" + empty.textContent);
	});
	t("没有条目时不显示批量按钮", () => {
		assert.strictEqual(scope.querySelector('[data-el="batch-bar"]').hidden, true, "空列表应隐藏批量按钮");
	});

	console.log("\n[换直链链路：读勾选 → 调接口 → 入库]");
	requests.length = 0;
	scope.querySelector('[data-act="resolve"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
	await tick(150);
	t("换链接口只收到文件，文件夹被剔除", () => {
		const req = requests.find((r) => /clouddrive\/file\/download/.test(String(r.url)));
		assert.ok(req, "应请求换链接口");
		const body = JSON.parse(req.data);
		assert.deepStrictEqual(body.fids, ["f1"], "文件夹 d1 不应被送进换链接口");
		assert.strictEqual(body.pwd_id, "abc123def", "分享页应带上 pwd_id");
	});
	t("请求头携带了网盘要求的客户端 UA", () => {
		const req = requests.find((r) => /clouddrive\/file\/download/.test(String(r.url)));
		assert.ok(/quark-cloud-drive/.test(JSON.stringify(req.headers || {})), "应带夸克客户端 UA");
	});
	t("返回的直链被写入候选池", () => {
		const hit = mod.links.pool.find((f) => f.url.indexOf("cdn.quark.cn") >= 0);
		assert.ok(hit, "直链应入库：" + JSON.stringify(mod.links.pool.map((x) => x.url)));
		assert.strictEqual(hit.name, "影片A.mp4");
	});
	t("直链随行带上 Referer 与 Cookie（否则推送后 403）", () => {
		const hit = mod.links.pool.find((f) => f.url.indexOf("cdn.quark.cn") >= 0);
		assert.ok(hit.headers, "直链应携带请求头");
		assert.strictEqual(hit.headers.Referer, "https://pan.quark.cn/");
		assert.strictEqual(hit.headers.Cookie, "nd_test=1");
	});

	console.log("\n[重复防护：重新获取不堆叠]");
	{
		const before = mod.links.pool.length;
		scope.querySelector('[data-act="resolve"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
		await tick(150);
		t("重新获取直链不会产生重复（同名覆盖为最新）", () => {
			assert.ok(mod.links.pool.length === before, `条数应不变（${before} → ${mod.links.pool.length}）`);
			const hit = mod.links.pool.find((f) => f.name === "影片A.mp4");
			assert.ok(hit, "同名条目应仍在");
			assert.ok(/sign=s\d+$/.test(hit.url), "签名应已更新为最新：" + hit.url);
		});
	}
	// 全部为文件夹的场景：应被拒绝，且原因指向文件夹（而非发一次注定无结果的请求）
	compProps.selectedRowKeys = ["d1"];
	mod.ui.scan();
	let folderErr = "";
	try { await mod.engine.resolveSelected(mod.providers[2]); }
	catch (e) { folderErr = e.message; }

	t("勾选里只有文件夹时，提示直接告诉用户该做什么", () => {
		mod.links.clear();
		mod.ui.renderCaught();
		const empty = scope.querySelector('[data-el="caught-list"] .nd-empty');
		assert.ok(empty, "无直链时应有提示");
		assert.ok(/文件夹/.test(empty.textContent), "提示应指明文件夹：" + empty.textContent);
	});
	t("没有可换链的文件时不显示「重新获取直链」", () => {
		assert.strictEqual(scope.querySelector('[data-el="resolve-btn"]').hidden, true, "应隐藏");
	});
	t("全部是文件夹时给出可操作的提示，而不是发无意义的请求", () => {
		assert.ok(/文件夹/.test(folderErr), "拒绝原因应指明文件夹：" + folderErr);
	});

	compProps.selectedRowKeys = ["f1", "d1"];
	mod.ui.scan();

	t("有可换链的文件时「重新获取直链」才出现", () => {
		assert.strictEqual(scope.querySelector('[data-el="resolve-btn"]').hidden, false, "应显示");
	});

	console.log("\n[Aria2 通道：真实点击链路]");
	// 前面清理过候选池，这里重新换一次链，确保有可点的条目
	scope.querySelector('[data-act="resolve"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
	await tick(150);
	assert.ok(mod.links.pool.length > 0, "换链后应有候选");
	requests.length = 0;
	scope.querySelector('[data-act="caught-aria"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
	await tick(60);

	t("点击捕获项的 Aria2 按钮发出 POST 到默认 RPC 地址", () => {
		const req = requests.find((r) => r.method === "POST");
		assert.ok(req, "应有 POST 请求");
		assert.strictEqual(req.url, "http://localhost:6800/jsonrpc");
	});
	t("请求体是合法的 aria2.addUri JSON-RPC", () => {
		const req = requests.find((r) => r.method === "POST");
		const body = JSON.parse(req.data);
		assert.strictEqual(body.jsonrpc, "2.0");
		assert.strictEqual(body.method, "aria2.addUri");
		assert.ok(body.params[0][0].includes("cdn.quark.cn"), "params 首个 uris 应是捕获到的直链");
		assert.strictEqual(body.params[1].out, "影片A.mp4");
		assert.ok(Array.isArray(body.params[1].header), "应携带 header 数组");
	});
	console.log("\n[设置页：连通性测试]");
	requests.length = 0;
	const testBtn = scope.querySelector('[data-act="test-aria"]');
	testBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
	await tick(80);

	t("测试连接发出 aria2.getVersion", () => {
		const req = requests.find((r) => r.method === "POST");
		assert.ok(req, "应有 POST 请求");
		const body = JSON.parse(req.data);
		assert.strictEqual(body.method, "aria2.getVersion");
	});
	t("成功后将版本号回显到界面", () => {
		const status = scope.querySelector('[data-el="aria-status"]').textContent;
		assert.ok(status.includes("1.36.0"), "状态应显示版本：" + status);
	});
	t("地址与端口合并为一行，保存时正确拆回 domain + port", () => {
		const addr = scope.querySelector('[data-cfg="address"]');
		assert.ok(addr, "应有「服务器地址」输入框");
		assert.strictEqual(addr.value, "http://localhost:6800", "应显示合并后的地址");
		addr.value = "http://localhost:16800";
		scope.querySelector('[data-act="save-aria"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
		assert.strictEqual(storeMap.get("nd.aria").port, "16800", "端口应被拆出");
		assert.strictEqual(storeMap.get("nd.aria").domain, "http://localhost", "主机应被拆出");
	});
	t("地址未写协议时自动补 http://", () => {
		const addr = scope.querySelector('[data-cfg="address"]');
		addr.value = "127.0.0.1:7000";
		scope.querySelector('[data-act="save-aria"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
		assert.strictEqual(storeMap.get("nd.aria").domain, "http://127.0.0.1");
		assert.strictEqual(storeMap.get("nd.aria").port, "7000");
		addr.value = "http://localhost:16800";
		scope.querySelector('[data-act="save-aria"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
	});

	console.log("\n[复制命令行出口]");
	g.__clip = null;
	scope.querySelector('[data-act="copy-all-cmds"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
	await tick(30);
	t("复制出的命令行可直接使用", () => {
		assert.ok(g.__clip, "剪贴板应有内容");
		assert.ok(g.__clip.includes("aria2c"), "应含 aria2c：" + g.__clip);
		assert.ok(g.__clip.includes('--out "影片A.mp4"'), "应含文件名");
		assert.ok(g.__clip.includes("--continue=true"), "应支持断点续传");
	});

	console.log("\n[批量出口与任务管理页]");
	// 再补一条候选，用于验证批量复制
	mod.links.put("https://cdn.quark.cn/dl/def?sign=2", "影片B.mp4", 4096, "接口", true);
	mod.ui.renderCaught();

	g.__clip = null;
	scope.querySelector('[data-act="copy-caught"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
	await tick(30);
	t("复制全部直链：按 CRLF 拼接当前候选", () => {
		assert.ok(g.__clip, "剪贴板应有内容");
		const lines = String(g.__clip).split("\r\n");
		assert.strictEqual(lines.length, mod.links.pool.length, "行数应等于候选数");
		assert.ok(lines[0].indexOf("cdn.quark.cn") >= 0, g.__clip);
	});
	t("复制全部命令行：每行一条 aria2c", () => {
		g.__clip = null;
		scope.querySelector('[data-act="copy-all-cmds"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
		const lines = String(g.__clip || "").split("\r\n");
		assert.strictEqual(lines.length, mod.links.pool.length);
		assert.ok(lines.every((l) => l.startsWith("aria2c ")), g.__clip);
	});
	t("已移除任务管理页：设置与下载页都不应再有该入口", () => {
		assert.strictEqual(scope.querySelector('[data-cfg="taskUrl"]'), null, "设置里不应有任务管理页");
		assert.strictEqual(scope.querySelector('[data-act="open-task"]'), null, "下载页不应有任务管理页入口");
		assert.strictEqual(scope.textContent.indexOf("任务管理页"), -1, "界面上不应出现该字样");
	});

	console.log("\n[标签页切换与关闭]");
	t("三个标签页可切换", () => {
		const cfgTab = scope.querySelector('[data-tab="cfg"]');
		cfgTab.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
		assert.ok(scope.querySelector('[data-page="cfg"]').classList.contains("nd-on"), "设置页应激活");
		assert.ok(!scope.querySelector('[data-page="dl"]').classList.contains("nd-on"), "下载页应隐藏");
	});
	t("关闭按钮收起面板但保留容器", () => {
		scope.querySelector('[data-act="close"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
		assert.ok(!panel.classList.contains("nd-open"), "面板应关闭");
		assert.strictEqual(panel.getAttribute("aria-hidden"), "true", "关闭后应移出可访问树");
		assert.ok(document.getElementById("nd-scope"), "容器保留以便复开");
	});

	/* ==================== 场景二：百度分享页 ==================== */

	console.log("\n[百度分享页]");
	const BD_PAGE = `<!DOCTYPE html><html><body>
<div class="module-share-top-bar"><div class="x-button-box" id="bdBar"></div></div>
<div class="file-list" id="bdList"></div>
</body></html>`;
	const dom2 = new JSDOM(BD_PAGE, {
		url: "https://pan.baidu.com/s/1okG6FZw28O8rpasBv-Yl8w?pwd=2twm",
		runScripts: "outside-only",
		pretendToBeVisual: true
	});
	const w2 = dom2.window;
	g.window = w2;
	g.document = w2.document;
	g.location = w2.location;
	g.Blob = w2.Blob;
	g.URL = w2.URL;
	g.requestAnimationFrame = w2.requestAnimationFrame.bind(w2);

	const storeMap2 = new Map();
	const requests2 = [];
	storeMap2.set("nd.opt", { showIdm: false, firstTip: false });
	g.GM_getValue = (k, d) => (storeMap2.has(k) ? storeMap2.get(k) : d);
	g.GM_setValue = (k, v) => { storeMap2.set(k, v); };
	g.GM_deleteValue = (k) => { storeMap2.delete(k); };
	g.GM_setClipboard = (text) => { g.__clip = text; };
	g.GM_registerMenuCommand = () => { /* 本场景不关注菜单 */ };
	g.GM_xmlhttpRequest = (opt) => {
		requests2.push(opt);
		setTimeout(() => {
			const url = String(opt.url || "");
			let body;
			if (/share\/tplconfig/.test(url)) {
				body = { errno: 0, data: { sign: "SGN123", timestamp: "1700000000" } };
			} else if (/oauth\/2\.0\/authorize/.test(url)) {
				// 分享页同样需要 access_token（下载鉴权走开放平台口径），
				// 授权请求会跟完重定向链后带出令牌
				if (opt.onload) {
					opt.onload({ status: 200, finalUrl: "https://openapi.baidu.com/oauth/2.0/login_success#access_token=SHARETOK1a", responseText: "", responseHeaders: "" });
				}
				return;
			} else if (/api\/sharedownload/.test(url)) {
				body = { errno: 0, list: [{ dlink: "https://d.pcs.baidu.com/file/xyz?fid=111&dst=1", server_filename: "视频.mkv", size: 1623456789 }] };
			} else if (/getVersion/.test(opt.data || "")) {
				body = { id: 1, jsonrpc: "2.0", result: { version: "1.36.0" } };
			} else {
				body = { id: 1, jsonrpc: "2.0", result: "task-ok" };
			}
			if (opt.onload) opt.onload({ status: 200, responseText: JSON.stringify(body), response: body, responseHeaders: "" });
		}, 0);
		return { abort() { /* noop */ } };
	};

	// 模拟百度分享页运行时状态：locals.dump / jsToken / sekey / BAIDUID
	w2.document.cookie = "BAIDUID=ABCDEF0123456789:FG=1";
	w2.locals = { dump: () => ({ share_uk: { value: "2815629761" }, shareid: { value: "3912345678" }, bdstoken: { value: "tok123" } }) };
	w2.jsToken = "A9B8C7D6";
	w2.currentSekey = "@sekey-xyz@";
	// Vue 勾选态：真实字段 fs_id / server_filename / isdir
	w2.document.getElementById("bdList").__vue__ = {
		allFileList: [
			{ fs_id: 111, server_filename: "视频.mkv", size: 1623456789, isdir: 0, selected: true },
			{ fs_id: 222, server_filename: "没勾.mp4", size: 10, isdir: 0, selected: false }
		]
	};

	delete require.cache[require.resolve(SCRIPT)];
	const mod2 = require(SCRIPT);

	await tick(60);
	t("识别为百度网盘分享页", () => {
		assert.strictEqual(mod2.providerApi.current().id, "baidu");
		assert.strictEqual(mod2.providerApi.pageType(mod2.providers[0]), "share");
	});
	t("baiduShareInfo 读齐运行时参数", () => {
		const info = mod2.providerApi.baiduShareInfo();
		assert.strictEqual(info.uk, "2815629761");
		assert.strictEqual(info.shareId, "3912345678");
		assert.strictEqual(info.bdstoken, "tok123");
		assert.strictEqual(info.jsToken, "A9B8C7D6");
		assert.strictEqual(info.sekey, "@sekey-xyz@");
		assert.strictEqual(info.surl, "okG6FZw28O8rpasBv-Yl8w", "surl 应去掉开头的 1");
		assert.ok(info.baiduId.indexOf("ABCDEF0123456789") === 0, "应取到 BAIDUID");
	});

	requests2.length = 0;
	mod2.ui.open();
	await tick(120);   // 等自动换链（tplconfig + sharedownload 各一跳）

	t("打开面板即自动换链：先取签名", () => {
		const req = requests2.find((r) => /share\/tplconfig/.test(String(r.url)));
		assert.ok(req, "应请求 tplconfig");
		assert.ok(req.url.includes("surl=1okG6FZw28O8rpasBv-Yl8w"), "应带 surl：" + req.url);
		assert.ok(req.url.includes("logid=" + encodeURIComponent(Buffer.from("ABCDEF0123456789:FG=1", "utf8").toString("base64"))), "logid 应为 BAIDUID 的 base64");
	});
	t("sharedownload 提交了勾选文件的 fid 与全部分享参数", () => {
		const req = requests2.find((r) => /api\/sharedownload/.test(String(r.url)));
		assert.ok(req, "应请求 sharedownload");
		assert.ok(req.url.includes("sign=SGN123") && req.url.includes("timestamp=1700000000"), "应带上签名与时间戳：" + req.url);
		assert.ok(req.url.includes("jsToken=A9B8C7D6"), "应带 jsToken");
		const data = String(req.data || "");
		assert.ok(data.includes(encodeURIComponent(JSON.stringify([111]))), "fid_list 应只含勾选的 111（222 未勾选不应出现）：" + data);
		assert.ok(data.includes("uk=2815629761") && data.includes("primaryid=3912345678"), "应带 uk 与 primaryid");
		assert.ok(data.includes(encodeURIComponent(JSON.stringify({ sekey: "@sekey-xyz@" }))), "带提取码的分享应有 extra.sekey");
	});
	t("dlink 入库且随行携带下载所需请求头", () => {
		const hit = mod2.links.pool.find((f) => f.url.indexOf("d.pcs.baidu.com") >= 0);
		assert.ok(hit, "直链应入库");
		assert.strictEqual(hit.name, "视频.mkv");
		assert.ok(hit.headers, "应随行保存请求头");
		assert.strictEqual(hit.headers["User-Agent"], "pan.baidu.com", "直链下载需专属 UA");
		// 回归 31326（分享页同样中招）：分享页 dlink 也是开放平台口径，
		// 必须挂 access_token —— 页面签名只负责「换链」，不参与下载鉴权。
		assert.ok(/access_token=SHARETOK1a/.test(hit.url), "分享页 dlink 也必须带 access_token（否则 31326），实际：" + hit.url);
		// 回归 31326：百度开放平台直链**不得**随行页面 Referer / Cookie。
		// 带了会被当成网页端会话去校验，与 access_token 口径冲突 → 31326 未授权。
		// 下载请求头保持开放平台口径，避免混入网页端会话字段。
		assert.strictEqual(hit.headers.Referer, undefined, "百度直链不应带页面 Referer（否则 31326）");
		assert.strictEqual(hit.headers.Cookie, undefined, "百度直链不应带页面 Cookie（否则 31326）");
	});
	t("分享页先取令牌再换链（令牌是两条路的公共前置）", () => {
		const authReq = requests2.find((r) => /oauth\/2\.0\/authorize/.test(String(r.url)));
		assert.ok(authReq, "分享页也应发起授权请求以取得 access_token");
	});
	t("推送 Aria2 时请求头原样带出（百度只带 UA，不带 Referer/Cookie）", async () => {
		requests2.length = 0;
		const btn = document.querySelector('[data-act="caught-aria"]');
		btn.dispatchEvent(new w2.MouseEvent("click", { bubbles: true }));
		await tick(60);
		const req = requests2.find((r) => String(r.url).includes("/jsonrpc"));
		assert.ok(req, "应发出 RPC 请求");
		const payload = JSON.parse(req.data);
		const headerArr = payload.params[1].header || [];
		assert.ok(headerArr.some((h) => /^User-Agent: pan\.baidu\.com$/.test(h)), "应带 UA：pan.baidu.com");
		assert.ok(!headerArr.some((h) => /^Cookie:/i.test(h)), "不应带 Cookie（否则 31326）");
		assert.ok(!headerArr.some((h) => /^Referer:/i.test(h)), "不应带 Referer（否则 31326）");
	});

	t("入口按钮被宿主重渲染替换后，点击仍能打开面板（capture 委托兜底）", () => {
		mod2.ui.close();
		const bar = w2.document.getElementById("bdBar");
		const old = bar.querySelector(".nd-entry");
		if (old) old.remove();
		// 模拟宿主重渲染：放一个全新的、没绑任何监听的节点
		const fresh = w2.document.createElement("div");
		fresh.className = "nd-entry";
		bar.appendChild(fresh);
		fresh.dispatchEvent(new w2.MouseEvent("click", { bubbles: true }));
		assert.ok(mod2.ui.isOpen(), "捕获阶段委托应接住点击并打开面板");
	});

	/* ==================== 场景三：百度网盘内页 ==================== */

	console.log("\n[百度网盘内页]");
	const BH_PAGE = `<!DOCTYPE html><html><body>
<div class="wp-s-agile-tool-bar__header" id="bhBar"></div>
<div class="file-list" id="bhList"></div>
</body></html>`;
	const dom3 = new JSDOM(BH_PAGE, {
		url: "https://pan.baidu.com/disk/main?idx=2",
		runScripts: "outside-only",
		pretendToBeVisual: true
	});
	const w3 = dom3.window;
	g.window = w3;
	g.document = w3.document;
	g.location = w3.location;
	g.Blob = w3.Blob;
	g.URL = w3.URL;
	g.requestAnimationFrame = w3.requestAnimationFrame.bind(w3);

	const storeMap3 = new Map();
	const requests3 = [];
	storeMap3.set("nd.opt", { showIdm: false, firstTip: false });
	g.GM_getValue = (k, d) => (storeMap3.has(k) ? storeMap3.get(k) : d);
	g.GM_setValue = (k, v) => { storeMap3.set(k, v); };
	g.GM_deleteValue = (k) => { storeMap3.delete(k); };
	g.GM_setClipboard = (text) => { g.__clip = text; };
	g.GM_registerMenuCommand = () => { /* 本场景不关注菜单 */ };
	g.GM_xmlhttpRequest = (opt) => {
		requests3.push(opt);
		setTimeout(() => {
			const url = String(opt.url || "");
			let res;
			if (/oauth\/2\.0\/authorize/.test(url)) {
				// 模拟已授权过的账号：授权页直接重定向到 oob 并带出令牌
				res = { status: 200, finalUrl: "https://openapi.baidu.com/oauth/2.0/oob?access_token=TOK123abc", responseText: "", responseHeaders: "" };
			} else if (/filemetas/.test(url)) {
				// 真实 filemetas 的字段名是 filename（server_filename 是 sharedownload 的），
				// 且 dlink 末段无文件名 —— 名字必须从勾选文件对回
				res = { status: 200, finalUrl: url, responseText: JSON.stringify({ errno: 0, list: [{ fs_id: 333, filename: "接口返回的名字.onnx", size: 97607680, dlink: "https://d.pcs.baidu.com/file/inner?fid=333&dst=1" }] }), responseHeaders: "" };
			} else {
				res = { status: 200, finalUrl: url, responseText: JSON.stringify({ id: 1, jsonrpc: "2.0", result: "task-ok" }), responseHeaders: "" };
			}
			if (opt.onload) opt.onload(res);
		}, 0);
		return { abort() { /* noop */ } };
	};

	w3.document.cookie = "BAIDUID=FFFF111122223333:FG=1";
	w3.document.getElementById("bhList").__vue__ = {
		allFileList: [
			{ fs_id: 333, server_filename: "模型.onnx", size: 97607680, isdir: 0, selected: true },
			{ fs_id: 444, server_filename: "没勾.pt", size: 10, isdir: 0, selected: false }
		]
	};

	delete require.cache[require.resolve(SCRIPT)];
	const mod3 = require(SCRIPT);

	await tick(60);
	t("识别为百度网盘内页（home）", () => {
		assert.strictEqual(mod3.providerApi.current().id, "baidu");
		assert.strictEqual(mod3.providerApi.pageType(mod3.providers[0]), "home");
	});
	t("不包装页面原生 API，也不把页面自身流量当成可下载文件", () => {
		const xhrOpen = String(w3.XMLHttpRequest.prototype.open);
		assert.ok(xhrOpen.indexOf("__ndUrl") < 0 && xhrOpen.indexOf("apply") < 0,
			"XHR.open 不应带包装痕迹：" + xhrOpen.slice(0, 60));
		try {
			const probe = new w3.XMLHttpRequest();
			// 模拟页面自身的资源请求（带直链特征的 URL 是最坏情况）
			probe.open("GET", "https://d.pcs.baidu.com/file/probe?dlink=1");
			probe.send();
		} catch (e) { /* 忽略 */ }
		assert.strictEqual(mod3.links.pool.length, 0, "页面自身的请求不应进入列表");
		assert.strictEqual(w3.fetch && w3.fetch.__ndWrapped, undefined, "fetch 也不应被包装");
	});

	requests3.length = 0;
	mod3.ui.open();
	await tick(160);   // 静默授权 + filemetas 两跳

	t("内页自动换链：先静默授权拿令牌", () => {
		const req = requests3.find((r) => /oauth\/2\.0\/authorize/.test(String(r.url)));
		assert.ok(req, "应请求百度授权页");
		assert.ok(String(req.url).includes("response_type=token"), "应为令牌式授权");
	});
	t("filemetas 只提交勾选文件的 fs_id，并携带授权令牌", () => {
		const req = requests3.find((r) => /filemetas/.test(String(r.url)));
		assert.ok(req, "应请求 filemetas");
		assert.ok(req.url.includes(encodeURIComponent(JSON.stringify([333]))), "fsids 应只含勾选的 333");
		assert.ok(req.url.includes("access_token=TOK123abc"), "应携带授权令牌");
		assert.ok(req.url.includes("dlink=1"), "应声明需要 dlink");
		assert.strictEqual((req.headers || {})["User-Agent"], "pan.baidu.com", "filemetas 请求须带 pan.baidu.com UA，否则被判未授权");
		assert.strictEqual(req.withCredentials, true, "跨域换链须随行登录 Cookie（withCredentials），否则 31326 未授权");
	});
	t("令牌已缓存（下次换链不再重复授权）", () => {
		assert.strictEqual(storeMap3.get("nd.baidu").token, "TOK123abc");
	});
	t("内页 dlink 入库且随行 UA（不带页面 Referer/Cookie）", () => {
		const hit = mod3.links.pool.find((f) => f.url.indexOf("inner?fid=333") >= 0);
		assert.ok(hit, "直链应入库");
		assert.strictEqual(hit.name, "模型.onnx", "名字应来自勾选文件（勾选名优先于接口字段）");
		assert.ok(/access_token=TOK123abc/.test(hit.url), "开放平台直链须随链带 access_token，否则下载被判未授权 31326");
		assert.strictEqual(hit.headers["User-Agent"], "pan.baidu.com");
		assert.strictEqual(hit.headers.Referer, undefined, "百度直链不应带页面 Referer（否则 31326）");
		assert.strictEqual(hit.headers.Cookie, undefined, "百度直链不应带页面 Cookie（否则 31326）");
	});

	/* ==================== 场景四：UC 网盘分享页（与夸克同协议、接入信息各一套） ==================== */

	console.log("\n[UC 分享页]");
	const UC_PAGE = `<!DOCTYPE html><html><body>
<div class="frame"><div class="file-info-share-buttom" id="ucBar"><button>保存到网盘</button></div></div>
<div class="frame-main"><div class="file-list" id="ucList"></div></div>
</body></html>`;
	const domUC = new JSDOM(UC_PAGE, {
		url: "https://drive.uc.cn/s/ucshare789",
		runScripts: "outside-only",
		pretendToBeVisual: true
	});
	const wUC = domUC.window;
	g.window = wUC;
	g.document = wUC.document;
	g.location = wUC.location;
	g.Blob = wUC.Blob;
	g.URL = wUC.URL;
	g.requestAnimationFrame = wUC.requestAnimationFrame.bind(wUC);

	const storeMapUC = new Map();
	const requestsUC = [];
	storeMapUC.set("nd.opt", { showIdm: false, firstTip: false });
	g.GM_getValue = (k, d) => (storeMapUC.has(k) ? storeMapUC.get(k) : d);
	g.GM_setValue = (k, v) => { storeMapUC.set(k, v); };
	g.GM_deleteValue = (k) => { storeMapUC.delete(k); };
	g.GM_setClipboard = (text) => { g.__clip = text; };
	g.GM_registerMenuCommand = () => { /* 本场景不关注菜单 */ };
	g.GM_xmlhttpRequest = (opt) => {
		requestsUC.push(opt);
		setTimeout(() => {
			const url = String(opt.url || "");
			let body;
			if (/clouddrive\/file\/download/.test(url)) {
				body = { code: 0, data: [{ file_name: "UC影片.mp4", size: 4096, download_url: "https://cdn.uc.cn/dl/uc1?sign=u1" }] };
			} else if (/getVersion/.test(opt.data || "")) {
				body = { id: 1, jsonrpc: "2.0", result: { version: "1.36.0" } };
			} else {
				body = { id: 1, jsonrpc: "2.0", result: "task-ok" };
			}
			if (opt.onload) opt.onload({ status: 200, responseText: JSON.stringify(body), response: body, responseHeaders: "" });
		}, 0);
		return { abort() { /* noop */ } };
	};

	// UC 的页面结构与夸克同构（同一套 file-list + React props），只是域名与挂载点不同
	wUC.factStat = { ut: { baseParams: { pwd_id: "ucshare789" } } };
	const ucProps = {
		stoken: "uc-st-1",
		list: [
			{ fid: "u1", file_name: "UC影片.mp4", size: 4096, file: true, share_fid_token: "uctk1" },
			{ fid: "ud1", file_name: "UC文件夹", size: 0, file: false, share_fid_token: "uctk2" }
		],
		selectedRowKeys: ["u1", "ud1"]
	};
	wUC.document.getElementById("ucList")["__reactFiber$nd"] = {
		type: "div",
		return: { type: function FileList() {}, stateNode: { props: ucProps } }
	};
	wUC.document.cookie = "uc_test=1";

	delete require.cache[require.resolve(SCRIPT)];
	const modUC = require(SCRIPT);
	await tick(60);

	t("识别为 UC 网盘（不是夸克）", () => {
		assert.strictEqual(modUC.providerApi.current().id, "uc");
		assert.strictEqual(modUC.providerApi.pageType(modUC.providerApi.current()), "share");
	});
	t("入口注入到 UC 专属的分享页挂载点", () => {
		const bar = wUC.document.getElementById("ucBar");
		assert.ok(bar.querySelector(".nd-entry"), "应在 .file-info-share-buttom 内出现入口");
	});

	requestsUC.length = 0;
	modUC.ui.open();
	await tick(400);

	t("换链打到 UC 自己的接口，且只带 UC 客户端 UA", () => {
		const req = requestsUC.find((r) => /clouddrive\/file\/download/.test(String(r.url)));
		assert.ok(req, "应请求 UC 换链接口");
		assert.ok(/pc-api\.uc\.cn/.test(String(req.url)), "URL 应为 pc-api.uc.cn：" + req.url);
		assert.ok(!/drive-pc\.quark\.cn/.test(String(req.url)), "不应误用夸克接口");
		const headers = JSON.stringify(req.headers || {});
		assert.ok(/uc-cloud-drive/.test(headers), "应带 UC 客户端 UA");
		assert.ok(!/quark-cloud-drive/.test(headers), "不应带夸克 UA");
	});
	t("分享页请求体带分享 ID 与勾选文件的 token（文件夹被剔除）", () => {
		const req = requestsUC.find((r) => /clouddrive\/file\/download/.test(String(r.url)));
		const body = JSON.parse(req.data);
		assert.deepStrictEqual(body.fids, ["u1"], "只提交文件，文件夹不应进请求");
		assert.deepStrictEqual(body.fids_token, ["uctk1"]);
		assert.strictEqual(body.pwd_id, "ucshare789");
		assert.strictEqual(body.stoken, "uc-st-1");
	});
	t("UC 直链入库并随行 UC 的下载请求头", () => {
		const hit = modUC.links.pool.find((f) => f.url.indexOf("cdn.uc.cn") >= 0);
		assert.ok(hit, "直链应入库");
		assert.strictEqual(hit.name, "UC影片.mp4");
		assert.ok(/uc-cloud-drive/.test(hit.headers["User-Agent"] || ""), "应带 UC UA");
		assert.strictEqual(hit.headers.Referer, "https://drive.uc.cn/", "Referer 应取页面 origin");
		assert.ok(/uc_test=1/.test(hit.headers.Cookie || ""), "应带页面 Cookie");
	});

	t("一个文件都没勾时列表必须为空（回归：曾把网盘自身的安装包当成可下载文件）", async () => {
		ucProps.selectedRowKeys = [];        // 取消全部勾选
		modUC.ui._resolvedSig = "";
		modUC.links.clear();
		let err = "";
		try { await modUC.engine.resolveSelected(modUC.providerApi.byId("uc")); }
		catch (e) { err = e.message; }
		assert.strictEqual(modUC.links.pool.length, 0, "没有勾选就不应有任何条目");
		assert.ok(err, "应给出可操作的提示，而不是静默返回空");
		modUC.ui.renderCaught();
		assert.strictEqual(wUC.document.querySelector('[data-el="caught-count"]').textContent, "0");
		ucProps.selectedRowKeys = ["u1", "ud1"];   // 还原
	});

	/* ==================== 场景五：改版后的工具栏（选择器全部落空） ==================== */

	console.log("\n[网盘改版兜底注入]");
	// 页面里只有「上传 / 下载」这类原生按钮，没有任何我们配置过的类名
	const RV_PAGE = `<!DOCTYPE html><html><body>
<div class="page-main"><div class="toolbar-row"><button>上传</button><button>下载</button><button>分享</button></div></div>
<div class="file-list" id="rvList"></div>
</body></html>`;
	const dom5 = new JSDOM(RV_PAGE, {
		url: "https://pan.quark.cn/list",
		runScripts: "outside-only",
		pretendToBeVisual: true
	});
	const w5 = dom5.window;
	g.window = w5;
	g.document = w5.document;
	g.location = w5.location;
	g.Blob = w5.Blob;
	g.URL = w5.URL;
	g.requestAnimationFrame = w5.requestAnimationFrame.bind(w5);
	g.GM_getValue = (k, d) => d;
	g.GM_setValue = () => {};
	g.GM_deleteValue = () => {};
	g.GM_setClipboard = (t) => { g.__clip = t; };
	g.GM_registerMenuCommand = () => {};
	g.GM_xmlhttpRequest = () => ({ abort() {} });

	delete require.cache[require.resolve(SCRIPT)];
	const mod5 = require(SCRIPT);
	mod5.inject.fallbackDelay = 60;   // 缩短等待，测试内验证兜底路径
	mod5.inject.start();
	await tick(200);

	t("精确选择器全部落空时，按文案匹配仍把入口注入到按钮排里", () => {
		const entry = document.querySelector(".nd-entry");
		assert.ok(entry, "应通过文案兜底注入入口");
		const row = document.querySelector(".toolbar-row");
		assert.ok(row.contains(entry), "入口应落在原生按钮所在的那一排");
		assert.strictEqual(row.lastElementChild, entry, "入口应落在按钮排末尾（最右侧）");
		assert.ok(row.querySelectorAll("button").length >= 3, "原生按钮应保持原样");
	});
	t("注入现场记录写明走的是哪条路（可诊断）", () => {
		assert.strictEqual(mod5.inject.report.done, true);
		assert.ok(/文案匹配/.test(mod5.inject.report.via), "via 应说明是文案匹配：" + mod5.inject.report.via);
		assert.ok(mod5.inject.report.tried.length > 0, "应记录试过的选择器");
	});
	t("入口未脱离文档流（不是悬浮器件）", () => {
		const entry = document.querySelector(".nd-entry");
		const direct = Array.prototype.indexOf.call(document.body.children, entry) >= 0;
		assert.ok(!direct, "入口不应直挂 body");
	});

	console.log("\n[SPA 路由切换：进入文件夹后入口自愈]");
	// 复现用户报障：进入文件夹时 SPA 把工具栏整块重渲染，按钮随之被拆走。
	// 旧实现 waitFor 命中一次即收工，此处应当永久失联；新实现靠守护心跳自愈。
	{
		const oldRow = document.querySelector(".toolbar-row");
		const oldEntry = oldRow.querySelector(".nd-entry");
		oldRow.remove();
		const pageMain = document.querySelector(".page-main");
		const newRow = document.createElement("div");
		newRow.className = "toolbar-row";
		const up = document.createElement("button"); up.textContent = "上传";
		const down = document.createElement("button"); down.textContent = "下载";
		newRow.appendChild(up); newRow.appendChild(down);
		pageMain.insertBefore(newRow, pageMain.firstChild);
		assert.ok(oldEntry.isConnected === false, "前置：旧入口已随旧工具栏被移除");
		await tick(800);   // 守护心跳 300ms 一拍，留足两拍
		t("进入文件夹（工具栏整块重渲染）后入口自动重新挂载", () => {
			const entry = newRow.querySelector(".nd-entry");
			assert.ok(entry, "新工具栏内应重新出现入口");
			assert.strictEqual(document.querySelectorAll(".nd-entry").length, 1, "全页只应有一个入口");
			assert.strictEqual(newRow.lastElementChild, entry, "入口应在新按钮排末尾（最右侧）");
			assert.ok(entry.isConnected, "入口应连在文档里");
		});
		t("重挂后注入现场记录同步更新（可诊断）", () => {
			assert.strictEqual(mod5.inject.report.done, true, "report.done 应恢复为已注入");
			assert.ok(newRow.contains(document.querySelector(".nd-entry")), "现场记录与实际位置一致");
		});
		t("再次拆掉仍能再次自愈（守护不熄火）", async () => {
			newRow.remove();
			const row3 = document.createElement("div");
			row3.className = "toolbar-row";
			const up3 = document.createElement("button"); up3.textContent = "上传";
			row3.appendChild(up3);
			pageMain.insertBefore(row3, pageMain.firstChild);
			await tick(800);
			const entry = row3.querySelector(".nd-entry");
			assert.ok(entry, "第三次渲染的工具栏内应仍有入口");
			assert.strictEqual(document.querySelectorAll(".nd-entry").length, 1);
		});
	}
	await Promise.all(pending);   // 等齐所有异步断言，避免假绿

	/* ==================== 场景六：百度 31326 未授权专项回归 ==================== */
	// 用户实测：内页与分享页换链后面板有点击项，但「下载 / 复制」都回
	// error_code 31326 / user is not authorized, hitcode:119。
	// 本场景锁死三处根因：① 令牌须跟完 30x 重定向链；② 缓存令牌失效须自动续期重试；
	// ③ dlink 的 access_token 须覆盖写（不是「没有才追加」）。

	console.log("\n[百度 31326 专项回归]");
	const AUTH_RE = /oauth\/2\.0\/authorize/;
	const BA_PAGE = `<!DOCTYPE html><html><body>
<div class="wp-s-agile-tool-bar__header" id="nd6Bar"></div>
<div class="file-list" id="nd6List"></div>
</body></html>`;
	const dom6 = new JSDOM(BA_PAGE, {
		url: "https://pan.baidu.com/disk/main",
		runScripts: "outside-only",
		pretendToBeVisual: true
	});
	const w6 = dom6.window;
	g.window = w6;
	g.document = w6.document;
	g.location = w6.location;
	g.Blob = w6.Blob;
	g.URL = w6.URL;
	g.requestAnimationFrame = w6.requestAnimationFrame.bind(w6);

	const storeMap6 = new Map();
	const requests6 = [];
	let metasCall = 0;          // filemetas 被调用次数（用于断言「续期后重试」）
	storeMap6.set("nd.opt", { showIdm: false, firstTip: false });
	g.GM_getValue = (k, d) => (storeMap6.has(k) ? storeMap6.get(k) : d);
	g.GM_setValue = (k, v) => { storeMap6.set(k, v); };
	g.GM_deleteValue = (k) => { storeMap6.delete(k); };
	g.GM_setClipboard = () => { /* 本场景不关注剪贴板 */ };
	g.GM_registerMenuCommand = () => { /* 本场景不关注菜单 */ };
	g.GM_xmlhttpRequest = (opt) => {
		requests6.push(opt);
		setTimeout(() => {
			const url = String(opt.url || "");
			let res;
			if (AUTH_RE.test(url)) {
				// 关键回归点：一次请求返回 302，令牌在**下一跳**才出现。
				// 修复前只读单次 finalUrl，判定「没拿到」→ 带着空令牌换链 → 31326。
				if (url.indexOf("carry=1") < 0) {
					res = { status: 302, finalUrl: url + "&carry=1", responseText: "", responseHeaders: "" };
				} else {
					res = { status: 200, finalUrl: "https://openapi.baidu.com/oauth/2.0/login_success#access_token=FRESH9x", responseText: "", responseHeaders: "" };
				}
			} else if (/filemetas/.test(url)) {
				metasCall++;
				// 第一次：模拟缓存里的旧令牌已失效 → 回 31326，逼出「自动续期重试」；
				// 第二次：用续期后的新令牌 → 正常返回 dlink。
				if (metasCall === 1) {
					res = { status: 200, finalUrl: url, responseText: JSON.stringify({ error_code: 31326, error_msg: "user is not authorized, hitcode:119" }), responseHeaders: "" };
				} else {
					res = { status: 200, finalUrl: url, responseText: JSON.stringify({ errno: 0, list: [{ fs_id: 88, filename: "带坏令牌.bin", size: 1024, dlink: "https://d.pcs.baidu.com/file/x?fid=88&access_token=STALE_BAD" }] }), responseHeaders: "" };
				}
			} else {
				res = { status: 200, finalUrl: url, responseText: JSON.stringify({ id: 1, jsonrpc: "2.0", result: "ok" }), responseHeaders: "" };
			}
			if (opt.onload) opt.onload(res);
		}, 0);
		return { abort() { /* noop */ } };
	};

	w6.document.cookie = "BAIDUID=DEADBEEF00001111:FG=1";
	w6.document.getElementById("nd6List").__vue__ = {
		allFileList: [{ fs_id: 88, server_filename: "带坏令牌.bin", size: 1024, isdir: 0, selected: true }]
	};

	delete require.cache[require.resolve(SCRIPT)];
	const mod6 = require(SCRIPT);
	await tick(60);

	// 预置一个「已过期」的缓存令牌，逼出续期分支
	storeMap6.set("nd.baidu", { token: "STALE_OLD_TOKEN" });
	requests6.length = 0;
	metasCall = 0;
	mod6.ui.open();
	await tick(400);   // 授权续期 + filemetas 重试两跳

	t("令牌须跟完 30x 重定向链才拿得到（单次读 finalUrl 会落空）", () => {
		const auths = requests6.filter((r) => AUTH_RE.test(String(r.url)));
		assert.ok(auths.length >= 2, "应发生重定向追踪（至少两跳），实际 " + auths.length);
		assert.ok(String(auths[auths.length - 1].url).includes("carry=1"), "第二跳应带上重定向标记");
	});
	t("缓存令牌失效（31326）时自动续期并重试，而非直接报错", () => {
		assert.ok(metasCall >= 2, "filemetas 应被重试（首次 31326 → 续期 → 二次成功），实际 " + metasCall);
		assert.strictEqual(storeMap6.get("nd.baidu").token, "FRESH9x", "续期后的新令牌应写入缓存");
	});
	t("dlink 的 access_token 覆盖式写入（接口给的坏令牌必须被替换）", () => {
		const hit = mod6.links.pool.find((f) => f.url.indexOf("fid=88") >= 0);
		assert.ok(hit, "直链应入库");
		assert.ok(/access_token=FRESH9x/.test(hit.url), "应覆盖为新令牌，实际：" + hit.url);
		assert.ok(hit.url.indexOf("STALE_BAD") < 0, "接口返回的坏令牌不得残留（否则下载仍回 31326）");
	});
	t("入库的下载头不带页面 Referer / Cookie（百度开放平台口径）", () => {
		const hit = mod6.links.pool.find((f) => f.url.indexOf("fid=88") >= 0);
		assert.strictEqual(hit.headers["User-Agent"], "pan.baidu.com");
		assert.strictEqual(hit.headers.Referer, undefined, "不得带 Referer");
		assert.strictEqual(hit.headers.Cookie, undefined, "不得带 Cookie");
	});
	t("百度条目记录了来源 provider（出口判定靠它，不猜域名）", () => {
		const hit = mod6.links.pool.find((f) => f.url.indexOf("fid=88") >= 0);
		assert.strictEqual(hit.provider, "baidu", "换链时应把 provider 一并落库");
		assert.strictEqual(mod6.ui.isBaiduLink(hit), true);
	});
	t("复制百度直链时提示真实原因与替代出口（浏览器打开必 31326）", () => {
		const hit = mod6.links.pool.find((f) => f.url.indexOf("fid=88") >= 0);
		const toasts = mod6.ui.toasts;
		const before = toasts.children.length;
		mod6.ui.caughtCopy(hit.id, null);
		const added = Array.from(toasts.children).slice(before);
		const tips = added.map((el) => el.textContent).join(" ");
		assert.ok(/31326/.test(tips), "应点明 31326 这个具体错误码，实际提示：" + tips);
		assert.ok(/pan\.baidu\.com/.test(tips), "应说明 UA 必须是 pan.baidu.com，实际提示：" + tips);
		assert.ok(/Aria2|命令行/.test(tips), "应给出能走通的替代出口，实际提示：" + tips);
	});
	t("直接下载百度直链同样给出提示（iframe 的 UA 也是浏览器自身的）", () => {
		const hit = mod6.links.pool.find((f) => f.url.indexOf("fid=88") >= 0);
		const toasts = mod6.ui.toasts;
		const before = toasts.children.length;
		mod6.ui.caughtDirect(hit.id);
		const tips = Array.from(toasts.children).slice(before).map((el) => el.textContent).join(" ");
		assert.ok(/31326/.test(tips) && /Aria2|命令行/.test(tips), "应提示替代出口，实际提示：" + tips);
	});

	console.log("\n========================================");
	console.log("端到端    通过: " + pass + "    失败: " + fail);
	console.log("========================================");
	process.exit(fail ? 1 : 0);
}

main().catch((e) => {
	console.error("端到端测试异常：", e);
	process.exit(1);
});
