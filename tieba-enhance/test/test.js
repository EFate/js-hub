// tieba-enhance 测试：smoke（纯函数冒烟 + 护栏）+ e2e（jsdom 场景）
// 运行：node test/test.js
// 说明：真实贴吧页面存在风控（无 cookie 抓取被「百度安全验证」拦截），
// 本测试以 jsdom 夹具构造贴吧真实 DOM 结构替代真实页面端到端。
'use strict';

var path = require('path');
var fs = require('fs');
var api = require('../tieba-enhance.user.js');

var JSDOM;
try { JSDOM = require('../../.tmp/node_modules/jsdom').JSDOM; }
catch (e) { JSDOM = null; }

var pass = 0, fail = 0;
function ok(cond, msg) {
    if (cond) { pass++; }
    else { fail++; console.error('  FAIL: ' + msg); }
}
function eq(a, b, msg) { ok(a === b, msg + '（期望 ' + JSON.stringify(b) + '，实际 ' + JSON.stringify(a) + '）'); }
function group(name) { console.log('== ' + name + ' =='); }

// GM 桩
var GM_STORE = {};
global.GM_getValue = function (k) { return GM_STORE[k]; };
global.GM_setValue = function (k, v) { GM_STORE[k] = v; };

// ======================================================================
// 第 1 组 · smoke：配置定义表与护栏
// ======================================================================
group('配置定义表');
var defs = api.OPT_DEFS, keys = Object.keys(defs);
eq(keys.length, 12, '开关总数 = 12');
eq(api.GROUPS.length, 4, '分组数 = 4');
api.GROUPS.forEach(function (g) {
    var n = keys.filter(function (k) { return defs[k].group === g; }).length;
    ok(n >= 1, '分组「' + g + '」至少 1 项（实际 ' + n + '）');
});
eq(keys.filter(function (k) { return typeof defs[k].def !== 'boolean'; }).length, 0, '全部默认值为布尔');

// 开关分布
eq(keys.filter(function (k) { return defs[k].group === '净化'; }).length, 4, '净化组 4 项');
eq(keys.filter(function (k) { return defs[k].group === '精简'; }).length, 4, '精简组 4 项');
eq(keys.filter(function (k) { return defs[k].group === '阅读'; }).length, 3, '阅读组 3 项');
eq(keys.filter(function (k) { return defs[k].group === '链接'; }).length, 1, '链接组 1 项');

// 每项 label/tip 非空
keys.forEach(function (k) {
    ok(defs[k].label && defs[k].tip, k + ' 有 label 与 tip');
});

// 护栏：源码禁用模式
group('源码护栏');
var SRC = fs.readFileSync(path.join(__dirname, '../tieba-enhance.user.js'), 'utf8');
ok(SRC.indexOf(':has(') === -1, 'querySelector 无 :has()（旧内核抛异常）');
ok(SRC.indexOf('setInterval(') === -1, '无 setInterval 轮询');
ok(SRC.indexOf('@require') === -1, '零依赖：无 @require');
ok(SRC.indexOf('GM_xmlhttpRequest') === -1, '零网络请求：无 GM_xmlhttpRequest');
ok(SRC.indexOf('// @version      1.0.0') > -1, 'Meta @version = 1.0.0');
ok(SRC.indexOf("var VERSION = '1.0.0'") > -1, 'VERSION 常量 = 1.0.0（两处同步）');
ok(SRC.indexOf('// @author       EFate') > -1, 'Meta 含 @author EFate');
ok(SRC.indexOf('// @license      MIT') > -1, 'Meta 含 @license MIT');
ok(SRC.indexOf('// @updateURL') > -1 && SRC.indexOf('// @downloadURL') > -1, 'Meta 含 updateURL/downloadURL');
ok(SRC.indexOf('// @namespace    js-hub/tieba-enhance') > -1, 'Meta namespace 正确');
ok(SRC.indexOf('GM_registerMenuCommand') > -1, '管理器菜单入口存在（唯一入口兜底）');

