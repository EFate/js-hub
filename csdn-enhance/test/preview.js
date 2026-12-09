/**
 * Generates a static panel preview from the real userscript.
 * Run: node test/preview.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { JSDOM } = require(path.resolve(__dirname, '../../.tmp/node_modules/jsdom'));

const PAGE = `<!doctype html><html data-color-mode="dark"><body>
  <h1 id="articleContentId">CSDN 阅读增强助手</h1>
  <div id="article_content"><p>预览文章正文</p><pre class="set-code-hide"><code>const preview = true;</code><button class="hljs-button">复制</button></pre></div>
  <div class="comment-list-box"><div class="comment-box"><div class="new-comment">评论预览</div></div></div>
</body></html>`;

const dom = new JSDOM(PAGE, { url: 'https://blog.csdn.net/owner/article/details/1', runScripts: 'outside-only', pretendToBeVisual: true });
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
global.Element = window.Element;
Object.defineProperty(global, 'navigator', { configurable: true, value: window.navigator });
window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });

const values = new Map();
let openPanel = null;
global.GM_getValue = (key, fallback) => values.has(key) ? values.get(key) : fallback;
global.GM_setValue = (key, value) => values.set(key, value);
global.GM_registerMenuCommand = (label, fn) => { if (label.includes('面板')) openPanel = fn; return 1; };
global.GM_setClipboard = () => {};

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

(async () => {
  delete require.cache[require.resolve('../csdn-enhance.user.js')];
  require('../csdn-enhance.user.js');
  await wait(250);
  openPanel();
  await wait(120);
  const panel = document.getElementById('cse-panel');
  const styles = [...document.querySelectorAll('style')].map((style) => style.textContent).join('\n');
  const version = (fs.readFileSync(path.join(__dirname, '../csdn-enhance.user.js'), 'utf8').match(/const VERSION = '([^']+)'/) || [])[1] || 'unknown';
  const html = `<!doctype html><html data-color-mode="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CSDN 阅读增强助手 · 面板预览</title><style>${styles}</style><style>html,body{margin:0;min-height:100%;background:#070b0f;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei UI",sans-serif}.preview{max-width:560px;margin:24px auto 10px;padding:10px 12px;border:1px solid #263641;border-radius:10px;background:#0b1014;color:#a3b1bb;font-size:12px;line-height:1.6;box-sizing:border-box}.preview b{color:#e9eef2}#cse-panel{position:relative!important;left:auto!important;top:auto!important;inset:auto!important;transform:none!important;opacity:1!important;visibility:visible!important;pointer-events:auto!important;margin:0 auto 32px!important;width:min(560px,calc(100vw - 20px))!important;max-width:calc(100vw - 20px)!important;max-height:none!important}#cse-overlay{display:none!important}</style></head><body><div class="preview"><b>CSDN 阅读增强助手 v${version}</b><br>概览、阅读、站点、管理与关于页签；所有能力即时切换。</div>${panel.outerHTML}</body></html>`;
  fs.writeFileSync(path.resolve(__dirname, '../preview.html'), html.replace(/[ \t]+(?=\r?\n)/g, ''), 'utf8');
  console.log('已生成 csdn-enhance/preview.html');
  process.exit(0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
