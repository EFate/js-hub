/**
 * 新增网盘采集器测试：用 jsdom 模拟 React / Vue 页面状态，验证勾选项映射。
 * 运行：node test/providers.js
 */
const assert = require("assert");
const path = require("path");
const { JSDOM } = require(path.resolve(__dirname, "../../.tmp/node_modules/jsdom"));

const dom = new JSDOM("<!doctype html><html><body></body></html>", {
	url: "https://example.com/",
	runScripts: "outside-only",
	pretendToBeVisual: true
});
const { window } = dom;
global.window = window;
global.document = window.document;
global.location = window.location;
global.localStorage = window.localStorage;
global.Blob = window.Blob;
global.URL = window.URL;
global.requestAnimationFrame = window.requestAnimationFrame.bind(window);
global.GM_getValue = (k, d) => d;
global.GM_setValue = () => {};
global.GM_deleteValue = () => {};
global.GM_setClipboard = () => {};
global.GM_registerMenuCommand = () => {};
	let responder = null;
	global.GM_xmlhttpRequest = (opt) => {
		setTimeout(() => {
			if (!responder) { if (opt.onerror) opt.onerror({ status: 0 }); return; }
			try {
				const body = responder(opt);
				if (opt.onload) opt.onload({ status: 200, responseText: JSON.stringify(body), response: body, responseHeaders: "" });
			} catch (e) {
				if (opt.onerror) opt.onerror({ status: 0, error: e });
			}
		}, 0);
		return { abort() {} };
	};

const mod = require("../netdisk-hub.user.js");
const { providerApi } = mod;
let pass = 0;
let fail = 0;
const t = (name, fn) => {
	try {
		fn();
		pass++;
		console.log("  ok   " + name);
	} catch (e) {
		fail++;
		console.log("  FAIL " + name + "  ->  " + e.message);
	}
};
const reset = () => { document.body.innerHTML = ""; };
const reactProps = (el, props) => {
	el["__reactFiber$provider-test"] = {
		type: "div",
		return: { type: function TestComponent() {}, stateNode: { props } }
	};
};

console.log("\n[新增网盘采集]");

t("阿里云盘：React dataSource + selectedKeys", () => {
	reset();
	const el = document.createElement("div");
	el.className = "node-list-table-view--test";
	reactProps(el, {
		dataSource: [
			{ fileId: "a1", driveId: "d1", name: "A.mp4", size: 10, type: "file" },
			{ fileId: "f1", driveId: "d1", name: "文件夹", size: 0, type: "folder" }
		],
		selectedKeys: "a1,f1"
	});
	document.body.appendChild(el);
	const list = providerApi.byId("aliyun").collect();
	assert.strictEqual(list.length, 2);
	assert.strictEqual(list[0].fileId, "a1");
	assert.strictEqual(list[1].dir, true);
});

t("中国移动云盘：Vue selectList", () => {
	reset();
	const el = document.createElement("div");
	el.className = "main_file_list";
	el.__vue__ = { selectList: [{ item: { contentID: "m1", contentName: "M.zip", contentSize: 20, contentSuffix: "zip" } }] };
	document.body.appendChild(el);
	const list = providerApi.byId("mcloud").collect();
	assert.strictEqual(list.length, 1);
	assert.strictEqual(list[0].contentID, "m1");
});

t("天翼云盘：Vue selectedList", () => {
	reset();
	const el = document.createElement("div");
	el.className = "c-file-list";
	el.__vue__ = { selectedList: [{ fileId: "t1", fileName: "T.iso", size: 30, isFolder: false }] };
	document.body.appendChild(el);
	const list = providerApi.byId("tcloud").collect();
	assert.strictEqual(list.length, 1);
	assert.strictEqual(list[0].fileId, "t1");
});

