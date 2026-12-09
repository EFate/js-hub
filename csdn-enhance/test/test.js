/**
 * CSDN reading enhancer regression: source contracts, DOM behaviors, and scan hygiene.
 * Run: node test/test.js
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require(path.resolve(__dirname, '../../.tmp/node_modules/jsdom'));

const SOURCE = fs.readFileSync(path.join(__dirname, '../csdn-enhance.user.js'), 'utf8');
const PAGE = `<!doctype html><html data-color-mode="dark"><body>
  <div class="toolbar-advert">ad</div>
  <div class="passport-login-container">login</div>
  <div class="article-copyright">copyright</div>
  <h1 id="articleContentId">测试文章</h1>
  <div id="article_content">
    <p>正文 <code>inline</code></p>
    <img id="formula" class="mathcode" alt="x^2 + 1" src="https://latex.csdn.net/eq?n=2x%2B1">
    <pre class="set-code-hide"><code class="language-js">const ok = true;</code><button class="hljs-button">复制</button></pre>
    <div class="toc">目录</div>
  </div>
  <div id="pcCommentBox"><div class="comment-list-box"><div class="comment-box"><div class="new-comment">这是评论内容</div></div></div>
  <button id="btnMoreComment">展开评论</button></div>
  <div class="imgViewDom"><div class="img-preview-opt-box"><button>工具</button></div></div>
</body></html>`;

const dom = new JSDOM(PAGE, {
  url: 'https://blog.csdn.net/owner/article/details/123',
  runScripts: 'outside-only',
  pretendToBeVisual: true
});

const values = new Map();
let clipboard = '';
global.GM_getValue = (key, fallback) => values.has(key) ? values.get(key) : fallback;
global.GM_setValue = (key, value) => values.set(key, value);
global.GM_registerMenuCommand = () => 1;
global.GM_setClipboard = (value) => { clipboard += value; };

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function bindDom(dom) {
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
  window.matchMedia = window.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {} }));
}

function sourceContract() {
  assert.ok(/const VERSION = '2\.0\.1';/.test(SOURCE), 'VERSION should be statically parseable');
  assert.ok(/@version\s+2\.0\.1/.test(SOURCE), 'Meta version should match');
  assert.ok(/version: '2\.0\.1'/.test(SOURCE), 'runtime META version should match');
  assert.ok(/classifyUrl/.test(SOURCE), 'route classifier should be explicit');
  assert.ok(/AD_SELECTORS/.test(SOURCE) && /buildRouteCss/.test(SOURCE), 'route-scoped selector policy should exist');
  assert.ok(/attributeFilter: \['class'\]/.test(SOURCE), 'code observer should filter attributes');
  assert.ok(/app\.invocation/.test(SOURCE), 'stale scan timers should be invalidated');
  assert.ok(/MAX_WAIT/.test(SOURCE) || /scanMaxWait/.test(SOURCE), 'scanner should have a max wait');
  assert.ok(/document\.hidden/.test(SOURCE), 'scanner should pause for hidden pages');
  assert.ok(!/setInterval\s*\(/.test(SOURCE), 'no persistent interval polling');
  assert.ok(!/history\.back\s*\(/.test(SOURCE), 'login guard should never bounce the user with history.back');
  assert.ok(!/Copilot|知乎美化|CSDNGreener|An drew|WhiteSevs/i.test(SOURCE), 'no reference-source traces');
}

async function run() {
  sourceContract();
  bindDom(dom);
  values.set('csdn-enhance.settings.v2', {});
  clipboard = '';
  delete require.cache[require.resolve('../csdn-enhance.user.js')];
  require('../csdn-enhance.user.js');
  assert.ok(document.getElementById('cse-preload-style'), 'startup style should exist synchronously');
  await wait(500);

  assert.ok(document.getElementById('cse-preload-style'), 'startup style should persist');
  assert.ok(document.getElementById('cse-export-button'), 'export button should mount after the title');
  assert.ok(!document.querySelector('#cse-panel'), 'panel should be lazy');
  assert.strictEqual(document.querySelector('#article_content pre').dataset.cseExpanded, undefined, 'pre marker is not required');
  assert.ok(!document.querySelector('#article_content pre').classList.contains('set-code-hide'), 'code block should be expanded');
  assert.ok(document.querySelector('#btnMoreComment').dataset.csdnEnhanceClicked === '1', 'comments should request expansion once');
  assert.ok(document.querySelector('.comment-box .cse-comment-copy'), 'comment copy button should be injected');

  assert.strictEqual(document.querySelector('.hljs-button').getAttribute('data-title'), '复制代码', 'copy button should be marked once');
  const lazyViewer = document.createElement('div');
  lazyViewer.className = 'imgViewDom';
  lazyViewer.innerHTML = `<img data-original="https://img.example/original.png" src="https://img.example/thumb.png"><div class="img-preview-opt-box"></div>`;
  document.body.appendChild(lazyViewer);
  await wait(160);
  assert.strictEqual(document.querySelectorAll('.cse-original').length, 1, 'lazy image viewer should get exactly one original button');
  lazyViewer.querySelector('.img-preview-opt-box').className = 'img-preview-opt-box changed';
  await wait(160);
  assert.strictEqual(document.querySelectorAll('.cse-original').length, 1, 'viewer churn must stay idempotent');
  assert.strictEqual(lazyViewer.querySelector('.cse-original').dataset.source, 'https://img.example/original.png', 'original button should use data-original');

  const moreButton = document.getElementById('btnMoreComment');
  let commentClicks = 0;
  moreButton.addEventListener('click', () => { commentClicks++; });
  const repeatedBox = document.createElement('div');
  repeatedBox.className = 'comment-box';
  repeatedBox.innerHTML = '<div class="new-comment">追加评论</div>';
  document.querySelector('#pcCommentBox').appendChild(repeatedBox);
  await wait(160);
  assert.strictEqual(moreButton.dataset.csdnEnhanceClicked, '1', 'existing comment button should remain marked');
  assert.strictEqual(commentClicks, 0, 'existing comment button should not be clicked twice');
  assert.strictEqual(repeatedBox.querySelectorAll('.cse-comment-copy').length, 1, 'new comment should get one copy button');

  const formula = document.getElementById('formula');
  formula.click();
  await wait(20);
  assert.ok(clipboard.includes('x^2 + 1'), 'formula alt should be copyable');

  values.set('csdn-enhance.settings.v2', { latexRaw: true });
  delete require.cache[require.resolve('../csdn-enhance.user.js')];
  const rawDom = new JSDOM(PAGE, { url: 'https://blog.csdn.net/owner/article/details/1', runScripts: 'outside-only', pretendToBeVisual: true });
  bindDom(rawDom);
  clipboard = '';
  require('../csdn-enhance.user.js');
  await wait(400);
  assert.strictEqual(document.querySelectorAll('.cse-latex-raw').length, 1, 'LaTeX raw should be visible on a fresh DOM');
  assert.strictEqual(document.getElementById('formula').hidden, true, 'raw LaTeX should hide the original formula');

  const copy = document.querySelector('.hljs-button');
  copy.click();
  await wait(20);
  assert.ok(clipboard.includes('const ok = true;'), 'code copy should use source text');
  document.querySelector('.comment-box .cse-comment-copy').click();
  await wait(20);
  assert.ok(clipboard.includes('这是评论内容'), 'comment copy should copy comment text');
  values.set('csdn-enhance.settings.v2', {});
  delete require.cache[require.resolve('../csdn-enhance.user.js')];
  const disabledDom = new JSDOM(PAGE, { url: 'https://blog.csdn.net/owner/article/details/2', runScripts: 'outside-only', pretendToBeVisual: true });
  bindDom(disabledDom);
  disabledDom.window.GM_getValue = (key, fallback) => values.has(key) ? values.get(key) : fallback;
  disabledDom.window.GM_setValue = (key, value) => values.set(key, value);
  disabledDom.window.GM_registerMenuCommand = () => 1;
  disabledDom.window.GM_setClipboard = (value) => { clipboard += value; };
  require('../csdn-enhance.user.js');
  await wait(120);
  assert.strictEqual(document.querySelectorAll('#cse-panel, #cse-overlay').length, 0, 'disabled runtime should not mount its own UI');

  console.log('Source contract: PASS');
  console.log('DOM behaviors: PASS');
  console.log('Test suite: PASS');
  process.exit(0);
}

run().catch((error) => {
  console.error('Test suite: FAIL');
  console.error(error && error.stack || error);
  process.exit(1);
});
