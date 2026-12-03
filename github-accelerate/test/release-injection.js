/**
 * Release 懒加载与宿主重渲染回归：不刷新页面也必须自动补回镜像按钮。
 * 运行：node test/release-injection.js
 */
'use strict';

const assert = require('assert');
const path = require('path');
const { JSDOM } = require(path.resolve(__dirname, '../../.tmp/node_modules/jsdom'));

const PAGE = `<!doctype html><html data-color-mode="dark"><body>
<header><div class="AppHeader-globalBar-end" id="headerHost"></div></header>
<main>
  <section class="Box" data-test-selector="release-card">
    <a href="/owner/repo/releases/tag/v1">v1</a>
    <details id="assets" open>
      <summary>Assets 3</summary>
      <ul id="assetList"></ul>
    </details>
  </section>
</main>
</body></html>`;

const dom = new JSDOM(PAGE, {
	url: 'https://github.com/owner/repo/releases/tag/v1',
	runScripts: 'outside-only',
	pretendToBeVisual: true
});
const { window } = dom;
global.window = window;
global.document = window.document;
global.location = window.location;
global.Blob = window.Blob;
global.URL = window.URL;
global.requestAnimationFrame = window.requestAnimationFrame.bind(window);
global.cancelAnimationFrame = window.cancelAnimationFrame.bind(window);
global.MutationObserver = window.MutationObserver;
global.HTMLElement = window.HTMLElement;
global.Node = window.Node;
window.matchMedia = window.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {} }));

const values = new Map();
global.GM_info = { script: { version: '1.5.8' } };
global.GM_getValue = (key, fallback) => values.has(key) ? values.get(key) : fallback;
global.GM_setValue = (key, value) => values.set(key, value);
global.GM_deleteValue = (key) => values.delete(key);
global.GM_addStyle = (css) => { const style = document.createElement('style'); style.textContent = css; document.head.appendChild(style); };
global.GM_registerMenuCommand = () => 1;
global.GM_unregisterMenuCommand = () => {};
global.GM_xmlhttpRequest = (opt) => {
	setTimeout(() => {
		if (opt.onload) opt.onload({ status: 200, responseText: '{}', response: {}, responseHeaders: '', finalUrl: opt.url });
	}, 0);
	return { abort() {} };
};

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const button = (root) => root.querySelector('.ghb-dl-btn');

(async () => {
	values.set('ghBoost_settings', { refreshOnStart: false, showLauncher: true, autoDownload: false, showPageButtons: true });
	delete require.cache[require.resolve('../github-accelerate.js')];
	require('../github-accelerate.js');
	await wait(180);

	assert.ok(document.querySelector('#ghb-launcher'), '快捷入口应注入');
	assert.ok(!document.querySelector('#ghb-launcher').style.position, '入口不应使用悬浮定位');

	document.querySelector('#ghb-launcher').click();
	await wait(120);
	assert.strictEqual(document.querySelectorAll('#ghb-panel .ghb-tab').length, 5, '面板应包含概览与原有四个页签');
	assert.strictEqual(document.querySelectorAll('#ghb-page-overview .ghb-kpi').length, 4, '概览页应渲染 4 个状态指标');
	assert.ok(document.querySelector('[data-tab="overview"]').classList.contains('ghb-on'), '默认应进入概览页');

	await wait(500);

	const list = document.getElementById('assetList');
	const row = document.createElement('li');
	row.className = 'Box-row';
	row.innerHTML = '<a href="/owner/repo/releases/download/v1/app.zip">app.zip</a>';
	list.appendChild(row);

	await wait(450);
	assert.ok(button(row), '脚本加载后新增的 Release 资产应在不刷新页面的情况下注入按钮');
	assert.ok(document.getElementById('assets').dataset.ghSortSig, '新增 Release 资产也应触发增强重排');

	button(row).remove();
	row.setAttribute('data-rerendered', '1');
	await wait(450);
	assert.ok(button(row), '宿主重渲染移除按钮后，下一次扫描应自动补回');

	const second = document.createElement('li');
	second.innerHTML = '<a href="/owner/repo/releases/download/v1/tool.exe">tool.exe</a>';
	list.appendChild(second);
	await wait(450);
	assert.strictEqual(list.querySelectorAll('.ghb-dl-btn').length, 2, '同批资产只注入一次，无重复按钮');

	const nextBody = document.createElement('body');
	nextBody.innerHTML = '<header><div class="AppHeader-globalBar-end" id="headerHost2"></div></header><main><section class="Box" data-test-selector="release-card"><a href="/owner/repo/releases/tag/v2">v2</a><details open><summary>Assets 1</summary><ul id="assetList2"><li id="row2"><a href="/owner/repo/releases/download/v2/new.zip">new.zip</a></li></ul></details></section></main>';
	document.documentElement.replaceChild(nextBody, document.body);
	await wait(450);
	assert.ok(button(document.getElementById('row2')), 'Turbo 替换 body 后观察器仍应继续工作');

	console.log('Release injection: PASS (lazy render, DOM rerender, body replacement)');
	process.exit(0);
})().catch((error) => {
	console.error('Release injection: FAIL');
	console.error(error && error.stack || error);
	process.exit(1);
});
