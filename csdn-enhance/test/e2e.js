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
  menuHandlers.find((item) => item.label.includes('面板')).fn();
  await wait(40);
  assert.ok(document.getElementById('cse-panel'), 'panel should mount on demand');
  assert.strictEqual(document.getElementById('cse-panel').getAttribute('role'), 'dialog', 'panel should be a dialog');
  assert.ok(document.querySelectorAll('#cse-panel [data-setting]').length >= 20, 'all feature switches should render');
  assert.strictEqual(document.querySelectorAll('#cse-panel [data-tab]').length, 5, 'panel should expose five task tabs');
  assert.ok(document.querySelector('#cse-panel [data-page="overview"]'), 'overview page should exist');
  assert.ok(document.querySelector('#cse-panel [data-page="reading"]'), 'reading page should exist');
  assert.ok(document.querySelector('#cse-panel [data-page="site"]'), 'site page should exist');
  assert.ok(document.querySelector('#cse-panel [data-page="manage"]'), 'manage page should exist');
  assert.ok(document.querySelector('#cse-panel [data-page="about"]'), 'about page should exist');
  assert.ok(document.querySelector('#cse-overlay'), 'panel should mount a modal overlay');
  assert.strictEqual(document.querySelector('#cse-panel [data-kpi="route"]').textContent, '文章页', 'overview should show the current route');
  assert.strictEqual(document.querySelector('#cse-panel [data-kpi="export"]').textContent, '就绪', 'overview should show export readiness');
  document.querySelector('#cse-panel [data-go-tab="reading"]').click();
  assert.strictEqual(document.querySelector('#cse-panel [data-page="reading"]').hidden, false, 'quick action should switch to reading');
  assert.ok(document.querySelector('#cse-panel [data-page="reading"] [data-setting="expandCode"]'), 'reading page should include code expansion');
  const hideComments = document.querySelector('#cse-panel [data-setting="hideComments"]');
  hideComments.checked = true;
  hideComments.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.strictEqual(document.querySelector('#cse-panel [data-setting="expandComments"]').checked, false, 'hiding comments should disable comment expansion');
  document.querySelector('#cse-panel [data-tab="overview"]').click();
  assert.strictEqual(document.querySelector('#cse-panel [data-page="overview"]').hidden, false, 'overview tab should be selected by click');
  const activeTab = document.querySelector('#cse-panel [data-tab="overview"]');
  activeTab.focus();
  activeTab.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  assert.strictEqual(document.querySelector('#cse-panel [data-tab="reading"]').getAttribute('aria-selected'), 'true', 'arrow keys should move tab selection');
  document.querySelector('#cse-panel [data-tab="overview"]').click();

  const opener = document.createElement('button');
  document.body.appendChild(opener);
  opener.focus();
  menuHandlers.find((item) => item.label.includes('面板')).fn();
  await wait(40);
  const activeBeforeClose = document.activeElement;
  assert.ok(activeBeforeClose && document.getElementById('cse-panel').contains(activeBeforeClose), 'panel should take focus when reopened');
  document.querySelector('#cse-panel').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await wait(40);
  assert.strictEqual(document.getElementById('cse-panel'), null, 'Escape should close and remove the panel');
  assert.strictEqual(document.activeElement, opener, 'closing should restore the opener focus');
  menuHandlers.find((item) => item.label.includes('面板')).fn();
  await wait(40);
  document.querySelector('#cse-overlay').click();
  await wait(40);
  assert.strictEqual(document.getElementById('cse-panel'), null, 'overlay click should close and remove the panel');
  menuHandlers.find((item) => item.label.includes('面板')).fn();
  await wait(40);

  const cleanerToggle = document.querySelector('#cse-panel [data-setting="cleaner"]');
  cleanerToggle.checked = false;
  cleanerToggle.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.strictEqual(document.querySelector('#cse-panel [data-dirty]').hidden, false, 'unsaved changes should be visible');
  document.querySelector('#cse-panel [data-save]').click();
  await wait(100);
  assert.ok(!document.getElementById('cse-preload-style').textContent.includes('.toolbar-advert'), 'cleaner off should rebuild CSS');
  menuHandlers.find((item) => item.label.includes('面板')).fn();
  await wait(40);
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
  document.body.replaceChildren(document.createDocumentFragment());
  const replacementMain = document.createElement('main');
  replacementMain.id = 'mainBox';
  const replacementContent = document.createElement('div');
  replacementContent.id = 'article_content';
  replacementContent.innerHTML = '<p>replacement article</p>';
  replacementMain.appendChild(replacementContent);
  document.body.appendChild(replacementMain);
  const replacementTitle = document.createElement('h1');
  replacementTitle.id = 'articleContentId';
  replacementTitle.textContent = 'replacement title';
  replacementMain.prepend(replacementTitle);
  window.dispatchEvent(new window.PopStateEvent('popstate'));
  await wait(120);
  assert.strictEqual(document.querySelectorAll('.cse-comment-copy').length, 0, 'document replacement must leave no old injected UI');
  assert.strictEqual(document.querySelectorAll('#cse-export-button').length, 1, 'document replacement should remount one export button');

  values.set('csdn-enhance.settings.v2', { enabled: false });
  delete require.cache[require.resolve('../csdn-enhance.user.js')];
  const disabled = new JSDOM(PAGE, { url: 'https://blog.csdn.net/owner/article/details/2', runScripts: 'outside-only', pretendToBeVisual: true });
  assert.ok(disabled.window.document, 'disabled runtime fixture should initialize');
  document.dispatchEvent(new window.Event('visibilitychange'));
  assert.ok(!document.querySelector('.cse-comment-copy'), 'disabled runtime must not inject comment buttons');

  menuHandlers.find((item) => item.label.includes('面板')).fn();
  await wait(40);
  const toggleOff = document.querySelector('#cse-panel [data-setting="enabled"]');
  toggleOff.checked = false;
  document.querySelector('#cse-panel [data-save]').click();
  await wait(120);
  assert.strictEqual(document.getElementById('cse-preload-style'), null, 'disabled mode must remove the startup style element');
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
