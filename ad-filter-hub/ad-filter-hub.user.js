// ==UserScript==
// @name         通用广告无感过滤助手
// @namespace    js-hub/ad-filter-hub
// @version      1.0.16
// @description  document-start 移动网页干扰过滤内核：事件决策、资源插入拦截、可逆 DOM 修饰、站点降级、健康熔断与零网络请求诊断面板。
// @author       EFate
// @copyright    2026 EFate
// @license      MIT
// @match        *://*/*
// @match        https://bxs.lozhy.top/*
// @match        https://cn8.91short.com/*
// @include      *://*/*
// @run-at       document-start
// @grant        none
// @updateURL    https://raw.githubusercontent.com/EFate/js-hub/refs/heads/main/ad-filter-hub/ad-filter-hub.user.js
// @downloadURL  https://raw.githubusercontent.com/EFate/js-hub/refs/heads/main/ad-filter-hub/ad-filter-hub.user.js
// @icon         data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2232%22%20height%3D%2232%22%20viewBox%3D%220%200%2032%2032%22%20fill%3D%22none%22%20stroke%3D%22currentColor%22%20aria-hidden%3D%22true%22%3E%3Crect%20x%3D%221.5%22%20y%3D%221.5%22%20width%3D%2229%22%20height%3D%2229%22%20rx%3D%229%22%20fill%3D%22%23080d10%22%20stroke%3D%22%23263641%22%20stroke-width%3D%221%22%2F%3E%3Cg%20fill%3D%22none%22%20stroke%3D%22%235bd68f%22%20stroke-width%3D%222%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Cpath%20d%3D%22M16%205.8%2024%209.2v6.1c0%204.7-3.2%207.9-8%209.4-4.8-1.5-8-4.7-8-9.4V9.2z%22%2F%3E%3Cpath%20d%3D%22M11%2012h10l-3.4%204.1v4.2l-3.2%201.5v-5.7z%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E
// ==/UserScript==

