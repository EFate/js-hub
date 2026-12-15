/**
 * Real Release asset regression:
 * - HGHubX v3.8.2: x64/arm64/arm32, HAP, portable zip, metadata folding.
 * - Arke v0.13.1: default x64 packages must outrank arm64; minisig/sha256/pdb folded.
 * - macOS Intel defaults to x64; universal sorts between x64 and arm64.
 * - Release list cards without a tag link still sort; download-count UI is skipped.
 * Run: node test/release-assets.js
 */
'use strict';

const assert = require('assert');
const path = require('path');
const { spawnSync } = require('child_process');

const HG_ASSETS = [
  'HGhubX_3.8.2_amd64.deb', 'HGhubX_3.8.2_arm.apk', 'HGhubX_3.8.2_arm64.apk',
  'HGhubX_3.8.2_ios.ipa', 'HGhubX_3.8.2_ohos_arm64_unsigned.hap',
  'HGhubX_3.8.2_universal.app.tar.gz', 'HGhubX_3.8.2_universal.dmg',
  'HGhubX_3.8.2_x64-setup.exe', 'HGhubX_3.8.2_x64_portable.zip',
  'HGhubX_3.8.2_x86_64.apk', 'HGhubX_3.8.2_x86_64.rpm',
  'latest.json', 'SHA256SUMS.txt'
];

const ARKE_ASSETS = [
  'arke-0.13.1-arm64-setup.exe', 'arke-0.13.1-arm64-setup.exe.minisig', 'arke-0.13.1-arm64-setup.exe.sha256',
  'arke-0.13.1-arm64.exe', 'arke-0.13.1-arm64.exe.minisig', 'arke-0.13.1-arm64.exe.sha256',
  'arke-0.13.1-arm64.pdb', 'arke-0.13.1-changelog.zh-CN.md', 'arke-0.13.1-changelog.zh-CN.md.minisig',
  'arke-0.13.1-changelog.zh-TW.md', 'arke-0.13.1-changelog.zh-TW.md.minisig', 'arke-0.13.1-notes.md',
  'arke-0.13.1-notes.md.minisig', 'arke-0.13.1-setup.exe', 'arke-0.13.1-setup.exe.minisig',
  'arke-0.13.1-setup.exe.sha256', 'arke-0.13.1.exe', 'arke-0.13.1.exe.minisig', 'arke-0.13.1.exe.sha256',
  'arke-0.13.1.pdb', 'arke-arm64-setup.exe', 'arke-arm64-setup.exe.minisig', 'arke-arm64-setup.exe.sha256',
  'arke-arm64.exe', 'arke-arm64.exe.minisig', 'arke-arm64.exe.sha256', 'arke-setup.exe',
  'arke-setup.exe.minisig', 'arke-setup.exe.sha256', 'arke.exe', 'arke.exe.minisig', 'arke.exe.sha256',
  'install.sh', 'install.sh.minisig', 'install.sh.sha256', 'THIRD_PARTY_LICENSES.md'
];

const scenario = process.argv[2];

async function runScenario(name) {
  if (name === 'hg') return testHg();
  if (name === 'arke') return testArke();
  if (name === 'mac-intel') return testMacIntel();
  if (name === 'no-tag') return testNoTag();
  if (name === 'edge-cases') return testEdgeCases();
  if (name === 'async-arm64') return testAsyncArm64();
  if (name === 'webgl-arm64') return testWebglArm64();
  if (name === 'tag-links') return testTagLinks();
  if (name === 'ipad') return testIpad();
  throw new Error('unknown scenario: ' + name);
}

