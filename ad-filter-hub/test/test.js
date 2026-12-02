'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const SCRIPT = path.join(__dirname, '../ad-filter-hub.user.js');
const SRC = fs.existsSync(SCRIPT) ? fs.readFileSync(SCRIPT, 'utf8') : '';

let JSDOM;
try { JSDOM = require('../../.tmp/node_modules/jsdom').JSDOM; }
catch (e) { JSDOM = null; }

let pass = 0;
let fail = 0;
function ok(cond, msg) {
  if (cond) { pass++; }
  else { fail++; console.error('  FAIL: ' + msg); }
}
function eq(actual, expected, msg) {
  ok(actual === expected, msg + '（期望 ' + JSON.stringify(expected) + '，实际 ' + JSON.stringify(actual) + '）');
}
function group(name) { console.log('== ' + name + ' =='); }

const api = require('../ad-filter-hub.user.js');

// ---------------------------------------------------------------------------
// 1. Meta and source guards
// ---------------------------------------------------------------------------
group('Meta 与护栏');
ok(SRC.includes('// @name         '), '@name 存在');
ok(SRC.includes('// @namespace    js-hub/ad-filter-hub'), '@namespace 正确');
ok(SRC.includes('// @author       EFate'), '@author EFate');
ok(SRC.includes('// @license      MIT'), '@license MIT');
ok(SRC.includes('// @updateURL'), '@updateURL 存在');
ok(SRC.includes('// @downloadURL'), '@downloadURL 存在');
ok(SRC.includes('// @run-at       document-start'), '@run-at document-start');
ok(SRC.includes('// @match        *://*/*'), '@match 全站');
ok(!SRC.includes('// @noframes'), '覆盖子 frame');
ok(SRC.includes('// @match        https://bxs.lozhy.top/*'), '显式匹配 bxs');
ok(SRC.includes('// @match        https://cn8.91short.com/*'), '显式匹配 cn8');
ok(SRC.includes("var VERSION = '1.0.13'"), 'VERSION 常量 1.0.13');
ok(SRC.includes('// @version      1.0.13'), 'Meta 版本 1.0.13');
eq(api.VERSION, '1.0.13', '导出 VERSION = 1.0.13');
ok(!SRC.includes(':has('), '无 :has()');
ok(!SRC.includes('setInterval('), '无 setInterval');
ok(!SRC.includes('@require'), '零依赖');
ok(!SRC.includes('GM_xmlhttpRequest'), '零网络请求');
ok(!SRC.includes("addEventListener('keydown'") && !SRC.includes('addEventListener("keydown"'), '无全局 keydown');
ok(!SRC.includes("addEventListener('keyup'") && !SRC.includes('addEventListener("keyup"'), '无全局 keyup');

// ---------------------------------------------------------------------------
// 2. Host normalization and rules
// ---------------------------------------------------------------------------
group('主机归一与站点规则');
eq(api.normalizeHost('https://d2jj9xdphpyf9i.cloudfront.net/'), 'd2jj9xdphpyf9i.cloudfront.net', '归一 bare host');
eq(api.normalizeHost('www.wwwlameicom1.com'), 'wwwlameicom1.com', '去掉 www');
eq(api.normalizeHost('m.rousewu.cc'), 'rousewu.cc', '归一小说站');
ok(api.getRules('d2jj9xdphpyf9i.cloudfront.net').some(r => r.id === '51-video'), '51 视频规则命中');
ok(api.getRules('liz04.com').some(r => r.id === 'liz-drama'), '荔枝规则命中');
ok(api.getRules('qinav.com').some(r => r.id === 'qinav'), 'Qinav 规则命中');
ok(api.getRules('example.com').length === 0, '普通站点无站点规则');

