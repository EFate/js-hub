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
  const overlay = document.getElementById('cse-overlay');
  const styles = [...document.querySelectorAll('style')].map((style) => style.textContent).join('\n');
  const version = (fs.readFileSync(path.join(__dirname, '../csdn-enhance.user.js'), 'utf8').match(/const VERSION = '([^']+)'/) || [])[1] || 'unknown';
  const html = `<!doctype html><html data-color-mode="dark"><head><meta charset="utf-8"><title>CSDN 阅读增强助手 · 面板预览</title><style>${styles}</style><style>html,body{margin:0;min-height:100%;background:#070b0f;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei UI",sans-serif}.preview{position:fixed;left:18px;top:18px;max-width:330px;padding:10px 12px;border:1px solid #263641;border-radius:10px;background:#0b1014;color:#a3b1bb;font-size:12px;line-height:1.6}.preview b{color:#e9eef2}</style></head><body><div class="preview"><b>CSDN 阅读增强助手 v${version}</b><br>概览页：页面模式、净化命中、展开项、导出入口与运行状态；支持阅读 / 站点 / 设置四页。</div>${panel.outerHTML}${overlay.outerHTML}</body></html>`;
  fs.writeFileSync(path.resolve(__dirname, '../preview.html'), html.replace(/[ \t]+(?=\r?\n)/g, ''), 'utf8');
  console.log('已生成 csdn-enhance/preview.html');
  process.exit(0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