function boot({ url, names, ua, platform, tagLink = true, downloadBase, tagHref, userAgentData, maxTouchPoints, renderer }) {
  const { JSDOM } = require(path.resolve(__dirname, '../../.tmp/node_modules/jsdom'));
  const base = downloadBase || url.replace('/releases/tag/', '/releases/download/');
  const items = names.map((fileName, index) =>
    '<li class="Box-row" id="asset-' + index + '"><a href="' + base + '/' + encodeURIComponent(fileName) + '">' + fileName + '</a></li>'
  ).join('');
  let releaseHeader = '<h2>release</h2>';
  if (tagLink === 'duplicate') {
    const tagUrl = tagHref || url;
    releaseHeader = '<a href="' + tagUrl + '">release</a><a href="' + tagUrl + '">tag badge</a>' +
      '<div class="markdown-body"><a href="/other/repo/releases/tag/old">old</a></div>';
  } else if (tagLink) {
    releaseHeader = '<a href="' + (tagHref || url) + '">release</a>';
  }
  const page = '<!doctype html><html data-color-mode="dark"><body><main>' +
    '<section class="Box" data-test-selector="release-card">' +
    releaseHeader +
    '<details id="assets" open><summary>Assets ' + names.length + '</summary><ul id="assetList">' +
    items + '</ul></details></section></main></body></html>';

  const dom = new JSDOM(page, {
    url,
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    resources: { userAgent: ua }
  });
  const { window } = dom;
  Object.defineProperty(window.navigator, 'platform', { configurable: true, value: platform });
  Object.defineProperty(window.navigator, 'userAgentData', { configurable: true, value: userAgentData });
  if (maxTouchPoints != null) {
    Object.defineProperty(window.navigator, 'maxTouchPoints', { configurable: true, value: maxTouchPoints });
  }
  if (renderer) {
    window.WebGLRenderingContext = global.WebGLRenderingContext = function WebGLRenderingContext() {};
    window.HTMLCanvasElement.prototype.getContext = () => ({
      RENDERER: 1,
      getExtension(name) {
        if (name === 'WEBGL_debug_renderer_info') return { UNMASKED_RENDERER_WEBGL: 2 };
        if (name === 'WEBGL_lose_context') return { loseContext() {} };
        return null;
      },
      getParameter: () => renderer
    });
  }
  window.matchMedia = window.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {} }));

  global.window = window;
  global.document = window.document;
  global.location = window.location;
  Object.defineProperty(global, 'navigator', { configurable: true, value: window.navigator });
  global.Blob = window.Blob;
  global.URL = window.URL;
  global.requestAnimationFrame = window.requestAnimationFrame.bind(window);
  global.cancelAnimationFrame = window.cancelAnimationFrame.bind(window);
  global.MutationObserver = window.MutationObserver;
  global.HTMLElement = window.HTMLElement;
  global.Node = window.Node;

  const values = new Map();
  values.set('ghBoost_settings', {
    refreshOnStart: false,
    showLauncher: true,
    showPageButtons: false,
    autoDownload: false,
    lastTab: 'overview'
  });
  global.GM_info = { script: { version: '1.5.14' } };
  global.GM_getValue = (key, fallback) => values.has(key) ? values.get(key) : fallback;
  global.GM_setValue = (key, value) => values.set(key, value);
  global.GM_deleteValue = (key) => values.delete(key);
  global.GM_addStyle = () => {};
  global.GM_registerMenuCommand = () => 1;
  global.GM_unregisterMenuCommand = () => {};
  global.GM_xmlhttpRequest = (opt) => {
    setTimeout(() => {
      if (opt.onload) opt.onload({ status: 200, responseText: '{}', response: {}, responseHeaders: '', finalUrl: opt.url });
    }, 0);
    return { abort() {} };
  };

  const scriptPath = path.resolve(__dirname, '../github-accelerate.js');
  delete require.cache[require.resolve(scriptPath)];
  require(scriptPath);
  return { dom, names };
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(fn, message, timeout = 6000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (fn()) return;
    await wait(50);
  }
  throw new Error(message);
}

const assetRows = () => Array.from(document.querySelectorAll('#assetList li'))
  .filter((row) => row.querySelector('a[href*="/releases/download/"]'));

const mainRows = () => assetRows().filter((row) => !row.closest('.gh-meta-files-wrapper'));

function fileNameOf(row) {
  const link = row.querySelector('a[href*="/releases/download/"]');
  return decodeURIComponent((link.getAttribute('href') || '').split('/').pop());
}