// UMD 导出完整性
group('UMD 导出');
['readOpt', 'saveOpt', 'buildStyle', 'hideRule', 'resolveTiebaLink', 'pickOriginalUrl',
 'floorAuthorId', 'isListAd', 'isFloorAd', 'rewriteLinks', 'normalizePics', 'markLZFloors',
 'sweepListAds', 'domPass', 'openPanel', 'closePanel', 'buildUI', '__setOpt'].forEach(function (k) {
    ok(typeof api[k] === 'function', '导出 ' + k);
});
ok(typeof api.OPT_DEFS === 'object', '导出 OPT_DEFS');
ok(typeof api.AD_SEL === 'object', '导出 AD_SEL');

// ======================================================================
// 第 2 组 · smoke：readOpt 归一与 saveOpt 环路
// ======================================================================
group('选项归一');
eq(api.readOpt('hideAds', true), true, '布尔 true 原样');
eq(api.readOpt('hideAds', false), false, '布尔 false 原样');
eq(api.readOpt('hideAds', 'true'), true, '字符串回落默认 true');
eq(api.readOpt('hideSign', undefined), false, 'undefined 回落默认 false');
eq(api.readOpt('hideSign', 1), false, '数字回落默认（hideSign 默认 false）');
eq(api.readOpt('notexist', true), false, '未知名返回 false');

GM_STORE = {};
eq(api.saveOpt('hideSign', true), true, 'saveOpt 写入并返回归一值');
eq(GM_STORE['tb.hideSign'], true, '存储键 tb.hideSign 落盘');
eq(api.saveOpt('hideSign', 'xxx'), false, '坏值写入被归一（回落默认 false）');
eq(GM_STORE['tb.hideSign'], false, '坏值不落盘原值');
api.saveOpt('hideSign', false);

// ======================================================================
// 第 3 组 · smoke：resolveTiebaLink 中转链接解码
// ======================================================================
group('中转链接解码');
// ① jump2 参数 url= 携带编码目标
eq(api.resolveTiebaLink('http://jump2.bdimg.com/safecheck/index?url=http%3A%2F%2Fexample.com%2Fpage', '查看'),
    'http://example.com/page', 'jump2 url= 编码参数解码');
eq(api.resolveTiebaLink('https://jump2.baidu.com/link?url=https%3A%2F%2Ftest.org%2Fa%3Fb%3D1', 'x'),
    'https://test.org/a?b=1', 'jump2.baidu url= 保留目标查询串');
// ② u= 参数
eq(api.resolveTiebaLink('http://jump.bdimg.com/safecheck/index?u=http%3A%2F%2Fexample.net%2Fx', 'y'),
    'http://example.net/x', 'u= 参数解码');
// ③ 锚文本兜底（safecheck 链接文字即目标）
eq(api.resolveTiebaLink('http://jump.bdimg.com/safecheck/index?url=x', 'http://example.org/hello'),
    'http://example.org/hello', '锚文本兜底');
eq(api.resolveTiebaLink('http://jump.bdimg.com/safecheck/index?url=x', 'http://example.org/看这个'),
    'http://example.org/', '锚文本在中文标点前截断');
// ④ 百度系域名不改写
eq(api.resolveTiebaLink('http://jump2.bdimg.com/safecheck/index?url=http%3A%2F%2Ftieba.baidu.com%2Fp%2F1', 'x'),
    null, '目标为百度系域名不改写');
eq(api.resolveTiebaLink('http://jump2.bdimg.com/safecheck/index?url=http%3A%2F%2Fpan.baidu.com%2Fs%2F1', 'x'),
    null, '目标为百度网盘不改写');
// ⑤ 幂等与非链接
eq(api.resolveTiebaLink('http://example.com/a', 'x'), null, '非中转链接不改写（幂等）');
eq(api.resolveTiebaLink('http://jump2.bdimg.com/safecheck/index?url=not-a-url', 'zzz'), null, '无法提取目标返回 null');
eq(api.resolveTiebaLink('', 'x'), null, '空 href → null');
eq(api.resolveTiebaLink(null, 'x'), null, 'null href → null');
eq(api.resolveTiebaLink('//jump2.bdimg.com/x', 'x'), null, '协议相对 href（非 http 开头）→ null');

// ======================================================================
// 第 4 组 · smoke：pickOriginalUrl 原图化
// ======================================================================
group('图片原图化');
eq(api.pickOriginalUrl('https://imgsrc.baidu.com/forum/w%3D580/sign=abc123/img.jpg', null),
    'https://imgsrc.baidu.com/forum/pic/item/img.jpg', 'w%3D580 尺寸段 → pic/item');