t("迅雷云盘：SourceListItem Vue selected", () => {
	reset();
	const el = document.createElement("div");
	el.className = "SourceListItem__item--test";
	el.__vue__ = { selected: ["x1"], info: { id: "x1", name: "X.mkv", size: 40, kind: "drive#file" } };
	document.body.appendChild(el);
	const list = providerApi.byId("xunlei").collect();
	assert.strictEqual(list.length, 1);
	assert.strictEqual(list[0].id, "x1");
});

t("光鸭云盘：React model.items selected", () => {
	reset();
	const el = document.createElement("div");
	el.className = "swangpan-file-list__root";
	el.dataset.ui = "file-list";
	reactProps(el, {
		model: {
			items: [
				{ selected: true, record: { fileId: "g1", fileName: "G.bin", fileSize: 50, resType: 1 } }
			]
		}
	});
	document.body.appendChild(el);
	const list = providerApi.byId("guangya").collect();
	assert.strictEqual(list.length, 1);
	assert.strictEqual(list[0].fileId, "g1");
});

t("123 云盘：React rowSelection.selectedRowKeys", () => {
	reset();
	const el = document.createElement("div");
	el.className = "file-list";
	reactProps(el, {
		dataSource: [
			{ FileId: "p1", FileName: "P.rar", Size: 60, Type: 0, Etag: "e1", S3KeyFlag: "s1" },
			{ FileId: "p2", FileName: "dir", Size: 0, Type: 1, Etag: "e2", S3KeyFlag: "s2" }
		],
		rowSelection: { selectedRowKeys: ["p1"] }
	});
	document.body.appendChild(el);
	const list = providerApi.byId("123pan").collect();
	assert.strictEqual(list.length, 1);
	assert.strictEqual(list[0].fileId, "p1");
	assert.strictEqual(list[0].dir, false);
});

t("下载头按 credential 模式区分 Referer 与 Cookie", () => {
	document.cookie = "sid=session-cookie";
	const ali = providerApi.downloadHeaders(providerApi.byId("aliyun"));
	assert.strictEqual(ali.Referer, "https://example.com/");
	assert.strictEqual(ali.Cookie, undefined, "阿里云只应补 Referer");
	const quark = providerApi.downloadHeaders(providerApi.byId("quark"));
	assert.strictEqual(quark.Referer, "https://example.com/");
	assert.strictEqual(quark.Cookie, "sid=session-cookie");
	const baidu = providerApi.downloadHeaders(providerApi.byId("baidu"));
	assert.strictEqual(baidu.Referer, undefined, "百度直链不应携带页面 Referer");
	assert.strictEqual(baidu.Cookie, undefined, "百度直链不应携带页面 Cookie");
});

let asyncChain = Promise.resolve();
const tAsync = (name, fn) => {
	asyncChain = asyncChain.then(async () => {
		try { await fn(); pass++; console.log("  ok   " + name); }
		catch (e) { fail++; console.log("  FAIL " + name + "  ->  " + e.message); }
	});
};

console.log("\n[新增网盘取链]");

tAsync("阿里云盘：get_download_url 返回 url", async () => {
	localStorage.clear();
	localStorage.setItem("token", JSON.stringify({ token_type: "Bearer", access_token: "aliyun-token" }));
	let req = null;
	responder = (opt) => { req = opt; return { url: "https://cdn.aliyun/a1" }; };
	const out = await providerApi.byId("aliyun").resolve([{ fileId: "a1", driveId: "d1", name: "A.mp4", size: 1, dir: false }], "home");
	assert.ok(req.url.includes("get_download_url"));
	assert.strictEqual(out[0].url, "https://cdn.aliyun/a1");
	responder = null;
});