function rowByName(name) {
  return assetRows().find((row) => fileNameOf(row) === name);
}

const platformTag = (row) => {
  const el = row && row.querySelector('.gh-platform-tag');
  return el ? el.textContent.trim() : '';
};

const archTag = (row) => {
  const el = row && row.querySelector('.gh-arch-tag');
  return el ? el.textContent.trim() : '';
};

async function waitReady(expectedCount) {
  await waitFor(() => {
    const details = document.getElementById('assets');
    const sig = details && details.dataset.ghSortSig;
    const rows = assetRows();
    return !!(sig
      && document.querySelector('.gh-os-select')
      && document.querySelector('.gh-arch-select')
      && rows.length === expectedCount
      && rows.every((row) => row.dataset.ghSortSig === sig));
  }, 'release rows should be sorted and tagged');
}

function choose(selector, value) {
  const select = document.querySelector(selector);
  assert.ok(select, selector + ' should exist');
  select.value = value;
  select.dispatchEvent(new window.Event('change', { bubbles: true }));
}

async function testHg() {
  boot({
    url: 'https://github.com/zxsos/HGhubX/releases/tag/v3.8.2',
    names: HG_ASSETS,
    ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
    platform: 'Win32'
  });
  await waitReady(HG_ASSETS.length);

  const osSelect = document.querySelector('.gh-os-select');
  assert.deepStrictEqual(Array.from(osSelect.options).map((o) => o.value),
    ['windows', 'mac', 'harmony', 'linux', 'android', 'ios'], 'main OS options should stay the six mainstream platforms');
  assert.strictEqual(osSelect.value, 'windows');
  assert.strictEqual(document.querySelector('.gh-arch-select').value, 'x86_64');

  const order = mainRows().map(fileNameOf);
  assert.deepStrictEqual(order.slice(0, 2),
    ['HGhubX_3.8.2_x64-setup.exe', 'HGhubX_3.8.2_x64_portable.zip'],
    'Windows x64 installer and portable zip should lead the list');

  const setup = rowByName('HGhubX_3.8.2_x64-setup.exe');
  assert.strictEqual(platformTag(setup), 'Win');
  assert.strictEqual(archTag(setup), 'x64');
  assert.ok(setup.classList.contains('gh-group-win'));

  const portable = rowByName('HGhubX_3.8.2_x64_portable.zip');
  assert.strictEqual(platformTag(portable), 'Win', 'portable zip should be recognized as Windows');
  assert.strictEqual(archTag(portable), 'x64');

  const hap = rowByName('HGhubX_3.8.2_ohos_arm64_unsigned.hap');
  assert.strictEqual(platformTag(hap), '鸿蒙');
  assert.strictEqual(archTag(hap), 'arm64');
  assert.ok(hap.classList.contains('gh-group-harmony'));
  assert.ok(!hap.closest('.gh-meta-files-wrapper'));

  assert.strictEqual(platformTag(rowByName('HGhubX_3.8.2_universal.dmg')), 'Mac');
  assert.strictEqual(archTag(rowByName('HGhubX_3.8.2_universal.dmg')), 'universal');
  assert.strictEqual(platformTag(rowByName('HGhubX_3.8.2_x86_64.apk')), 'Android');
  assert.strictEqual(archTag(rowByName('HGhubX_3.8.2_x86_64.apk')), 'x64');
  assert.strictEqual(archTag(rowByName('HGhubX_3.8.2_arm64.apk')), 'arm64');
  assert.strictEqual(archTag(rowByName('HGhubX_3.8.2_arm.apk')), 'arm32', '_arm.apk must parse as arm32');

  const metaNames = Array.from(document.querySelectorAll('#assetList .gh-meta-files-wrapper li')).map(fileNameOf);
  assert.deepStrictEqual(metaNames.sort(), ['SHA256SUMS.txt', 'latest.json']);
  assert.ok(document.querySelector('.gh-meta-files-wrapper summary').textContent.includes('2'));
  assert.strictEqual(document.querySelectorAll('.gh-meta-files-wrapper .gh-os-select, .gh-meta-files-wrapper .gh-fetch-dl-btn').length, 0,
    'metadata wrapper must not be reprocessed as an assets box');

  choose('.gh-os-select', 'android');
  await wait(120);
  const androidOrder = mainRows().map(fileNameOf);
  assert.deepStrictEqual(androidOrder.slice(0, 3),
    ['HGhubX_3.8.2_x86_64.apk', 'HGhubX_3.8.2_arm64.apk', 'HGhubX_3.8.2_arm.apk'],
    'Android selection should put x64 match first, then arm64, then arm32');
  assert.ok(androidOrder.indexOf('HGhubX_3.8.2_x64-setup.exe') > 2,
    'current Android group should stay ahead of non-current Windows group');
  assert.ok(androidOrder.indexOf('HGhubX_3.8.2_ohos_arm64_unsigned.hap')
    < androidOrder.indexOf('HGhubX_3.8.2_ios.ipa'),
    'non-current groups should follow the platform priority order');

  // 模拟 React 用新节点替换同一 href 的资产行：新节点必须重新获得标签和分组。
  choose('.gh-os-select', 'windows');
  await wait(120);
  const oldRow = rowByName('HGhubX_3.8.2_x64-setup.exe');
  const newRow = document.createElement('li');
  newRow.className = 'Box-row';
  newRow.id = 'rerendered-row';
  newRow.innerHTML = '<a href="/zxsos/HGhubX/releases/download/v3.8.2/HGhubX_3.8.2_x64-setup.exe">HGhubX_3.8.2_x64-setup.exe</a>';
  oldRow.replaceWith(newRow);
  await waitFor(() => {
    const row = document.getElementById('rerendered-row');
    return row && platformTag(row) === 'Win' && archTag(row) === 'x64'
      && row.classList.contains('gh-group-win') && row.dataset.ghSortSig;
  }, 'host re-render should restore tags and group style');
  assert.strictEqual(fileNameOf(mainRows()[0]), 'HGhubX_3.8.2_x64-setup.exe');
}

