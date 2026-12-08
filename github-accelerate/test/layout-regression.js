/**
 * Layout and scan regression:
 * - The launcher must stay outside React-managed page headers.
 * - Attribute churn must not trigger release rescans.
 * - The launcher must recover after a body replacement.
 */
'use strict';

const assert = require('assert');
const path = require('path');
const { JSDOM } = require(path.resolve(__dirname, '../../.tmp/node_modules/jsdom'));

const PAGE = `<!doctype html><html data-color-mode="dark"><body>
  <div class="AppHeader"><div class="AppHeader-globalBar"><button id="search">Search</button></div></div>
  <nav id="repoTabs"><a>Code</a><a>Issues</a></nav>
  <header id="pageHeader"><h1>mailab / cloud-mail</h1></header>
  <main>
    <section class="Box" data-test-selector="release-card">
      <a href="/mailab/cloud-mail/releases/tag/v1">v1</a>
      <details id="assets" open>
        <summary>Assets 2</summary>
        <ul id="assetList">
          <li class="Box-row"><a href="/mailab/cloud-mail/releases/download/v1/mail.zip">mail.zip</a></li>
          <li class="Box-row"><a href="/mailab/cloud-mail/releases/download/v1/mail.tar.gz">mail.tar.gz</a></li>
        </ul>
      </details>
    </section>
  </main>
</body></html>`;

const dom = new JSDOM(PAGE, {
  url: 'https://github.com/mailab/cloud-mail/releases/tag/v1',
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
global.GM_info = { script: { version: '1.5.13' } };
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

let detailsScans = 0;
const originalQuerySelectorAll = window.Document.prototype.querySelectorAll;
window.Document.prototype.querySelectorAll = function (selector) {
  if (selector === 'details') detailsScans++;
  return originalQuerySelectorAll.call(this, selector);
};

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

(async () => {
  values.set('ghBoost_settings', {
    refreshOnStart: false,
    showLauncher: true,
    showPageButtons: true,
    autoDownload: false,
    lastTab: 'overview'
  });

  delete require.cache[require.resolve('../github-accelerate.js')];
  require('../github-accelerate.js');
  await wait(700);

  const launcher = document.getElementById('ghb-launcher');
  assert.ok(launcher, 'launcher should exist');
  assert.strictEqual(launcher.parentNode, document.body, 'launcher must be mounted directly under body, outside React headers');
  assert.ok(!document.getElementById('pageHeader').contains(launcher), 'launcher must not be inserted into an arbitrary page header');
  assert.strictEqual(window.getComputedStyle(launcher).position, 'fixed', 'launcher should use the dedicated fixed portal');

  launcher.click();
  await wait(30);
  assert.ok(document.getElementById('ghb-panel').classList.contains('ghb-open'), 'launcher click should open the panel');
  assert.strictEqual(launcher.getAttribute('aria-expanded'), 'true', 'launcher should expose panel state');
  document.getElementById('ghb-panel-close').click();
  await wait(20);
  assert.ok(!document.getElementById('ghb-panel').classList.contains('ghb-open'), 'panel close should work');

  detailsScans = 0;
  await wait(900);
  assert.strictEqual(detailsScans, 0, 'idle pages must not keep rescanning');

  const link = document.querySelector('a[href*="/releases/download/"]');
  for (let i = 0; i < 100; i++) link.setAttribute('href', link.getAttribute('href') + '&n=' + i);
  await wait(600);
  assert.strictEqual(detailsScans, 0, 'href-only churn must not trigger a release scan');

  const nextBody = document.createElement('body');
  nextBody.innerHTML = '<div class="AppHeader"></div><header id="pageHeader2"><h1>repo</h1></header><main></main>';
  document.documentElement.replaceChild(nextBody, document.body);
  await wait(500);
  assert.ok(document.getElementById('ghb-launcher'), 'launcher should reattach after body replacement');
  assert.strictEqual(document.getElementById('ghb-launcher').parentNode, document.body, 'reattached launcher should stay body-level');

  console.log('Layout and scan regression: PASS');
  process.exit(0);
})().catch((error) => {
  console.error('Layout and scan regression: FAIL');
  console.error(error && error.stack || error);
  process.exit(1);
});