eq(api.pickOriginalUrl('https://imgsrc.baidu.com/forum/w=960/sign=xyz/pic.png', null),
    'https://imgsrc.baidu.com/forum/pic/item/pic.png', 'w=960 尺寸段 → pic/item');
eq(api.pickOriginalUrl('https://imgsrc.baidu.com/forum/wh=300,180/sign=k/n.webp', null),
    'https://imgsrc.baidu.com/forum/pic/item/n.webp', 'wh=300,180 尺寸段 → pic/item');
eq(api.pickOriginalUrl('https://imgsrc.baidu.com/forum/w%3D580/sign=a/i.jpg', 'https://imgsrc.baidu.com/forum/pic/item/i.jpg'),
    'https://imgsrc.baidu.com/forum/pic/item/i.jpg', 'data-original 是原图时优先');
eq(api.pickOriginalUrl('https://imgsrc.baidu.com/forum/pic/item/already.jpg', null),
    null, '已是原图 → null（幂等）');
eq(api.pickOriginalUrl('https://img.hiphotos.baidu.com/other/w%3D580/x.jpg', null),
    null, '非 /forum/ 路径不改写');
eq(api.pickOriginalUrl(null, null), null, 'null src → null');
eq(api.pickOriginalUrl('https://imgsrc.baidu.com/forum/w%3D580/sign=a/notimg', null),
    null, '文件名无图片扩展名不改写');

// ======================================================================
// 第 5 组 · smoke：floorAuthorId / isListAd / isFloorAd
// ======================================================================
group('判据纯函数（以对象模拟 DOM 语义）');
eq(api.floorAuthorId({ nodeType: 1, getAttribute: function (k) { return k === 'data-field' ? '{"author":{"user_id":777}}' : null; } }),
    777, 'data-field 提取 author.user_id');
eq(api.floorAuthorId({ nodeType: 1, getAttribute: function (k) { return k === 'data-field' ? '{"author":{}}' : null; } }),
    null, '缺 user_id → null');
eq(api.floorAuthorId({ nodeType: 1, getAttribute: function () { return '{bad json'; } }),
    null, '坏 JSON → null（不猜）');
eq(api.floorAuthorId(null), null, 'null → null');

// isListAd / isFloorAd 需要 DOM 元素 —— 放到 e2e 场景里验证

// ======================================================================
// 第 6 组 · smoke：buildStyle 按开关拼装
// ======================================================================
group('CSS 拼装');
var cssAll = api.buildStyle({
    hideAds: true, hideActivity: true, hideFloatWidget: true, hideMemberPromo: true,
    hideRightSide: true, hideSign: true, hideFloorClutter: true, plainName: true,
    wideThread: true, picOriginal: true, highlightLZ: true, directLink: true
});
ok(cssAll.indexOf('.fengchao-wrap-feed') > -1, '含凤巢选择器');
ok(cssAll.indexOf('[class*="-ad-"]') > -1, '含 -ad- 属性选择器');
ok(cssAll.indexOf('.bus-top-activity-wrap') > -1, '含活动横幅选择器');
ok(cssAll.indexOf('body > .j_couplet') > -1, '含对联选择器');
ok(cssAll.indexOf('.j-placeholder-pay-member') > -1, '含会员推广选择器');
ok(cssAll.indexOf('.right_section') > -1, '含右栏选择器');
ok(cssAll.indexOf('#content{margin:0 auto') > -1, '右栏关闭时主栏居中');
ok(cssAll.indexOf('.d_sign') > -1, '含签名档选择器');
ok(cssAll.indexOf('.share_thread') > -1, '含楼层杂物选择器');
ok(cssAll.indexOf('.j_thread_list .vip_red') > -1, '含列表彩名选择器');
ok(cssAll.indexOf('.d_name .p_author_name') > -1, '含帖子页彩名选择器');
ok(cssAll.indexOf('width:1200px') > -1, '含宽屏列宽');
ok(cssAll.indexOf('.d_post_content .BDE_Image') > -1, '含正文图自适应');
ok(cssAll.indexOf('.tbx-lz-floor') > -1, '含楼主高亮样式');
ok((cssAll.match(/display:none !important/g) || []).length >= 7, '隐藏规则数量合理');

