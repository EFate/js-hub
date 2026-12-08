/**
 * CSDN end-to-end flow: route recognition, open panel, export, and scan idempotence.
 * Run: node test/e2e.js
 */
'use strict';

const assert = require('assert');
const path = require('path');
const { JSDOM } = require(path.resolve(__dirname, '../../.tmp/node_modules/jsdom'));

const PAGE = `<!doctype html><html data-color-mode="dark"><body>
  <h1 id="articleContentId">导出示例</h1>
  <div id="article_content">
    <p>Hello <strong>CSDN</strong></p><img src="/img/a.png" alt="封面">
    <pre class="set-code-hide"><code>console.log(1)</code><button class="hljs-button">复制代码</button></pre>
  </div>
</body></html>`;

const dom = new JSDOM(PAGE, { url: 'https://blog.csdn.net/owner/article/details/1', runScripts: 'outside-only', pretendToBeVisual: true });
const { window } = dom;
global.window = window;
global.document = window.document;
global.location = window.location;
global.Blob = window.Blob;
global.URL = window.URL;
global.URL.createObjectURL = () => 'blob:csdn-export';
global.URL.revokeObjectURL = () => {};
global.requestAnimationFrame = window.requestAnimationFrame.bind(window);
global.cancelAnimationFrame = window.cancelAnimationFrame.bind(window);
global.MutationObserver = window.MutationObserver;
global.HTMLElement = window.HTMLElement;
global.Node = window.Node;
global.Element = window.Element;
Object.defineProperty(global, 'navigator', { configurable: true, value: window.navigator });
window.matchMedia = window.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {} }));

const values = new Map();
let menuHandlers = [];
global.GM_getValue = (key, fallback) => values.has(key) ? values.get(key) : fallback;
global.GM_setValue = (key, value) => values.set(key, value);
global.GM_registerMenuCommand = (label, fn) => { menuHandlers.push({ label, fn }); return menuHandlers.length; };
global.GM_setClipboard = () => {};
global.GM_addStyle = (css) => {
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);
};

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

(async () => {
  values.set('csdn-enhance.settings.v1', {});
  delete require.cache[require.resolve('../csdn-enhance.user.js')];
  require('../csdn-enhance.user.js');
  await wait(500);

  const exportButton = document.getElementById('cse-export-button');
  assert.ok(exportButton, 'export button should exist');
  assert.ok(exportButton.textContent.includes('MD'), 'export button should be visible');
  assert.ok(document.getElementById('cse-preload-style'), 'startup style should exist');
  assert.strictEqual(document.querySelectorAll('#cse-export-button').length, 1, 'export button must be idempotent');
  assert.strictEqual(document.querySelector('.hljs-button').getAttribute('data-cse-copy'), '1', 'copy button should be marked');

  const panelHandler = menuHandlers.find((item) => item.label.includes('面板'));
  assert.ok(panelHandler, 'manager menu should expose panel');
  panelHandler.fn();
  await wait(30);
  assert.ok(document.getElementById('cse-panel'), 'panel should mount on demand');
  assert.ok(document.getElementById('cse-overlay'), 'overlay should mount');
  assert.ok(document.querySelector('#cse-panel [data-tab="overview"]'), 'overview tab should exist');
  assert.ok(document.querySelector('#cse-panel [data-tab="reading"]'), 'reading tab should exist');
  assert.ok(document.querySelector('#cse-panel [data-tab="site"]'), 'site tab should exist');
  assert.ok(document.querySelector('#cse-panel [data-tab="settings"]'), 'settings tab should exist');
  assert.ok(document.querySelectorAll('#cse-panel .cse-setting input[type="checkbox"]').length >= 21, 'all feature and layout switches should render');
  assert.ok(document.querySelector('#cse-panel .cse-page-tag'), 'page mode tag should render');
  assert.strictEqual(document.querySelectorAll('#cse-panel [data-tab]').length, 4, 'panel should have exactly four tabs');
  assert.strictEqual(document.querySelectorAll('#cse-panel [data-page]').length, 4, 'panel should have exactly four pages');

  const readingTab = document.querySelector('#cse-panel [data-tab="reading"]');
  readingTab.click();
  const cleanerToggle = document.querySelector('#cse-panel [data-setting="cleaner"]');
  cleanerToggle.checked = false;
  document.querySelector('#cse-panel [data-save]').click();
  await wait(30);
  assert.ok(!document.getElementById('cse-preload-style').textContent.includes('.toolbar-advert'), 'cleaner off should rebuild startup CSS without purifier');
  cleanerToggle.checked = true;
  document.querySelector('#cse-panel [data-save]').click();
  await wait(30);
  assert.ok(document.getElementById('cse-preload-style').textContent.includes('.toolbar-advert'), 'cleaner on should restore purifier CSS');

  let downloadName = '';
  let markdown = '';
  const downloadObserver = new window.MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node.nodeType === 1 && node.tagName === 'A' && node.download) downloadName = node.download;
      }
    }
  });
  downloadObserver.observe(document.body, { childList: true, subtree: true });
  const originalCreate = global.URL.createObjectURL;
  global.URL.createObjectURL = (blob) => {
    markdown = blob;
    blob.text().then((value) => { markdown = value; });
    return originalCreate(blob);
  };
  exportButton.click();
  await wait(30);
  await wait(20);
  downloadObserver.disconnect();
  assert.ok(downloadName.endsWith('.md'), 'export should trigger a .md download');
  assert.ok(markdown.startsWith('# 导出示例'), 'export should include the article title');
  assert.ok(markdown.includes('Hello **CSDN**'), 'export should preserve inline formatting');
  assert.ok(markdown.includes('![封面]'), 'export should preserve images');

  const before = document.querySelectorAll('#cse-export-button').length;
  for (let i = 0; i < 60; i++) document.body.appendChild(document.createElement('div'));
  await wait(400);
  assert.strictEqual(document.querySelectorAll('#cse-export-button').length, before, 'DOM churn must not duplicate the export button');

  Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
  document.dispatchEvent(new window.Event('visibilitychange'));
  const beforeHidden = document.querySelectorAll('.hljs-button[data-cse-copy="1"]').length;
  document.body.appendChild(document.createElement('pre')).className = 'set-code-hide';
  await wait(200);
  assert.strictEqual(document.querySelectorAll('.hljs-button[data-cse-copy="1"]').length, beforeHidden, 'hidden page should not scan additions');

  Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
  document.dispatchEvent(new window.Event('visibilitychange'));
  await wait(250);

  const routeBefore = document.getElementById('cse-preload-style').textContent;
  window.history.pushState({}, '', '/so/search?q=route-test');
  document.dispatchEvent(new window.Event('soft-nav:end'));
  await wait(250);
  const routeAfter = document.getElementById('cse-preload-style').textContent;
  assert.ok(routeBefore.includes(':where(.toolbar-advert'), 'article route should install common purifier');
  assert.ok(!routeAfter.includes('.hljs-button'), 'search route must drop article-only CSS');
  assert.strictEqual(document.querySelectorAll('#cse-export-button').length, 0, 'route change must remove the article export button');

  console.log('CSDN e2e: PASS');
  process.exit(0);
})().catch((error) => {
  console.error('CSDN e2e: FAIL');
  console.error(error && error.stack || error);
  process.exit(1);
});