async function testArke() {
  boot({
    url: 'https://github.com/Koimsurai/Arke/releases/tag/v0.13.1',
    names: ARKE_ASSETS,
    ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
    platform: 'Win32'
  });
  await waitReady(ARKE_ASSETS.length);

  const windows = mainRows().filter((row) => row.classList.contains('gh-group-win'));
  const winOrder = windows.map(fileNameOf);
  assert.deepStrictEqual(winOrder.slice(0, 4),
    ['arke-0.13.1-setup.exe', 'arke-setup.exe', 'arke-0.13.1.exe', 'arke.exe'],
    'unlabelled desktop installers should default ahead of explicit arm64 builds on x64');
  assert.ok(winOrder.slice(4).every((name) => name.includes('-arm64')), 'explicit arm64 builds should follow default x64 packages');
  for (const row of windows.slice(0, 4)) {
    assert.strictEqual(archTag(row), '', 'unlabelled default package should not claim an explicit arch');
  }
  for (const row of windows.slice(4)) {
    assert.strictEqual(archTag(row), 'arm64', 'arm64 packages should carry an explicit arm64 tag');
  }

  const metaRows = Array.from(document.querySelectorAll('#assetList .gh-meta-files-wrapper li'));
  assert.strictEqual(metaRows.length, 23, 'all minisig/sha256/pdb files should fold into metadata');
  assert.ok(metaRows.every((row) => /\.(?:minisig|sha256|pdb)$/.test(fileNameOf(row))));
  assert.ok(!rowByName('arke-0.13.1-arm64-setup.exe.minisig').classList.contains('gh-group-win'));
  assert.ok(rowByName('arke-0.13.1-arm64-setup.exe.minisig').closest('.gh-meta-files-wrapper'));

  const docs = mainRows().filter((row) => row.classList.contains('gh-group-docs'));
  assert.deepStrictEqual(docs.map(fileNameOf).sort(),
    ['THIRD_PARTY_LICENSES.md', 'arke-0.13.1-changelog.zh-CN.md', 'arke-0.13.1-changelog.zh-TW.md', 'arke-0.13.1-notes.md', 'install.sh']);
  assert.ok(docs.every((row) => platformTag(row) === '' && archTag(row) === ''),
    'docs/scripts should not be tagged as an OS or CPU architecture');
  assert.ok(mainRows().findIndex((row) => fileNameOf(row) === 'install.sh') > mainRows().findIndex((row) => fileNameOf(row) === 'arke.exe'));
}