// 关掉 hideAds 后不含广告选择器
var cssNoAds = api.buildStyle({
    hideAds: false, hideActivity: false, hideFloatWidget: false, hideMemberPromo: false,
    hideRightSide: false, hideSign: false, hideFloorClutter: false, plainName: false,
    wideThread: false, picOriginal: false, highlightLZ: false, directLink: false
});
eq(cssNoAds, '', '全关时不产生任何规则');
ok(cssNoAds.indexOf('.fengchao-wrap-feed') === -1, '关 hideAds 后无凤巢选择器');

// 选择器表护栏：每开关至少 1 条、无 :has
group('选择器表护栏');
Object.keys(api.AD_SEL).forEach(function (k) {
    ok(Array.isArray(api.AD_SEL[k]) && api.AD_SEL[k].length >= 1, 'AD_SEL.' + k + ' 至少 1 条');
    api.AD_SEL[k].forEach(function (s) {
        ok(s.indexOf(':has(') === -1, 'AD_SEL.' + k + ' 无 :has()');
    });
});
ok(api.AD_SEL.hideAds.indexOf('[class*="-ad-"]') > -1, 'AD_SEL.hideAds 含 -ad- 判据');

// ======================================================================
// e2e 前置：jsdom 可用性
// ======================================================================
if (!JSDOM) {
    console.error('\njsdom 不可用，跳过 e2e（安装 .tmp/node_modules/jsdom 后重跑）');
    console.log('\n结果：pass=' + pass + ' fail=' + fail);
    process.exit(fail ? 1 : 0);
}

// e2e 工具：新建场景（boot 隔离：每场景独立 JSDOM，结束后 window.close()）
function newScene(html) {
    var dom = new JSDOM('<!DOCTYPE html><html><head></head><body>' + html + '</body></html>');
    global.window = dom.window;
    global.document = dom.window.document;
    global.MutationObserver = dom.window.MutationObserver;
    return dom;
}
function endScene(dom) {
    try { dom.window.close(); } catch (e) { /* 忽略 */ }
    global.window = null;
    global.document = null;
}

// ======================================================================
// 第 7 组 · e2e：列表页插入广告清扫（置顶夹层防误伤）
// ======================================================================
group('e2e 列表页插入广告');
(function () {
    var dom = newScene(
        '<ul id="thread_list">' +
        '<li class="j_thread_list" data-tid="101"><div>正常帖A</div></li>' +
        '<li class="j_thread_list"><div>插入广告</div></li>' +
        '<li class="thread_top_list_folder"><ul>' +
        '<li class="j_thread_list"><div>夹层内非帖子节点</div></li>' +
        '</ul></li>' +
        '<li class="j_thread_list" data-field="author_999" ><div>公告类无tid</div></li>' +
        '<li class="j_thread_list" data-tid="102"><div>正常帖B</div></li>' +
        '</ul>'
    );
    // 直接喂 LI 元素给判据（纯函数不依赖全局 document）
    var tl = document.querySelector('#thread_list');
    eq(api.isListAd(tl.children[0]), false, '有 data-tid 正常帖不判广告');
    eq(api.isListAd(tl.children[1]), true, '无 tid 直下列表子项判广告');
    eq(api.isListAd(tl.children[2]), false, '置顶夹层容器不判广告');
    eq(api.isListAd(tl.children[3]), false, 'data-field 含 author_ 的公告不判广告');
    // sweep：夹层内部 li 父级不是 #thread_list，天然不进判据
    var n = api.sweepListAds({ hideAds: true });
    eq(n, 1, '只清扫 1 条插入广告');
    ok(tl.children[1].style.display === 'none', '广告被隐藏');
    ok(tl.children[1].hasAttribute('data-tb-ad'), '广告打 data-tb-ad 标记');
    ok(tl.children[0].style.display === '', '正常帖不受影响');
    ok(tl.children[2].style.display === '', '置顶夹层不受影响');
    ok(tl.children[3].style.display === '', '公告类不受影响');
    // 重扫幂等
    eq(api.sweepListAds({ hideAds: true }), 0, '重扫幂等（标记位防重）');
    // 开关关
    ok(api.sweepListAds({ hideAds: false }) === 0, '开关关闭不清扫');
    endScene(dom);
})();

