/**
 * HarmonyOS platform detection: HAP/HSP grouping, UA detection and manual switching.
 * Run: node test/platform-detection.js
 */
'use strict';

const assert = require('assert');
const path = require('path');
const { JSDOM } = require(path.resolve(__dirname, '../../.tmp/node_modules/jsdom'));

const PAGE = `<!doctype html><html data-color-mode="dark"><body>
  <main>
    <section class="Box" data-test-selector="release-card">
      <a href="/owner/repo/releases/tag/v1">v1</a>
      <details id="assets" open>
        <summary>Assets 6</summary>
        <ul id="assetList">
          <li id="win"><a href="/owner/repo/releases/download/v1/tool-win.exe">tool-win.exe</a></li>
          <li id="mac"><a href="/owner/repo/releases/download/v1/tool-mac.dmg">tool-mac.dmg</a></li>
          <li id="android"><a href="/owner/repo/releases/download/v1/tool.apk">tool.apk</a></li>
          <li id="hap"><a href="/owner/repo/releases/download/v1/Demo-arm64.hap">Demo-arm64.hap</a></li>
          <li id="hsp"><a href="/owner/repo/releases/download/v1/Demo.hsp">Demo.hsp</a></li>
          <li id="ohos"><a href="/owner/repo/releases/download/v1/HarmonyOS-tool.zip">HarmonyOS-tool.zip</a></li>
        </ul>
      </details>
    </section>
  </main>
</body></html>`;

const dom = new JSDOM(PAGE, {
  url: 'https://github.com/owner/repo/releases/tag/v1',
  runScripts: 'outside-only',
  pretendToBeVisual: true,
  resources: {
    userAgent: 'Mozilla/5.0 (Phone; HarmonyOS 5.0; ARM64) AppleWebKit/537.36 ArkWeb/5.0 Mobile'
  }
});
const { window } = dom;
global.window = window;
global.document = window.document;
global.location = window.location;
Object.defineProperty(global, 'navigator', {
  configurable: true,
  value: window.navigator
});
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
global.GM_addStyle = (css) => {
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);
};
global.GM_registerMenuCommand = () => 1;
global.GM_unregisterMenuCommand = () => {};
global.GM_xmlhttpRequest = (opt) => {
  setTimeout(() => {
    if (opt.onload) opt.onload({ status: 200, responseText: '{}', response: {}, responseHeaders: '', finalUrl: opt.url });
  }, 0);
  return { abort() {} };
};

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const ids = () => Array.from(document.querySelectorAll('#assetList > li')).map((row) => row.id);

function chooseOS(value) {
  const select = document.querySelector('.gh-os-select');
  if (select && select.value === value) return;
  assert.ok(select, 'OS selector should be injected');
  select.value = value;
  select.dispatchEvent(new window.Event('change', { bubbles: true }));
}

function waitForOrder(expected, attempt = 0) {
  if (JSON.stringify(ids()) === JSON.stringify(expected)) return Promise.resolve();
  if (attempt >= 10) return Promise.reject(new Error('unexpected order: ' + ids().join(',')));
  return wait(20).then(() => waitForOrder(expected, attempt + 1));
}

function waitForReleaseRender(attempt = 0) {
  const rows = ids();
  if (rows.length >= 6 && document.querySelector('.gh-os-select') && document.querySelectorAll('#assetList .ghb-dl-btn').length === 6) {
    return Promise.resolve();
  }
  if (attempt >= 20) throw new Error('release rows did not finish rendering: ' + rows.join(','));
  return wait(100).then(() => waitForReleaseRender(attempt + 1));
}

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
  await waitForReleaseRender();

  const osSelect = document.querySelector('.gh-os-select');
  assert.ok(osSelect, 'OS selector should be injected');
  assert.ok(Array.from(osSelect.options).some((option) => option.value === 'harmony'), 'HarmonyOS should be selectable');

  const harmonyFirst = ids().slice(0, 3);
  assert.deepStrictEqual(harmonyFirst, ['hap', 'hsp', 'ohos'], 'HarmonyOS UA should recommend Harmony packages first');
  assert.strictEqual(osSelect.value, 'harmony', 'HarmonyOS UA should select HarmonyOS by default');
  for (const id of ['hap', 'hsp', 'ohos']) {
    const row = document.getElementById(id);
    assert.ok(row.classList.contains('gh-group-harmony'), id + ' should use the HarmonyOS group style');
    const tag = row.querySelector('.gh-platform-tag');
    assert.ok(tag && tag.textContent === '鸿蒙', id + ' should have a HarmonyOS tag');
  }
  assert.strictEqual(document.querySelectorAll('#assetList .ghb-dl-btn').length, 6, 'all Release assets should keep a single mirror button');

  chooseOS('windows');
  await waitForOrder(['win', 'mac', 'hap', 'hsp', 'ohos', 'android']);
  const firstAfterWindows = ids()[0];
  chooseOS('harmony');
  await waitForOrder(['hap', 'hsp', 'ohos', 'win', 'mac', 'android']);
  assert.strictEqual(firstAfterWindows, 'win', 'manual Windows selection should move Windows first');
  assert.deepStrictEqual(ids().slice(0, 3), ['hap', 'hsp', 'ohos'], 'manual HarmonyOS selection should group all Harmony assets');

  await wait(400);
  assert.deepStrictEqual(ids().slice(0, 3), ['hap', 'hsp', 'ohos'], 'host rescans must keep the manual HarmonyOS selection');

  console.log('Platform detection: PASS (HAP, HSP, HarmonyOS UA, manual switch, injection)');
  process.exit(0);
})().catch((error) => {
  console.error('Platform detection: FAIL');
  console.error(error && error.stack || error);
  process.exit(1);
});