(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) {
        module.exports = api;
    } else if (root) {
        root.AD_FILTER_HUB = api;
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    var VERSION = '1.0.16';
    var ZERO_INJECTION = false;
    var SCRIPT_ICON = String.raw`<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" aria-hidden="true"><rect x="1.5" y="1.5" width="29" height="29" rx="9" fill="#080d10" stroke="#263641" stroke-width="1"/><g fill="none" stroke="#5bd68f" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 5.8 24 9.2v6.1c0 4.7-3.2 7.9-8 9.4-4.8-1.5-8-4.7-8-9.4V9.2z"/><path d="M11 12h10l-3.4 4.1v4.2l-3.2 1.5v-5.7z"/></g></svg>`;
    var STYLE_ID = 'afh-style';
    var MARK_STATE = 'data-afh-state';
    var MARK_RULE = 'data-afh-rule';
    var MARK_PROCESSED = 'data-afh-processed';
    var MARK_BLOCKED = 'data-afh-blocked';
    var AUDIT_LIMIT = 200;
    var MAX_BATCH = 120;
    var MAX_INITIAL = 240;
    var MAX_SUBTREE = 160;

    var UI_CSS = String.raw`
.afh-scope {
  color-scheme: dark;
  --afh-bg: #0b1014;
  --afh-bg-2: #101820;
  --afh-bg-3: #17242e;
  --afh-bd: #263641;
  --afh-bd-2: #1b2932;
  --afh-bd-strong: #506575;
  --afh-fg: #e9eef2;
  --afh-fg-2: #a3b1bb;
  --afh-fg-3: #788892;
  --afh-accent: #5bd68f;
  --afh-accent-2: #3fbd76;
  --afh-accent-fg: #07120c;
  --afh-accent-soft: rgba(91, 214, 143, .12);
  --afh-good: #5bd68f;
  --afh-warn: #e5b35b;
  --afh-bad: #ff7b72;
  --afh-info: #6cb6ff;
  --afh-focus: #8be9b5;
  --afh-focus-ring: 0 0 0 3px rgba(91, 214, 143, .28);
  --afh-overlay: rgba(0, 0, 0, .62);
  --afh-shadow: 0 20px 70px rgba(0, 0, 0, .42);
  --afh-radius: 14px;
  --afh-font: -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei UI", "Noto Sans SC", sans-serif;
  --afh-mono: "Cascadia Code", "SFMono-Regular", Consolas, monospace;
  font: 13px/1.5 var(--afh-font);
  color: var(--afh-fg);
}
.afh-scope, .afh-scope *, .afh-scope *::before, .afh-scope *::after { box-sizing: border-box; }
.afh-scope button, .afh-scope input, .afh-scope select, .afh-scope textarea { font: inherit; }
.afh-scope svg { width: 1em; height: 1em; flex: none; }
@media (prefers-color-scheme: light) {
  .afh-scope:not(.afh-dark) {
    color-scheme: light;
    --afh-bg: #f7faf8;
    --afh-bg-2: #ffffff;
    --afh-bg-3: #eef4f1;
    --afh-bd: #d5e0da;
    --afh-bd-2: #e4ece7;
    --afh-bd-strong: #7f8e87;
    --afh-fg: #101820;
    --afh-fg-2: #4d5f68;
    --afh-fg-3: #5f6f78;
    --afh-accent: #147a4b;
    --afh-accent-2: #0f633d;
    --afh-accent-fg: #ffffff;
    --afh-accent-soft: rgba(20, 122, 75, .10);
    --afh-good: #1f7a4d;
    --afh-warn: #8a5a00;
    --afh-bad: #b83c3c;
    --afh-info: #1f6fb2;
    --afh-focus: #147a4b;
    --afh-focus-ring: 0 0 0 3px rgba(20, 122, 75, .22);
    --afh-overlay: rgba(8, 18, 14, .36);
    --afh-shadow: 0 20px 60px rgba(16, 24, 32, .16);
  }
}
.afh-scope.afh-light {
  color-scheme: light;
  --afh-bg: #f7faf8;
  --afh-bg-2: #ffffff;
  --afh-bg-3: #eef4f1;
  --afh-bd: #d5e0da;
  --afh-bd-2: #e4ece7;
  --afh-bd-strong: #7f8e87;
  --afh-fg: #101820;
  --afh-fg-2: #4d5f68;
  --afh-fg-3: #5f6f78;
  --afh-accent: #147a4b;
  --afh-accent-2: #0f633d;
  --afh-accent-fg: #ffffff;
  --afh-accent-soft: rgba(20, 122, 75, .10);
  --afh-good: #1f7a4d;
  --afh-warn: #8a5a00;
  --afh-bad: #b83c3c;
  --afh-info: #1f6fb2;
  --afh-focus: #147a4b;
  --afh-focus-ring: 0 0 0 3px rgba(20, 122, 75, .22);
  --afh-overlay: rgba(8, 18, 14, .36);
  --afh-shadow: 0 20px 60px rgba(16, 24, 32, .16);
}
#afh-overlay {
  position: fixed; inset: 0; z-index: 2147483001;
  background: var(--afh-overlay); opacity: 0; visibility: hidden; pointer-events: none;
  transition: opacity .22s ease, visibility .22s ease;
}
#afh-overlay.afh-open { opacity: 1; visibility: visible; pointer-events: auto; }
#afh-panel {
  position: fixed; left: 50%; top: 50%; z-index: 2147483002;
  width: 560px; max-width: calc(100vw - 24px); max-height: min(84vh, 760px);
  display: flex; flex-direction: column; overflow: hidden;
  background: var(--afh-bg); border: 1px solid var(--afh-bd); border-radius: var(--afh-radius);
  box-shadow: var(--afh-shadow); opacity: 0; visibility: hidden; pointer-events: none;
  transform: translate(-50%, -46%) scale(.98);
  transition: opacity .22s ease, transform .22s cubic-bezier(.4,0,.2,1), visibility .22s ease;
}
#afh-panel.afh-open { opacity: 1; visibility: visible; pointer-events: auto; transform: translate(-50%, -50%) scale(1); }
.afh-head { display: flex; align-items: center; gap: 10px; padding: 14px 16px; border-bottom: 1px solid var(--afh-bd-2); }
.afh-brand { display: inline-flex; width: 32px; height: 32px; flex: none; color: var(--afh-accent); }
.afh-brand svg { width: 30px; height: 30px; }
.afh-head-copy { min-width: 0; flex: 1; }
.afh-title { margin: 0; color: var(--afh-fg); font-size: 15px; font-weight: 650; }
.afh-subtitle { margin: 2px 0 0; color: var(--afh-fg-2); font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.afh-badge { padding: 3px 8px; border: 1px solid var(--afh-bd); border-radius: 999px; color: var(--afh-accent); font: 11px/1.4 var(--afh-mono); }
.afh-icon-btn, .afh-btn { min-height: 36px; border: 1px solid var(--afh-bd); border-radius: 8px; background: var(--afh-bg-2); color: var(--afh-fg); cursor: pointer; }
.afh-icon-btn { width: 36px; padding: 0; font-size: 18px; line-height: 1; }
.afh-btn { padding: 6px 12px; }
.afh-btn:hover, .afh-icon-btn:hover { border-color: var(--afh-bd-strong); background: var(--afh-bg-3); }
.afh-btn-primary { border-color: var(--afh-accent); background: var(--afh-accent); color: var(--afh-accent-fg); font-weight: 650; }
.afh-btn-primary:hover { border-color: var(--afh-accent-2); background: var(--afh-accent-2); }
.afh-tabs { display: flex; gap: 4px; padding: 8px 14px 0; border-bottom: 1px solid var(--afh-bd-2); overflow-x: auto; }
.afh-tab { min-height: 36px; padding: 5px 10px; border: 0; border-bottom: 2px solid transparent; background: transparent; color: var(--afh-fg-2); cursor: pointer; white-space: nowrap; }
.afh-tab.afh-on { border-bottom-color: var(--afh-accent); color: var(--afh-fg); }
.afh-body { overflow: auto; padding: 14px 16px; }
.afh-page[hidden] { display: none; }
.afh-kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.afh-kpi { min-width: 0; padding: 10px; border: 1px solid var(--afh-bd); border-radius: 10px; background: var(--afh-bg-2); }
.afh-kpi-label { color: var(--afh-fg-2); font-size: 11px; }
.afh-kpi-value { margin-top: 3px; color: var(--afh-fg); font: 600 18px/1.2 var(--afh-mono); }
.afh-kpi-value.afh-good { color: var(--afh-good); }
.afh-kpi-value.afh-warn { color: var(--afh-warn); }
.afh-kpi-value.afh-bad { color: var(--afh-bad); }
.afh-quick-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
.afh-status { margin-top: 12px; padding: 9px 11px; border: 1px solid var(--afh-bd); border-left: 3px solid var(--afh-info); border-radius: 8px; background: var(--afh-bg-2); color: var(--afh-fg-2); font-size: 12px; }
.afh-status.afh-warn { border-left-color: var(--afh-warn); }
.afh-status.afh-bad { border-left-color: var(--afh-bad); }
.afh-list { display: grid; gap: 7px; margin: 0; padding: 0; list-style: none; }
.afh-list li { padding: 8px 10px; border: 1px solid var(--afh-bd-2); border-radius: 8px; background: var(--afh-bg-2); color: var(--afh-fg-2); font-size: 12px; overflow-wrap: anywhere; }
.afh-list strong { color: var(--afh-fg); font-weight: 600; }
.afh-empty { padding: 24px 12px; color: var(--afh-fg-2); text-align: center; font-size: 12px; }
.afh-rules { display: grid; gap: 10px; }
.afh-rule-block { padding: 10px; border: 1px solid var(--afh-bd); border-radius: 9px; background: var(--afh-bg-2); }
.afh-rule-block h3 { margin: 0 0 5px; color: var(--afh-fg); font-size: 12px; font-weight: 650; }
.afh-rule-block p { margin: 0; color: var(--afh-fg-2); font: 11px/1.6 var(--afh-mono); overflow-wrap: anywhere; }
.afh-foot { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 16px; border-top: 1px solid var(--afh-bd-2); color: var(--afh-fg-3); font-size: 11px; }
.afh-entry { position: fixed; right: 16px; bottom: 16px; z-index: 2147483000; display: inline-flex; align-items: center; gap: 6px; min-height: 36px; padding: 5px 10px; border: 1px solid var(--afh-bd); border-radius: 999px; background: var(--afh-bg); color: var(--afh-fg); box-shadow: var(--afh-shadow); cursor: pointer; font: 12px/1.3 var(--afh-font); }
.afh-entry svg { width: 20px; height: 20px; }
.afh-toasts { position: fixed; left: 50%; bottom: 64px; z-index: 2147483004; display: grid; gap: 7px; transform: translateX(-50%); pointer-events: none; }
.afh-toast { padding: 8px 12px; border: 1px solid var(--afh-bd); border-radius: 8px; background: var(--afh-bg-3); color: var(--afh-fg); box-shadow: var(--afh-shadow); font-size: 12px; opacity: 0; transform: translateY(8px); transition: opacity .2s, transform .2s; }
.afh-toast.afh-show { opacity: 1; transform: none; }
.afh-scope :where(button, input, select, textarea, a, [tabindex]):focus-visible { outline: 2px solid var(--afh-focus); outline-offset: 2px; }
@media (pointer: coarse) { .afh-btn, .afh-icon-btn, .afh-tab { min-height: 44px; } }
@media (prefers-reduced-motion: reduce) { .afh-scope *, .afh-scope *::before, .afh-scope *::after { animation-duration: .01ms !important; transition-duration: .01ms !important; } }
@media (max-width: 640px) { .afh-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 520px) { #afh-panel { width: calc(100vw - 20px); max-height: 88vh; border-radius: 12px; } .afh-head, .afh-body, .afh-foot { padding-left: 14px; padding-right: 14px; } .afh-kpi-value { font-size: 17px; } }
`;    var MODES = {
        NORMAL: 'NORMAL',
        CONSERVATIVE: 'CONSERVATIVE',
        SAFE: 'SAFE',
        BYPASS: 'BYPASS'
    };

    var ACTIONS = {
        ALLOW: 'ALLOW',
        BLOCK_INSERTION: 'BLOCK_INSERTION',
        BLOCK_POPUP: 'BLOCK_POPUP',
        CANCEL_NAVIGATION: 'CANCEL_NAVIGATION',
        HIDE_ELEMENT: 'HIDE_ELEMENT',
        RESTORE_ELEMENT: 'RESTORE_ELEMENT',
        OBSERVE_ONLY: 'OBSERVE_ONLY',
        ENTER_SAFE_MODE: 'ENTER_SAFE_MODE',
        BYPASS: 'BYPASS'
    };

    var RESOURCE_TYPES = {
        SCRIPT: 'script',
        IFRAME: 'iframe',
        IMAGE: 'image',
        MEDIA: 'media',
        VIDEO: 'video',
        AUDIO: 'audio',
        STYLESHEET: 'stylesheet',
        FONT: 'font',
        FETCH: 'fetch',
        XHR: 'xhr',
        BEACON: 'beacon',
        WEBSOCKET: 'websocket',
        EVENTSOURCE: 'eventsource',
        NAVIGATION: 'navigation',
        DOCUMENT: 'document',
        POPUP: 'popup',
        UNKNOWN: 'unknown'
    };

    var EVENT_TYPES = {
        RESOURCE_INSERT: 'RESOURCE_INSERT',
        RESOURCE_ATTRIBUTE_CHANGE: 'RESOURCE_ATTRIBUTE_CHANGE',
        WINDOW_OPEN: 'WINDOW_OPEN',
        LINK_CLICK: 'LINK_CLICK',
        FORM_SUBMIT: 'FORM_SUBMIT',
        NAVIGATION_ATTEMPT: 'NAVIGATION_ATTEMPT',
        DOM_NODE_ADDED: 'DOM_NODE_ADDED',
        COSMETIC_MATCH: 'COSMETIC_MATCH',
        HEALTH_FAILURE: 'HEALTH_FAILURE'
    };

    var DEFAULT_HEALTH = {
        minTextRatio: 0.35,
        minLinkRatio: 0.25,
        minTextForTextCheck: 200,
        minLinksForLinkCheck: 8,
        maxHidesPerBatch: 80
    };

    var PROTECTED_SELECTORS = [
        'html',
        'head',
        'body',
        'main',
        '[role="main"]',
        '#app',
        '#root',
        '#__next',
        '#__nuxt',
        '#main',
        'video',
        'audio',
        'canvas',
        '.dplayer',
        '.player',
        '.video-js',
        '#player',
        '[data-player]',
        'iframe[src^="/embed/"]',
        'iframe[src*="player"]',
        'iframe[src*="embed"]'
    ];

    var GLOBAL_HIDE_SELECTORS = [
        '.xqbj-component-ssp-float-icon',
        '.xqbj-component-ssp-popup-icon-container',
        '.hg-ssp-floating',
        '.exo-native-widget-item',
        '.post-card-ads',
        '.home-benefits-float',
        'img[class*="imgad"]',
        'img[data-id^="ad"]',
        'iframe[src*="HereByAD"]',
        'iframe[id="HereByAD1"]',
        'iframe[src*="tsyndicate.com"]',
        'iframe[src*="forkedspare.com"]'
    ];

    var GLOBAL_CSS_SELECTORS = [
        '.xqbj-component-ssp-float-icon',
        '.xqbj-component-ssp-popup-icon-container',
        '.hg-ssp-floating',
        '.exo-native-widget-item',
        '.post-card-ads',
        '.home-benefits-float',
        'img[class*="imgad"]',
        'img[data-id^="ad"]',
        'iframe[src*="HereByAD"]',
        'iframe[id="HereByAD1"]',
        'iframe[src*="tsyndicate.com"]',
        'iframe[src*="forkedspare.com"]'
    ];

    var STRONG_AD_PATH_PATTERNS = [
        /\/api\/sdk\/ad\//i,
        /\/flink\/url\.php/i,
        /\/click\.php/i,
        /\/popunder(?:\/|\.|$)/i,
        /\/prebid(?:\/|\.|$)/i,
        /\/vast(?:\/|\.|$)/i,
        /\/vmap(?:\/|\.|$)/i
    ];

    var GLOBAL_BLOCK_RULES = [
        { id: 'net-clickadu', hostSuffixes: ['clickadu.io'], resourceTypes: ['script','iframe','image','fetch','xhr','beacon','popup'] },
        { id: 'net-juicyads', hostSuffixes: ['juicyads.com'], resourceTypes: ['script','iframe','image','fetch','xhr','beacon','popup'] },
        { id: 'net-tsyndicate', hostSuffixes: ['tsyndicate.com'], resourceTypes: ['script','iframe','image','fetch','xhr','beacon','popup'] },
        { id: 'net-forkedspare', hostSuffixes: ['forkedspare.com'], resourceTypes: ['script','iframe','image','fetch','xhr','beacon','popup'] },
        { id: 'net-doubleclick', hostSuffixes: ['doubleclick.net'], resourceTypes: ['script','iframe','image','fetch','xhr','beacon','popup'] },
        { id: 'net-googlesyndication', hostSuffixes: ['googlesyndication.com'], resourceTypes: ['script','iframe','image','fetch','xhr','beacon','popup'] },
        { id: 'net-google-adservice', hostSuffixes: ['adservice.google.com'], resourceTypes: ['script','iframe','image','fetch','xhr','beacon','popup'] },
        { id: 'net-popads', hostSuffixes: ['popads.net'], resourceTypes: ['script','iframe','fetch','xhr','beacon','popup'] },
        { id: 'net-propellerads', hostSuffixes: ['propellerads.com'], resourceTypes: ['script','iframe','fetch','xhr','beacon','popup'] },
        { id: 'net-sexymeet', hostSuffixes: ['sexymeet.tv'], resourceTypes: ['script','iframe','fetch','xhr','beacon','popup'] },
        { id: 'path-api-ad', pathIncludes: ['/api/sdk/ad/'], resourceTypes: ['script','iframe','image','fetch','xhr','beacon'] },
        { id: 'path-flink', pathIncludes: ['/flink/url.php'], resourceTypes: ['script','iframe','image','fetch','xhr','beacon','popup','navigation'] },
        { id: 'path-click-php', pathIncludes: ['/click.php'], resourceTypes: ['script','iframe','image','fetch','xhr','beacon','popup','navigation'] },
        { id: 'url-herebyad', urlIncludes: ['HereByAD'], resourceTypes: ['script','iframe'] }
    ];

    var DEFAULT_PROFILE = {
        id: 'global-balanced',
        hosts: [],
        mode: MODES.NORMAL,
        version: '1.0.0',
        allowResources: [],
        blockResources: [],
        hideSelectors: [],
        cssSelectors: [],
        protectSelectors: [],
        behaviorRules: { blockUnsolicitedPopups: true, blockExtraPopups: true },
        disabledModules: [],
        healthCriteria: {}
    };
    var SITE_PROFILES = [
        {
            id: 'xen-safe', hosts: ['xen.wtos.top'], mode: MODES.SAFE, version: '1.0.0',
            allowResources: [], blockResources: [], hideSelectors: [], cssSelectors: [],
            protectSelectors: [], behaviorRules: { blockUnsolicitedPopups: true, blockExtraPopups: true },
            disabledModules: ['css', 'dom'], healthCriteria: {}
        },
        {
            id: 'lozhy-safe', hosts: ['bxs.lozhy.top', 'lso.lozhy.top'], mode: MODES.SAFE, version: '1.0.0',
            allowResources: [], blockResources: [], hideSelectors: [], cssSelectors: [],
            protectSelectors: [], behaviorRules: { blockUnsolicitedPopups: true, blockExtraPopups: true },
            disabledModules: ['css', 'dom'], healthCriteria: {}
        },
        {
            id: '51-video', hosts: ['d2jj9xdphpyf9i.cloudfront.net', '51sptv.com'], mode: MODES.NORMAL, version: '1.0.0',
            allowResources: [],
            blockResources: [{ id: '51-path-ad', pathIncludes: ['/api/sdk/ad/'], resourceTypes: ['script','iframe','image','fetch','xhr','beacon'] }],
            hideSelectors: ['.xqbj-component-ssp-float-icon', '.xqbj-component-ssp-popup-icon-container', 'article.ad-item', 'a.xqbj-component-ssp-list-item'],
            cssSelectors: ['.xqbj-component-ssp-float-icon', '.xqbj-component-ssp-popup-icon-container'],
            protectSelectors: [], behaviorRules: { blockUnsolicitedPopups: true, blockExtraPopups: true },
            disabledModules: [], healthCriteria: {}
        },
        {
            id: 'qinav', hosts: ['qinav.com'], mode: MODES.CONSERVATIVE, version: '1.0.0',
            allowResources: [{ id: 'qinav-player', urlIncludes: ['/embed/'], resourceTypes: ['iframe'] }],
            blockResources: [], hideSelectors: [], cssSelectors: [],
            protectSelectors: ['iframe[src^="/embed/"]'], behaviorRules: { blockUnsolicitedPopups: true, blockExtraPopups: true },
            disabledModules: [], healthCriteria: {}
        },
        {
            id: 'xanimu', hosts: ['xanimu.ws', 'xanimu.one', 'xanimu.art', 'xanimu.net', 'xanimu.top', 'xanimu.sbs'], mode: MODES.NORMAL, version: '1.0.0',
            allowResources: [{ id: 'xanimu-player', urlIncludes: ['/embed/', '/player/'], resourceTypes: ['iframe'] }],
            blockResources: [], hideSelectors: ['iframe[src*="HereByAD"]', 'iframe[src*="forkedspare.com"]', '.exo-native-widget-item'],
            cssSelectors: ['iframe[src*="HereByAD"]', 'iframe[src*="forkedspare.com"]', '.exo-native-widget-item'],
            protectSelectors: [], behaviorRules: { blockUnsolicitedPopups: true, blockExtraPopups: true },
            disabledModules: [], healthCriteria: {}
        },
        {
            id: 'huangguo-drama', hosts: ['ipycpknh.cc'], mode: MODES.CONSERVATIVE, version: '1.0.0',
            allowResources: [], blockResources: [],
            hideSelectors: ['.hg-ssp-floating', 'a.hg-hero__cover-link[rel~="sponsored"]', 'a[rel~="sponsored"]'],
            cssSelectors: ['.hg-ssp-floating'], protectSelectors: [],
            behaviorRules: { blockUnsolicitedPopups: true, blockExtraPopups: true }, disabledModules: [], healthCriteria: {}
        },
        {
            id: 'liz-drama', hosts: ['liz04.com'], mode: MODES.NORMAL, version: '1.0.0',
            allowResources: [], blockResources: [],
            hideSelectors: ['.ad-placement', '.ad-configured', 'img.ad-placement__image'],
            cssSelectors: ['.ad-configured', 'img.ad-placement__image'], protectSelectors: [],
            behaviorRules: { blockUnsolicitedPopups: true, blockExtraPopups: true }, disabledModules: [], healthCriteria: {}
        },
        {
            id: 'mrds-daily', hosts: ['mrds66.cc'], mode: MODES.CONSERVATIVE, version: '1.0.0',
            allowResources: [], blockResources: [],
            hideSelectors: ['.popup-container', '.post-card-ads', 'a[rel~="sponsored"]'],
            cssSelectors: ['.post-card-ads'], protectSelectors: [],
            behaviorRules: { blockUnsolicitedPopups: true, blockExtraPopups: true }, disabledModules: [], healthCriteria: {}
        },
        {
            id: 'laimei', hosts: ['wwwlameicom1.com'], mode: MODES.CONSERVATIVE, version: '1.0.0',
            allowResources: [], blockResources: [],
            hideSelectors: ['.home-banner-carousel', '.home-benefits-float', 'a.home-banner[href*="channelCode"]'],
            cssSelectors: ['.home-benefits-float'], protectSelectors: [],
            behaviorRules: { blockUnsolicitedPopups: true, blockExtraPopups: true }, disabledModules: [], healthCriteria: {}
        },
        {
            id: 'rouman', hosts: ['roum29.xyz', 'rouman5.com'], mode: MODES.CONSERVATIVE, version: '1.0.0',
            allowResources: [], blockResources: [],
            hideSelectors: ['iframe[src*="tsyndicate.com"]'], cssSelectors: ['iframe[src*="tsyndicate.com"]'],
            protectSelectors: [], behaviorRules: { blockUnsolicitedPopups: true, blockExtraPopups: true },
            disabledModules: [], healthCriteria: {}
        },
        {
            id: 'rousewu', hosts: ['rousewu.cc'], mode: MODES.SAFE, version: '1.0.0',
            allowResources: [], blockResources: [], hideSelectors: [], cssSelectors: [], protectSelectors: [],
            behaviorRules: { blockUnsolicitedPopups: true, blockExtraPopups: true },
            disabledModules: ['css', 'dom'], healthCriteria: {}
        },
        {
            id: 'qpv-wall', hosts: ['qpv.yzfnb8.pics'], mode: MODES.CONSERVATIVE, version: '1.0.0',
            allowResources: [{ id: 'qpv-cover', resourceTypes: ['image'], pathIncludes: ['/pic/'] }],
            blockResources: [{ id: 'qpv-flink', pathIncludes: ['/000/flink/url.php'], resourceTypes: ['script','iframe','image','fetch','xhr','beacon','popup','navigation'] }],
            hideSelectors: ['img[src^="http"][src$=".gif"]', '.u702fe.TypeB_u17f6c', '.u702fe.TypeA_u82adc', '.ua220d.TypeB_u0d6fc', '.ua220d.TypeA_u34a89', 'a.btn-danger.btn-lg[href^="http"]', 'a[href*="/000/flink/url.php"]'],
            cssSelectors: ['img[src^="http"][src$=".gif"]'], protectSelectors: [],
            behaviorRules: { blockUnsolicitedPopups: true, blockExtraPopups: true }, disabledModules: [], healthCriteria: {}
        },
        {
            id: 'cn8-91short', hosts: ['cn8.91short.com'], mode: MODES.CONSERVATIVE, version: '1.0.0',
            allowResources: [], blockResources: [],
            hideSelectors: ['img.imgad33', 'img[data-id^="ad"]'], cssSelectors: [], protectSelectors: [],
            behaviorRules: { blockUnsolicitedPopups: true, blockExtraPopups: true }, disabledModules: [], healthCriteria: {}
        }
    ];

    var SITE_PROFILE_INDEX = {};
    for (var profileIndex = 0; profileIndex < SITE_PROFILES.length; profileIndex++) {
        var profileEntry = SITE_PROFILES[profileIndex];
        for (var hostIndex = 0; hostIndex < profileEntry.hosts.length; hostIndex++) {
            SITE_PROFILE_INDEX[normalizeHost(profileEntry.hosts[hostIndex])] = profileEntry;
        }
    }

    function normalizeHost(input) {
        if (!input) return '';
        var value = String(input).trim().toLowerCase();
        if (/^https?:\/\//i.test(value)) {
            try { value = new URL(value).hostname; } catch (e) { /* keep literal */ }
        }
        value = value.split(':')[0].split('/')[0].replace(/\.$/, '');
        return value.replace(/^(www|m)\./, '');
    }

    function getSiteKey(host) {
        var normalized = normalizeHost(host);
        var parts = normalized.split('.');
        if (parts.length <= 2) return normalized;
        var secondLevel = parts[parts.length - 2];
        if (['co','com','net','org','gov','ac','edu'].indexOf(secondLevel) >= 0) {
            return parts.slice(-3).join('.');
        }
        return parts.slice(-2).join('.');
    }

    function isThirdParty(targetHost, pageHost) {
        var target = getSiteKey(targetHost);
        var page = getSiteKey(pageHost);
        return Boolean(target && page && target !== page);
    }

    function normalizeUrl(raw, base) {
        if (!raw) return null;
        var value = String(raw).trim();
        if (!value || value === '#' || value === 'about:blank' || value.indexOf('javascript:') === 0) return null;
        if (value.indexOf('//') === 0) value = 'https:' + value;
        try { return new URL(value, base || (typeof location !== 'undefined' ? location.href : undefined)); }
        catch (e) { return null; }
    }

    function findSiteProfile(host) {
        var normalized = normalizeHost(host);
        if (!normalized) return DEFAULT_PROFILE;
        if (SITE_PROFILE_INDEX[normalized]) return SITE_PROFILE_INDEX[normalized];
        for (var i = 0; i < SITE_PROFILES.length; i++) {
            var profile = SITE_PROFILES[i];
            for (var j = 0; j < profile.hosts.length; j++) {
                var ruleHost = normalizeHost(profile.hosts[j]);
                if (ruleHost && normalized.endsWith('.' + ruleHost)) return profile;
            }
        }
        return DEFAULT_PROFILE;
    }

    function matchesHostList(host, rule) {
        var normalized = normalizeHost(host);
        if (!normalized || !rule) return false;
        if (rule.hosts && rule.hosts.some(function (item) { return normalizeHost(item) === normalized; })) return true;
        if (rule.hostSuffixes && rule.hostSuffixes.some(function (item) {
            var suffix = normalizeHost(item);
            return normalized === suffix || normalized.endsWith('.' + suffix);
        })) return true;
        return false;
    }

    function matchesUrlRule(url, rule) {
        if (!url || !rule) return false;
        var href = String(url);
        if (rule.pathIncludes && rule.pathIncludes.some(function (part) { return href.indexOf(part) >= 0; })) return true;
        if (rule.urlIncludes && rule.urlIncludes.some(function (part) { return href.indexOf(part) >= 0; })) return true;
        if (rule.pathPatterns && rule.pathPatterns.some(function (pattern) { return pattern.test(href); })) return true;
        if (!rule.pathIncludes && !rule.urlIncludes && !rule.pathPatterns) return true;
        return false;
    }

    function matchesResourceRule(ctx, rule) {
        if (!ctx || !rule) return false;
        if (rule.resourceTypes && rule.resourceTypes.indexOf(ctx.resourceType) < 0) return false;
        if (rule.hosts || rule.hostSuffixes) {
            if (!matchesHostList(ctx.targetHost, rule)) return false;
        }
        if (rule.pathIncludes || rule.urlIncludes || rule.pathPatterns) {
            if (!matchesUrlRule(ctx.targetUrl, rule)) return false;
        }
        if (rule.firstParty && ctx.isThirdParty) return false;
        if (rule.thirdParty && !ctx.isThirdParty) return false;
        return true;
    }

    function matchRuleList(ctx, rules) {
        for (var i = 0; i < (rules || []).length; i++) {
            if (matchesResourceRule(ctx, rules[i])) return rules[i];
        }
        return null;
    }
    function createContext(input) {
        var data = input || {};
        var targetUrl = data.targetUrl || null;
        var parsed = targetUrl ? normalizeUrl(targetUrl, data.baseUrl) : null;
        var targetHost = data.targetHost || (parsed && parsed.hostname) || '';
        var pageUrl = data.pageUrl || (typeof location !== 'undefined' ? location.href : '');
        var pageHost = normalizeHost(data.pageHost || (pageUrl ? normalizeUrl(pageUrl) && normalizeUrl(pageUrl).hostname : ''));
        var resourceType = data.resourceType || RESOURCE_TYPES.UNKNOWN;
        var profile = data.siteProfile || findSiteProfile(pageHost);
        return {
            eventType: data.eventType || EVENT_TYPES.DOM_NODE_ADDED,
            pageUrl: pageUrl,
            pageHost: pageHost,
            targetUrl: parsed ? parsed.href : (targetUrl || ''),
            targetHost: normalizeHost(targetHost),
            resourceType: resourceType,
            element: data.element || null,
            initiator: data.initiator || null,
            isThirdParty: isThirdParty(normalizeHost(targetHost), pageHost),
            isTopNavigation: Boolean(data.isTopNavigation),
            frameDepth: Number(data.frameDepth || 0),
            userGesture: data.userGesture || null,
            siteProfile: profile,
            evidence: data.evidence || [],
            timestamp: Date.now()
        };
    }

    function isStrongAdPath(url) {
        if (!url) return false;
        return STRONG_AD_PATH_PATTERNS.some(function (pattern) { return pattern.test(url); });
    }

    function isAlwaysAllowedContext(ctx) {
        if (!ctx) return true;
        if (ctx.resourceType === RESOURCE_TYPES.DOCUMENT || ctx.resourceType === RESOURCE_TYPES.NAVIGATION) return true;
        if (ctx.resourceType === RESOURCE_TYPES.MEDIA || ctx.resourceType === RESOURCE_TYPES.VIDEO || ctx.resourceType === RESOURCE_TYPES.AUDIO) return true;
        if (ctx.resourceType === RESOURCE_TYPES.STYLESHEET || ctx.resourceType === RESOURCE_TYPES.FONT) return true;
        if (/^(blob:|data:|about:)/i.test(ctx.targetUrl || '')) return true;
        if (/(?:\/embed\/|\/player\/|(?:^|[\/.])m3u8(?:[?#]|$)|\.mp4(?:[?#]|$))/i.test(ctx.targetUrl || '')) return true;
        return false;
    }

    function evaluateNetwork(ctx) {
        if (!ctx) return { action: ACTIONS.ALLOW, ruleId: 'default-allow', confidence: 'none', reversible: true, reason: 'missing-context', riskLevel: 'low', fallback: ACTIONS.ALLOW };
        var profile = ctx.siteProfile || findSiteProfile(ctx.pageHost);
        var mode = profile.mode || MODES.NORMAL;
        if (mode === MODES.BYPASS) return { action: ACTIONS.BYPASS, ruleId: 'site-bypass', confidence: 'rule', reversible: true, reason: 'site-bypass', riskLevel: 'low', fallback: ACTIONS.ALLOW };
        if (isAlwaysAllowedContext(ctx)) return { action: ACTIONS.ALLOW, ruleId: 'content-protection', confidence: 'strong', reversible: true, reason: 'protected-resource-type', riskLevel: 'low', fallback: ACTIONS.ALLOW };
        var allow = matchRuleList(ctx, profile.allowResources || []);
        if (allow) return { action: ACTIONS.ALLOW, ruleId: allow.id || 'site-allow', confidence: 'strong', reversible: true, reason: 'site-allow', riskLevel: 'low', fallback: ACTIONS.ALLOW };
        if (ctx.isTopNavigation) return { action: ACTIONS.ALLOW, ruleId: 'top-navigation', confidence: 'strong', reversible: true, reason: 'top-navigation', riskLevel: 'low', fallback: ACTIONS.ALLOW };
        var siteBlock = matchRuleList(ctx, profile.blockResources || []);
        if (siteBlock) return { action: ctx.resourceType === RESOURCE_TYPES.POPUP ? ACTIONS.BLOCK_POPUP : ACTIONS.BLOCK_INSERTION, ruleId: siteBlock.id || 'site-block', confidence: 'strong', reversible: true, reason: 'site-block', riskLevel: 'medium', fallback: ACTIONS.OBSERVE_ONLY };
        var globalBlock = matchRuleList(ctx, GLOBAL_BLOCK_RULES);
        if (globalBlock) return { action: ctx.resourceType === RESOURCE_TYPES.POPUP ? ACTIONS.BLOCK_POPUP : ACTIONS.BLOCK_INSERTION, ruleId: globalBlock.id, confidence: 'strong', reversible: true, reason: 'global-block', riskLevel: 'medium', fallback: ACTIONS.OBSERVE_ONLY };
        if (ctx.resourceType === RESOURCE_TYPES.POPUP) {
            var gesture = ctx.userGesture || {};
            var popupCount = Number(gesture.popupCount || 0);
            if (profile.behaviorRules && profile.behaviorRules.blockUnsolicitedPopups && !gesture.isTrusted && ctx.isThirdParty) return { action: ACTIONS.BLOCK_POPUP, ruleId: 'popup-unsolicited', confidence: 'strong', reversible: true, reason: 'unsolicited-third-party-popup', riskLevel: 'medium', fallback: ACTIONS.ALLOW };
            if (profile.behaviorRules && profile.behaviorRules.blockExtraPopups && popupCount > 0) return { action: ACTIONS.BLOCK_POPUP, ruleId: 'popup-extra', confidence: 'strong', reversible: true, reason: 'extra-popup-same-gesture', riskLevel: 'medium', fallback: ACTIONS.ALLOW };
        }
        if (isStrongAdPath(ctx.targetUrl) && ctx.isThirdParty) return { action: ACTIONS.BLOCK_INSERTION, ruleId: 'path-strong-ad', confidence: 'strong', reversible: true, reason: 'strong-ad-path', riskLevel: 'medium', fallback: ACTIONS.OBSERVE_ONLY };
        if (ctx.isThirdParty && (ctx.resourceType === RESOURCE_TYPES.SCRIPT || ctx.resourceType === RESOURCE_TYPES.IFRAME)) return { action: ACTIONS.OBSERVE_ONLY, ruleId: 'third-party-observe', confidence: 'weak', reversible: true, reason: 'third-party-without-strong-evidence', riskLevel: 'low', fallback: ACTIONS.ALLOW };
        return { action: ACTIONS.ALLOW, ruleId: 'default-allow', confidence: 'none', reversible: true, reason: 'no-strong-evidence', riskLevel: 'low', fallback: ACTIONS.ALLOW };
    }
    function getResourceTypeForElement(el) {
        if (!el || !el.tagName) return RESOURCE_TYPES.UNKNOWN;
        var tag = String(el.tagName).toLowerCase();
        if (tag === 'script') return RESOURCE_TYPES.SCRIPT;
        if (tag === 'iframe') return RESOURCE_TYPES.IFRAME;
        if (tag === 'img') return RESOURCE_TYPES.IMAGE;
        if (tag === 'video') return RESOURCE_TYPES.VIDEO;
        if (tag === 'audio') return RESOURCE_TYPES.AUDIO;
        if (tag === 'source') return el.parentElement && String(el.parentElement.tagName).toLowerCase() === 'video' ? RESOURCE_TYPES.VIDEO : RESOURCE_TYPES.MEDIA;
        if (tag === 'link') return RESOURCE_TYPES.STYLESHEET;
        if (tag === 'object' || tag === 'embed') return RESOURCE_TYPES.IFRAME;
        if (tag === 'a') return RESOURCE_TYPES.NAVIGATION;
        return RESOURCE_TYPES.UNKNOWN;
    }

    function getElementUrl(el) {
        if (!el || !el.getAttribute) return '';
        return el.getAttribute('src') || el.getAttribute('href') || el.getAttribute('data') || el.getAttribute('poster') || '';
    }

    function matchesAny(el, selectors) {
        if (!el || typeof el.matches !== 'function' || !selectors || !selectors.length) return false;
        for (var i = 0; i < selectors.length; i++) {
            try { if (el.matches(selectors[i])) return true; } catch (e) { /* an invalid site selector must not stop the runtime */ }
        }
        return false;
    }

    function textOf(el) {
        return el && typeof el.textContent === 'string' ? el.textContent.replace(/\s+/g, ' ').trim() : '';
    }

    function isProtectedElement(el) {
        if (!el || typeof el.matches !== 'function') return false;
        return matchesAny(el, PROTECTED_SELECTORS);
    }

    function hasProtectedContent(el) {
        if (!el || typeof el.querySelector !== 'function') return false;
        try {
            if (el.querySelector('video, audio, canvas, main, [role="main"], nav, form, .dplayer, .player, .video-js, #player, [data-player], iframe[src^="/embed/"], iframe[src*="player"], iframe[src*="embed"]')) return true;
            var interactive = el.querySelectorAll ? el.querySelectorAll('a, button, input, textarea, select').length : 0;
            var blocks = el.querySelectorAll ? el.querySelectorAll('header, nav, main, section, article, form').length : 0;
            if (interactive >= 5 || blocks >= 2) return true;
            if (textOf(el).length >= 300 && interactive >= 3) return true;
        } catch (e) { return true; }
        return false;
    }

    function isHighRiskContainer(el) {
        if (!el || !el.tagName) return true;
        var tag = String(el.tagName).toLowerCase();
        if (['html','head','body','main','section','article','header','footer','form','nav'].indexOf(tag) >= 0) return true;
        try {
            if (el.matches('#app, #root, #main, [role="main"], [data-reactroot], #__next, #__nuxt, .app, .app-root, .layout, .page, .site, .shell, .site-shell, .page-shell')) return true;
        } catch (e) { return true; }
        return false;
    }

    function evaluateElement(el, profile, pageHost) {
        if (!el || el.nodeType !== 1) return { action: ACTIONS.ALLOW, ruleId: 'not-element', confidence: 'none', reversible: true, reason: 'not-element', riskLevel: 'low', fallback: ACTIONS.ALLOW };
        var mode = profile.mode || MODES.NORMAL;
        if (mode === MODES.BYPASS) return { action: ACTIONS.BYPASS, ruleId: 'site-bypass', confidence: 'rule', reversible: true, reason: 'site-bypass', riskLevel: 'low', fallback: ACTIONS.ALLOW };
        if (isProtectedElement(el) || hasProtectedContent(el)) return { action: ACTIONS.ALLOW, ruleId: 'content-protection', confidence: 'strong', reversible: true, reason: 'protected-element', riskLevel: 'low', fallback: ACTIONS.ALLOW };
        if (mode === MODES.SAFE) return { action: ACTIONS.OBSERVE_ONLY, ruleId: 'site-safe', confidence: 'rule', reversible: true, reason: 'site-safe-no-dom', riskLevel: 'low', fallback: ACTIONS.ALLOW };
        var siteMatch = matchesAny(el, profile.hideSelectors || []);
        if (siteMatch) return { action: ACTIONS.HIDE_ELEMENT, ruleId: 'site-hide', confidence: 'strong', reversible: true, reason: 'site-exact-selector', riskLevel: isHighRiskContainer(el) ? 'high' : 'medium', fallback: ACTIONS.RESTORE_ELEMENT };
        if (matchesAny(el, GLOBAL_HIDE_SELECTORS)) {
            if (isHighRiskContainer(el)) return { action: ACTIONS.OBSERVE_ONLY, ruleId: 'global-container-guard', confidence: 'medium', reversible: true, reason: 'global-rule-hit-high-risk-container', riskLevel: 'high', fallback: ACTIONS.ALLOW };
            return { action: ACTIONS.HIDE_ELEMENT, ruleId: 'global-hide', confidence: 'strong', reversible: true, reason: 'global-exact-selector', riskLevel: 'medium', fallback: ACTIONS.RESTORE_ELEMENT };
        }
        var resourceType = getResourceTypeForElement(el);
        var decision = evaluateNetwork(createContext({ eventType: EVENT_TYPES.COSMETIC_MATCH, pageHost: pageHost, targetUrl: getElementUrl(el), resourceType: resourceType, element: el, siteProfile: profile }));
        if (decision.action === ACTIONS.BLOCK_INSERTION) return { action: ACTIONS.HIDE_ELEMENT, ruleId: decision.ruleId, confidence: decision.confidence, reversible: true, reason: 'resource-evidence', riskLevel: 'medium', fallback: ACTIONS.RESTORE_ELEMENT };
        return decision;
    }
    function buildStyle(profile) {
        var active = profile || DEFAULT_PROFILE;
        if (active.mode === MODES.SAFE || active.mode === MODES.BYPASS) return '';
        var selectors = GLOBAL_CSS_SELECTORS.slice();
        for (var i = 0; i < (active.cssSelectors || []).length; i++) {
            if (selectors.indexOf(active.cssSelectors[i]) < 0) selectors.push(active.cssSelectors[i]);
        }
        var css = selectors.map(function (selector) {
            return selector + '{display:none!important;visibility:hidden!important;opacity:0!important;pointer-events:none!important;}';
        }).join('\n');
        return css + '\n[data-afh-state="hidden"]{display:none!important;visibility:hidden!important;opacity:0!important;pointer-events:none!important;}';
    }

    function isVisible(el, win) {
        if (!el || !el.isConnected) return false;
        var style;
        try { style = win && win.getComputedStyle ? win.getComputedStyle(el) : null; } catch (e) { style = null; }
        if (style && (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0')) return false;
        if (el.getAttribute && el.getAttribute(MARK_STATE) === 'hidden') return false;
        return true;
    }

    function countVisible(win, nodes, max) {
        var count = 0;
        var limit = Math.min(nodes.length, max || 400);
        for (var i = 0; i < limit; i++) {
            if (nodes[i].closest && nodes[i].closest('[data-afh-ui="1"]')) continue;
            if (isVisible(nodes[i], win)) count++;
        }
        return count;
    }

    function visibleText(doc, body) {
        if (!body) return '';
        if (!doc || typeof doc.createTreeWalker !== 'function') return body.textContent || '';
        var parts = [];
        try {
            var walker = doc.createTreeWalker(body, 4, null, false);
            var node = walker.nextNode();
            while (node) {
                var parent = node.parentElement;
                var hidden = false;
                while (parent) {
                    if (parent.getAttribute && (parent.getAttribute(MARK_STATE) === 'hidden' || parent.getAttribute('data-afh-ui') === '1')) { hidden = true; break; }
                    parent = parent.parentElement;
                }
                if (!hidden && node.nodeValue) parts.push(node.nodeValue);
                node = walker.nextNode();
            }
        } catch (e) { return body.textContent || ''; }
        return parts.join(' ').replace(/s+/g, ' ').trim();
    }

    function captureHealth(doc, win) {
        var body = doc && doc.body;
        var text = visibleText(doc, body);
        var mainNodes = doc ? doc.querySelectorAll('main, [role="main"], #app, #root') : [];
        var links = doc ? doc.querySelectorAll('a') : [];
        var media = doc ? doc.querySelectorAll('video, audio, canvas, .dplayer, .player, iframe[src^="/embed/"], iframe[src*="player"]') : [];
        var controls = doc ? doc.querySelectorAll('button, input, textarea, select') : [];
        var mainVisible = false;
        for (var i = 0; i < mainNodes.length; i++) {
            if (isVisible(mainNodes[i], win)) { mainVisible = true; break; }
        }
        return {
            textLength: text.replace(/\s+/g, ' ').trim().length,
            linkCount: countVisible(win, links, 500),
            mediaCount: countVisible(win, media, 120),
            controlCount: countVisible(win, controls, 200),
            mainVisible: mainVisible,
            bodyVisible: Boolean(body && isVisible(body, win)),
            timestamp: Date.now()
        };
    }

    function healthFailure(before, after, transaction, profile) {
        if (!before || !after) return null;
        var criteria = Object.assign({}, DEFAULT_HEALTH, (profile && profile.healthCriteria) || {});
        if (before.bodyVisible && !after.bodyVisible) return 'body-hidden';
        if (before.mainVisible && !after.mainVisible) return 'main-hidden';
        if (before.textLength >= criteria.minTextForTextCheck && after.textLength < before.textLength * criteria.minTextRatio) return 'text-collapse';
        if (before.linkCount >= criteria.minLinksForLinkCheck && after.linkCount < before.linkCount * criteria.minLinkRatio) return 'link-collapse';
        if (transaction && transaction.records.length > criteria.maxHidesPerBatch) return 'batch-too-large';
        return null;
    }

    function createAudit(pageHost) {
        var entries = [];
        return {
            push: function (entry) {
                entries.push(Object.assign({ time: Date.now(), pageHost: pageHost }, entry || {}));
                if (entries.length > AUDIT_LIMIT) entries.splice(0, entries.length - AUDIT_LIMIT);
            },
            all: function () { return entries.slice(); },
            recent: function (limit) { return entries.slice(-Number(limit || 20)); }
        };
    }

    function createRuntime(env, profile) {
        return {
            env: env,
            win: env.window,
            doc: env.document,
            pageHost: normalizeHost(env.location && env.location.hostname),
            profile: profile || DEFAULT_PROFILE,
            mode: (profile && profile.mode) || MODES.NORMAL,
            styleEl: null,
            observer: null,
            queue: [],
            queued: new Set(),
            records: [],
            transactions: [],
            stats: { blockedInsertions: 0, blockedPopups: 0, hidden: 0, observed: 0, restored: 0, safeSwitches: 0 },
            audit: createAudit(normalizeHost(env.location && env.location.hostname)),
            started: false,
            documentStarted: false,
            destroyed: false,
            baseline: null,
            lastGesture: null,
            uiRoot: null,
            uiEntry: null,
            panelOpen: false,
            lastFocus: null
        };
    }

    function audit(runtime, eventType, target, decision, transactionId, result) {
        if (!runtime || !runtime.audit) return;
        runtime.audit.push({
            eventType: eventType,
            target: String(target || '').slice(0, 500),
            action: decision && decision.action || ACTIONS.OBSERVE_ONLY,
            ruleId: decision && decision.ruleId || 'unknown',
            confidence: decision && decision.confidence || 'none',
            risk: decision && decision.riskLevel || 'low',
            transactionId: transactionId || '',
            result: result || 'recorded'
        });
    }

    function applyHide(runtime, el, decision, transaction) {
        if (!el || el.nodeType !== 1 || el.getAttribute(MARK_STATE) === 'hidden') return false;
        var record = {
            el: el,
            originalState: el.getAttribute(MARK_STATE),
            originalRule: el.getAttribute(MARK_RULE),
            originalProcessed: el.getAttribute(MARK_PROCESSED),
            ruleId: decision.ruleId || 'unknown',
            transactionId: transaction.id
        };
        el.setAttribute(MARK_STATE, 'hidden');
        el.setAttribute(MARK_RULE, record.ruleId);
        el.setAttribute(MARK_PROCESSED, '1');
        transaction.records.push(record);
        runtime.records.push(record);
        runtime.stats.hidden++;
        return true;
    }

    function restoreRecord(runtime, record) {
        if (!record || !record.el || !record.el.removeAttribute) return false;
        if (record.originalState === null) record.el.removeAttribute(MARK_STATE); else record.el.setAttribute(MARK_STATE, record.originalState);
        if (record.originalRule === null) record.el.removeAttribute(MARK_RULE); else record.el.setAttribute(MARK_RULE, record.originalRule);
        if (record.originalProcessed === null) record.el.removeAttribute(MARK_PROCESSED); else record.el.setAttribute(MARK_PROCESSED, record.originalProcessed);
        runtime.stats.restored++;
        return true;
    }

    function rollbackTransaction(runtime, transaction) {
        if (!transaction || transaction.rolledBack) return;
        for (var i = transaction.records.length - 1; i >= 0; i--) restoreRecord(runtime, transaction.records[i]);
        transaction.rolledBack = true;
        audit(runtime, EVENT_TYPES.HEALTH_FAILURE, transaction.id, { action: ACTIONS.RESTORE_ELEMENT, ruleId: 'health-rollback', confidence: 'strong', riskLevel: 'high' }, transaction.id, 'rolled-back');
    }

    function switchSafe(runtime, reason) {
        if (!runtime || runtime.mode === MODES.SAFE) return;
        runtime.mode = MODES.SAFE;
        runtime.stats.safeSwitches++;
        renderUi(runtime);
        if (runtime.observer && runtime.observer.disconnect) runtime.observer.disconnect();
        runtime.observer = null;
        if (runtime.styleEl && runtime.styleEl.parentNode) runtime.styleEl.parentNode.removeChild(runtime.styleEl);
        runtime.styleEl = null;
        for (var i = runtime.records.length - 1; i >= 0; i--) restoreRecord(runtime, runtime.records[i]);
        runtime.records.length = 0;
        audit(runtime, EVENT_TYPES.HEALTH_FAILURE, reason || 'health', { action: ACTIONS.ENTER_SAFE_MODE, ruleId: 'health-safe', confidence: 'strong', riskLevel: 'high' }, '', 'safe-mode');
    }
    var RESOURCE_SELECTOR = 'script,iframe,img,link,source,video,audio,object,embed';

    function candidateSelectors(profile) {
        var selectors = [];
        var source = (profile && profile.hideSelectors || []).concat(GLOBAL_HIDE_SELECTORS);
        for (var i = 0; i < source.length; i++) {
            if (selectors.indexOf(source[i]) < 0) selectors.push(source[i]);
        }
        selectors.push(RESOURCE_SELECTOR);
        return selectors;
    }

    function candidateSelector(profile) {
        return candidateSelectors(profile).join(',');
    }

    function collectCandidates(root, profile, limit) {
        var result = [];
        var seen = new Set();
        var selectors = candidateSelectors(profile);
        var max = limit || MAX_SUBTREE;
        function add(el) {
            if (!el || el.nodeType !== 1 || seen.has(el) || result.length >= max) return;
            seen.add(el);
            result.push(el);
        }
        if (root && root.nodeType === 1 && root.matches) {
            for (var r = 0; r < selectors.length; r++) {
                try { if (root.matches(selectors[r])) { add(root); break; } } catch (e) { }
            }
        }
        if (root && root.querySelectorAll) {
            for (var i = 0; i < selectors.length && result.length < max; i++) {
                try {
                    var nodes = root.querySelectorAll(selectors[i]);
                    for (var j = 0; j < nodes.length && result.length < max; j++) add(nodes[j]);
                } catch (e) { /* a bad site selector must not hide the rest */ }
            }
        }
        return result;
    }

    function runTransaction(runtime, candidates) {
        if (!runtime || runtime.mode === MODES.SAFE || runtime.mode === MODES.BYPASS) return { records: [], skipped: true };
        var tx = {
            id: 'tx-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7),
            records: [],
            rules: [],
            beforeHealth: captureHealth(runtime.doc, runtime.win),
            afterHealth: null,
            rolledBack: false
        };
        for (var i = 0; i < candidates.length; i++) {
            var el = candidates[i];
            if (!el || !el.isConnected) continue;
            var decision = evaluateElement(el, runtime.profile, runtime.pageHost);
            if (decision.action === ACTIONS.HIDE_ELEMENT) {
                if (applyHide(runtime, el, decision, tx)) {
                    if (tx.rules.indexOf(decision.ruleId) < 0) tx.rules.push(decision.ruleId);
                    audit(runtime, EVENT_TYPES.COSMETIC_MATCH, el.id || el.tagName, decision, tx.id, 'hidden');
                }
            } else if (decision.action === ACTIONS.OBSERVE_ONLY) {
                runtime.stats.observed++;
            }
        }
        tx.afterHealth = captureHealth(runtime.doc, runtime.win);
        var failure = healthFailure(tx.beforeHealth, tx.afterHealth, tx, runtime.profile);
        if (failure) {
            rollbackTransaction(runtime, tx);
            switchSafe(runtime, failure);
            return tx;
        }
        if (tx.records.length) runtime.transactions.push(tx);
        return tx;
    }

    function enqueueNode(runtime, node) {
        if (!runtime || !node || node.nodeType !== 1 || runtime.mode === MODES.SAFE || runtime.mode === MODES.BYPASS) return;
        if (runtime.queued.has(node)) return;
        runtime.queued.add(node);
        runtime.queue.push(node);
        if (runtime.queue.length > MAX_BATCH * 3) {
            switchSafe(runtime, 'queue-overflow');
        }
    }

    function flushQueue(runtime) {
        if (!runtime || runtime.destroyed || runtime.mode === MODES.SAFE || runtime.mode === MODES.BYPASS) return;
        var batch = [];
        while (runtime.queue.length && batch.length < MAX_BATCH) {
            var node = runtime.queue.shift();
            runtime.queued.delete(node);
            if (!node.isConnected) continue;
            batch.push(node);
        }
        if (!batch.length) return;
        var candidates = [];
        var seen = new Set();
        for (var i = 0; i < batch.length; i++) {
            var list = collectCandidates(batch[i], runtime.profile, MAX_SUBTREE);
            for (var j = 0; j < list.length; j++) {
                if (!seen.has(list[j])) { seen.add(list[j]); candidates.push(list[j]); }
                if (candidates.length >= MAX_BATCH) break;
            }
            if (candidates.length >= MAX_BATCH) break;
        }
        if (candidates.length) runTransaction(runtime, candidates);
        if (runtime.queue.length) scheduleFlush(runtime);
    }

    function scheduleFlush(runtime) {
        if (runtime.flushScheduled) return;
        runtime.flushScheduled = true;
        var defer = typeof queueMicrotask === 'function' ? queueMicrotask : function (fn) { Promise.resolve().then(fn); };
        defer(function () {
            runtime.flushScheduled = false;
            flushQueue(runtime);
        });
    }

    function startObserver(runtime) {
        if (!runtime || runtime.observer || runtime.mode === MODES.SAFE || runtime.mode === MODES.BYPASS) return false;
        var Observer = runtime.win && runtime.win.MutationObserver;
        if (!Observer || !runtime.doc || !runtime.doc.documentElement) return false;
        runtime.observer = new Observer(function (mutations) {
            if (runtime.mode === MODES.SAFE || runtime.destroyed) return;
            for (var i = 0; i < mutations.length; i++) {
                var mutation = mutations[i];
                if (mutation.type === 'childList') {
                    for (var j = 0; j < mutation.addedNodes.length; j++) {
                        if (mutation.addedNodes[j] && mutation.addedNodes[j].nodeType === 1) enqueueNode(runtime, mutation.addedNodes[j]);
                    }
                } else if (mutation.type === 'attributes' && mutation.target && mutation.target.nodeType === 1) {
                    enqueueNode(runtime, mutation.target);
                }
            }
            scheduleFlush(runtime);
        });
        runtime.observer.observe(runtime.doc.documentElement, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['src', 'href', 'class', 'id']
        });
        return true;
    }

    function initialSweep(runtime) {
        if (!runtime || runtime.mode === MODES.SAFE || runtime.mode === MODES.BYPASS) return 0;
        runtime.baseline = captureHealth(runtime.doc, runtime.win);
        var candidates = collectCandidates(runtime.doc, runtime.profile, MAX_INITIAL);
        if (candidates.length) runTransaction(runtime, candidates);
        return candidates.length;
    }

    function scheduleHealthChecks(runtime) {
        if (!runtime || runtime.mode === MODES.SAFE || runtime.mode === MODES.BYPASS) return;
        var check = function () {
            if (runtime.destroyed || runtime.mode === MODES.SAFE) return;
            var after = captureHealth(runtime.doc, runtime.win);
            var failure = healthFailure(runtime.baseline, after, null, runtime.profile);
            if (failure) switchSafe(runtime, failure);
        };
        if (runtime.win && runtime.win.setTimeout) {
            runtime.win.setTimeout(check, 1800);
            runtime.win.setTimeout(check, 4500);
        }
    }
    function gestureSnapshot(runtime, target) {
        var gesture = runtime && runtime.lastGesture;
        if (!gesture) return { isTrusted: false, type: 'none', time: 0, target: null, href: '', popupCount: 0 };
        var fresh = Date.now() - gesture.time <= 1500;
        return { isTrusted: Boolean(fresh && gesture.isTrusted), type: gesture.type, time: gesture.time, target: target || gesture.target, href: gesture.href, popupCount: gesture.popupCount || 0 };
    }

    function rememberGesture(runtime, event) {
        var target = event && event.target;
        var anchor = target && target.closest ? target.closest('a[href]') : null;
        runtime.lastGesture = { isTrusted: event && event.isTrusted !== false, type: event && event.type || 'click', time: Date.now(), target: target || null, href: anchor && anchor.getAttribute('href') || '', popupCount: 0 };
        return runtime.lastGesture;
    }

    function evaluateAnchorClick(runtime, anchor) {
        var href = anchor && anchor.getAttribute && anchor.getAttribute('href') || '';
        var ctx = createContext({ eventType: EVENT_TYPES.LINK_CLICK, pageHost: runtime.pageHost, targetUrl: href, baseUrl: runtime.doc.baseURI || runtime.win.location.href, resourceType: RESOURCE_TYPES.POPUP, element: anchor, siteProfile: runtime.profile, userGesture: gestureSnapshot(runtime, anchor) });
        var decision = evaluateNetwork(ctx);
        if (decision.action === ACTIONS.BLOCK_INSERTION || decision.action === ACTIONS.BLOCK_POPUP) return Object.assign({}, decision, { action: ACTIONS.CANCEL_NAVIGATION });
        return decision;
    }

    function installClickTracker(runtime) {
        var doc = runtime.doc;
        if (!doc || typeof doc.addEventListener !== 'function' || runtime.clickInstalled) return;
        runtime.clickInstalled = true;
        var remember = function (event) { rememberGesture(runtime, event); };
        doc.addEventListener('pointerdown', remember, true);
        doc.addEventListener('touchstart', remember, true);
        doc.addEventListener('click', function (event) {
            if (runtime.destroyed || runtime.mode === MODES.BYPASS) return;
            rememberGesture(runtime, event);
            var target = event && event.target;
            var anchor = target && target.closest ? target.closest('a[href]') : null;
            if (!anchor) return;
            var decision = evaluateAnchorClick(runtime, anchor);
            if (decision.action === ACTIONS.CANCEL_NAVIGATION) {
                event.preventDefault();
                audit(runtime, EVENT_TYPES.LINK_CLICK, anchor.getAttribute('href'), decision, '', 'navigation-cancelled');
            }
        }, true);
    }

    function installOpenGuard(runtime) {
        var win = runtime.win;
        if (!win || typeof win.open !== 'function' || win.open.__afhWrapped) return;
        var nativeOpen = win.open;
        function wrappedOpen(url) {
            if (runtime.destroyed || runtime.mode === MODES.BYPASS) return nativeOpen.apply(this, arguments);
            var decision = evaluateNetwork(createContext({ eventType: EVENT_TYPES.WINDOW_OPEN, pageHost: runtime.pageHost, targetUrl: url, baseUrl: runtime.doc.baseURI || runtime.win.location.href, resourceType: RESOURCE_TYPES.POPUP, siteProfile: runtime.profile, userGesture: gestureSnapshot(runtime, null) }));
            if (decision.action === ACTIONS.BLOCK_POPUP || decision.action === ACTIONS.BLOCK_INSERTION) {
                runtime.stats.blockedPopups++;
                audit(runtime, EVENT_TYPES.WINDOW_OPEN, url, Object.assign({}, decision, { action: ACTIONS.BLOCK_POPUP }), '', 'popup-blocked');
                return null;
            }
            var result = nativeOpen.apply(this, arguments);
            if (runtime.lastGesture && Date.now() - runtime.lastGesture.time <= 1500) runtime.lastGesture.popupCount = Number(runtime.lastGesture.popupCount || 0) + 1;
            return result;
        }
        wrappedOpen.__afhWrapped = true;
        try { win.open = wrappedOpen; } catch (e) { runtime.audit.push({ eventType: 'ERROR', action: 'WARN', ruleId: 'open-guard', result: 'install-failed' }); }
    }
    function shouldBlockInsertion(runtime, node, initiator) {
        if (!runtime || runtime.destroyed || !node || node.nodeType !== 1 || runtime.mode === MODES.BYPASS) return false;
        var type = getResourceTypeForElement(node);
        if (type === RESOURCE_TYPES.UNKNOWN) return false;
        var url = getElementUrl(node);
        if (!url) return false;
        var decision = evaluateNetwork(createContext({ eventType: EVENT_TYPES.RESOURCE_INSERT, pageHost: runtime.pageHost, targetUrl: url, baseUrl: runtime.doc.baseURI || runtime.win.location.href, resourceType: type, element: node, initiator: initiator || null, siteProfile: runtime.profile }));
        return decision.action === ACTIONS.BLOCK_INSERTION;
    }

    function markBlocked(runtime, node, target) {
        try { node.setAttribute(MARK_BLOCKED, '1'); } catch (e) { }
        runtime.stats.blockedInsertions++;
        audit(runtime, EVENT_TYPES.RESOURCE_INSERT, target, { action: ACTIONS.BLOCK_INSERTION, ruleId: 'resource-rule', confidence: 'strong', riskLevel: 'medium' }, '', 'insertion-blocked');
    }

    function findPropertyDescriptor(proto, prop) {
        var current = proto;
        while (current) {
            var descriptor = Object.getOwnPropertyDescriptor(current, prop);
            if (descriptor) return descriptor;
            current = Object.getPrototypeOf(current);
        }
        return null;
    }

    function patchResourceProperty(runtime, ctorName, prop, queue) {
        var win = runtime.win;
        var ctor = win && win[ctorName];
        var proto = ctor && ctor.prototype;
        if (!proto) return;
        var descriptor = findPropertyDescriptor(proto, prop);
        if (!descriptor || typeof descriptor.set !== 'function' || descriptor.set.__afhWrapped) return;
        var wrapped = function (value) {
            if (queue.shouldBlock(this, value)) {
                queue.mark(this, value);
                return;
            }
            return descriptor.set.call(this, value);
        };
        wrapped.__afhWrapped = true;
        try { Object.defineProperty(proto, prop, { configurable: true, enumerable: descriptor.enumerable, get: descriptor.get, set: wrapped }); } catch (e) { }
    }

    function installResourceGuards(runtime) {
        var win = runtime.win;
        if (!win || !win.Node || !win.Node.prototype || runtime.nodeGuardsInstalled) return;
        runtime.nodeGuardsInstalled = true;
        var nodeProto = win.Node.prototype;
        var nativeAppend = nodeProto.appendChild;
        var nativeInsert = nodeProto.insertBefore;
        var nativeReplace = nodeProto.replaceChild;
        nodeProto.appendChild = function (node) { if (shouldBlockInsertion(runtime, node, this)) { markBlocked(runtime, node, getElementUrl(node)); return node; } return nativeAppend.apply(this, arguments); };
        nodeProto.insertBefore = function (node) { if (shouldBlockInsertion(runtime, node, this)) { markBlocked(runtime, node, getElementUrl(node)); return node; } return nativeInsert.apply(this, arguments); };
        nodeProto.replaceChild = function (node) { if (shouldBlockInsertion(runtime, node, this)) { markBlocked(runtime, node, getElementUrl(node)); return node; } return nativeReplace.apply(this, arguments); };
        var elementProto = win.Element && win.Element.prototype;
        if (elementProto && elementProto.setAttribute && !elementProto.setAttribute.__afhWrapped) {
            var nativeSetAttribute = elementProto.setAttribute;
            elementProto.setAttribute = function (name, value) {
                var attr = String(name || '').toLowerCase();
                if (['src','href','data','poster'].indexOf(attr) >= 0 && !this.isConnected && shouldBlockInsertion(runtime, this, this.parentNode)) {
                    markBlocked(runtime, this, value);
                    return;
                }
                return nativeSetAttribute.apply(this, arguments);
            };
            elementProto.setAttribute.__afhWrapped = true;
        }
        var queue = { shouldBlock: function (el, value) { var type = getResourceTypeForElement(el); return Boolean(value) && evaluateNetwork(createContext({ eventType: EVENT_TYPES.RESOURCE_INSERT, pageHost: runtime.pageHost, targetUrl: value, baseUrl: runtime.doc.baseURI || runtime.win.location.href, resourceType: type, element: el, siteProfile: runtime.profile })).action === ACTIONS.BLOCK_INSERTION; }, mark: function (el, value) { markBlocked(runtime, el, value); } };
        [['HTMLScriptElement','src'],['HTMLIFrameElement','src'],['HTMLImageElement','src'],['HTMLLinkElement','href'],['HTMLSourceElement','src'],['HTMLVideoElement','poster'],['HTMLObjectElement','data'],['HTMLEmbedElement','src']].forEach(function (item) { patchResourceProperty(runtime, item[0], item[1], queue); });
    }
    function installRequestGuards(runtime) {
        var win = runtime.win;
        if (!win) return;
        if (typeof win.fetch === 'function' && !win.fetch.__afhWrapped) {
            var nativeFetch = win.fetch;
            var wrappedFetch = function (input) {
                if (runtime.destroyed || runtime.mode === MODES.BYPASS) return nativeFetch.apply(this, arguments);
                var url = typeof input === 'string' ? input : input && input.url;
                var decision = evaluateNetwork(createContext({ eventType: EVENT_TYPES.RESOURCE_INSERT, pageHost: runtime.pageHost, targetUrl: url, baseUrl: runtime.doc.baseURI || runtime.win.location.href, resourceType: RESOURCE_TYPES.FETCH, siteProfile: runtime.profile }));
                if (decision.action === ACTIONS.BLOCK_INSERTION) {
                    runtime.stats.blockedInsertions++;
                    audit(runtime, EVENT_TYPES.RESOURCE_INSERT, url, decision, '', 'fetch-blocked');
                    if (typeof win.Response === 'function') return Promise.resolve(new win.Response(null, { status: 204, statusText: 'No Content' }));
                    return Promise.resolve({ ok: true, status: 204, text: function () { return Promise.resolve(''); } });
                }
                return nativeFetch.apply(this, arguments);
            };
            wrappedFetch.__afhWrapped = true;
            try { win.fetch = wrappedFetch; } catch (e) { }
        }
        if (win.navigator && typeof win.navigator.sendBeacon === 'function' && !win.navigator.sendBeacon.__afhWrapped) {
            var nativeBeacon = win.navigator.sendBeacon;
            var wrappedBeacon = function (url) {
                if (runtime.destroyed || runtime.mode === MODES.BYPASS) return nativeBeacon.apply(this, arguments);
                var decision = evaluateNetwork(createContext({ eventType: EVENT_TYPES.RESOURCE_INSERT, pageHost: runtime.pageHost, targetUrl: url, baseUrl: runtime.doc.baseURI || runtime.win.location.href, resourceType: RESOURCE_TYPES.BEACON, siteProfile: runtime.profile }));
                if (decision.action === ACTIONS.BLOCK_INSERTION) {
                    runtime.stats.blockedInsertions++;
                    audit(runtime, EVENT_TYPES.RESOURCE_INSERT, url, decision, '', 'beacon-blocked');
                    return true;
                }
                return nativeBeacon.apply(this, arguments);
            };
            wrappedBeacon.__afhWrapped = true;
            try { win.navigator.sendBeacon = wrappedBeacon; } catch (e) { }
        }
    }

    function installEarlyGuards(runtime) {
        installClickTracker(runtime);
        installOpenGuard(runtime);
        installResourceGuards(runtime);
        installRequestGuards(runtime);
    }
    function environmentCapabilities(env) {
        var win = env && env.window;
        var doc = env && env.document;
        return {
            canPatchPageWindow: Boolean(win && win.Node && win.Element && win.Node.prototype),
            canUseUnsafeWindow: Boolean(win),
            canPersistSettings: false,
            canInjectStyle: Boolean(doc && doc.createElement),
            canObserveDOM: Boolean(win && win.MutationObserver && doc),
            canAccessOpenShadowRoot: Boolean(doc && doc.documentElement && 'shadowRoot' in doc.documentElement),
            canExecuteAtDocumentStart: true
        };
    }

    function injectStyle(runtime) {
        if (!runtime || runtime.styleEl || runtime.mode === MODES.SAFE || runtime.mode === MODES.BYPASS) return false;
        if (runtime.profile.disabledModules && runtime.profile.disabledModules.indexOf('css') >= 0) return false;
        var doc = runtime.doc;
        if (!doc || !doc.documentElement || !doc.createElement) return false;
        var style = doc.createElement('style');
        style.id = STYLE_ID;
        style.textContent = buildStyle(runtime.profile);
        (doc.head || doc.documentElement).appendChild(style);
        runtime.styleEl = style;
        return true;
    }

    function startDocument(runtime) {
        if (!runtime || runtime.started || runtime.destroyed || !runtime.doc || !runtime.doc.documentElement) return false;
        runtime.started = true;
        if (runtime.mode === MODES.BYPASS) return false;
        var begin = function () {
            if (runtime.destroyed || runtime.documentStarted || !runtime.doc || !runtime.doc.body) return;
            runtime.documentStarted = true;
            mountUi(runtime);
            if (runtime.mode !== MODES.SAFE) {
                injectStyle(runtime);
                initialSweep(runtime);
                startObserver(runtime);
                scheduleHealthChecks(runtime);
            }
        };
        if (runtime.doc.body) begin();
        else if (typeof runtime.doc.addEventListener === 'function') runtime.doc.addEventListener('DOMContentLoaded', begin, { once: true });
        return true;
    }


    function uiModeLabel(mode) {
        if (mode === MODES.SAFE) return 'SAFE · 内容优先';
        if (mode === MODES.CONSERVATIVE) return 'CONSERVATIVE · 精确规则';
        if (mode === MODES.BYPASS) return 'BYPASS · 已退出';
        return 'NORMAL · 平衡过滤';
    }

    function renderUi(runtime) {
        var root = runtime && runtime.uiRoot;
        if (!root) return;
        var mode = runtime.mode;
        var badge = root.querySelector('#afh-mode');
        if (badge) badge.textContent = mode;
        var subtitle = root.querySelector('#afh-subtitle');
        if (subtitle) subtitle.textContent = (runtime.pageHost || '当前页面') + ' · ' + runtime.profile.id;
        var status = root.querySelector('#afh-status');
        if (status) {
            status.className = 'afh-status' + (mode === MODES.SAFE ? ' afh-warn' : '');
            status.textContent = mode === MODES.SAFE
                ? '当前站点处于 SAFE：不执行 DOM 隐藏，保留明确广告域与弹窗拦截。'
                : '当前站点处于 ' + mode + '：规则引擎按站点 Profile 与全局高置信规则工作。';
        }
        function setKpi(name, value, className) {
            var el = root.querySelector('[data-kpi="' + name + '"]');
            if (!el) return;
            el.textContent = String(value);
            el.className = 'afh-kpi-value' + (className ? ' ' + className : '');
        }
        setKpi('hidden', runtime.stats.hidden, runtime.stats.hidden ? 'afh-good' : '');
        setKpi('blocked', runtime.stats.blockedInsertions + runtime.stats.blockedPopups, '');
        setKpi('observed', runtime.stats.observed, '');
        setKpi('safe', runtime.stats.safeSwitches, runtime.stats.safeSwitches ? 'afh-bad' : 'afh-good');
        var auditList = root.querySelector('#afh-audit');
        if (auditList) {
            auditList.innerHTML = '';
            var entries = runtime.audit.recent(14);
            if (!entries.length) {
                var empty = runtime.doc.createElement('li');
                empty.className = 'afh-empty';
                empty.textContent = '还没有命中记录。';
                auditList.appendChild(empty);
            } else {
                for (var i = entries.length - 1; i >= 0; i--) {
                    var entry = entries[i];
                    var item = runtime.doc.createElement('li');
                    var title = runtime.doc.createElement('strong');
                    title.textContent = entry.action + ' · ' + entry.ruleId;
                    var detail = runtime.doc.createElement('span');
                    detail.className = 'afh-mono';
                    detail.textContent = '  ' + (entry.eventType || '') + '  ' + (entry.target || '') + '  ' + new Date(entry.time).toLocaleTimeString();
                    item.appendChild(title);
                    item.appendChild(detail);
                    auditList.appendChild(item);
                }
            }
        }
        var rules = root.querySelector('#afh-rules');
        if (rules) {
            var p = runtime.profile;
            rules.innerHTML = '';
            [
                ['Profile', p.id + ' · v' + p.version],
                ['模式', p.mode],
                ['放行资源', String((p.allowResources || []).length)],
                ['阻断资源', String((p.blockResources || []).length)],
                ['DOM 隐藏', String((p.hideSelectors || []).length)],
                ['前置 CSS', String((p.cssSelectors || []).length)],
                ['保护选择器', String((p.protectSelectors || []).length)],
                ['禁用模块', (p.disabledModules || []).join(' / ') || '无']
            ].forEach(function (pair) {
                var block = runtime.doc.createElement('div');
                block.className = 'afh-rule-block';
                var heading = runtime.doc.createElement('h3');
                heading.textContent = pair[0];
                var text = runtime.doc.createElement('p');
                text.textContent = pair[1];
                block.appendChild(heading);
                block.appendChild(text);
                rules.appendChild(block);
            });
        }
    }

    function showUiToast(runtime, message, type) {
        var root = runtime && runtime.uiRoot;
        if (!root) return;
        var holder = root.querySelector('#afh-toasts');
        if (!holder) return;
        var toast = runtime.doc.createElement('div');
        toast.className = 'afh-toast' + (type ? ' afh-' + type : '');
        toast.setAttribute('role', type === 'bad' ? 'alert' : 'status');
        toast.textContent = message;
        holder.appendChild(toast);
        (runtime.win.requestAnimationFrame || function (fn) { return setTimeout(fn, 0); })(function () { toast.classList.add('afh-show'); });
        setTimeout(function () {
            toast.classList.remove('afh-show');
            setTimeout(function () { if (toast.parentNode) toast.parentNode.removeChild(toast); }, 250);
        }, 2600);
    }

    function openUi(runtime) {
        var root = runtime && runtime.uiRoot;
        if (!root) return;
        var panel = root.querySelector('#afh-panel');
        var overlay = root.querySelector('#afh-overlay');
        if (!panel || !overlay) return;
        runtime.lastFocus = runtime.doc.activeElement;
        runtime.panelOpen = true;
        panel.inert = false;
        overlay.classList.add('afh-open');
        panel.classList.add('afh-open');
        renderUi(runtime);
        var close = root.querySelector('[data-afh-close]');
        if (close) close.focus();
    }

    function closeUi(runtime) {
        var root = runtime && runtime.uiRoot;
        if (!root) return;
        var panel = root.querySelector('#afh-panel');
        var overlay = root.querySelector('#afh-overlay');
        if (panel) { panel.classList.remove('afh-open'); panel.inert = true; }
        if (overlay) overlay.classList.remove('afh-open');
        runtime.panelOpen = false;
        if (runtime.lastFocus && typeof runtime.lastFocus.focus === 'function') runtime.lastFocus.focus();
    }

    function mountUi(runtime) {
        if (!runtime || runtime.uiRoot || runtime.mode === MODES.BYPASS) return false;
        var doc = runtime.doc;
        if (!doc || !doc.body) return false;
        if (!doc.getElementById('afh-ui-style')) {
            var style = doc.createElement('style');
            style.id = 'afh-ui-style';
            style.textContent = UI_CSS;
            (doc.head || doc.documentElement).appendChild(style);
        }
        var root = doc.createElement('div');
        root.className = 'afh-scope';
        root.setAttribute('data-afh-ui', '1');
        root.innerHTML = `
            <button type="button" class="afh-entry" id="afh-entry" aria-label="打开干扰过滤面板">${SCRIPT_ICON}<span>过滤</span></button>
            <div id="afh-overlay"></div>
            <section id="afh-panel" role="dialog" aria-modal="true" aria-labelledby="afh-panel-title" inert>
                <header class="afh-head">
                    <span class="afh-brand" aria-hidden="true">${SCRIPT_ICON}</span>
                    <div class="afh-head-copy"><h2 class="afh-title" id="afh-panel-title">干扰过滤</h2><p class="afh-subtitle" id="afh-subtitle"></p></div>
                    <span class="afh-badge" id="afh-mode">NORMAL</span>
                    <button type="button" class="afh-icon-btn" data-afh-close aria-label="关闭面板">×</button>
                </header>
                <nav class="afh-tabs" role="tablist" aria-label="过滤面板页签">
                    <button type="button" class="afh-tab afh-on" role="tab" data-tab="overview" aria-selected="true" aria-controls="afh-page-overview">概览</button>
                    <button type="button" class="afh-tab" role="tab" data-tab="audit" aria-selected="false" aria-controls="afh-page-audit">审计</button>
                    <button type="button" class="afh-tab" role="tab" data-tab="rules" aria-selected="false" aria-controls="afh-page-rules">规则</button>
                    <button type="button" class="afh-tab" role="tab" data-tab="about" aria-selected="false" aria-controls="afh-page-about">关于</button>
                </nav>
                <div class="afh-body">
                    <section class="afh-page" id="afh-page-overview" role="tabpanel" data-page="overview" aria-labelledby="afh-tab-overview">
                        <div class="afh-kpis">
                            <div class="afh-kpi"><div class="afh-kpi-label">已隐藏</div><div class="afh-kpi-value" data-kpi="hidden">0</div></div>
                            <div class="afh-kpi"><div class="afh-kpi-label">已阻断</div><div class="afh-kpi-value" data-kpi="blocked">0</div></div>
                            <div class="afh-kpi"><div class="afh-kpi-label">观察</div><div class="afh-kpi-value" data-kpi="observed">0</div></div>
                            <div class="afh-kpi"><div class="afh-kpi-label">熔断</div><div class="afh-kpi-value afh-good" data-kpi="safe">0</div></div>
                        </div>
                        <div class="afh-quick-actions">
                            <button type="button" class="afh-btn afh-btn-primary" data-afh-mode="SAFE">切换 SAFE</button>
                            <button type="button" class="afh-btn" data-afh-mode="profile">恢复当前策略</button>
                            <button type="button" class="afh-btn" data-afh-refresh>刷新</button>
                        </div>
                        <div class="afh-status" id="afh-status" aria-live="polite"></div>
                    </section>
                    <section class="afh-page" id="afh-page-audit" role="tabpanel" data-page="audit" aria-labelledby="afh-tab-audit" hidden>
                        <ul class="afh-list" id="afh-audit"></ul>
                    </section>
                    <section class="afh-page" id="afh-page-rules" role="tabpanel" data-page="rules" aria-labelledby="afh-tab-rules" hidden>
                        <div class="afh-rules" id="afh-rules"></div>
                    </section>
                    <section class="afh-page" id="afh-page-about" role="tabpanel" data-page="about" aria-labelledby="afh-tab-about" hidden>
                        <div class="afh-rule-block"><h3>定位</h3><p>document-start 的移动网页干扰过滤内核。优先保证页面可用，再处理有明确证据的广告。</p></div>
                        <div class="afh-rule-block"><h3>边界</h3><p>页面环境拿不到完整 webRequest 能力；同域内联广告与业务脚本打包广告仍需站点精确规则。</p></div>
                        <div class="afh-rule-block"><h3>版本</h3><p>v${VERSION} · ${ZERO_INJECTION ? '零注入' : '诊断面板'}</p></div>
                    </section>
                </div>
                <footer class="afh-foot"><span>v${VERSION}</span><button type="button" class="afh-btn" data-afh-close>关闭</button></footer>
            </section>
            <div class="afh-toasts" id="afh-toasts" aria-live="polite"></div>
        `;
        doc.body.appendChild(root);
        runtime.uiRoot = root;
        runtime.uiEntry = root.querySelector('#afh-entry');
        runtime.uiEntry.addEventListener('click', function () { openUi(runtime); });
        root.querySelectorAll('[data-afh-close]').forEach(function (button) { button.addEventListener('click', function () { closeUi(runtime); }); });
        root.querySelector('#afh-overlay').addEventListener('click', function () { closeUi(runtime); });
        root.querySelector('#afh-panel').addEventListener('keydown', function (event) { onPanelKeydown(runtime, event); });
        root.querySelectorAll('[data-tab]').forEach(function (tab) { tab.addEventListener('click', function () { activateTab(root, tab); }); tab.addEventListener('keydown', function (event) { onTabKeydown(root, tab, event); }); });
        root.querySelectorAll('[data-afh-mode]').forEach(function (button) {
            button.addEventListener('click', function () {
                var requested = button.getAttribute('data-afh-mode');
                var mode = requested === 'profile' ? runtime.profile.mode : requested;
                if (setMode(mode, runtime.win)) {
                    showUiToast(runtime, mode === MODES.SAFE ? '已切换到 SAFE' : '已恢复 ' + mode, 'ok');
                    renderUi(runtime);
                }
            });
        });
        var refresh = root.querySelector('[data-afh-refresh]');
        if (refresh) refresh.addEventListener('click', function () { renderUi(runtime); showUiToast(runtime, '诊断已刷新', 'ok'); });
        renderUi(runtime);
        return true;
    }

    function activateTab(root, tab) {
        if (!root || !tab) return;
        var tabs = root.querySelectorAll('[data-tab]');
        for (var i = 0; i < tabs.length; i++) {
            var active = tabs[i] === tab;
            tabs[i].classList.toggle('afh-on', active);
            tabs[i].setAttribute('aria-selected', active ? 'true' : 'false');
            tabs[i].tabIndex = active ? 0 : -1;
        }
        var pages = root.querySelectorAll('[data-page]');
        for (var j = 0; j < pages.length; j++) {
            var show = pages[j].getAttribute('data-page') === tab.getAttribute('data-tab');
            pages[j].hidden = !show;
            pages[j].classList.toggle('afh-on', show);
        }
    }

    function onTabKeydown(root, tab, event) {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        var tabs = Array.prototype.slice.call(root.querySelectorAll('[data-tab]'));
        var index = tabs.indexOf(tab);
        var next = tabs[(index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
        activateTab(root, next);
        next.focus();
    }

    function onPanelKeydown(runtime, event) {
        if (event.key === 'Escape') { event.preventDefault(); closeUi(runtime); return; }
        if (event.key !== 'Tab') return;
        var panel = event.currentTarget;
        var focusables = Array.prototype.slice.call(panel.querySelectorAll('button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])')).filter(function (node) { return !node.disabled && node.offsetParent !== null; });
        if (!focusables.length) return;
        var first = focusables[0];
        var last = focusables[focusables.length - 1];
        if (event.shiftKey && runtime.doc.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && runtime.doc.activeElement === last) { event.preventDefault(); first.focus(); }
    }
    function install(env) {
        var win = env && env.window ? env.window : (typeof window !== 'undefined' ? window : null);
        var doc = env && env.document ? env.document : (win && win.document);
        if (!win || !doc) return false;
        if (win.__afhRuntime) return false;
        var loc = env && env.location ? env.location : win.location;
        var host = normalizeHost(loc && loc.hostname);
        var profile = findSiteProfile(host);
        var runtime = createRuntime({ window: win, document: doc, location: loc || {} }, profile);
        runtime.capabilities = environmentCapabilities({ window: win, document: doc });
        win.__afhRuntime = runtime;
        if (runtime.mode !== MODES.BYPASS) installEarlyGuards(runtime);
        if (doc.documentElement) startDocument(runtime);
        else if (typeof doc.addEventListener === 'function') {
            var start = function () { if (doc.documentElement) { if (typeof doc.removeEventListener === 'function') doc.removeEventListener('readystatechange', start); startDocument(runtime); } };
            doc.addEventListener('readystatechange', start);
            var EarlyObserver = win.MutationObserver;
            if (EarlyObserver) {
                try {
                    var early = new EarlyObserver(function () { if (doc.documentElement) { if (early.disconnect) early.disconnect(); startDocument(runtime); } });
                    early.observe(doc, { childList: true });
                    runtime.earlyObserver = early;
                } catch (e) { }
            }
        }
        return true;
    }

    function mountWhenReady(env) {
        return install(env);
    }

    function getRuntime(win) {
        var target = win || (typeof window !== 'undefined' ? window : null);
        return target && target.__afhRuntime || null;
    }

    function diagnostics(win) {
        var runtime = getRuntime(win);
        if (!runtime) return { running: false };
        return {
            running: !runtime.destroyed,
            mode: runtime.mode,
            profile: runtime.profile.id,
            profileVersion: runtime.profile.version,
            capabilities: runtime.capabilities,
            stats: Object.assign({}, runtime.stats),
            recentAudit: runtime.audit.recent(20),
            baseline: runtime.baseline
        };
    }

    function stop(win) {
        var runtime = getRuntime(win);
        if (!runtime) return false;
        runtime.destroyed = true;
        if (runtime.observer && runtime.observer.disconnect) runtime.observer.disconnect();
        if (runtime.earlyObserver && runtime.earlyObserver.disconnect) runtime.earlyObserver.disconnect();
        if (runtime.styleEl && runtime.styleEl.parentNode) runtime.styleEl.parentNode.removeChild(runtime.styleEl);
        if (runtime.uiRoot && runtime.uiRoot.parentNode) runtime.uiRoot.parentNode.removeChild(runtime.uiRoot);
        var uiStyle = runtime.doc && runtime.doc.getElementById('afh-ui-style');
        if (uiStyle && uiStyle.parentNode) uiStyle.parentNode.removeChild(uiStyle);
        runtime.uiRoot = null;
        runtime.uiEntry = null;
        for (var i = runtime.records.length - 1; i >= 0; i--) restoreRecord(runtime, runtime.records[i]);
        runtime.records.length = 0;
        runtime.observer = null;
        runtime.styleEl = null;
        if (win) {
            try { delete win.__afhRuntime; } catch (e) { win.__afhRuntime = null; }
        }
        return true;
    }

    function setMode(mode, win) {
        var runtime = getRuntime(win);
        if (!runtime || !MODES[mode]) return false;
        if (mode === MODES.BYPASS) return stop(win);
        if (mode === MODES.SAFE) switchSafe(runtime, 'manual-safe');
        else {
            runtime.mode = mode;
            if (runtime.doc && runtime.doc.body) {
                injectStyle(runtime);
                if (!runtime.observer) startObserver(runtime);
            }
        }
        renderUi(runtime);
        return true;
    }

    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
        install({ window: window, document: document, location: window.location });
    }

    return {
        VERSION: VERSION,
        ZERO_INJECTION: ZERO_INJECTION,
        STYLE_ID: STYLE_ID,
        MARK_STATE: MARK_STATE,
        MARK_RULE: MARK_RULE,
        MARK_PROCESSED: MARK_PROCESSED,
        MARK_BLOCKED: MARK_BLOCKED,
        MODES: MODES,
        ACTIONS: ACTIONS,
        RESOURCE_TYPES: RESOURCE_TYPES,
        EVENT_TYPES: EVENT_TYPES,
        GLOBAL_HIDE_SELECTORS: GLOBAL_HIDE_SELECTORS,
        GLOBAL_CSS_SELECTORS: GLOBAL_CSS_SELECTORS,
        GLOBAL_BLOCK_RULES: GLOBAL_BLOCK_RULES,
        PROTECTED_SELECTORS: PROTECTED_SELECTORS,
        SITE_PROFILES: SITE_PROFILES,
        DEFAULT_PROFILE: DEFAULT_PROFILE,
        normalizeHost: normalizeHost,
        getSiteKey: getSiteKey,
        isThirdParty: isThirdParty,
        normalizeUrl: normalizeUrl,
        findSiteProfile: findSiteProfile,
        createContext: createContext,
        evaluateNetwork: evaluateNetwork,
        evaluateElement: evaluateElement,
        buildStyle: buildStyle,
        isProtectedElement: isProtectedElement,
        hasProtectedContent: hasProtectedContent,
        isHighRiskContainer: isHighRiskContainer,
        captureHealth: captureHealth,
        healthFailure: healthFailure,
        createRuntime: createRuntime,
        applyHide: applyHide,
        rollbackTransaction: rollbackTransaction,
        switchSafe: switchSafe,
        collectCandidates: collectCandidates,
        runTransaction: runTransaction,
        install: install,
        mountWhenReady: mountWhenReady,
        startDocument: startDocument,
        diagnostics: diagnostics,
        setMode: setMode,
        stop: stop,
        getRuntime: getRuntime
    };
});