// ======================================================================
// 第 8 组 · e2e：帖子页楼层广告与楼主高亮
// ======================================================================
group('e2e 帖子页楼层');
(function () {
    var df = function (uid) { return JSON.stringify({ author: { user_id: uid }, content: { date: '2026-01-01' } }); };
    var dom = newScene(
        '<div id="j_p_postlist">' +
        '<div class="l_post" data-tid="100" data-field=\'' + df(11) + '\'><div class="d_post_content">1楼</div></div>' +
        '<div class="l_post" data-field=\'{"author":{"user_id":22}}\'><div>广告楼层无content无tid</div></div>' +
        '<div class="l_post" data-tid="100" data-field=\'' + df(22) + '\'><div class="d_post_content">2楼</div></div>' +
        '<div class="l_post" data-field=\'{"author":{"user_id":33}}\'><div>又一广告楼层</div></div>' +
        '</div>'
    );
    var pl = document.querySelector('#j_p_postlist');
    eq(api.isFloorAd(pl.children[0]), false, '正常楼层不判广告');
    eq(api.isFloorAd(pl.children[1]), true, '无 content 键楼层判广告');
    var r = api.domPass({ hideAds: true, directLink: false, picOriginal: false, highlightLZ: false });
    eq(r.ads, 2, '清扫 2 条广告楼层');
    ok(pl.children[1].style.display === 'none', '广告楼层1隐藏');
    ok(pl.children[3].style.display === 'none', '广告楼层2隐藏');
    ok(pl.children[0].style.display === '', '楼主楼层不受影响');
    eq(api.domPass({ hideAds: true, directLink: false, picOriginal: false, highlightLZ: false }).ads, 0, '重扫幂等');

    // 楼主高亮：楼主 uid=11，仅 1 楼是楼主
    var r2 = api.domPass({ hideAds: false, directLink: false, picOriginal: false, highlightLZ: true });
    eq(r2.lz, 1, '楼主楼层打类 1 处');
    ok(pl.children[0].classList.contains('tbx-lz-floor'), '1 楼加 tbx-lz-floor');
    ok(!pl.children[2].classList.contains('tbx-lz-floor'), '2 楼（uid22）不加类');
    // 全量重算：无重复累加
    eq(api.domPass({ hideAds: false, directLink: false, picOriginal: false, highlightLZ: true }).lz, 0, '重扫高亮幂等');
    endScene(dom);
})();

// ======================================================================
// 第 9 组 · e2e：图片原图化与链接直链化（DOM 出口）
// ======================================================================
group('e2e 图片与链接');
(function () {
    var dom = newScene(
        '<div id="j_p_postlist">' +
        '<div class="l_post"><div class="d_post_content">' +
        '<img class="BDE_Image" src="https://imgsrc.baidu.com/forum/w%3D580/sign=a/a.jpg">' +
        '<img class="BDE_Image" data-original="https://imgsrc.baidu.com/forum/pic/item/b.jpg" src="https://imgsrc.baidu.com/forum/w%3D580/sign=b/b.jpg">' +
        '<img class="BDE_Image" src="https://imgsrc.baidu.com/forum/pic/item/c.jpg">' +
        '<img src="https://imgsrc.baidu.com/forum/w%3D580/sign=d/d.jpg">' +
        '<a href="http://jump2.bdimg.com/safecheck/index?url=http%3A%2F%2Fexample.com%2Ft1">外链1</a>' +
        '<a href="http://jump2.bdimg.com/safecheck/index?x=1">http://example.org/t2</a>' +
        '<a href="http://jump2.bdimg.com/safecheck/index?url=http%3A%2F%2Ftieba.baidu.com%2Fp%2F9">站内跳转</a>' +
        '<a href="http://example.com/direct">普通链接</a>' +
        '</div></div></div>'
    );
    var r = api.domPass({ hideAds: false, directLink: true, picOriginal: true, highlightLZ: false });
    eq(r.pics, 2, '改写 2 张压缩图');
    var imgs = document.querySelectorAll('img.BDE_Image');
    eq(imgs[0].getAttribute('src'), 'https://imgsrc.baidu.com/forum/pic/item/a.jpg', '压缩图换原图');
    eq(imgs[1].getAttribute('src'), 'https://imgsrc.baidu.com/forum/pic/item/b.jpg', 'data-original 优先');
    eq(imgs[2].getAttribute('src'), 'https://imgsrc.baidu.com/forum/pic/item/c.jpg', '已是原图不动');
    ok(!imgs[0].getAttribute('src').match(/w%3D580/), 'src 不再含尺寸段');
    ok(!document.querySelectorAll('img')[3].getAttribute('src').match(/pic\/item/), '非 BDE_Image 不处理');

    var as = document.querySelectorAll('a');
    eq(r.links, 2, '改写 2 条中转外链（参数解码 + 锚文本兜底）');
    eq(as[0].getAttribute('href'), 'http://example.com/t1', '编码参数直链化');
    eq(as[1].getAttribute('href'), 'http://example.org/t2', 'safecheck 锚文本即目标，兜底改写');
    ok(as[2].getAttribute('href').indexOf('jump2') > -1, '百度系目标不改写');
    eq(as[3].getAttribute('href'), 'http://example.com/direct', '普通链接不动');
    eq(api.domPass({ hideAds: false, directLink: true, picOriginal: true, highlightLZ: false }).links, 0, '重扫幂等');
    endScene(dom);
})();