tAsync("中国移动云盘：签名请求返回 data.url", async () => {
	localStorage.clear();
	document.cookie = "authorization=BearerTest";
	let req = null;
	responder = (opt) => { req = opt; return { success: true, data: { url: "https://cdn.139/m1" } }; };
	const p = providerApi.byId("mcloud");
	const out = await p.resolve([{ contentID: "m1", contentName: "M.zip", contentSize: 2, contentSuffix: "zip", dir: false }], "home");
	assert.strictEqual(req.url, "https://personal-kd-njs.yun.139.com/hcy/file/getDownloadUrl");
	assert.ok(req.headers["Mcloud-Sign"]);
	assert.strictEqual(out[0].url, "https://cdn.139/m1");
	responder = null;
});

tAsync("天翼云盘：MD5 签名请求返回 fileDownloadUrl", async () => {
	localStorage.clear();
	localStorage.setItem("accessToken", JSON.stringify("tcloud-token"));
	let req = null;
	responder = (opt) => { req = opt; return { res_code: 0, fileDownloadUrl: "https://cdn.189/t1" }; };
	const out = await providerApi.byId("tcloud").resolve([{ fileId: "t1", fileName: "T.iso", size: 3, dir: false }], "home");
	assert.ok(req.url.includes("getFileDownloadUrl.action"));
	assert.ok(req.headers.Signature);
	assert.strictEqual(out[0].url, "https://cdn.189/t1");
	responder = null;
});

tAsync("迅雷云盘：文件接口返回 web_content_link", async () => {
	localStorage.clear();
	localStorage.setItem("credentials_test", JSON.stringify({ token_type: "Bearer", access_token: "x-token" }));
	localStorage.setItem("captcha_test", JSON.stringify({ token: "cap-token" }));
	localStorage.setItem("deviceid", JSON.stringify("0123456789abcdef0123456789abcdef"));
	let req = null;
	responder = (opt) => { req = opt; return { web_content_link: "https://cdn.xunlei/x1" }; };
	const out = await providerApi.byId("xunlei").resolve([{ id: "x1", name: "X.mkv", size: 4, dir: false }], "home");
	assert.ok(req.url.includes("/drive/v1/files/x1"));
	assert.strictEqual(out[0].url, "https://cdn.xunlei/x1");
	responder = null;
});

tAsync("光鸭云盘：资源接口返回 downloadUrl", async () => {
	localStorage.clear();
	localStorage.setItem("credentials_test", JSON.stringify({ token_type: "Bearer", access_token: "g-token" }));
	localStorage.setItem("captcha_test", JSON.stringify({ captcha_token: "g-cap" }));
	localStorage.setItem("deviceid", JSON.stringify("abcdefabcdefabcdefabcdefabcdefab"));
	let req = null;
	responder = (opt) => { req = opt; return { data: { downloadUrl: "https://cdn.guangya/g1" } }; };
	const out = await providerApi.byId("guangya").resolve([{ fileId: "g1", name: "G.bin", size: 5, dir: false }], "home");
	assert.ok(req.url.includes("get_res_download_url"));
	assert.strictEqual(out[0].url, "https://cdn.guangya/g1");
	responder = null;
});

tAsync("123 云盘：download_info 返回 dispatchList + downloadPath", async () => {
	localStorage.clear();
	localStorage.setItem("authorToken", JSON.stringify("p-token"));
	localStorage.setItem("LoginUuid", JSON.stringify("uuid-1"));
	let req = null;
	responder = (opt) => { req = opt; return { data: { dispatchList: [{ prefix: "https://cdn.123/" }], downloadPath: "p1" } }; };
	const out = await providerApi.byId("123pan").resolve([{ fileId: "p1", name: "P.rar", size: 6, dir: false, raw: { Etag: "e1", S3KeyFlag: "s1", Type: 0 } }], "home");
	assert.ok(req.url.includes("download_info"));
	assert.strictEqual(out[0].url, "https://cdn.123/p1");
	responder = null;
});

Promise.resolve().then(async () => {
	await asyncChain;
	console.log("\n========================================");
	console.log("新增网盘测试  通过: " + pass + "    失败: " + fail);
	process.exit(fail ? 1 : 0);
});
