'use strict';

const fs = require('node:fs');
const path = require('node:path');

const SCRIPT = path.join(__dirname, '../ad-filter-hub.user.js');
const SRC = fs.readFileSync(SCRIPT, 'utf8');
const api = require('../ad-filter-hub.user.js');

let JSDOM = null;
try { JSDOM = require('../../.tmp/node_modules/jsdom').JSDOM; } catch (e) { JSDOM = null; }

let pass = 0;
let fail = 0;
function ok(value, message) { if (value) pass++; else { fail++; console.error('  FAIL: ' + message); } }
function eq(actual, expected, message) { ok(actual === expected, message + '（期望 ' + JSON.stringify(expected) + '，实际 ' + JSON.stringify(actual) + '）'); }
function group(name) { console.log('== ' + name + ' =='); }
function makeDom(html, url) { if (!JSDOM) throw new Error('jsdom missing'); return new JSDOM(html, { url: url || 'https://example.com/' }); }
function install(dom) { const w = dom.window; api.install({ window: w, document: w.document, location: w.location }); return w.__afhRuntime; }
function waitTick() { return new Promise(function (resolve) { setTimeout(resolve, 0); }); }

group('Meta 与硬性护栏');
ok(SRC.includes("var VERSION = '1.0.16'"), 'VERSION 为 1.0.16');
ok(SRC.includes('// @version      1.0.16'), 'Meta 版本为 1.0.16');
eq(api.VERSION, '1.0.16', '导出 VERSION');
ok(SRC.includes('// @license      MIT'), 'MIT 许可');
ok(SRC.includes('// @run-at       document-start'), 'document-start');
ok(SRC.includes('// @match        *://*/*'), '全站匹配');
ok(SRC.includes('// @include      *://*/*'), '手机脚本 include');
ok(SRC.includes('ZERO_INJECTION = false'), '面板模式声明');
ok(!SRC.includes('setInterval('), '无 setInterval');
ok(!SRC.includes("querySelectorAll('*')") && !SRC.includes('querySelectorAll("*")'), '无全文档星号扫描');
ok(!SRC.includes('.style.setProperty'), '不写内联样式');
ok(!SRC.includes("removeAttribute('srcdoc')") && !SRC.includes('removeAttribute("srcdoc")'), '不清空 srcdoc');
ok(!SRC.includes("setAttribute('src', 'about:blank')") && !SRC.includes('setAttribute("src", "about:blank")'), '不把 iframe 改成 about:blank');
ok(!SRC.includes('stopImmediatePropagation'), '不阻断完整事件链');
ok(!SRC.includes(':has('), '不使用 :has()');
ok(SRC.includes('SCRIPT_ICON'), '专属图标存在');
group('环境与站点 Profile');
eq(api.normalizeHost('https://www.qinav.com/'), 'qinav.com', 'www 归一');
eq(api.normalizeHost('m.rousewu.cc'), 'rousewu.cc', 'm 子域归一');
eq(api.getSiteKey('a.b.example.co.uk'), 'example.co.uk', '站群键处理二级后缀');
eq(api.isThirdParty('ads.example.net', 'www.example.com'), true, '跨站判断');
eq(api.isThirdParty('img.example.com', 'www.example.com'), false, '同站判断');
eq(api.findSiteProfile('xen.wtos.top').mode, api.MODES.SAFE, 'xen 进入 SAFE');
eq(api.findSiteProfile('bxs.lozhy.top').mode, api.MODES.SAFE, 'bxs 进入 SAFE');
eq(api.findSiteProfile('lso.lozhy.top').mode, api.MODES.SAFE, 'lso 进入 SAFE');
eq(api.findSiteProfile('roum29.xyz').mode, api.MODES.CONSERVATIVE, '肉色屋进入 CONSERVATIVE');
eq(api.findSiteProfile('51sptv.com').mode, api.MODES.NORMAL, '51视频进入 NORMAL');
eq(api.findSiteProfile('qpv.yzfnb8.pics').mode, api.MODES.CONSERVATIVE, 'QPv 进入 CONSERVATIVE');
eq(api.findSiteProfile('example.com').mode, api.MODES.NORMAL, '普通站点使用平衡策略');
eq(api.findSiteProfile('xen.wtos.top').hideSelectors.length, 0, 'xen 无 DOM 隐藏选择器');