// ======================================================================
// 第 10 组 · e2e：buildStyle + style 元素挂载（真实 document）
// ======================================================================
group('e2e 样式挂载');
(function () {
    var dom = newScene('<div id="content"><div class="right_section">右侧栏</div></div>');
    api.__setOpt('hideRightSide', true);
    api.__setOpt('hideAds', true);
    // 直接向 head 写样式（applyStyle 在浏览器端跑；此处验证 buildStyle 产物对夹具生效）
    var st = document.createElement('style');
    st.textContent = api.buildStyle({ hideRightSide: true, hideAds: false });
    document.head.appendChild(st);
    var rs = document.querySelector('.right_section');
    eq(dom.window.getComputedStyle(rs).display, 'none', '右栏选择器对夹具生效（隐藏）');
    var content = document.querySelector('#content');
    eq(dom.window.getComputedStyle(content).getPropertyValue('margin-left'), 'auto', '主栏居中 margin auto 左');
    eq(dom.window.getComputedStyle(content).getPropertyValue('margin-right'), 'auto', '主栏居中 margin auto 右');
    // 全关后规则消失
    var st2 = document.createElement('style');
    st2.textContent = api.buildStyle({ hideRightSide: false });
    document.head.appendChild(st2);
    eq(dom.window.getComputedStyle(content).getPropertyValue('width'), 'auto', '关宽屏后无 1200px 覆盖');
    endScene(dom);
})();

// ======================================================================
// 第 11 组 · e2e：面板懒挂载与开关切换
// ======================================================================
group('e2e 设置面板');
(function () {
    var dom = newScene('<div></div>');
    ok(!document.getElementById('tb-panel'), '未打开前无面板节点（懒挂载）');
    api.bindPanelEvents();   // 浏览器端由 start() 调用；此处显式绑定以测事件链
    api.buildUI();
    var panel = document.getElementById('tb-panel');
    var overlay = document.getElementById('tb-overlay');
    ok(panel && overlay, '打开后面板与遮罩存在');
    eq(document.querySelectorAll('.tb-page').length, 4, '4 组页面渲染');
    eq(document.querySelectorAll('.tb-switch input').length, 12, '12 个开关渲染');
    // 开关切换 → saveOpt → 落盘
    var input = panel.querySelector('input[data-opt="hideSign"]');
    input.checked = true;
    input.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    eq(GM_STORE['tb.hideSign'], true, '切换开关即时落盘');
    // Esc 关闭
    api.openPanel();
    ok(panel.classList.contains('tb-open'), 'openPanel 打开');
    document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    ok(!panel.classList.contains('tb-open'), 'Esc 关闭面板');
    api.closePanel();
    endScene(dom);
})();

// ======================================================================
// 汇总
// ======================================================================
console.log('\n结果：pass=' + pass + ' fail=' + fail);
process.exit(fail ? 1 : 0);