async function testMacIntel() {
  boot({
    url: 'https://github.com/owner/repo/releases/tag/v1',
    names: ['tool-arm64.dmg', 'tool-universal.dmg', 'tool-x64.dmg', 'tool-arm64.zip', 'tool-setup.exe'],
    ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120 Safari/537.36',
    platform: 'MacIntel'
  });
  await waitReady(5);

  assert.strictEqual(document.querySelector('.gh-os-select').value, 'mac');
  assert.strictEqual(document.querySelector('.gh-arch-select').value, 'x86_64', 'MacIntel should not default to arm64');
  const order = mainRows().map(fileNameOf);
  assert.deepStrictEqual(order.slice(0, 3), ['tool-x64.dmg', 'tool-universal.dmg', 'tool-arm64.dmg']);
  assert.strictEqual(archTag(rowByName('tool-universal.dmg')), 'universal');
}

async function testNoTag() {
  boot({
    url: 'https://github.com/owner/repo/releases',
    names: ['tool-arm64.exe', 'tool-setup.exe', 'latest.json'],
    ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
    platform: 'Win32',
    tagLink: false,
    downloadBase: 'https://github.com/owner/repo/releases/download/v1'
  });
  await waitReady(3);
  assert.deepStrictEqual(mainRows().map(fileNameOf), ['tool-setup.exe', 'tool-arm64.exe']);
  assert.ok(rowByName('latest.json').closest('.gh-meta-files-wrapper'));
  assert.strictEqual(document.querySelectorAll('.gh-fetch-dl-btn').length, 0,
    'download-count API button should be skipped when a release tag cannot be resolved');
}

async function testEdgeCases() {
  const names = [
    'tool-1.0.tar.gz',
    'sources-1.0.tar.gz',
    'tool-1.0.tar.xz',
    'notes.md',
    'install-macos.sh',
    'tool-armv8a.apk',
    'tool-armv8l.apk',
    'tool-armv8-setup.exe',
    'tool-win64-setup.exe',
    'tool-portable.zip'
  ];
  boot({
    url: 'https://github.com/owner/repo/releases/tag/v1',
    names,
    ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
    platform: 'Win32'
  });
  await waitReady(names.length);

  assert.deepStrictEqual(mainRows().map(fileNameOf), [
    'tool-win64-setup.exe',
    'tool-portable.zip',
    'tool-armv8-setup.exe',
    'tool-armv8a.apk',
    'tool-armv8l.apk',
    'tool-1.0.tar.xz',
    'notes.md',
    'install-macos.sh',
    'tool-1.0.tar.gz',
    'sources-1.0.tar.gz'
  ]);
  assert.strictEqual(platformTag(rowByName('tool-armv8a.apk')), 'Android');
  assert.strictEqual(archTag(rowByName('tool-armv8a.apk')), 'arm64', 'armv8a should parse as arm64');
  assert.strictEqual(archTag(rowByName('tool-armv8l.apk')), 'arm32', 'armv8l should remain arm32');
  assert.strictEqual(platformTag(rowByName('tool-armv8-setup.exe')), 'Win');
  assert.strictEqual(archTag(rowByName('tool-armv8-setup.exe')), 'arm64');
  assert.strictEqual(platformTag(rowByName('tool-portable.zip')), 'Win');
  assert.strictEqual(archTag(rowByName('tool-portable.zip')), '', 'portable zip without arch should stay unlabelled');
  assert.strictEqual(platformTag(rowByName('tool-1.0.tar.gz')), '', 'generic source tarball should not claim a platform');
  assert.strictEqual(platformTag(rowByName('tool-1.0.tar.xz')), '');
  assert.ok(rowByName('install-macos.sh').classList.contains('gh-group-docs'), 'install scripts should sink with docs');
  assert.strictEqual(platformTag(rowByName('install-macos.sh')), '');
}

