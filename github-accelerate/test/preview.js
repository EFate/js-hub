/**
 * 界面预览生成器：渲染真实脚本面板，供视觉验收。
 * 运行：node test/preview.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { JSDOM } = require(path.resolve(__dirname, '../../.tmp/node_modules/jsdom'));

const PAGE = `<!doctype html><html data-color-mode="dark"><body>
<header><div class="AppHeader-globalBar-end" id="headerHost"></div></header>
<main><section class="Box" data-test-selector="release-card"><a href="/owner/repo/releases/tag/v1">v1</a><details><summary>Assets 2</summary><ul><li class="Box-row"><a href="/owner/repo/releases/download/v1/app.zip">app.zip</a></li></ul></details></section></main>
</body></html>`;

const dom = new JSDOM(PAGE, { url: 'https://github.com/owner/repo/releases/tag/v1', runScripts: 'outside-only', pretendToBeVisual: true });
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
const nodes = [
  { url: 'https://gh.example.com', latency: 86, region: '美国' },
  { url: 'https://gh2.example.com', latency: 142, region: '香港' },
  { url: 'https://gh3.example.com', latency: 268, region: '日本' },
  { url: 'https://gh4.example.com', latency: 620, region: '多国' },
  { url: 'https://gh5.example.com', latency: 0, region: '英国' }
];
values.set('ghBoost_settings', { refreshOnStart: false, showLauncher: true, showPageButtons: true, autoDownload: false, lastTab: 'overview' });
values.set('ghBoost_nodes', nodes);
values.set('ghBoost_visible', nodes.map((n) => n.url));
values.set('ghBoost_updated_at', Date.now());

global.GM_getValue = (key, fallback) => values.has(key) ? values.get(key) : fallback;
global.GM_setValue = (key, value) => values.set(key, value);
global.GM_deleteValue = (key) => values.delete(key);
global.GM_addStyle = (css) => { const style = document.createElement('style'); style.textContent = css; document.head.appendChild(style); };
global.GM_registerMenuCommand = () => 1;
global.GM_unregisterMenuCommand = () => {};
global.GM_xmlhttpRequest = (opt) => {
	setTimeout(() => { if (opt.onload) opt.onload({ status: 200, responseText: '{}', response: {}, responseHeaders: '', finalUrl: opt.url }); }, 0);
	return { abort() {} };
};

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

(async () => {
	delete require.cache[require.resolve('../github-accelerate.js')];
	require('../github-accelerate.js');
	await wait(180);
	document.querySelector('#ghb-launcher').click();
	await wait(220);
	const styleText = Array.from(document.querySelectorAll('style')).map((el) => el.textContent).join('\n');
	const panel = document.getElementById('ghb-panel');
	const overlay = document.getElementById('ghb-overlay');
	overlay.classList.add('ghb-open');
	panel.classList.add('ghb-open');
	panel.setAttribute('aria-hidden', 'false');
	const html = `<!doctype html>
<html data-color-mode="dark">
<head><meta charset="utf-8"><title>GitHub 加速助手 · 界面预览</title>
<style>${styleText}</style>
<style>html,body{margin:0;min-height:100%;background:#070b0f;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei UI",sans-serif}.preview-note{position:fixed;left:18px;top:18px;z-index:2147483006;max-width:330px;padding:10px 12px;border:1px solid #263641;border-radius:10px;background:#0b1014;color:#a3b1bb;font-size:12px;line-height:1.6}.preview-note b{color:#e9eef2}.preview-host{position:relative;z-index:2147483005;display:flex;justify-content:flex-end;padding:14px 18px;background:#fff;border-bottom:1px solid #d5e0da}</style>
</head>
<body>
<div class="preview-note"><b>GitHub 加速助手 v${window.__ghBoostPreviewVersion || '1.5.11'}</b><br>概览页：状态指标、节点健康度与快捷动作。</div>
<div class="preview-host"><button style="height:32px;padding:0 12px;border:1px solid #d5e0da;border-radius:8px;background:#f7faf8;color:#101820">加速</button></div>
${panel.outerHTML}
${overlay.outerHTML}
</body></html>`;
	fs.writeFileSync(path.resolve(__dirname, '../preview.html'), html, 'utf8');
	console.log('已生成 preview.html');
	process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });