/**
 * Route lifecycle, panel, and mutation-storm regression.
 * Run: node test/e2e.js
 */
'use strict';

const assert = require('assert');
const path = require('path');
const { JSDOM } = require(path.resolve(__dirname, '../../.tmp/node_modules/jsdom'));

const PAGE = `<!doctype html><html data-color-mode="dark"><body>
  <div class="toolbar-advert">ad</div>
  <h1 id="articleContentId">导出示例</h1>
  <main id="mainBox"><div id="article_content">
    <p>Hello <strong>CSDN</strong></p><img src="/img/a.png" alt="封面">
    <pre class="set-code-hide"><code class="language-js">console.log(1)</code><button class="hljs-button">复制代码</button></pre>
  </div></main>
</body></html>`;

const dom = new JSDOM(PAGE, {
  url: 'https://blog.csdn.net/owner/article/details/1',
  runScripts: 'outside-only',
  pretendToBeVisual: true
});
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
window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });

const values = new Map();
let menuHandlers = [];
global.GM_getValue = (key, fallback) => values.has(key) ? values.get(key) : fallback;
global.GM_setValue = (key, value) => values.set(key, value);
global.GM_registerMenuCommand = (label, fn) => { menuHandlers.push({ label, fn }); return menuHandlers.length; };
global.GM_setClipboard = () => {};

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

(async () => {
  values.set('csdn-enhance.settings.v2', {});
  delete require.cache[require.resolve('../csdn-enhance.user.js')];
  require('../csdn-enhance.user.js');
  await wait(500);

  assert.ok(document.getElementById('cse-preload-style'), 'startup style should exist');
  const exportButton = document.getElementById('cse-export-button');
  assert.ok(exportButton, 'export button should exist');
  assert.strictEqual(document.querySelectorAll('#cse-export-button').length, 1, 'export button must be idempotent');
  assert.ok(document.getElementById('cse-preload-style').textContent.includes('.toolbar-advert'), 'article CSS should include cleanup');
  assert.ok(!document.querySelector('pre').classList.contains('set-code-hide'), 'collapsed code should be expanded');

  const panelHandler = menuHandlers.find((item) => item.label.includes('面板'));
  assert.ok(panelHandler, 'manager menu should expose panel');
  panelHandler.fn();
  await wait(40);
  assert.ok(document.getElementById('cse-panel'), 'panel should mount on demand');
  assert.strictEqual(document.getElementById('cse-panel').getAttribute('role'), 'dialog', 'panel should be a dialog');
  assert.ok(document.querySelectorAll('#cse-panel [data-setting]').length >= 20, 'all feature switches should render');

  const cleanerToggle = document.querySelector('#cse-panel [data-setting="cleaner"]');
  cleanerToggle.checked = false;
  document.querySelector('#cse-panel [data-save]').click();
  await wait(100);
  assert.ok(!document.getElementById('cse-preload-style').textContent.includes('.toolbar-advert'), 'cleaner off should rebuild CSS');
  document.querySelector('#cse-panel [data-setting="cleaner"]').checked = true;
  document.querySelector('#cse-panel [data-save]').click();
  await wait(100);
  assert.ok(document.getElementById('cse-preload-style').textContent.includes('.toolbar-advert'), 'cleaner on should restore CSS');

  const beforeButtons = document.querySelectorAll('.hljs-button').length;
  for (let i = 0; i < 80; i++) document.body.appendChild(document.createElement('div'));
  await wait(300);
  assert.strictEqual(document.querySelectorAll('.hljs-button').length, beforeButtons, 'DOM churn must not duplicate host nodes');

  assert.ok(document.getElementById('cse-preload-style').textContent.includes('max-width: 1000px'), 'article layout should be present');
  window.history.pushState({}, '', '/so/search?q=route-test');
  await wait(180);
  const searchCss = document.getElementById('cse-preload-style').textContent;
  assert.ok(!searchCss.includes('max-width: 1000px'), 'search route must drop article layout');
  assert.ok(!searchCss.includes('.hljs-button'), 'search route must drop article code CSS');
  assert.strictEqual(document.querySelectorAll('#cse-export-button').length, 0, 'route change must remove export button');

  values.set('csdn-enhance.settings.v2', { enabled: false });
  delete require.cache[require.resolve('../csdn-enhance.user.js')];
  const disabled = new JSDOM(PAGE, { url: 'https://blog.csdn.net/owner/article/details/2', runScripts: 'outside-only', pretendToBeVisual: true });
  assert.ok(disabled.window.document, 'disabled runtime fixture should initialize');
  document.dispatchEvent(new window.Event('visibilitychange'));
  assert.ok(!document.querySelector('.cse-comment-copy'), 'disabled runtime must not inject comment buttons');

  const toggleOff = document.querySelector('#cse-panel [data-setting="enabled"]');
  toggleOff.checked = false;
  document.querySelector('#cse-panel [data-save]').click();
  await wait(120);
  assert.strictEqual(document.getElementById('cse-preload-style').textContent, '', 'disabled mode must remove all startup CSS');
  assert.ok(!document.documentElement.classList.contains('cse-html'), 'disabled mode must remove the CSS scope class');
  assert.strictEqual(document.querySelectorAll('[data-cse-hidden], [data-cse-resource-hidden]').length, 0, 'disabled mode must clear reversible marks');
  assert.strictEqual(document.querySelectorAll('.hljs-button[data-cse-managed-copy]').length, 0, 'disabled mode must release managed copy buttons');

  console.log('CSDN e2e: PASS');
  process.exit(0);
})().catch((error) => {
  console.error('CSDN e2e: FAIL');
  console.error(error && error.stack || error);
  process.exit(1);
});