// ---------------------------------------------------------------------------
// 3. Pure classification
// ---------------------------------------------------------------------------
group('纯函数分类');
function makeDom(html, url) {
  if (!JSDOM) { throw new Error('jsdom missing'); }
  return new JSDOM(html, { url: url || 'https://example.com/' });
}
{
  const dom = makeDom('<article class="post-card">普通视频卡</article><article class="post-card ad-item">广告</article><video></video><a rel="sponsored" href="https://ad.example">广告</a>');
  const d = dom.window.document;
  const env = { getComputedStyle: dom.window.getComputedStyle.bind(dom.window) };
  eq(api.classify(d.querySelector('.post-card:not(.ad-item)'), 'example.com', env), 'content', '普通内容卡判为内容');
  eq(api.classify(d.querySelector('video'), 'example.com', env), 'content', 'video 判为内容');
  eq(api.classify(d.querySelector('.ad-item'), 'example.com', env), 'ad', 'ad-item 判为广告');
  eq(api.classify(d.querySelector('a[rel=sponsored]'), 'example.com', env), 'ad', 'sponsored 链接判为广告');
}
{
  const dom = makeDom('<iframe srcdoc="<a href=https://x>ad</a>"></iframe><iframe src="/embed/952394.html"></iframe>', 'https://www.qinav.com/');
  const d = dom.window.document;
  const env = { getComputedStyle: dom.window.getComputedStyle.bind(dom.window) };
  eq(api.classify(d.querySelectorAll('iframe')[0], 'qinav.com', env), 'ad', 'Qinav srcdoc 广告 iframe');
  eq(api.classify(d.querySelectorAll('iframe')[1], 'qinav.com', env), 'content', 'Qinav embed 播放 iframe 保留');
}
{
  const dom = makeDom('<div class="ad-configured ad-configured--1">海报广告</div><div class="home-banner-carousel">轮播</div>');
  const d = dom.window.document;
  const env = { getComputedStyle: dom.window.getComputedStyle.bind(dom.window) };
  eq(api.classify(d.querySelector('.ad-configured'), 'liz04.com', env), 'ad', '荔枝海报广告');
  eq(api.classify(d.querySelector('.home-banner-carousel'), 'wwwlameicom1.com', env), 'ad', '辣妹轮播广告');
}

// ---------------------------------------------------------------------------
// 4. URL guard
// ---------------------------------------------------------------------------
group('URL 拦截');
ok(api.isAdUrl('https://adv1.clickadu.io/get/2062499'), 'clickadu URL 命中');
ok(api.isAdUrl('https://js.juicyads.com/jp.php'), 'juicyads URL 命中');
ok(api.isAdUrl('https://tsyndicate.com/iframes2/x.html'), 'tsyndicate URL 命中');
ok(api.isAdUrl('https://sexymeet.tv/video-chat/free-coins-video-chat?utm_source=trackdesk'), 'popunder URL 命中');
ok(!api.isAdUrl('https://d2jj9xdphpyf9i.cloudfront.net/category/rdsj/'), '正常栏目 URL 保留');
ok(!api.isAdUrl('https://xanimu.ws/389625-video/'), '正常视频 URL 保留');
ok(api.isAdUrl('//tsyndicate.com/iframes2/x.html'), '协议相对广告 URL 命中');

