/**
 * Route isolation and reversible resource behavior.
 * Run: node test/routes.js
 */
'use strict';

const assert = require('assert');
const path = require('path');
const { JSDOM } = require(path.resolve(__dirname, '../../.tmp/node_modules/jsdom'));

const SEARCH_PAGE = `<!doctype html><html><body>
  <div class="toolbar-advert">ad</div>
  <div class="cknow-mask">mask</div>
  <div class="mask-cover">cover</div>
  <div class="mask-cover-img">img</div>
  <main id="mainBox" style="width:1200px"></main>
</body></html>`;

const RESOURCE_PAGE = `<!doctype html><html><body>
  <div class="toolbar-advert">ad</div>
  <div class="simple-ad-slot">slot</div>
  <div class="passport-login-container">login</div>
  <div id="addAdBox">sidebar ad</div>
  <div class="resource-desc" style="max-height:40px">resource intro</div>
  <label class="unfold-font">展开</label>
  <div class="csdn-side-toolbar">toolbar</div>
</body></html>`;

function boot(html, url) {
  const dom = new JSDOM(html, { url, runScripts: 'outside-only', pretendToBeVisual: true });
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
  global.GM_getValue = (key, fallback) => values.has(key) ? values.get(key) : fallback;
  global.GM_setValue = (key, value) => values.set(key, value);
  const menus = [];
  global.GM_registerMenuCommand = (label, fn) => { menus.push({ label, fn }); return menus.length; };
  global.GM_setClipboard = (value) => { dom.clipboard = value; };
  delete require.cache[require.resolve('../csdn-enhance.user.js')];
  require('../csdn-enhance.user.js');
  dom.menus = menus;
  dom.values = values;
  return dom;
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

(async () => {
  boot(SEARCH_PAGE, 'https://so.csdn.net/so/search?q=test');
  await wait(350);
  assert.ok(document.getElementById('cse-preload-style'), 'search page should mount startup style');
  assert.strictEqual(document.querySelectorAll('.mask-cover, .mask-cover-img, .cknow-mask').length, 3, 'search masks should be hidden without deleting host nodes');
  assert.strictEqual(document.querySelectorAll('[data-cse-hidden="1"]').length, 3, 'search masks should be marked');
  const searchCss = document.getElementById('cse-preload-style').textContent;
  assert.ok(!searchCss.includes('max-width: 1000px'), 'search page must not inherit article reading width');
  assert.ok(!searchCss.includes('.recommend-box'), 'search page must not inherit article recommendation rules');

  global.window.close();
  const resourceDom = boot(RESOURCE_PAGE, 'https://download.csdn.net/download/example');
  await wait(350);
  assert.ok(document.getElementById('cse-preload-style'), 'resource page should mount startup style');
  assert.ok(document.getElementById('cse-preload-style').textContent.includes('#addAdBox'), 'resource CSS should contain ad boxes');
  assert.strictEqual(document.querySelector('.resource-desc').style.maxHeight, 'none', 'resource intro should be expanded');
  assert.ok(document.querySelector('label.unfold-font').getAttribute('data-cse-resource-hidden') === '1', 'resource unfold label should be hidden reversibly');
  assert.ok(document.querySelectorAll('[data-cse-resource-hidden="1"]').length >= 1, 'resource sidebar targets should be marked, not deleted');
  const resourceLabel = document.querySelector('label.unfold-font');
  const beforeDisplay = resourceLabel.style.display;
  const panelHandler = resourceDom.menus.find((item) => item.label.includes('面板'));
  panelHandler.fn();
  await wait(40);
  const disableToggle = document.querySelector('#cse-panel [data-setting="enabled"]');
  disableToggle.checked = false;
  disableToggle.dispatchEvent(new window.Event('change', { bubbles: true }));
  document.querySelector('#cse-panel [data-save]').click();
  await wait(120);
  assert.strictEqual(resourceLabel.style.display, '', 'disabling should restore the original resource label display');
  assert.strictEqual(resourceLabel.getAttribute('data-cse-resource-hidden'), null, 'disabling should clear resource hidden marks');

  console.log('Route regression: PASS');
  process.exit(0);
})().catch((error) => {
  console.error('Route regression: FAIL');
  console.error(error && error.stack || error);
  process.exit(1);
});
