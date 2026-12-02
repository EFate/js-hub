// ==UserScript==
// @name         通用广告无感过滤助手
// @namespace    js-hub/ad-filter-hub
// @version      1.0.14
// @description  document-start 前置样式 + DOM 观察器，按高置信规则隐藏调研站点广告与常见联盟广告，保留视频、漫画、小说与正常导航内容；零 UI、零网络请求。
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

    var VERSION = '1.0.14';
    var ZERO_INJECTION = true;
    var SCRIPT_ICON = String.raw`<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" aria-hidden="true"><rect x="1.5" y="1.5" width="29" height="29" rx="9" fill="#080d10" stroke="#263641" stroke-width="1"/><g fill="none" stroke="#5bd68f" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 5.8 24 9.2v6.1c0 4.7-3.2 7.9-8 9.4-4.8-1.5-8-4.7-8-9.4V9.2z"/><path d="M11 12h10l-3.4 4.1v4.2l-3.2 1.5v-5.7z"/></g></svg>`;
    var STYLE_ID = 'afh-style';
    var MARK = 'data-afh-hidden';

    // L1：全局高置信广告选择器，只用于 JS 分类。容器型命中仍先经过内容根检查。
    var GLOBAL_SELECTORS = [
        'article.ad-item',
        '.xqbj-component-ssp-float-icon',
        '.xqbj-component-ssp-popup-icon-container',
        'a.xqbj-component-ssp-list-item',
        '.ad-placement',
        '.ad-configured',
        '.hg-ssp-floating',
        '.exo-native-widget-item',
        '.post-card-ads',
        '.home-benefits-float',
        'a[rel~="sponsored"]',
        'a[href*="/flink/url.php"]',
        'iframe[src*="HereByAD"]',
        'iframe[id="HereByAD1"]',
        'iframe[src*="tsyndicate.com"]',
        'iframe[src*="forkedspare.com"]',
        'img[class*="imgad"]',
        'img[data-id^="ad"]'
    ];

    // L1：只允许这些叶子/资源级选择器进入 document-start CSS。
    // 链接、文章卡、轮播和应用外壳不进前置 CSS，避免容器包住正文时整块白屏。
    var CSS_SAFE_SELECTORS = [
        '.xqbj-component-ssp-float-icon',
        '.xqbj-component-ssp-popup-icon-container',
        '.ad-placement',
        '.ad-configured',
        '.hg-ssp-floating',
        '.exo-native-widget-item',
        '.post-card-ads',
        '.home-benefits-float',
        'iframe[src*="HereByAD"]',
        'iframe[id="HereByAD1"]',
        'iframe[src*="tsyndicate.com"]',
        'iframe[src*="forkedspare.com"]',
        'img[class*="imgad"]',
        'img[data-id^="ad"]'
    ];

    // L2：弱语义/容器选择器只交给 JS 分类，前置 CSS 永不隐藏。
    var JS_ONLY_SELECTORS = [
        'article.ad-item',
        'a.xqbj-component-ssp-list-item',
        'a[rel~="sponsored"]',
        'a[href*="/flink/url.php"]',
        'iframe[srcdoc]',
        '.popup-container',
        '.home-banner-carousel',
        'a.home-banner[href*="channelCode"]',
        '#banner',
        '.u702fe.TypeB_u17f6c',
        '.u702fe.TypeA_u82adc',
        '.ua220d.TypeB_u0d6fc',
        '.ua220d.TypeA_u34a89',
        'a.btn-danger.btn-lg[href^="http"]'
    ];

    // L2：内容白名单。只在没有广告证据时生效。
    var CONTENT_SELECTORS = [
        'video',
        '.dplayer',
        '.player',
        '#player',
        '[data-player]',
        '.post-card:not(.ad-item)',
        '.thumbs',
        '.chapter-list',
        '.novel-content',
        '.reader-content',
        '.playlist'
    ];

    // L2：广告 URL 模式。只用于 window.open 与节点 src/href 判定，不拦截普通外链。
    var URL_BLOCK_PATTERNS = [
        /clickadu\.io/i,
        /juicyads\.com/i,
        /tsyndicate\.com/i,
        /forkedspare\.com/i,
        /hue14\.com\/click\.php/i,
        /\/api\/sdk\/ad\//i,
        /adcenter\./i,
        /sexymeet\.tv/i,
        /trackdesk/i,
        /qlplayerr\.cyou/i
    ];

    // L5：调研站点规则包。host 使用归一后的主机名，不带 www。
    var RULES = [
        {
            id: '51-video',
            hosts: ['d2jj9xdphpyf9i.cloudfront.net', '51sptv.com'],
            selectors: [
                '.xqbj-component-ssp-float-icon',
                '.xqbj-component-ssp-popup-icon-container',
                'article.ad-item',
                'a.xqbj-component-ssp-list-item'
            ],
            cssSelectors: [
                '.xqbj-component-ssp-float-icon',
                '.xqbj-component-ssp-popup-icon-container'
            ],
            protect: []
        },
        {
            id: 'qinav',
            hosts: ['qinav.com'],
            selectors: [],
            protect: ['iframe[src^="/embed/"]']
        },
        {
            id: 'xanimu',
            hosts: ['xanimu.ws', 'xanimu.one', 'xanimu.art', 'xanimu.net', 'xanimu.top', 'xanimu.sbs'],
            selectors: [
                'iframe[src*="HereByAD"]',
                'iframe[src*="forkedspare.com"]',
                '.exo-native-widget-item'
            ],
            cssSelectors: [
                'iframe[src*="HereByAD"]',
                'iframe[src*="forkedspare.com"]',
                '.exo-native-widget-item'
            ],
            protect: []
        },
        {
            id: 'huangguo-drama',
            hosts: ['ipycpknh.cc'],
            selectors: [
                '.hg-ssp-floating',
                'a.hg-hero__cover-link[rel~="sponsored"]',
                'a[rel~="sponsored"]'
            ],
            cssSelectors: ['.hg-ssp-floating'],
            protect: []
        },
        {
            id: 'liz-drama',
            hosts: ['liz04.com'],
            selectors: [
                '.ad-placement',
                '.ad-configured',
                'img.ad-placement__image'
            ],
            cssSelectors: [
                '.ad-placement',
                '.ad-configured',
                'img.ad-placement__image'
            ],
            protect: []
        },
        {
            id: 'mrds-daily',
            hosts: ['mrds66.cc'],
            selectors: [
                '.popup-container',
                '.post-card-ads',
                'a[rel~="sponsored"]'
            ],
            cssSelectors: ['.post-card-ads'],
            protect: []
        },
        {
            id: 'laimei',
            hosts: ['wwwlameicom1.com'],
            selectors: [
                '.home-banner-carousel',
                '.home-benefits-float',
                'a.home-banner[href*="channelCode"]'
            ],
            cssSelectors: ['.home-benefits-float'],
            protect: []
        },
        {
            id: 'rouman',
            hosts: ['roum29.xyz', 'rouman5.com'],
            selectors: ['iframe[src*="tsyndicate.com"]'],
            cssSelectors: ['iframe[src*="tsyndicate.com"]'],
            protect: []
        },
        {
            id: 'rousewu',
            hosts: ['rousewu.cc'],
            selectors: ['#banner'],
            protect: []
        },
        {
            id: 'qpv-wall',
            hosts: ['qpv.yzfnb8.pics'],
            selectors: [
                'img[src^="http"][src$=".gif"]',
                '.u702fe.TypeB_u17f6c',
                '.u702fe.TypeA_u82adc',
                '.ua220d.TypeB_u0d6fc',
                '.ua220d.TypeA_u34a89',
                'a.btn-danger.btn-lg[href^="http"]',
                'a[href*="/000/flink/url.php"]'
            ],
            cssSelectors: ['img[src^="http"][src$=".gif"]'],
            protect: []
        }
    ];

    function normalizeHost(input) {
        if (!input) return '';
        let value = String(input);
        if (/^https?:\/\//i.test(value)) {
            try { value = new URL(value).hostname; }
            catch (e) { /* keep literal */ }
        }
        value = value.split(':')[0].split('/')[0].toLowerCase();
        return value.replace(/^(www|m)\./, '');
    }

    function getRules(host) {
        const normalized = normalizeHost(host);
        if (!normalized) return [];
        return RULES.filter(function (rule) {
            return rule.hosts.some(function (ruleHost) {
                return normalized === ruleHost || normalized.endsWith('.' + ruleHost);
            });
        });
    }

    function matchesAny(el, selectors) {
        if (!el || typeof el.matches !== 'function' || !selectors || !selectors.length) return false;
        for (const selector of selectors) {
            try { if (el.matches(selector)) return true; }
            catch (e) { /* invalid selector is ignored */ }
        }
        return false;
    }

    function isAdUrl(value) {
        if (!value) return false;
        let raw = String(value).trim();
        if (raw.startsWith('//')) raw = 'https:' + raw;
        if (raw.startsWith('/') || raw.startsWith('#') || raw.startsWith('.')) return false;
        return URL_BLOCK_PATTERNS.some(function (pattern) { return pattern.test(raw); });
    }

    function isProtectedContent(el) {
        return matchesAny(el, CONTENT_SELECTORS);
    }

    function labelText(el) {
        return (el && typeof el.textContent === 'string')
            ? el.textContent.replace(/\s+/g, ' ').trim()
            : '';
    }

    function hasOverlayAdStyle(el, env) {
        if (!env || typeof env.getComputedStyle !== 'function') return false;
        let style;
        try { style = env.getComputedStyle(el); }
        catch (e) { return false; }
        if (!style) return false;
        const z = parseInt(style.zIndex, 10);
        const fixed = style.position === 'fixed' || style.position === 'sticky';
        const label = labelText(el);
        return fixed && z >= 100 && /^广告\s*[×x]?$/i.test(label);
    }

    function isContentRoot(el) {
        if (!el || typeof el.matches !== 'function') return false;
        try {
            const doc = el.ownerDocument;
            if (doc && (el === doc.documentElement || el === doc.body)) return true;
            if (el.matches('main, [role="main"], #app, #root, #main, [data-reactroot], #__next, #__nuxt, .app, .app-root, .layout, .page, .site, .shell, .site-shell, .page-shell')) return true;
            if (el.querySelector && el.querySelector('main, [role="main"], nav, form, video, audio')) return true;
            if (el.querySelector && el.querySelector('section, article, header, footer')) return true;
            const text = labelText(el);
            const interactive = el.querySelectorAll ? el.querySelectorAll('a, button, input, textarea, select').length : 0;
            if (interactive >= 5) return true;
            if (el.querySelectorAll && el.querySelectorAll('header, nav, main, section, article, form').length >= 2) return true;
            if (text.length >= 300 && interactive >= 3) return true;
        } catch (e) { return false; }
        return false;
    }

    function isIframeContent(el) {
        if (!el || String(el.tagName || '').toLowerCase() !== 'iframe') return false;
        const src = el.getAttribute && el.getAttribute('src') || '';
        if (/^\/embed\//i.test(src) || /(?:^|\/)(?:embed|player|play|video|vod)(?:\/|\.|$)/i.test(src)) return true;
        const srcdoc = el.getAttribute && el.getAttribute('srcdoc') || '';
        if (!srcdoc) return false;
        if (/(<video|m3u8|\.mp4|dplayer|videojs|jwplayer|hls|source\b|blob:)/i.test(srcdoc)) return true;
        if (/(<main\b|<article\b|<nav\b|<form\b|<audio\b|<canvas\b|role=["']main["']|class=["'][^"']*(?:player|app|content|main)[^"']*["'])/i.test(srcdoc)) return true;
        const links = (srcdoc.match(/<a\b/gi) || []).length;
        const controls = (srcdoc.match(/<(?:button|input|select|textarea)\b/gi) || []).length;
        if (links >= 3 || controls >= 2) return true;
        const visibleText = srcdoc.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
        return links >= 1 && visibleText.length >= 120;
    }

    function isIframeAd(el, env) {
        if (!el || String(el.tagName || '').toLowerCase() !== 'iframe') return false;
        if (isIframeContent(el)) return false;
        const src = el.getAttribute && el.getAttribute('src') || '';
        if (isAdUrl(src)) return true;
        const srcdoc = el.getAttribute && el.getAttribute('srcdoc') || '';
        if (!srcdoc) return false;
        const lower = srcdoc.toLowerCase();
        const viewport = env && env.innerWidth || (el.ownerDocument && el.ownerDocument.defaultView && el.ownerDocument.defaultView.innerWidth) || 0;
        const rect = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
        const large = viewport && rect && rect.width >= viewport * 0.8 && rect.height >= viewport * 0.5;
        if (large) return false;
        const strong = /(clickadu|juicyads|tsyndicate|adsbygoogle|doubleclick|window\.open|popunder|click\.php)/i.test(lower);
        if (strong) return true;
        if (/(advert|popup|sponsor|target=["']_blank|href=["']?https?:\/\/)/i.test(lower)) return true;
        if (env && typeof env.getComputedStyle === 'function' && rect && rect.height > 0 && rect.height <= 140) return true;
        return false;
    }

    function hasProtectedContent(el) {
        if (!el || typeof el.querySelector !== 'function') return false;
        try {
            return !!el.querySelector('video, audio, canvas, .dplayer, .player, .video-js, #player, [data-player], [role="main"], iframe[src^="/embed/"], iframe[src*="player"], iframe[src*="embed"]');
        } catch (e) { return false; }
    }

    function allSelectors(host) {
        const selectors = GLOBAL_SELECTORS.slice();
        for (const rule of getRules(host)) {
            for (const selector of rule.selectors) {
                if (!selectors.includes(selector)) selectors.push(selector);
            }
        }
        return selectors;
    }

    function cssSelectors(host) {
        const selectors = CSS_SAFE_SELECTORS.slice();
        for (const rule of getRules(host)) {
            for (const selector of rule.cssSelectors || []) {
                if (!selectors.includes(selector)) selectors.push(selector);
            }
        }
        return selectors;
    }

    function collectElements(root) {
        const result = [];
        const queue = [root];
        while (queue.length) {
            const current = queue.shift();
            if (!current || typeof current.querySelectorAll !== 'function') continue;
            let nodes;
            try { nodes = current.querySelectorAll('*'); }
            catch (e) { continue; }
            for (const el of nodes) {
                result.push(el);
                if (el.shadowRoot) queue.push(el.shadowRoot);
            }
        }
        return result;
    }

    function revealProtectedAncestors(root, host) {
        const elements = collectElements(root);
        for (const el of elements) {
            if (!isProtectedContent(el) && !isContentRoot(el) && !hasProtectedContent(el)) continue;
            let node = el.parentElement;
            while (node && node !== (root.ownerDocument && root.ownerDocument.documentElement)) {
                if (node.getAttribute(MARK) === '1' || matchesAny(node, allSelectors(host))) {
                    node.removeAttribute(MARK);
                    node.setAttribute('data-afh-protected', '1');
                    node.style.setProperty('display', 'block', 'important');
                    node.style.setProperty('visibility', 'visible', 'important');
                    node.style.setProperty('opacity', '1', 'important');
                    node.style.setProperty('pointer-events', 'auto', 'important');
                }
                node = node.parentElement;
            }
        }
    }

    function isFloatingAdOverlay(el, env) {
        if (!el || typeof env?.getComputedStyle !== 'function') return false;
        if (isProtectedContent(el) || hasProtectedContent(el) || isContentRoot(el)) return false;
        let style;
        try { style = env.getComputedStyle(el); }
        catch (e) { return false; }
        if (!style || (style.position !== 'fixed' && style.position !== 'absolute')) return false;
        if ((parseInt(style.zIndex, 10) || 0) < 100) return false;
        const viewport = env.innerWidth || (typeof window !== 'undefined' ? window.innerWidth : 0);
        if (!viewport || !el.getBoundingClientRect) return false;
        const rect = el.getBoundingClientRect();
        if (rect.width < viewport * 0.5 || rect.height < 80) return false;
        let media = false;
        try { media = !!el.querySelector('img[src^="http"], iframe[src^="http"]'); }
        catch (e) { media = false; }
        if (!media) return false;
        const name = String(el.id || '') + ' ' + String(el.className || '');
        const adName = /(^|[-_\s])(ad|ads|advert|banner|popup|pop|modal|overlay|float|sponsor|promo)([-_\s]|$)/i.test(name);
        const adLabel = /广告|赞助|关闭|close|skip|跳过/i.test(labelText(el));
        return adName || adLabel;
    }

    function isWideExternalImageAd(el, env) {
        if (!el || String(el.tagName || '').toLowerCase() !== 'img') return false;
        const src = el.getAttribute && el.getAttribute('src') || '';
        if (!/^https?:\/\//i.test(src)) return false;
        if (!env || typeof env.getComputedStyle !== 'function') return false;
        let style;
        try { style = env.getComputedStyle(el); }
        catch (e) { return false; }
        if (!style || (style.position !== 'absolute' && style.position !== 'fixed')) return false;
        const viewport = env.innerWidth || (typeof window !== 'undefined' ? window.innerWidth : 0);
        if (!viewport || !el.getBoundingClientRect) return false;
        const rect = el.getBoundingClientRect();
        const ratio = rect.width / Math.max(rect.height, 1);
        return rect.width >= viewport * 0.6 && rect.height >= 16 && rect.height <= 180 && ratio >= 2.5;
    }

    function isWideExternalGifAd(el, env) {
        if (!el || String(el.tagName || '').toLowerCase() !== 'img') return false;
        const src = el.getAttribute && el.getAttribute('src') || '';
        if (!/^https?:\/\//i.test(src) || !/\.gif(?:[?#].*)?$/i.test(src)) return false;
        if (!env || typeof env.getComputedStyle !== 'function') return false;
        let style;
        try { style = env.getComputedStyle(el); }
        catch (e) { return false; }
        if (!style || style.position !== 'absolute') return false;
        const viewport = env.innerWidth || (typeof window !== 'undefined' ? window.innerWidth : 0);
        if (!viewport || !el.getBoundingClientRect) return false;
        const rect = el.getBoundingClientRect();
        return rect.width >= viewport * 0.6 && rect.height <= 180;
    }

    function classify(el, host, env) {
        if (!el || typeof el.matches !== 'function') return 'none';

        const rules = getRules(host);
        if (isContentRoot(el)) return 'content';
        if (hasProtectedContent(el)) return 'content';
        for (const rule of rules) {
            if (matchesAny(el, rule.protect)) return 'content';
        }
        if (isProtectedContent(el)) return 'content';
        if (isIframeContent(el)) return 'content';
        for (const rule of rules) {
            if (matchesAny(el, rule.selectors)) return 'ad';
        }
        if (matchesAny(el, GLOBAL_SELECTORS)) return 'ad';
        if (isAdUrl(el.getAttribute && el.getAttribute('src'))) return 'ad';
        if (isAdUrl(el.getAttribute && el.getAttribute('href'))) return 'ad';
        if (isIframeAd(el, env)) return 'ad';
        if (isWideExternalImageAd(el, env)) return 'ad';
        if (isFloatingAdOverlay(el, env)) return 'ad';
        if (hasOverlayAdStyle(el, env)) return 'ad';
        return 'none';
    }

    function buildStyle(host) {
        const selectors = cssSelectors(host);
        return selectors.map(function (selector) {
            return selector + '{display:none!important;visibility:hidden!important;opacity:0!important;pointer-events:none!important;}';
        }).join('\n');
    }

    function hideElement(el) {
        if (!el || !el.style || el.getAttribute(MARK) === '1') return false;
        if (isContentRoot(el) || isProtectedContent(el) || hasProtectedContent(el) || isIframeContent(el)) return false;
        if (String(el.tagName || '').toLowerCase() === 'iframe') {
            const win = el.ownerDocument && el.ownerDocument.defaultView;
            const viewport = win && win.innerWidth;
            const rect = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
            if (viewport && rect && rect.width >= viewport * 0.8 && rect.height >= viewport * 0.5) return false;
        }
        el.style.setProperty('display', 'none', 'important');
        el.style.setProperty('visibility', 'hidden', 'important');
        el.style.setProperty('opacity', '0', 'important');
        el.style.setProperty('pointer-events', 'none', 'important');
        el.setAttribute(MARK, '1');
        if (String(el.tagName || '').toLowerCase() === 'iframe') {
            el.removeAttribute('srcdoc');
            el.setAttribute('src', 'about:blank');
        }
        if (String(el.tagName || '').toLowerCase() === 'a') {
            el.setAttribute('tabindex', '-1');
            el.setAttribute('aria-hidden', 'true');
        }
        return true;
    }

    function sweep(root, host, env) {
        const doc = root && root.nodeType === 9 ? root : (root && root.ownerDocument);
        if (!doc || typeof doc.querySelectorAll !== 'function') return 0;
        let count = 0;
        revealProtectedAncestors(doc, host);
        const all = collectElements(doc);
        for (let i = 0; i < all.length; i++) {
            if (classify(all[i], host, env) === 'ad' && hideElement(all[i])) count++;
        }
        revealProtectedAncestors(doc, host);
        return count;
    }

    function installOpenGuard(win) {
        if (!win || typeof win.open !== 'function' || win.open.__afhWrapped) return;
        const nativeOpen = win.open;
        function wrappedOpen(url) {
            if (isAdUrl(url)) return null;
            return nativeOpen.apply(this, arguments);
        }
        wrappedOpen.__afhWrapped = true;
        try { win.open = wrappedOpen; }
        catch (e) { /* manager may lock window.open */ }
    }

    function install(env) {
        const win = env && env.window ? env.window : (typeof window !== 'undefined' ? window : null);
        const doc = env && env.document ? env.document : (win && win.document);
        if (!win || !doc || !doc.documentElement || !doc.createElement) return false;
        if (typeof doc.getElementById === 'function' && doc.getElementById(STYLE_ID)) return false;

        const loc = env && env.location ? env.location : win.location;
        const host = normalizeHost(loc && loc.hostname);
        const runtime = {
            getComputedStyle: env && env.getComputedStyle
                ? env.getComputedStyle
                : (win.getComputedStyle ? win.getComputedStyle.bind(win) : null)
        };

        const style = doc.createElement('style');
        style.id = STYLE_ID;
        style.textContent = buildStyle(host);
        (doc.head || doc.documentElement).appendChild(style);

        sweep(doc, host, runtime);

        let scheduled = false;
        const runScheduled = function () {
            if (scheduled) return;
            scheduled = true;
            const defer = typeof queueMicrotask === 'function'
                ? queueMicrotask
                : function (fn) { Promise.resolve().then(fn); };
            defer(function () {
                scheduled = false;
                sweep(doc, host, runtime);
            });
        };

        const Observer = env && env.MutationObserver ? env.MutationObserver : win.MutationObserver;
        if (Observer) {
            const observer = new Observer(runScheduled);
            observer.observe(doc.documentElement, {
                childList: true,
                subtree: true,
                attributes: true,
                attributeFilter: ['class', 'style', 'src', 'rel', 'href']
            });
        }

        doc.addEventListener('click', function (event) {
            const target = event && event.target;
            const anchor = target && target.closest ? target.closest('a[href]') : null;
            if (!anchor) return;
            if (classify(anchor, host, runtime) !== 'ad') return;
            event.preventDefault();
            if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
        }, true);

        win.addEventListener('popstate', runScheduled);
        installOpenGuard(win);

        return true;
    }

    function mountWhenReady(env) {
        const win = env && env.window ? env.window : (typeof window !== 'undefined' ? window : null);
        const doc = env && env.document ? env.document : (win && win.document);
        if (!doc) return false;
        if (doc.documentElement) return install(env);
        if (typeof doc.addEventListener !== 'function') return false;

        const retry = function () {
            if (!doc.documentElement) return;
            if (typeof doc.removeEventListener === 'function') doc.removeEventListener('readystatechange', retry);
            install(env);
        };
        doc.addEventListener('readystatechange', retry);

        const EarlyObserver = env && env.MutationObserver ? env.MutationObserver : (win && win.MutationObserver);
        if (EarlyObserver) {
            const early = new EarlyObserver(function () {
                if (!doc.documentElement) return;
                if (typeof early.disconnect === 'function') early.disconnect();
                retry();
            });
            try { early.observe(doc, { childList: true }); }
            catch (e) { /* readystatechange fallback remains */ }
        }
        return false;
    }
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
        mountWhenReady();
    }

    return {
        VERSION: VERSION,
        STYLE_ID: STYLE_ID,
        GLOBAL_SELECTORS: GLOBAL_SELECTORS,
        CSS_SAFE_SELECTORS: CSS_SAFE_SELECTORS,
        JS_ONLY_SELECTORS: JS_ONLY_SELECTORS,
        CONTENT_SELECTORS: CONTENT_SELECTORS,
        URL_BLOCK_PATTERNS: URL_BLOCK_PATTERNS,
        RULES: RULES,
        normalizeHost: normalizeHost,
        getRules: getRules,
        matchesAny: matchesAny,
        isAdUrl: isAdUrl,
        isProtectedContent: isProtectedContent,
        isContentRoot: isContentRoot,
        isIframeAd: isIframeAd,
        isIframeContent: isIframeContent,
        hasProtectedContent: hasProtectedContent,
        allSelectors: allSelectors,
        cssSelectors: cssSelectors,
        collectElements: collectElements,
        revealProtectedAncestors: revealProtectedAncestors,
        isFloatingAdOverlay: isFloatingAdOverlay,
        isWideExternalImageAd: isWideExternalImageAd,
        isWideExternalGifAd: isWideExternalGifAd,
        classify: classify,
        buildStyle: buildStyle,
        hideElement: hideElement,
        sweep: sweep,
        installOpenGuard: installOpenGuard,
        install: install,
        mountWhenReady: mountWhenReady
    };
});