group('规则引擎');
function ctx(url, type, host, options) {
  return api.createContext(Object.assign({ pageHost: host || 'example.com', pageUrl: 'https://' + (host || 'example.com') + '/', targetUrl: url, resourceType: type }, options || {}));
}
eq(api.evaluateNetwork(ctx('https://clickadu.io/ad.js', api.RESOURCE_TYPES.SCRIPT)).action, api.ACTIONS.BLOCK_INSERTION, '明确广告 script 被阻断');
eq(api.evaluateNetwork(ctx('https://clickadu.io/ad.mp4', api.RESOURCE_TYPES.VIDEO)).action, api.ACTIONS.ALLOW, '视频资源始终放行');
eq(api.evaluateNetwork(ctx('https://clickadu.io/', api.RESOURCE_TYPES.DOCUMENT, 'example.com', { isTopNavigation: true })).action, api.ACTIONS.ALLOW, '主文档始终放行');
eq(api.evaluateNetwork(ctx('https://clickadu.io/pop', api.RESOURCE_TYPES.POPUP)).action, api.ACTIONS.BLOCK_POPUP, '广告弹窗被阻断');
eq(api.evaluateNetwork(ctx('https://example.com/app.js', api.RESOURCE_TYPES.SCRIPT)).action, api.ACTIONS.ALLOW, '第一方普通脚本放行');
eq(api.evaluateNetwork(ctx('https://unknown-cdn.example.net/app.js', api.RESOURCE_TYPES.SCRIPT)).action, api.ACTIONS.OBSERVE_ONLY, '无强证据第三方脚本只观察');
eq(api.evaluateNetwork(ctx('https://qpv.yzfnb8.pics/000/flink/url.php?id=1', api.RESOURCE_TYPES.POPUP, 'qpv.yzfnb8.pics', { userGesture: { isTrusted: true, popupCount: 0 } })).action, api.ACTIONS.BLOCK_POPUP, '站点精确 flink 弹窗阻断');
eq(api.evaluateNetwork(ctx('https://xen.wtos.top/view', api.RESOURCE_TYPES.NAVIGATION, 'xen.wtos.top', { isTopNavigation: true })).action, api.ACTIONS.ALLOW, 'xen 主文档不被网络规则拦截');
eq(api.evaluateNetwork(ctx('https://clickadu.io/ad.js', api.RESOURCE_TYPES.SCRIPT, 'xen.wtos.top')).action, api.ACTIONS.BLOCK_INSERTION, 'SAFE 模式仍阻断明确广告域');

group('CSS 安全');
const normalCss = api.buildStyle(api.findSiteProfile('51sptv.com'));
const lizCss = api.buildStyle(api.findSiteProfile('liz04.com'));
const safeCss = api.buildStyle(api.findSiteProfile('xen.wtos.top'));
ok(normalCss.includes('.xqbj-component-ssp-float-icon'), 'NORMAL CSS 含精确广告图标');
ok(lizCss.includes('.ad-configured'), '站点 CSS 含精确广告位');
ok(normalCss.includes('[data-afh-state="hidden"]'), 'CSS 含统一隐藏状态');
eq(safeCss, '', 'SAFE 模式不注入 DOM CSS');
ok(!normalCss.includes('article.ad-item'), '容器 article 不进入全局 CSS');
ok(!normalCss.includes('#banner'), '站点 banner 不进入全局 CSS');
ok(!normalCss.includes('iframe[srcdoc]'), '不全局隐藏 srcdoc iframe');
ok(!normalCss.includes('[class*="ad"]'), '不全局模糊匹配 ad class');
ok(!normalCss.includes('html{') && !normalCss.includes('body{') && !normalCss.includes('main{'), '不隐藏页面根节点');
group('DOM 高置信与内容保护');
{
  const dom = makeDom('<main id="app"><article id="ad" class="ad-item">广告</article><article id="mixed" class="ad-item"><video></video><span>广告</span></article><a id="sponsor" rel="sponsored" href="/000/flink/url.php?id=1"><section><h2>正文</h2><p>必须保留</p></section></a><div id="placement" class="ad-placement"><video></video></div></main>', 'https://51sptv.com/');
  const d = dom.window.document;
  const profile = api.findSiteProfile('51sptv.com');
  eq(api.evaluateElement(d.getElementById('ad'), profile, '51sptv.com').action, api.ACTIONS.HIDE_ELEMENT, '纯广告 article 可隐藏');
  eq(api.evaluateElement(d.getElementById('mixed'), profile, '51sptv.com').action, api.ACTIONS.ALLOW, '含 video 的广告容器保留');
  eq(api.evaluateElement(d.getElementById('sponsor'), profile, '51sptv.com').action, api.ACTIONS.ALLOW, 'sponsored 包裹 section 内容保留');
  eq(api.evaluateElement(d.getElementById('placement'), profile, '51sptv.com').action, api.ACTIONS.ALLOW, '含 video 的 ad-placement 保留');
  eq(api.evaluateElement(d.getElementById('app'), profile, '51sptv.com').action, api.ACTIONS.ALLOW, 'main 根节点保留');
  eq(api.evaluateElement(d.body, profile, '51sptv.com').action, api.ACTIONS.ALLOW, 'body 保留');
}