// ---------------------------------------------------------------------------
// 5. CSS output
// ---------------------------------------------------------------------------
group('CSS 输出');
const cssGlobal = api.buildStyle('example.com');
ok(!cssGlobal.includes('article.ad-item'), '容器规则 ad-item 不进前置 CSS');
ok(!cssGlobal.includes('a[rel~="sponsored"]'), '链接容器规则 sponsored 不进前置 CSS');
ok(!cssGlobal.includes('a[href*="/flink/url.php"]'), 'flink 链接容器不进前置 CSS');
ok(cssGlobal.includes('.ad-placement'), '叶子广告位仍进前置 CSS');
ok(cssGlobal.includes('img[data-id^="ad"]'), '广告图片资源仍进前置 CSS');
ok(!/(^|\n)(html|body|main|#app|#root)(\{|:)/.test(cssGlobal), '页面根节点不进前置 CSS');
ok(!cssGlobal.includes(':has('), 'CSS 无 :has');
const cssLiz = api.buildStyle('liz04.com');
ok(cssLiz.includes('.ad-configured'), '荔枝站点 CSS 包含 ad-configured');
const cssQpv = api.buildStyle('qpv.yzfnb8.pics');
ok(!cssQpv.includes('a.btn-danger.btn-lg'), 'QPv 外链按钮容器不进前置 CSS');
ok(cssQpv.includes('img[src^="http"][src$=".gif"]'), 'QPv 外部 GIF 广告进前置 CSS');
ok(!cssQpv.includes('.ua220d.TypeB_u0d6fc'), 'QPv 手机广告容器不进前置 CSS');
ok(!cssQpv.includes('a[href*="/000/flink/url.php"]'), 'QPv 广告占位锚点不进前置 CSS');
ok(!cssQpv.includes('.u702fe'), 'QPv 构建器容器不进前置 CSS');
ok(!api.buildStyle('qinav.com').includes('iframe[srcdoc]'), '弱语义 srcdoc iframe 不进前置 CSS');
ok(!api.buildStyle('rousewu.cc').includes('#banner'), '弱语义 #banner 不进前置 CSS');

// ---------------------------------------------------------------------------
// 6. jsdom e2e install
// ---------------------------------------------------------------------------
group('document-start 就绪重试');
{
  let handler = null;
  let appended = false;
  const fakeDoc = {
    documentElement: null,
    head: null,
    createElement: function () { return { style: {}, setAttribute: function () {} }; },
    getElementById: function () { return null; },
    addEventListener: function (name, fn) { if (name === 'readystatechange') handler = fn; },
    querySelectorAll: function () { return []; }
  };
  const env = {
    window: { location: { hostname: 'example.com' }, addEventListener: function () {}, open: function () {} },
    document: fakeDoc,
    location: { hostname: 'example.com' },
    MutationObserver: null
  };
  eq(api.mountWhenReady(env), false, 'documentElement 未就绪时返回 false');
  fakeDoc.documentElement = { appendChild: function (node) { if (node.id === 'afh-style') appended = true; } };
  ok(typeof handler === 'function', '注册 readystatechange 重试');
  handler();
  ok(appended, 'documentElement 就绪后样式挂载');
}
group('document-start 早期观察器');
{
  let appended = false;
  let earlyCallback = null;
  let observedRoot = null;
  const fakeDoc = {
    documentElement: null,
    head: null,
    createElement: function () { return { style: {}, setAttribute: function () {} }; },
    getElementById: function () { return null; },
    addEventListener: function () {},
    removeEventListener: function () {},
    querySelectorAll: function () { return []; }
  };
  function FakeObserver(cb) { earlyCallback = cb; }
  FakeObserver.prototype.observe = function (root) { observedRoot = root; };
  FakeObserver.prototype.disconnect = function () {};
  const env = {
    window: { location: { hostname: 'example.com' }, addEventListener: function () {}, open: function () {} },
    document: fakeDoc,
    location: { hostname: 'example.com' },
    MutationObserver: FakeObserver
  };
  eq(api.mountWhenReady(env), false, '根节点未就绪时返回 false');
  eq(observedRoot, fakeDoc, '早期观察器观察 document');
  fakeDoc.documentElement = { appendChild: function (node) { if (node.id === 'afh-style') appended = true; } };
  earlyCallback();
  ok(appended, '根节点创建后由早期观察器挂载样式');
}
group('jsdom 端到端');
if (!JSDOM) {
  ok(false, 'jsdom 可用');
} else {
  const dom = makeDom(`
    <html><head></head><body>
      <div class="xqbj-component-ssp-float-icon">广告</div>
      <article class="post-card">正常视频卡</article>
      <video></video>
      <a rel="sponsored" href="https://ad.example">广告</a>
    </body></html>`, 'https://d2jj9xdphpyf9i.cloudfront.net/');
  const w = dom.window;
  let opened = 'NO_CALL';
  w.open = function (url) { opened = 'CALLED:' + url; return 'native'; };
  const installed = api.install({ window: w, document: w.document, location: w.location, getComputedStyle: w.getComputedStyle.bind(w), MutationObserver: w.MutationObserver });
  eq(installed, true, 'install 返回 true');
  const style = w.document.getElementById('afh-style');
  ok(style && style.textContent.includes('.ad-placement'), 'document-start 样式已注入安全广告位规则');

  const ad = w.document.querySelector('.xqbj-component-ssp-float-icon');
  const normal = w.document.querySelector('.post-card');
  const video = w.document.querySelector('video');
  eq(ad.getAttribute('data-afh-hidden'), '1', '广告节点被标记隐藏');
  eq(normal.getAttribute('data-afh-hidden'), null, '正常内容卡未标记');
  eq(video.getAttribute('data-afh-hidden'), null, 'video 未标记');

  const late = w.document.createElement('div');
  late.className = 'ad-placement';
  w.document.body.appendChild(late);
  // MutationObserver callback is async in jsdom; run a direct sweep for deterministic assertion.
  api.sweep(w.document, 'd2jj9xdphpyf9i.cloudfront.net', { getComputedStyle: w.getComputedStyle.bind(w) });
  eq(late.getAttribute('data-afh-hidden'), '1', '动态插入广告被 sweep 隐藏');

  eq(api.install({ window: w, document: w.document, location: w.location, getComputedStyle: w.getComputedStyle.bind(w), MutationObserver: w.MutationObserver }), false, '重复 install 幂等');

  const link = w.document.querySelector('a[rel=sponsored]');
  const evt = new w.MouseEvent('click', { bubbles: true, cancelable: true });
  link.dispatchEvent(evt);
  ok(evt.defaultPrevented, '广告链接点击被拦截');

  eq(w.open('https://adv1.clickadu.io/get/1'), null, '广告弹窗 URL 返回 null');
  eq(opened, 'NO_CALL', '广告 URL 未调用原生 open');
  eq(w.open('https://example.com/video/1'), 'native', '正常 URL 调用原生 open');
  ok(opened.includes('https://example.com/video/1'), '正常 URL 未被拦截');
}

// ---------------------------------------------------------------------------
// 7. Mutation tests
// ---------------------------------------------------------------------------
group('变异反证');
{
  const dom = makeDom('<article class="post-card ad-item">广告</article><video></video>');
  const d = dom.window.document;
  const env = { getComputedStyle: dom.window.getComputedStyle.bind(dom.window) };
  const savedGlobal = api.GLOBAL_SELECTORS.slice();
  api.GLOBAL_SELECTORS.length = 0;
  eq(api.classify(d.querySelector('.ad-item'), 'example.com', env), 'none', '全局广告选择器移除后 ad-item 不再命中');
  api.GLOBAL_SELECTORS.push(...savedGlobal);
  eq(api.classify(d.querySelector('.ad-item'), 'example.com', env), 'ad', '恢复后 ad-item 再次命中');

  const savedContent = api.CONTENT_SELECTORS.slice();
  const videoIndex = api.CONTENT_SELECTORS.indexOf('video');
  api.CONTENT_SELECTORS.splice(videoIndex, 1);
  eq(api.classify(d.querySelector('video'), 'example.com', env), 'none', '内容白名单移除后 video 不再受保护');
  api.CONTENT_SELECTORS.push(...savedContent);
  eq(api.classify(d.querySelector('video'), 'example.com', env), 'content', '恢复后 video 再次受保护');

  const savedPatterns = api.URL_BLOCK_PATTERNS.slice();
  api.URL_BLOCK_PATTERNS.length = 0;
  ok(!api.isAdUrl('https://adv1.clickadu.io/get/1'), 'URL 模式移除后广告 URL 不再命中');
  api.URL_BLOCK_PATTERNS.push(...savedPatterns);
  ok(api.isAdUrl('https://adv1.clickadu.io/get/1'), '恢复后广告 URL 再次命中');
}

group('混合内容与 Shadow DOM');
{
  const dom = makeDom('<article id="mixed" class="ad-item"><video></video><span>广告</span></article><article id="only-ad" class="ad-item">广告</article>');
  const d = dom.window.document;
  const env = { getComputedStyle: dom.window.getComputedStyle.bind(dom.window), innerWidth: 390 };
  eq(api.classify(d.getElementById('mixed'), 'example.com', env), 'content', '含 video 的广告容器不整块隐藏');
  eq(api.classify(d.getElementById('only-ad'), 'example.com', env), 'ad', '纯广告容器仍判广告');
  api.sweep(d, 'example.com', env);
  eq(d.getElementById('mixed').getAttribute('data-afh-hidden'), null, '混合容器 sweep 后保留');
  eq(d.getElementById('only-ad').getAttribute('data-afh-hidden'), '1', '纯广告容器 sweep 后隐藏');
  const mixedAd = d.createElement('img');
  mixedAd.className = 'ad-placement';
  mixedAd.setAttribute('src', 'https://ads.example/banner.gif');
  d.getElementById('mixed').appendChild(mixedAd);
  api.sweep(d, 'example.com', env);
  eq(d.getElementById('mixed').getAttribute('data-afh-hidden'), null, '混合容器仍保留');
  eq(mixedAd.getAttribute('data-afh-hidden'), '1', '混合容器内的广告子节点被隐藏');
}
{
  const dom = makeDom('<div id="host"></div>');
  const shadow = dom.window.document.getElementById('host').attachShadow({ mode: 'open' });
  shadow.innerHTML = '<div class="ad-placement">广告</div><article class="post-card">内容</article>';
  api.sweep(dom.window.document, 'example.com', { getComputedStyle: dom.window.getComputedStyle.bind(dom.window), innerWidth: 390 });
  eq(shadow.querySelector('.ad-placement').getAttribute('data-afh-hidden'), '1', 'Shadow DOM 广告被 sweep 隐藏');
  eq(shadow.querySelector('.post-card').getAttribute('data-afh-hidden'), null, 'Shadow DOM 内容保留');
}
{
  const dom = makeDom('<img id="wide" src="https://ads.example/banner.jpg"><img id="thumb" src="https://pic.example/cover.jpg">');
  const d = dom.window.document;
  const wide = d.getElementById('wide');
  wide.style.position = 'absolute';
  wide.getBoundingClientRect = function () { return { width: 390, height: 120 }; };
  const thumb = d.getElementById('thumb');
  thumb.style.position = 'static';
  thumb.getBoundingClientRect = function () { return { width: 203, height: 143 }; };
  const env = { getComputedStyle: dom.window.getComputedStyle.bind(dom.window), innerWidth: 390 };
  eq(api.classify(wide, 'example.com', env), 'ad', '跨站宽幅绝对 JPG 广告兜底');
  eq(api.classify(thumb, 'example.com', env), 'none', '静态 JPG 封面保留');
  const overlay = d.createElement('div');
  overlay.className = 'player-overlay';
  overlay.innerHTML = '<span>广告</span><img src="https://ads.example/popup.jpg">';
  overlay.style.position = 'fixed';
  overlay.style.zIndex = '9999';
  overlay.getBoundingClientRect = function () { return { width: 390, height: 300 }; };
  d.body.appendChild(overlay);
  eq(api.classify(overlay, 'example.com', env), 'ad', '高覆盖外链媒体浮层判为广告');
}

group('cn8 与 lozhy 精确规则');
{
  const dom = makeDom('<img id="ad" class="lazy imgad33" data-id="ad33" data-cover="https://cdn2.dd.frcfwb.cn/imc/2js-s.gif"><img id="normal" class="lazy cover" src="/cover.jpg"><iframe id="ad-frame" srcdoc="<a target=\'_blank\' href=\'https://ads.example/click.php\'>ad</a>"></iframe><iframe id="video-frame" srcdoc="<video src=\'https://cdn.example/video.m3u8\'></video>"></iframe><iframe id="player" src="/embed/1.html"></iframe>', 'https://cn8.91short.com/short/home_category_list/hd');
  const d = dom.window.document;
  const env = { getComputedStyle: dom.window.getComputedStyle.bind(dom.window), innerWidth: 390 };
  eq(api.classify(d.getElementById('ad'), 'cn8.91short.com', env), 'ad', 'cn8 imgad33 判为广告');
  eq(api.classify(d.getElementById('normal'), 'cn8.91short.com', env), 'none', 'cn8 普通封面保留');
  eq(api.classify(d.getElementById('ad-frame'), 'lso.lozhy.top', env), 'ad', '带跳转链接的 srcdoc 广告 iframe 判为广告');
  eq(api.classify(d.getElementById('video-frame'), 'lso.lozhy.top', env), 'content', '含真实视频的 srcdoc iframe 保留');
  eq(api.classify(d.getElementById('player'), 'lso.lozhy.top', env), 'content', 'lozhy embed 播放 iframe 保留');
  const appFrame = d.createElement('iframe');
  appFrame.setAttribute('srcdoc', '<main><article>内容</article><nav>导航</nav></main>');
  d.body.appendChild(appFrame);
  eq(api.classify(appFrame, 'lso.lozhy.top', env), 'content', 'srcdoc 应用外壳 iframe 保留');
  const linkFrame = d.createElement('iframe');
  linkFrame.setAttribute('srcdoc', '<a href="/1">1</a><a href="/2">2</a><a href="/3">3</a>');
  d.body.appendChild(linkFrame);
  eq(api.classify(linkFrame, 'lso.lozhy.top', env), 'content', 'srcdoc 多链接内容 iframe 保留');
  const css = api.buildStyle('cn8.91short.com');
  ok(css.includes('img[class*="imgad"]'), '通用 imgad 规则进前置 CSS');
}

group('页面根节点与大 iframe 防白屏');
{
  const dom = makeDom('<main id="app"><img src="https://ads.example/banner.jpg"><a href="https://example.com">内容</a></main><iframe id="big" srcdoc="<a href=\'https://example.com\'>app</a>"></iframe><iframe id="small" srcdoc="<a href=\'https://ads.example/click\'>ad</a>"></iframe>');
  const d = dom.window.document;
  const app = d.getElementById('app');
  app.style.position = 'fixed';
  app.style.zIndex = '9999';
  app.getBoundingClientRect = function () { return { width: 390, height: 700 }; };
  const big = d.getElementById('big');
  big.getBoundingClientRect = function () { return { width: 390, height: 600 }; };
  const small = d.getElementById('small');
  small.getBoundingClientRect = function () { return { width: 300, height: 90 }; };
  const env = { getComputedStyle: dom.window.getComputedStyle.bind(dom.window), innerWidth: 390 };
  eq(api.isContentRoot(app), true, 'main/app 根节点受保护');
  eq(api.classify(app, 'example.com', env), 'content', '高层级 app 根节点不判广告');
  eq(api.classify(big, 'example.com', env), 'none', '大 iframe 弱链接不判广告');
  const bigStrong = d.createElement('iframe');
  bigStrong.setAttribute('srcdoc', '<script>window.open("https://clickadu.io/x")</script>');
  bigStrong.getBoundingClientRect = function () { return { width: 390, height: 600 }; };
  d.body.appendChild(bigStrong);
  eq(api.classify(bigStrong, 'example.com', env), 'none', '大 iframe 即使含广告脚本也不整块隐藏');
  const appRoot = d.createElement('div');
  appRoot.id = 'site-shell';
  appRoot.className = 'site-layout';
  appRoot.innerHTML = '<header>站点头</header><nav>导航</nav><main>内容</main><a href="/1">1</a><a href="/2">2</a><a href="/3">3</a><a href="/4">4</a><a href="/5">5</a>';
  appRoot.style.position = 'fixed';
  appRoot.style.zIndex = '9999';
  appRoot.getBoundingClientRect = function () { return { width: 390, height: 700 }; };
  d.body.appendChild(appRoot);
  eq(api.isContentRoot(appRoot), true, '多导航应用外壳受保护');
  eq(api.classify(appRoot, 'example.com', env), 'content', '多导航应用外壳不判广告');
  const noLabel = d.createElement('div');
  noLabel.className = 'floating-shell';
  noLabel.innerHTML = '<img src="https://ads.example/popup.jpg">';
  noLabel.style.position = 'fixed';
  noLabel.style.zIndex = '9999';
  noLabel.getBoundingClientRect = function () { return { width: 390, height: 300 }; };
  d.body.appendChild(noLabel);
  eq(api.classify(noLabel, 'example.com', env), 'none', '无广告标签的高层浮层不直接判广告');
  eq(api.classify(small, 'example.com', env), 'ad', '小 iframe 广告链接仍判广告');
  api.sweep(d, 'example.com', env);
  eq(app.getAttribute('data-afh-hidden'), null, 'sweep 不隐藏 app 根节点');
}

group('容器规则安全化');
{
  const dom = makeDom('<a id="wrapper" rel="sponsored" href="/000/flink/url.php?id=1"><main><video></video><span>内容</span></main></a><a id="section-wrapper" rel="sponsored" href="/000/flink/url.php?id=2"><section><h2>正文标题</h2><p>正文内容必须保留。</p></section></a><article id="ad-only" class="ad-item">广告</article>');
  const d = dom.window.document;
  const env = { getComputedStyle: dom.window.getComputedStyle.bind(dom.window), innerWidth: 390 };
  eq(api.classify(d.getElementById('wrapper'), 'example.com', env), 'content', '赞助链接包裹的内容根不判广告');
  eq(api.classify(d.getElementById('section-wrapper'), 'example.com', env), 'content', '赞助链接包裹的 section 内容不判广告');
  api.sweep(d, 'example.com', env);
  eq(d.getElementById('wrapper').getAttribute('data-afh-hidden'), null, '赞助链接包裹的内容根保留');
  eq(d.getElementById('section-wrapper').getAttribute('data-afh-hidden'), null, '赞助链接包裹的 section 保留');
  eq(d.getElementById('ad-only').getAttribute('data-afh-hidden'), '1', '纯广告容器仍由 JS 隐藏');
}

group('QPv 桌面与手机广告');
{
  const dom = makeDom('<img src="https://6y8j.sspic.net/a.gif"><img src="https://pic.havzy1.com/pic/1.jpg"><a class="btn btn-danger btn-lg" href="https://ahy.ydjp8.beauty/ydjp/">入口</a>', 'https://qpv.yzfnb8.pics/cn/home/web/');
  const d = dom.window.document;
  const env = {
    innerWidth: 390,
    getComputedStyle: function (el) {
      const gif = (el.getAttribute('src') || '').endsWith('.gif');
      return { position: gif ? 'absolute' : 'static', zIndex: 'auto' };
    }
  };
  const fakeRect = function (w, h) { return function () { return { width: w, height: h, top: 0, left: 0, right: w, bottom: h, x: 0, y: 0 }; }; };
  d.querySelectorAll('img')[0].getBoundingClientRect = fakeRect(390, 49);
  eq(api.classify(d.querySelectorAll('img')[0], 'qpv.yzfnb8.pics', env), 'ad', 'QPv 外部 GIF 判为广告');
  eq(api.classify(d.querySelectorAll('img')[1], 'qpv.yzfnb8.pics', env), 'none', 'QPv 内容 JPG 保留');
  eq(api.classify(d.querySelector('a.btn-danger'), 'qpv.yzfnb8.pics', env), 'ad', 'QPv 外链按钮判为广告');
  const flink = d.createElement('a');
  flink.setAttribute('href', '/000/flink/url.php?id=2099&type=1');
  d.body.appendChild(flink);
  eq(api.classify(flink, 'qpv.yzfnb8.pics', env), 'ad', 'QPv flink 广告占位锚点判为广告');
  const wide = d.createElement('img');
  wide.setAttribute('src', 'https://img.alicdn.com/ad.gif');
  wide.getBoundingClientRect = fakeRect(390, 49);
  d.body.appendChild(wide);
  eq(api.classify(wide, 'example.com', env), 'ad', '跨站宽幅绝对 GIF 兜底判为广告');
}

const asyncChecks = [];
if (JSDOM) {
  asyncChecks.push((async function () {
    const dom = makeDom('<html><head></head><body><div class="post-card">内容</div></body></html>', 'https://example.com/');
    const w = dom.window;
    api.install({ window: w, document: w.document, location: w.location, getComputedStyle: w.getComputedStyle.bind(w), MutationObserver: w.MutationObserver });
    const late = w.document.createElement('div');
    late.className = 'ad-placement';
    w.document.body.appendChild(late);
    await new Promise(function (resolve) { setTimeout(resolve, 0); });
    eq(late.getAttribute('data-afh-hidden'), '1', '真实 MutationObserver 自动隐藏动态广告');
  })());
}

Promise.all(asyncChecks).then(function () {
  console.log('\nPASS ' + pass + ' / FAIL ' + fail);
  process.exit(fail ? 1 : 0);
});