async function testAsyncArm64() {
  boot({
    url: 'https://github.com/owner/repo/releases/tag/v1',
    names: ['tool-arm64-setup.exe', 'tool-x64-setup.exe', 'tool-setup.exe'],
    ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
    platform: 'Win32',
    userAgentData: {
      platform: 'Windows',
      getHighEntropyValues: async () => ({ architecture: 'arm', bitness: '64' })
    }
  });
  await waitReady(3);
  await waitFor(() => document.querySelector('.gh-arch-select').value === 'arm64',
    'high-entropy hint should refine the detected architecture to arm64');
  await waitFor(() => fileNameOf(mainRows()[0]) === 'tool-arm64-setup.exe',
    'refined arm64 detection should reorder native ARM installer first');
  assert.deepStrictEqual(mainRows().map(fileNameOf),
    ['tool-arm64-setup.exe', 'tool-setup.exe', 'tool-x64-setup.exe']);
}

async function testTagLinks() {
  boot({
    url: 'https://github.com/owner/repo/releases',
    names: ['tool-arm64.exe', 'tool-setup.exe'],
    ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
    platform: 'Win32',
    tagLink: 'duplicate',
    tagHref: 'https://github.com/owner/repo/releases/tag/v1',
    downloadBase: 'https://github.com/owner/repo/releases/download/v1'
  });
  await waitReady(2);
  assert.ok(document.querySelector('.gh-fetch-dl-btn'),
    'duplicate links to the same release tag should still resolve the download-count button');
}

async function testWebglArm64() {
  boot({
    url: 'https://github.com/owner/repo/releases/tag/v1',
    names: ['tool-arm64.dmg', 'tool-x64.dmg'],
    ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
    platform: 'MacIntel',
    renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple GPU, Unspecified Version)'
  });
  await waitReady(2);
  await waitFor(() => document.querySelector('.gh-arch-select').value === 'arm64',
    'WebGL renderer fallback should refine Apple Silicon to arm64 when UA is frozen');
  await waitFor(() => fileNameOf(mainRows()[0]) === 'tool-arm64.dmg',
    'renderer-refined arm64 should rank the native macOS package first');
}
async function testIpad() {
  boot({
    url: 'https://github.com/owner/repo/releases/tag/v1',
    names: ['tool-setup.exe'],
    ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
    platform: 'MacIntel',
    maxTouchPoints: 5
  });
  await waitReady(1);
  assert.strictEqual(document.querySelector('.gh-os-select').value, 'ios',
    'iPadOS desktop-mode UA with touch points should be detected as iOS');
  assert.strictEqual(document.querySelector('.gh-arch-select').value, 'arm64');
}

if (!scenario) {
  const names = ['hg', 'arke', 'mac-intel', 'no-tag', 'edge-cases', 'async-arm64', 'webgl-arm64', 'tag-links', 'ipad'];
  let failed = false;
  for (const name of names) {
    const run = spawnSync(process.execPath, [__filename, name], { encoding: 'utf8', timeout: 30000 });
    if (run.status !== 0) {
      failed = true;
      console.error('[' + name + '] FAIL\n' + (run.stdout || '') + (run.stderr || ''));
    } else {
      console.log('[' + name + '] ' + String(run.stdout || '').trim());
    }
  }
  if (failed) process.exit(1);
  console.log('Release assets: PASS (' + names.join(', ') + ')');
  process.exit(0);
} else {
  runScenario(scenario)
    .then(() => {
      console.log('Release assets [' + scenario + ']: PASS');
      process.exit(0);
    })
    .catch((error) => {
      console.error('Release assets [' + scenario + ']: FAIL');
      console.error(error && error.stack || error);
      process.exit(1);
    });
}