group('事务隐藏与回滚');
{
  const dom = makeDom('<main id="app"><div id="ad" class="ad-configured">广告</div><p>正常正文</p></main>', 'https://liz04.com/');
  const w = dom.window;
  const runtime = install(dom);
  const ad = w.document.getElementById('ad');
  eq(ad.getAttribute('data-afh-state'), 'hidden', '广告位被可逆标记');
  ok(!ad.hasAttribute('style'), '不修改内联样式');
  eq(w.document.getElementById('app').getAttribute('data-afh-state'), null, '应用根节点保留');
  ok(runtime.stats.hidden >= 1, '统计记录隐藏数量');
  api.stop(w);
  eq(ad.getAttribute('data-afh-state'), null, 'stop 后恢复隐藏标记');
}
{
  const dom = makeDom('<main id="app"><div id="collapse" class="ad-placement">' + '正文'.repeat(180) + '</div></main>', 'https://liz04.com/');
  const w = dom.window;
  const runtime = api.createRuntime({ window: w, document: w.document, location: w.location }, api.findSiteProfile('liz04.com'));
  const tx = api.runTransaction(runtime, [w.document.getElementById('collapse')]);
  eq(runtime.mode, api.MODES.SAFE, '正文塌缩触发 SAFE');
  eq(w.document.getElementById('collapse').getAttribute('data-afh-state'), null, '熔断后撤销节点标记');
  ok(tx.rolledBack || runtime.mode === api.MODES.SAFE, '事务被回滚');
}

group('动态资源拦截');
{
  const dom = makeDom('<main id="app">正文</main>', 'https://example.com/');
  const w = dom.window;
  install(dom);
  const adScript = w.document.createElement('script');
  adScript.src = 'https://clickadu.io/ad.js';
  eq(adScript.getAttribute('src'), null, '广告 script src 未写入');
  eq(adScript.getAttribute('data-afh-blocked'), '1', '广告 script 被标记阻断');
  const normalScript = w.document.createElement('script');
  normalScript.src = 'https://example.com/app.js';
  w.document.head.appendChild(normalScript);
  eq(normalScript.getAttribute('src'), 'https://example.com/app.js', '普通 script 未被阻断');
  const adFrame = w.document.createElement('iframe');
  adFrame.src = 'https://tsyndicate.com/frame.html';
  eq(adFrame.getAttribute('src'), null, '广告 iframe src 未写入');
  const playerFrame = w.document.createElement('iframe');
  playerFrame.src = 'https://example.com/embed/1.html';
  w.document.body.appendChild(playerFrame);
  eq(playerFrame.getAttribute('src'), 'https://example.com/embed/1.html', '播放器 iframe 放行');
  const srcdocFrame = w.document.createElement('iframe');
  srcdocFrame.setAttribute('srcdoc', '<main><video></video></main>');
  w.document.body.appendChild(srcdocFrame);
  eq(srcdocFrame.getAttribute('srcdoc'), '<main><video></video></main>', 'srcdoc 原文保留');
}
group('弹窗与点击');
{
  const dom = makeDom('<main id="app"><a id="ad" href="https://clickadu.io/x">广告</a><a id="ok" href="#ok">正常</a></main>', 'https://example.com/');
  const w = dom.window;
  const opened = [];
  w.open = function (url) { opened.push(url); return { url: url }; };
  install(dom);
  const runtime = w.__afhRuntime;
  runtime.lastGesture = { isTrusted: true, time: Date.now(), popupCount: 0 };
  eq(w.open('https://clickadu.io/pop'), null, '广告弹窗返回空');
  runtime.lastGesture = { isTrusted: true, time: Date.now(), popupCount: 1 };
  eq(w.open('https://example.com/pop'), null, '同一次点击的额外弹窗被阻断');
  runtime.lastGesture = { isTrusted: true, time: Date.now(), popupCount: 0 };
  const adClick = new w.MouseEvent('click', { bubbles: true, cancelable: true });
  w.document.getElementById('ad').dispatchEvent(adClick);
  ok(adClick.defaultPrevented, '广告链接导航被取消');
  const okClick = new w.MouseEvent('click', { bubbles: true, cancelable: true });
  w.document.getElementById('ok').dispatchEvent(okClick);
  ok(!okClick.defaultPrevented, '普通链接点击保留');
  eq(opened.length, 0, '广告弹窗未调用原生 open');
}

