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
  <div class="comment-list-box"><div class="comment-box"><div class="new-comment">这是评论内容</div></div></div>
  <button id="btnMoreComment">展开评论</button>
  <div class="imgViewDom"><div class="img-preview-opt-box"><button>工具</button></div></div>
</body></html>`;

const dom = new JSDOM(PAGE, {
  url: 'https://blog.csdn.net/owner/article/details/123',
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
global.Element = window.Element;
Object.defineProperty(global, 'navigator', { configurable: true, value: window.navigator });
window.matchMedia = window.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {} }));

const values = new Map();
let clipboard = '';
global.GM_getValue = (key, fallback) => values.has(key) ? values.get(key) : fallback;
global.GM_setValue = (key, value) => values.set(key, value);
global.GM_registerMenuCommand = () => 1;
global.GM_setClipboard = (value) => { clipboard += value; };
global.GM_addStyle = (css) => {
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);
};

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function sourceContract() {
  assert.ok(/const VERSION = '1\.0\.4';/.test(SOURCE), 'VERSION should be statically parseable');
  assert.ok(/@version\s+1\.0\.4/.test(SOURCE), 'Meta version should match');
  assert.ok(/version: '1\.0\.4'/.test(SOURCE), 'runtime META version should match');
  assert.ok(!/EARLY_SAFE_CSS/.test(SOURCE), 'legacy delayed early-safe CSS should be removed');
  assert.ok(/hideLeftBlogAside/.test(SOURCE) && /resourceExpand/.test(SOURCE), 'expanded capability settings should exist');
  assert.ok(/attributeFilter: \['class', 'open', 'aria-hidden'\]/.test(SOURCE), 'attribute observations should be filtered');
  assert.ok(/routeSyncBound/.test(SOURCE), 'route listeners should be single-bound');
  assert.ok(/scanInvocationId/.test(SOURCE), 'stale scan timers should be invalidated');
  assert.ok(/ARTICLE_PURIFIER_CSS/.test(SOURCE) && /COMMON_PURIFIER_CSS/.test(SOURCE), 'route-specific purifier CSS should be separated');
  assert.ok(/MAX_WAIT/.test(SOURCE) || /maxWait/.test(SOURCE), 'scanner should have a max wait');
  assert.ok(/document\.hidden/.test(SOURCE), 'scanner should pause for hidden pages');
  assert.ok(!/setInterval\s*\(/.test(SOURCE), 'no persistent interval polling');
  assert.ok(!/Copilot|知乎美化|CSDNGreener|An drew|WhiteSevs/i.test(SOURCE), 'no reference-source traces');
}

async function run() {
  sourceContract();
  values.set('csdn-enhance.settings.v1', {});
  delete require.cache[require.resolve('../csdn-enhance.user.js')];
  require('../csdn-enhance.user.js');
  assert.ok(document.getElementById('cse-preload-style'), 'startup style should exist synchronously');
  await wait(500);

  assert.ok(document.getElementById('cse-preload-style'), 'startup style should persist');
  assert.ok(document.getElementById('cse-export-button'), 'export button should mount after the title');
  assert.ok(!document.querySelector('#cse-panel'), 'panel should be lazy');
  assert.strictEqual(document.querySelector('#article_content pre').dataset.cseExpanded, undefined, 'pre marker is not required');
  assert.ok(!document.querySelector('#article_content pre').classList.contains('set-code-hide'), 'code block should be expanded');
  assert.ok(document.querySelector('#btnMoreComment').dataset.cseExpanded === '1', 'comments should request expansion once');
  assert.ok(document.querySelector('.comment-box .cse-comment-copy'), 'comment copy button should be injected');

  assert.strictEqual(document.querySelector('.hljs-button').getAttribute('data-cse-copy'), '1', 'copy button should be marked once');
  const formula = document.getElementById('formula');
  formula.click();
  await wait(20);
  assert.ok(clipboard.includes('x^2 + 1'), 'formula alt should be copyable');

  const copy = document.querySelector('.hljs-button');
  copy.click();
  await wait(20);
  assert.ok(clipboard.includes('const ok = true;'), 'code copy should use source text');
  document.querySelector('.comment-box .cse-comment-copy').click();
  await wait(20);
  assert.ok(clipboard.includes('这是评论内容'), 'comment copy should copy comment text');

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