group('增量观察器');
(async function () {
  const dom = makeDom('<main id="app"><p>正常内容</p></main>', 'https://example.com/');
  install(dom);
  const w = dom.window;
  const ad = w.document.createElement('div');
  ad.className = 'xqbj-component-ssp-float-icon';
  w.document.getElementById('app').appendChild(ad);
  await waitTick();
  eq(ad.getAttribute('data-afh-state'), 'hidden', '新增广告节点由观察器隐藏');
  const normal = w.document.createElement('p');
  normal.textContent = '新增正常内容';
  w.document.getElementById('app').appendChild(normal);
  await waitTick();
  eq(normal.getAttribute('data-afh-state'), null, '新增正常节点保留');
})();

group('审计、诊断与幂等');
{
  const dom = makeDom('<main id="app"><div class="xqbj-component-ssp-float-icon">广告</div></main>', 'https://example.com/');
  install(dom);
  const w = dom.window;
  const diag = api.diagnostics(w);
  ok(diag.running === true, '诊断显示运行中');
  eq(diag.profile, 'global-balanced', '诊断返回 Profile');
  ok(diag.stats.hidden >= 1, '诊断统计隐藏数量');
  ok(diag.recentAudit.length >= 1, '审计有记录');
  eq(api.install({ window: w, document: w.document, location: w.location }), false, 'install 幂等');
  ok(api.setMode('SAFE', w), '可切换 SAFE');
  eq(w.document.getElementById('afh-style'), null, 'SAFE 移除前置 CSS');
  api.stop(w);
  eq(api.diagnostics(w).running, false, 'stop 后诊断停止');
}

group('面板交互');
{
  const dom = makeDom('<main id="app"><p>正常内容</p></main>', 'https://example.com/');
  install(dom);
  const w = dom.window;
  const panel = w.document.getElementById('afh-panel');
  const entry = w.document.getElementById('afh-entry');
  ok(panel && entry, '面板与入口已挂载');
  eq(panel.getAttribute('role'), 'dialog', '面板声明 dialog');
  ok(panel.hasAttribute('aria-labelledby'), '面板声明 aria-labelledby');
  eq(panel.querySelectorAll('[data-tab]').length, 4, '面板有 4 个页签');
  ok(w.document.querySelector('#afh-status').hasAttribute('aria-live'), '状态区支持 aria-live');
  entry.click();
  ok(panel.classList.contains('afh-open'), '点击入口打开面板');
  const auditTab = panel.querySelector('[data-tab="audit"]');
  auditTab.click();
  eq(panel.querySelector('#afh-page-audit').hidden, false, '点击页签切换内容');
  const esc = new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
  panel.dispatchEvent(esc);
  ok(!panel.classList.contains('afh-open'), 'Esc 关闭面板');
  api.setMode('SAFE', w);
  eq(w.document.getElementById('afh-style'), null, '面板切换 SAFE 后移除 DOM CSS');
  api.setMode('NORMAL', w);
  ok(w.document.getElementById('afh-style'), '恢复 NORMAL 后重新注入 DOM CSS');
  api.stop(w);
  eq(w.document.getElementById('afh-panel'), null, 'stop 清理面板');
}

group('SAFE 站点不碰 DOM');
{
  const dom = makeDom('<main id="app"><div id="could-hide" class="ad-placement">广告</div><section>真实内容</section></main>', 'https://xen.wtos.top/');
  const w = dom.window;
  const runtime = install(dom);
  eq(runtime.mode, api.MODES.SAFE, 'xen 运行时为 SAFE');
  eq(w.document.getElementById('afh-style'), null, 'xen 不注入前置 CSS');
  eq(w.document.getElementById('could-hide').getAttribute('data-afh-state'), null, 'xen 不修改疑似广告节点');
  eq(w.document.querySelector('section').getAttribute('data-afh-state'), null, 'xen 内容节点保持原样');
  ok(runtime.observer === null, 'xen 不启动 DOM 观察器');
}

setTimeout(function () {
  console.log('\nPASS ' + pass + ' / FAIL ' + fail);
  process.exit(fail ? 1 : 0);
}, 40);
