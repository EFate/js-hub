// ==UserScript==
// @name         CSDN 阅读增强助手
// @namespace    js-hub/csdn-enhance
// @version      2.0.0
// @description  CSDN 路由级净化与阅读增强：首屏同步降噪、无登录复制、内容/评论展开、LaTeX/原图工具、资源页处理、外链直达与 Markdown 导出。
// @author       EFate
// @copyright    2026 EFate
// @license      MIT
// @updateURL    https://raw.githubusercontent.com/EFate/js-hub/refs/heads/main/csdn-enhance/csdn-enhance.user.js
// @downloadURL  https://raw.githubusercontent.com/EFate/js-hub/refs/heads/main/csdn-enhance/csdn-enhance.user.js
// @icon         data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2232%22%20height%3D%2232%22%20viewBox%3D%220%200%2032%2032%22%20fill%3D%22none%22%3E%3Crect%20x%3D%221.5%22%20y%3D%221.5%22%20width%3D%2229%22%20height%3D%2229%22%20rx%3D%229%22%20fill%3D%22%23080d10%22%20stroke%3D%22%23263641%22%20stroke-width%3D%221%22%2F%3E%3Cg%20fill%3D%22none%22%20stroke%3D%22%235bd68f%22%20stroke-width%3D%222%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Cpath%20d%3D%22M9%207.5h8l3%203v3M9%207.5v17h14v-9%22%2F%3E%3Cpath%20d%3D%22M12%2012h6M12%2016h7M12%2020h5%22%2F%3E%3Cpath%20d%3D%22M18.5%2014.5l2.5%202.5-2.5%202.5M21%2017h5%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E
// @match        *://*.csdn.net/*
// @match        *://link.csdn.net/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        unsafeWindow
// @grant        GM_registerMenuCommand
// @grant        GM_setClipboard
// @noframes
// @run-at       document-start
// ==/UserScript==

(() => {
  'use strict';

  /*
   * L1 路由、选择器与默认配置
   * L2 纯解析函数
   * L3 样式、剪贴板、下载适配器
   * L4 可逆能力注册表
   * L5 单观察器与路由生命周期
   * L6 面板与管理器入口
   */

  const META = Object.freeze({
    id: 'csdn-enhance',
    name: 'CSDN 阅读增强助手',
    version: '2.0.0',
    license: 'MIT',
    repository: 'https://github.com/EFate/js-hub'
  });
  const VERSION = '2.0.0';
  const PREFIX = 'cse';
  const KEYS = Object.freeze({
    settings: `${META.id}.settings.v2`,
    manualLoginAt: `${META.id}.manual-login-at`
  });
  const LIMITS = Object.freeze({
    scanDelay: 100,
    scanMaxWait: 700,
    scanBudget: 500,
    loginIntentWindow: 20000,
    toast: 2400,
    exportChars: 3500000
  });
  const ROUTES = Object.freeze({
    ARTICLE: 'article',
    BLOG: 'blog',
    SEARCH: 'search',
    DOWNLOAD: 'download',
    WENKU: 'wenku',
    DEVPESS: 'devpress',
    LINK: 'link',
    PASSPORT: 'passport',
    OTHER: 'other'
  });
  const DEFAULT_SETTINGS = Object.freeze({
    enabled: true,
    cleaner: true,
    readingLayout: true,
    compactToolbar: false,
    keepSidebar: true,
    hideLeftBlogAside: false,
    hideLeftNav: false,
    hideRightDirectory: false,
    hideComments: false,
    hideBottomToolbar: false,
    hideBottomRecommend: false,
    hideAiToolbar: false,
    expandArticle: true,
    expandCode: true,
    expandComments: true,
    copyTools: true,
    commentCopy: true,
    latexTools: true,
    latexRaw: false,
    originalImage: true,
    loginGuard: true,
    searchMask: true,
    resourceExpand: true,
    resourceClean: true,
    redirectLinks: true,
    exportMarkdown: true,
    clickCodeExpand: true,
    underlineLinks: false
  });
  const FEATURE_META = Object.freeze({
    cleaner: ['页面净化', '首屏 CSS 隐藏广告、登录遮罩和无关推荐'],
    readingLayout: ['阅读版式', '按文章路由稳定正文宽度，不改正文结构'],
    compactToolbar: ['精简顶栏', '隐藏促销、课程和创作类顶栏入口'],
    keepSidebar: ['保留阅读侧栏', '保留作者与目录侧栏，不复制宿主节点'],
    hideLeftBlogAside: ['隐藏左侧博客卡', '隐藏文章页左侧作者卡片'],
    hideLeftNav: ['隐藏左侧导航', '隐藏文章页左侧站点导航'],
    hideRightDirectory: ['隐藏右侧目录', '隐藏右侧目录与推荐栏'],
    hideComments: ['隐藏评论区', '只隐藏评论容器，不删除评论数据'],
    hideBottomToolbar: ['隐藏底部工具栏', '隐藏文章底部悬浮操作栏'],
    hideBottomRecommend: ['隐藏底部推荐', '隐藏文章末尾推荐内容'],
    hideAiToolbar: ['隐藏 AI 伴读', '隐藏底部与右侧 AI 阅读入口'],
    expandArticle: ['展开全文', '解除正文裁剪并触发明确的展开按钮'],
    expandCode: ['展开代码块', '解除代码高度并隐藏折叠遮罩'],
    expandComments: ['展开评论', '解除评论高度并单次点击更多/回复'],
    copyTools: ['复制恢复', '恢复正文选择与代码复制，去掉复制尾巴'],
    commentCopy: ['复制评论', '为评论正文提供轻量复制入口'],
    latexTools: ['LaTeX 工具', '点击公式复制源码，支持可逆原文显示'],
    latexRaw: ['LaTeX 原文', '在正文公式位置显示可复制的原始源码'],
    originalImage: ['查看原图', '在 CSDN 灯箱工具栏补充高清原图入口'],
    loginGuard: ['登录守卫', '只阻止自动登录跳转，保留用户主动登录'],
    searchMask: ['搜索遮罩', '清理搜索页遮罩层'],
    resourceExpand: ['资源介绍展开', '展开下载/文库资源介绍'],
    resourceClean: ['资源侧栏净化', '隐藏资源推荐、用户卡和悬浮栏'],
    redirectLinks: ['外链直达', '跳过 link.csdn.net 中的安全中转'],
    exportMarkdown: ['Markdown 导出', '克隆正文并导出本地 Markdown'],
    clickCodeExpand: ['点击代码展开', '点击折叠代码区域时展开'],
    underlineLinks: ['正文链接下划线', '增强正文链接的可识别性']
  });
  const AD_SELECTORS = Object.freeze({
    common: [
      '.toolbar-advert', '.toolbar-adver-btn', '.toolbar-notice-bubble', '.msg-bubble',
      '.toolbar-creative-mp', '.csdn-toolbar-creative-mp', '#csdn-new-user-gift-bubble',
      '.csdn-new-user-gift-bubble', '.csdn-new-user-gift-bubble-anchor', '.icon-fire',
      '.simple-ad-slot', '.simple-ad-slot-right', '#dmp_ad_58', '#footerRightAds',
      '#recommendNps', '#marketingBox', '.csdn-shop-window-common', '#csdn-shop-window',
      '#csdn-shop-window-top', '#csdn-redpack', '.csdn-redpack-lottery-btn-box',
      '.csdn-highschool-window', '.leftPop', '.totast-box', '.passport-login-container',
      '.passport-login-mark', '.passport-login-tip-container', '.login-mark', '#passportbox',
      '.article-lock-overlay', '.hide-article-box', '.hide-article-pos', '.article-copyright',
      '#copyright-box', '.blog-footer-bottom', '.bottom-pub-footer'
    ],
    articleAds: [
      '.blog_tip_box', '.mediav_ad', '.recommend-ad-box', '.type_hot_word',
      '.fourth_column', '#asideFooter', '#ad-div', '#479', '#480', '.postTime',
      '.reward-user-box', '.t0', '.shareSuggest', '.template-box', '.comment-sofa-flag',
      '.triplet-prompt', '.recommend-tit-mod', '.tool-active-list', '#treeSkill',
      '.runner-box', '.ins-code-runner-btn', '.ai-abstract-box', '.simple-blue-card',
      '#blogAiChat', '.cknow-ai-box', '.cknow-ai-border'
    ],
    articleRecommend: [
      '#recommend', '.recommend-box', '.recommend-item-box', '.recommend-card-box',
      '.more-article', '.article-show-more', '.recommend-list-box', '.first-recommend-box',
      '.second-recommend-box'
    ],
    resource: [
      '#recommend', '.layout-right', '.csdn-side-toolbar', '#addAdBox',
      '.recommend-top-adbox', '.indexSuperise', '#recommendAdBox', '.programmer1Box',
      '.programmer2Box', '.programmer3Box', '.programmer4Box', '.blog-expert-recommend-box',
      '.recommend-recommend-box', '.fixed_dl', '.content_recom', '.blind_box'
    ],
    wenku: [
      '#app > div > div.main.pb-32 > div > div.top-bar',
      '#chatgpt-article-detail > div.layout-center > div.main > div.article-box > div.cont.first-show.forbid > div.open',
      '#recommend', '.layout-right', '.csdn-side-toolbar', '.page-container > div.btn'
    ],
    searchMask: ['.cknow-mask', '.mask-cover', '.mask-cover-img', '[class*="maskCover"]']
  });
  const ARTICLE_HIDE = Object.freeze({
    hideLeftBlogAside: ['aside.blog_container_aside'],
    hideLeftNav: ['aside.layout-sidebar-aside'],
    hideRightDirectory: ['#rightAsideConcision', '#rightAside', '.recommend-right_aside'],
    hideComments: ['#pcCommentBox', '#comment'],
    hideBottomToolbar: ['#toolBarBox', '#simple-sticky-userbar'],
    hideBottomRecommend: ['.recommend-box', '.more-article', '.article-show-more', '.recommend-card-box'],
    hideAiToolbar: ['.runner-box', '#blogAiChat', '.article-aside-container']
  });
  const COPY_SELECTOR = [
    '#content_views', '#article_content', '#article_content :is(p, li, pre, code, article)',
    '#content_views :is(p, li, pre, code, article)'
  ].join(',');
  const TOOLBAR_SELECTOR = [
    '.toolbar-btn-vip', '.toolbar-btn-mp', '.toolbar-btn-collect', '.toolbar-btn-write',
    '.toolbar-subMenu-box', '.toolbar-menus > li[title*="课程"]',
    '.toolbar-menus > li[title*="插件"]', '.toolbar-menus > li[title*="认证"]'
  ].join(',');
  const COMMENT_BUTTON_SELECTOR = [
    '#btnMoreComment', '.btn-readmore', '.btn-read-reply',
    '.comment_read_more_box button', '.show-more-comment', '.comment-more'
  ].join(',');
  const IMAGE_SELECTOR = [
    '.katex', 'img.mathcode', 'img[src*="latex"]', 'img[data-original*="latex"]'
  ].join(',');
  const CODE_SELECTOR = 'pre.set-code-hide';
  const SCAN_TRIGGER = [
    '#articleContentId', 'h1.title-article', '.article-title-box h1', '#article_content', '#content_views',
    'pre.set-code-hide', '.hide-preCode-bt', '.look-more-preCode', '.hljs-button',
    '.katex', 'img.mathcode', 'img[src*="latex"]', '.imgViewDom', '.img-preview-opt-box',
    '.comment-box', '.comment-list-box', '#pcCommentBox', '#commentPage', '#btnMoreComment',
    '.btn-readmore', '.btn-read-reply', '.comment_read_more_box button', '.first-recommend-box',
    '.second-recommend-box', '.resource-desc', '.forbid', 'label.unfold-font',
    '.cont.first-show.forbid > div.open', '.cknow-mask', '.mask-cover', '.mask-cover-img',
    ...AD_SELECTORS.common, 'iframe[src*="ad"]', '[data-type="ad"]'
  ].join(',');
  const SCRIPT_ICON = String.raw`<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" aria-hidden="true"><rect x="1.5" y="1.5" width="29" height="29" rx="9" fill="#080d10" stroke="#263641" stroke-width="1"/><g fill="none" stroke="#5bd68f" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 7.5h8l3 3v3M9 7.5v17h14v-9"/><path d="M12 12h6M12 16h7M12 20h5"/><path d="M18.5 14.5l2.5 2.5-2.5 2.5M21 17h5"/></g></svg>`;
  const BLOCK_HINT = String.raw`
    html.${PREFIX}-html :where(${AD_SELECTORS.common.join(',')}) { display: none !important; }
    html.${PREFIX}-html :where(${COPY_SELECTOR}) { user-select: text !important; -webkit-user-select: text !important; }
  `;

  const activeStops = new Set();
  const state = {
    settings: readSettings(),
    runtime: {
      status: 'idle',
      route: ROUTES.OTHER,
      cleaned: 0,
      expanded: 0,
      exportReady: false,
      lastError: ''
    }
  };
  const app = {
    route: ROUTES.OTHER,
    observer: null,
    scanTimer: 0,
    scanFirstAt: 0,
    scanning: false,
    pendingComments: [],
    pendingCommentsRoots: [],
    pendingCode: [],
    pendingCopy: [],
    pendingImages: [],
    pendingLatex: [],
    pendingRaw: [],
    pendingResources: [],
    pendingSearch: [],
    pendingExport: false,
    invocation: 0,
    routeKey: '',
    panel: null,
    toastTimer: 0,
    navigateBound: false,
    handledComments: new WeakSet(),
    handledCode: new WeakSet(),
    handledRaw: new WeakSet(),
    resourceRestores: [],
    managedNodes: new WeakSet(),
    loginHooks: [],
    runtimeStarted: false,
    loginTip: null
  };

  boot();

  function boot() {
    if (document.documentElement) document.documentElement.classList.add(`${PREFIX}-html`);
    registerMenu();
    installNavigateBridge();
    if (document.readyState === 'loading') {
      installEarlyStyle();
      document.addEventListener('DOMContentLoaded', start, { once: true });
    } else {
      start();
    }
  }

  function start() {
    installHintStyle();
    if (!state.settings.enabled) {
      state.runtime.status = 'disabled';
      refreshPanel();
      return;
    }
    syncPage();
  }

  function classifyUrl(input = location.href) {
    let url;
    try {
      url = new URL(String(input || location.href), location.href);
    } catch {
      return ROUTES.OTHER;
    }
    const host = url.hostname;
    const path = url.pathname;
    if (host === 'link.csdn.net') return ROUTES.LINK;
    if (host === 'passport.csdn.net') return ROUTES.PASSPORT;
    if (host === 'so.csdn.net' || path.startsWith('/so/')) return ROUTES.SEARCH;
    if (host === 'download.csdn.net') return ROUTES.DOWNLOAD;
    if (host === 'wenku.csdn.net') return ROUTES.WENKU;
    if (host === 'blog.csdn.net' && /\/article\/details\//.test(path)) return ROUTES.ARTICLE;
    if (host === 'devpress.csdn.net' || (host.endsWith('.csdn.net') && host.split('.').length >= 3 && path.endsWith('.html') && !path.startsWith('/article/details/'))) return ROUTES.DEVPESS;
    if (isCsdnHost(host)) return ROUTES.BLOG;
    return ROUTES.OTHER;
  }

  function isCsdnHost(hostname = location.hostname) {
    return hostname === 'csdn.net' || hostname.endsWith('.csdn.net');
  }

  function isArticlePage() {
    return app.route === ROUTES.ARTICLE;
  }

  function isResourcePage() {
    return app.route === ROUTES.DOWNLOAD || app.route === ROUTES.WENKU;
  }

  function readSettings() {
    let value = null;
    try {
      value = typeof GM_getValue === 'function' ? GM_getValue(KEYS.settings, null) : null;
      if (typeof value === 'string') value = JSON.parse(value);
    } catch {
      value = null;
    }
    if (!value || typeof value !== 'object' || Array.isArray(value)) return { ...DEFAULT_SETTINGS };
    const next = { ...DEFAULT_SETTINGS };
    for (const key of Object.keys(DEFAULT_SETTINGS)) {
      if (typeof value[key] === 'boolean') next[key] = value[key];
    }
    return next;
  }

  function saveSettings(patch) {
    state.settings = { ...state.settings, ...patch };
    try {
      if (typeof GM_setValue === 'function') GM_setValue(KEYS.settings, state.settings);
    } catch {
      state.runtime.lastError = '设置保存失败';
    }
  }

  function compactText(value) {
    return String(value || '').replace(/[\u200b\u2060\ufeff]/g, '').replace(/\u00a0/g, ' ').trim();
  }

  function decodeEntities(value) {
    let text = compactText(value);
    if (!text.includes('&')) return text;
    const node = document.createElement('textarea');
    for (let i = 0; i < 3; i++) {
      node.innerHTML = text.replace(/</g, '&lt;');
      const decoded = compactText(node.value);
      if (decoded === text) break;
      text = decoded;
    }
    return text;
  }

  function safeDecodeURIComponent(value) {
    const text = String(value || '').replace(/%(?![0-9A-Fa-f]{2})/g, '%25');
    try {
      return decodeURIComponent(text);
    } catch {
      return text;
    }
  }

  function texFromUrl(raw) {
    if (!raw) return '';
    let value = String(raw);
    for (let i = 0; i < 3; i++) {
      const decoded = safeDecodeURIComponent(value);
      if (decoded === value) break;
      value = decoded;
    }
    const queryStart = value.indexOf('?');
    if (queryStart === -1) return '';
    const query = value.slice(queryStart + 1).split('#')[0];
    const match = query.match(/(?:^|&)(?:tex|latex|formula|text|math)?=(.*?)(?=&(?:[^=&]+)=|$)/i);
    let candidate = match ? match[1] : '';
    if (!candidate) {
      const eq = value.match(/(?:eq|equation)\?(.*)$/i);
      if (eq) candidate = eq[1].split('#')[0];
    }
    if (!candidate) return '';
    candidate = candidate.split(/&(?!#\d+;|#x[0-9a-fA-F]+;|[A-Za-z][A-Za-z0-9]*;)/)[0];
    return compactText(decodeEntities(safeDecodeURIComponent(candidate)));
  }

  function looksLikeTex(value) {
    const text = compactText(value);
    return /\\[A-Za-z]|[_^]\{|[{}][^}]*\\[A-Za-z]/.test(text);
  }

  function extractLatexNode(node) {
    if (!(node instanceof Element)) return '';
    if (node.matches('img.mathcode')) {
      const alt = node.getAttribute('alt');
      if (alt && alt.trim()) return compactText(alt);
    }
    const alt = node.getAttribute('alt');
    if (alt && looksLikeTex(alt)) return compactText(alt);
    for (const key of ['data-tex', 'data-latex', 'data-formula', 'data-math', 'title']) {
      const value = node.getAttribute(key);
      if (value && looksLikeTex(value)) return compactText(value);
    }
    if (node.matches('.katex')) {
      const ann = node.querySelector('annotation[encoding="application/x-tex"], annotation');
      if (ann && ann.textContent.trim()) return compactText(ann.textContent);
      const mathml = node.querySelector('.katex-mathml');
      if (mathml && mathml.textContent.trim()) {
        const text = compactText(mathml.textContent);
        const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
        if (lines.length > 1 && !/<\/?[a-z]/.test(lines[lines.length - 1])) return lines[lines.length - 1];
        if (looksLikeTex(text) || text.length < 400) return text;
      }
    }
    return texFromUrl(node.getAttribute('src') || node.getAttribute('data-original') || node.getAttribute('data-src') || '');
  }

  function copyText(text) {
    if (!text) return Promise.resolve(false);
    if (typeof GM_setClipboard === 'function') {
      try {
        GM_setClipboard(text, 'text');
        return Promise.resolve(true);
      } catch {
        // Fall through to browser adapters.
      }
    }
    if (navigator.clipboard?.writeText) {
      return navigator.clipboard.writeText(text).then(() => true).catch(() => legacyCopy(text));
    }
    return Promise.resolve(legacyCopy(text));
  }

  function legacyCopy(text) {
    const active = document.activeElement;
    const selection = window.getSelection?.();
    const ranges = selection ? Array.from({ length: selection.rangeCount }, (_, i) => selection.getRangeAt(i)) : [];
    const area = document.createElement('textarea');
    try {
      area.value = text;
      area.readOnly = true;
      area.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
      document.body.appendChild(area);
      area.select();
      return !!document.execCommand('copy');
    } catch {
      return false;
    } finally {
      area.remove();
      if (selection && ranges.length) {
        selection.removeAllRanges();
        for (const range of ranges) selection.addRange(range);
      }
      active?.focus?.();
    }
  }

  function installEarlyStyle() {
    if (!document.documentElement) return;
    document.documentElement.classList.add(`${PREFIX}-html`);
    let style = document.getElementById(`${PREFIX}-preload-style`);
    if (!style) {
      style = document.createElement('style');
      style.id = `${PREFIX}-preload-style`;
      document.documentElement.appendChild(style);
    }
    style.textContent = state.settings.enabled ? buildEarlyCss() : '';
  }

  function installHintStyle() {
    if (!document.documentElement) return;
    document.documentElement.classList.add(`${PREFIX}-html`);
    let style = document.getElementById(`${PREFIX}-preload-style`);
    if (!style) {
      style = document.createElement('style');
      style.id = `${PREFIX}-preload-style`;
      document.documentElement.appendChild(style);
    }
    document.documentElement.classList.toggle(`${PREFIX}-html`, state.settings.enabled);
    style.textContent = state.settings.enabled
      ? `${state.settings.cleaner ? BLOCK_HINT : ''}\n${buildRouteCss()}`
      : '';
  }

  function setStyle(id, css) {
    let style = document.getElementById(id);
    if (!style) {
      style = document.createElement('style');
      style.id = id;
      (document.head || document.documentElement).appendChild(style);
    }
    style.textContent = css;
    return style;
  }

  function buildRouteCss() {
    const route = app.route || classifyUrl();
    const parts = [];
    if (state.settings.compactToolbar && route === ROUTES.ARTICLE) {
      parts.push(`:where(${TOOLBAR_SELECTOR}) { display: none !important; }`);
    }
    if (route === ROUTES.ARTICLE) {
      if (state.settings.cleaner) {
        parts.push(`html.${PREFIX}-html :where(${[...AD_SELECTORS.articleAds, ...AD_SELECTORS.articleRecommend].join(',')}) { display: none !important; }`);
      }
      if (state.settings.readingLayout) {
        parts.push(`
          html.${PREFIX}-html :is(#mainBox, .container > main, main .blog-content-box) { max-width: 1280px !important; }
          html.${PREFIX}-html :is(#article_content, #content_views) { max-width: 1000px !important; margin-inline: auto !important; }
          html.${PREFIX}-html :is(#article_content, #content_views) :is(img, video, table, pre, .table-box) { max-width: 100% !important; }
        `);
      }
      for (const [key, selectors] of Object.entries(ARTICLE_HIDE)) {
        if (state.settings[key]) parts.push(`html.${PREFIX}-html :where(${selectors.join(',')}) { display: none !important; }`);
      }
      if (state.settings.expandArticle) {
        parts.push(`
          html.${PREFIX}-html :is(#article_content, #content_views, .article_content, .main-content .user-article) { height: auto !important; overflow: visible !important; }
          html.${PREFIX}-html :is(.hide-article-box.hide-article-pos.text-center, .article-show-more) { display: none !important; }
        `);
      }
      if (state.settings.expandCode) {
        parts.push(`
          html.${PREFIX}-html pre.set-code-hide { height: auto !important; max-height: none !important; overflow: visible !important; }
          html.${PREFIX}-html pre.set-code-hide :is(.hide-preCode-box, .hide-preCode-bt) { display: none !important; }
        `);
      }
      if (state.settings.underlineLinks) {
        parts.push(`html.${PREFIX}-html #content_views a[href] { text-decoration: underline !important; text-underline-offset: 2px !important; }`);
      }
    }
    if (route === ROUTES.SEARCH && state.settings.searchMask) {
      parts.push(`html.${PREFIX}-html :where(${AD_SELECTORS.searchMask.join(',')}) { display: none !important; }`);
    }
    if (route === ROUTES.DOWNLOAD && state.settings.cleaner) {
      parts.push(`html.${PREFIX}-html :where(${[...AD_SELECTORS.resource, ...AD_SELECTORS.common].join(',')}) { display: none !important; }`);
    }
    if (route === ROUTES.WENKU) {
      parts.push(`html.${PREFIX}-html .forbid { user-select: text !important; }`);
      if (state.settings.resourceClean) parts.push(`html.${PREFIX}-html :where(${AD_SELECTORS.wenku.join(',')}) { display: none !important; }`);
    }
    return parts.join('\n');
  }

  function buildEarlyCss() {
    if (!state.settings.cleaner) return '';
    return BLOCK_HINT;
  }

  function installNavigateBridge() {
    if (app.navigateStop) app.navigateStop();
    if (app.navigateBound) return;
    app.navigateBound = true;
    const onChange = () => {
      const nextUrl = location.href;
      if (nextUrl === app.routeKey) return;
      app.routeKey = nextUrl;
      syncPage(true);
    };
    window.addEventListener('popstate', onChange);
    window.addEventListener('hashchange', onChange);
    for (const method of ['pushState', 'replaceState']) {
      const original = window.history?.[method];
      if (typeof original !== 'function' || original._cseWrapped) continue;
      const wrapped = function (...args) {
        const result = original.apply(this, args);
        onChange();
        return result;
      };
      wrapped._cseWrapped = true;
      window.history[method] = wrapped;
    }
    for (const event of ['turbo:load', 'pjax:end', 'soft-nav:end']) document.addEventListener(event, onChange);
    const onVisibility = () => {
      if (!document.hidden) scheduleScan();
    };
    document.addEventListener('visibilitychange', onVisibility);
    const onNavigate = (event) => onNavigationNavigate(event);
    if (window.navigation?.addEventListener) window.navigation.addEventListener('navigate', onNavigate);
    app.navigateStop = () => {
      window.removeEventListener('popstate', onChange);
      window.removeEventListener('hashchange', onChange);
      for (const event of ['turbo:load', 'pjax:end', 'soft-nav:end']) document.removeEventListener(event, onChange);
      document.removeEventListener('visibilitychange', onVisibility);
      window.navigation?.removeEventListener?.('navigate', onNavigate);
      app.navigateStop = null;
    };
  }

  function syncPage(force = false) {
    const route = classifyUrl();
    if (!force && route === app.route && app.runtimeStarted) return;
    disposeCapabilities();
    clearEnhancementMarks();
    app.route = route;
    state.runtime.route = route;
    installHintStyle();
    if (!state.settings.enabled) {
      state.runtime.status = 'disabled';
      refreshPanel();
      return;
    }
    if (route === ROUTES.LINK) {
      startRedirect();
      state.runtime.status = 'ready';
      app.runtimeStarted = true;
      return;
    }
    if (route === ROUTES.PASSPORT) {
      startPassportGuard();
      state.runtime.status = 'ready';
      app.runtimeStarted = true;
      return;
    }
    if (route === ROUTES.ARTICLE) {
      if (state.settings.loginGuard) registerCapability(bindLoginIntent);
      registerCapability(bindClipboard);
      registerCapability(bindArticleRead);
      registerCapability(bindExport);
    } else if (route === ROUTES.SEARCH) {
      if (state.settings.loginGuard) registerCapability(bindLoginIntent);
      registerCapability(bindSearch);
    } else if (route === ROUTES.DOWNLOAD || route === ROUTES.WENKU) {
      if (state.settings.loginGuard) registerCapability(bindLoginIntent);
      registerCapability(bindResource);
    } else if (isCsdnHost()) {
      if (state.settings.loginGuard) registerCapability(bindLoginIntent);
    }
    state.runtime.status = 'ready';
    app.runtimeStarted = true;
    startObserver();
    refreshPanel();
    scheduleScan(0);
  }

  function registerCapability(startCapability) {
    const stop = startCapability();
    if (typeof stop === 'function') activeStops.add(stop);
  }

  function disposeCapabilities() {
    for (const stop of Array.from(activeStops).reverse()) {
      try { stop(); } catch { /* capability may already be gone */ }
    }
    activeStops.clear();
    app.observer?.disconnect();
    app.observer = null;
    clearTimeout(app.scanTimer);
    app.scanTimer = 0;
    app.scanFirstAt = 0;
    app.scanning = false;
    app.invocation++;
    app.pendingComments = [];
    app.pendingCommentsRoots = [];
    app.pendingCode = [];
    app.pendingCopy = [];
    app.pendingImages = [];
    app.pendingLatex = [];
    app.pendingRaw = [];
    app.pendingResources = [];
    app.pendingSearch = [];
    app.pendingExport = false;
    app.loginStop?.();
    app.loginStop = null;
    app.loginHooks = [];
    app.loginTip?.remove();
    app.loginTip = null;
    clearTimeout(app.loginTipTimer);
    app.runtimeStarted = false;
    installHintStyle();
  }

  function clearEnhancementMarks({ keepStyle = false } = {}) {
    restoreResources();
    for (const node of document.querySelectorAll('[data-cse-restore-recorded]')) {
      const origin = node.dataset.cseRestoreOrigin;
      if (origin) {
        node.style.cssText = origin;
      }
      delete node.dataset.cseRestoreRecorded;
      delete node.dataset.cseRestoreOrigin;
      node.removeAttribute('data-cse-resource-hidden');
    }
    document.querySelectorAll(`.${PREFIX}-comment-copy, .${PREFIX}-latex-raw, .${PREFIX}-original, #${PREFIX}-export-button`).forEach((node) => {
      if (node.matches(`.${PREFIX}-comment-copy, .${PREFIX}-original`)) node.remove();
      if (node.matches(`.${PREFIX}-latex-raw`)) {
        const formula = node.previousElementSibling;
        if (formula) {
          formula.hidden = false;
          delete formula.dataset.cseLatexRaw;
        }
        node.remove();
      }
      if (node.matches(`#${PREFIX}-export-button`)) node.remove();
    });
    document.querySelectorAll('[data-cse-hidden], [data-cse-resource-hidden]').forEach((node) => {
      if (node.style.display === 'none') node.style.display = '';
      node.removeAttribute('data-cse-hidden');
      node.removeAttribute('data-cse-resource-hidden');
      delete node.dataset.cseHidden;
      delete node.dataset.cseRestoreRecorded;
    });
    document.querySelectorAll('[data-cse-resource-height]').forEach((node) => {
      node.style.removeProperty('height');
      node.style.removeProperty('max-height');
      node.style.removeProperty('overflow');
      delete node.dataset.cseResourceHeight;
    });
    document.querySelectorAll('[data-cse-latex-ready]').forEach((node) => {
      node.removeAttribute('data-cse-latex-ready');
      node.style.removeProperty('cursor');
    });
    document.querySelectorAll('[data-cse-managed-copy]').forEach((button) => {
      delete button.dataset.cseManagedCopy;
      if (button.dataset.title === '复制代码') delete button.dataset.title;
    });
    document.querySelectorAll('[data-cse-expanded-once]').forEach((pre) => delete pre.dataset.cseExpandedOnce);
    document.querySelectorAll('[data-cse-comment-height]').forEach((node) => {
      node.style.removeProperty('max-height');
      delete node.dataset.cseCommentHeight;
    });
    app.handledComments = new WeakSet();
    app.handledCode = new WeakSet();
    app.handledRaw = new WeakSet();
    app.managedNodes = new WeakSet();
    state.runtime.expanded = 0;
    state.runtime.cleaned = 0;
    if (!keepStyle) installHintStyle();
  }

  function bindLoginIntent() {
    const onIntent = (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (!target.closest('a[href*="passport.csdn.net"]')) return;
      try { GM_setValue(KEYS.manualLoginAt, Date.now()); } catch { /* storage is optional */ }
    };
    document.addEventListener('click', onIntent, true);
    return () => document.removeEventListener('click', onIntent, true);
  }

  function bindClipboard() {
    if (!state.settings.copyTools) return () => {};
    const onCopy = (event) => {
      const selection = window.getSelection?.();
      if (!selection || selection.isCollapsed) return;
      const text = selection.toString();
      if (!text) return;
      event.preventDefault();
      event.stopPropagation();
      copyText(text);
    };
    document.addEventListener('copy', onCopy, true);
    const onClick = (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const button = target.closest('.hljs-button');
      if (!button) return;
      const content = document.querySelector('#content_views') || document.querySelector('#article_content');
      if (!content || !content.contains(button)) return;
      event.preventDefault();
      event.stopPropagation();
      const pre = button.closest('pre') || button.closest('.hljs') || button.parentElement;
      const code = pre?.querySelector('code') || button.parentElement?.querySelector('code');
      copyText(code?.textContent || '').then((ok) => {
        button.dataset.title = ok ? '复制成功' : '复制失败';
        setTimeout(() => { if (button.isConnected) button.dataset.title = '复制代码'; }, 1800);
      });
    };
    document.addEventListener('click', onClick, true);
    enqueueButtons('copy');
    neutralizeCopyrightHooks();
    return () => {
      document.removeEventListener('copy', onCopy, true);
      document.removeEventListener('click', onClick, true);
    };
  }

  function neutralizeCopyrightHooks() {
    const page = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
    try {
      if (page.articleType !== 0) {
        Object.defineProperty(page, 'articleType', { value: 0, writable: false, configurable: true });
      }
    } catch { /* host may redefine this property */ }
    try {
      page.csdn?.copyright?.init?.('', '', '');
    } catch { /* copyright hooks may be absent */ }
  }

  function bindArticleRead() {
    const stops = [];
    const stopTap = bindTapTools();
    stops.push(stopTap);
    enqueueArticleChunks();
    if (state.settings.expandCode || state.settings.clickCodeExpand) stops.push(bindCodeObserver());
    if (state.settings.expandComments || state.settings.commentCopy) stops.push(bindCommentObserver());
    if (state.settings.originalImage) stops.push(bindImageViewer());
    return () => stops.reverse().forEach((stop) => stop());
  }

  function bindCodeObserver() {
    const root = document.querySelector('#content_views') || document.querySelector('#article_content');
    if (!root) return () => {};
    enqueueCode(root);
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === 'attributes') {
          if (record.target.matches?.('pre.set-code-hide')) enqueueCode(record.target);
          continue;
        }
        for (const node of record.addedNodes) {
          if (node.nodeType === 1) enqueueCode(node);
        }
      }
    });
    observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    const onClick = (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const pre = target.closest('pre.set-code-hide');
      if (!pre || !state.settings.clickCodeExpand) return;
      expandCode(pre);
    };
    root.addEventListener('click', onClick, true);
    return () => { observer.disconnect(); root.removeEventListener('click', onClick, true); };
  }

  function bindCommentObserver() {
    const root = document.querySelector('#pcCommentBox, #commentPage, .comment-list-box');
    if (!root) return () => {};
    enqueueComments(root);
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node.nodeType === 1) enqueueComments(node);
        }
      }
    });
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }

  function bindTapTools() {
    const onClick = (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (state.settings.latexTools) {
        const root = document.querySelector('#article_content, #content_views');
        const node = target.closest('.katex, img.mathcode, img[src*="latex"], img[data-original*="latex"]');
        if (node && root?.contains(node)) {
          const latex = extractLatexNode(node);
          if (latex) {
            event.preventDefault();
            event.stopPropagation();
            copyText(latex).then((ok) => toast(ok ? '已复制 LaTeX 源码' : 'LaTeX 复制失败', ok ? 'ok' : 'err'));
            return;
          }
        }
      }
      if (state.settings.commentCopy) {
        const copyButton = target.closest(`.${PREFIX}-comment-copy`);
        const box = copyButton?.closest('.comment-box');
        if (copyButton && box) {
          event.preventDefault();
          event.stopPropagation();
          const source = box.querySelector('.new-comment, .comment-content, .comment');
          copyText(source?.textContent || '').then((ok) => {
            copyButton.textContent = ok ? '已复制' : '复制失败';
            setTimeout(() => { if (copyButton.isConnected) copyButton.textContent = '复制评论'; }, 1600);
          });
        }
      }
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }

  function bindImageViewer() {
    const root = document.body;
    if (!root) return () => {};
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === 'attributes') {
          if (record.target instanceof Element && record.target.closest('.imgViewDom')) {
            enqueueImageViewer(record.target.closest('.imgViewDom'));
          }
          continue;
        }
        for (const node of record.addedNodes) {
          if (node.nodeType !== 1) continue;
          const viewer = node.matches?.('.imgViewDom') ? node : node.querySelector?.('.imgViewDom');
          if (viewer) {
            enqueueImageViewer(viewer);
            break;
          }
        }
      }
    });
    observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'src', 'data-original', 'data-src']
    });
    return () => observer.disconnect();
  }

  function bestImageUrl(img) {
    const preferred = [
      img.getAttribute('data-original'), img.getAttribute('data-original-src'),
      img.getAttribute('data-src'), img.getAttribute('src')
    ].map((value) => normalizeHttpUrl(value)).find(Boolean) || '';
    let best = preferred;
    let bestSize = -1;
    try {
      bestSize = Number(new URL(best).searchParams.get('w') || 0);
    } catch { bestSize = 0; }
    const srcset = img.getAttribute('srcset');
    if (srcset) {
      for (const part of srcset.split(',')) {
        const match = part.trim().match(/(.+)\s+(\d+)w/);
        if (!match) continue;
        const size = Number(match[2]);
        const candidate = normalizeHttpUrl(match[1]);
        if (candidate && size >= bestSize) { best = candidate; bestSize = size; }
      }
    }
    return best;
  }

  function normalizeHttpUrl(value) {
    try {
      const url = new URL(String(value), location.href);
      return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '';
    } catch {
      return '';
    }
  }

  function bindSearch() {
    const root = document.body;
    if (!root) return () => {};
    enqueueSearch(root);
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node.nodeType === 1) enqueueSearch(node);
        }
      }
    });
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }

  function bindResource() {
    const root = document.body;
    if (!root) return () => {};
    enqueueResources(root);
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node.nodeType === 1) enqueueResources(node);
        }
      }
    });
    observer.observe(root, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
    };
  }

  function bindExport() {
    if (!state.settings.exportMarkdown) return () => {};
    let button = document.getElementById(`${PREFIX}-export-button`);
    if (!button) button = mountExportButton();
    return () => {
      button?.remove();
      state.runtime.exportReady = false;
    };
  }

  function mountExportButton() {
    const host = findTitleHost();
    if (!host) return null;
    if (document.getElementById(`${PREFIX}-export-button`)) return document.getElementById(`${PREFIX}-export-button`);
    const button = document.createElement('button');
    button.id = `${PREFIX}-export-button`;
    button.className = `${PREFIX}-export`;
    button.type = 'button';
    button.textContent = '导出 MD';
    button.title = '把当前文章导出为 Markdown';
    button.addEventListener('click', () => exportArticle(button));
    host.insertAdjacentElement('afterend', button);
    state.runtime.exportReady = true;
    applyExportStyle(button);
    return button;
  }

  function findTitleHost() {
    const title = document.querySelector('#articleContentId, h1.title-article, .article-title-box h1');
    return title ? title.parentElement || title : null;
  }

  function getTitle() {
    const title = document.querySelector('#articleContentId, h1.title-article, .article-title-box h1');
    return compactText(title?.textContent || document.title.replace(/\s*-\s*CSDN.*$/i, '')) || 'CSDN article';
  }

  function applyExportStyle(button) {
    if (!button) return;
    button.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;margin-left:8px;padding:4px 10px;border:1px solid #5bd68f;border-radius:6px;background:transparent;color:#2f9e62;font:500 12px/1.4 -apple-system,BlinkMacSystemFont,"Microsoft YaHei UI",sans-serif;cursor:pointer;vertical-align:middle;';
  }

  function exportArticle(button) {
    const label = button.textContent;
    const source = document.querySelector('#article_content') || document.querySelector('#content_views');
    if (!source) {
      toast('未找到文章正文', 'err');
      return;
    }
    if (source.textContent.length > LIMITS.exportChars) {
      toast('文章过大，无法安全导出', 'err');
      return;
    }
    button.disabled = true;
    button.textContent = '转换中…';
    try {
      const markdown = `# ${escapeMarkdown(getTitle())}\n\n> 原文：${location.href}\n\n${htmlToMarkdown(source)}\n`;
      downloadText(`${sanitizeFilename(getTitle())}.md`, markdown);
      toast('Markdown 已导出', 'ok');
    } catch (error) {
      state.runtime.lastError = error.message || '导出失败';
      toast(`导出失败：${state.runtime.lastError}`, 'err');
    } finally {
      button.disabled = false;
      button.textContent = label;
    }
  }

  function sanitizeFilename(value) {
    const name = String(value || 'CSDN article')
      .replace(/[\\/:*?"<>|\r\n]+/g, '_')
      .replace(/[\s.]+$/g, '')
      .slice(0, 120) || 'CSDN article';
    return /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i.test(name) ? `_${name}` : name;
  }

  function downloadText(filename, text) {
    const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function htmlToMarkdown(root) {
    const clone = root.cloneNode(true);
    clone.querySelectorAll('style,script,iframe,noscript,button,input,select,textarea,.hljs-button,.hide-preCode-box,.toc,#main-toc,#hr-toc,[id*="-toc"],.first-recommend-box,.second-recommend-box').forEach((node) => node.remove());
    clone.querySelectorAll('img').forEach((img) => {
      const src = normalizeHttpUrl(img.getAttribute('src') || img.getAttribute('data-original') || img.getAttribute('data-src') || '');
      if (src) img.setAttribute('src', src);
      img.removeAttribute('srcset');
    });
    clone.querySelectorAll('a[href]').forEach((link) => {
      const href = normalizeHttpUrl(link.getAttribute('href') || '');
      if (href) link.setAttribute('href', href);
    });
    const inline = (node) => {
      if (node.nodeType === 3) return node.textContent.replace(/\s+/g, ' ');
      if (node.nodeType !== 1) return '';
      const tag = node.tagName.toLowerCase();
      if (tag === 'br') return '\n';
      if (tag === 'img') {
        if (node.matches('.mathcode, .katex, img[src*="latex"], img[data-original*="latex"]')) {
          const latex = extractLatexNode(node);
          if (latex) return `$${latex.replace(/\$/g, '\\$')}$`;
        }
        const src = node.getAttribute('src') || '';
        return src ? `![${(node.getAttribute('alt') || '').replace(/\[\]/g, '')}](${src})` : '';
      }
      if (tag === 'a') {
        const label = inlineChildren(node).trim();
        const href = node.getAttribute('href') || '';
        return href && label ? `[${label}](${href})` : label;
      }
      if (tag === 'code') {
        const text = node.textContent;
        const ticks = text.includes('`') ? '``' : '`';
        return `${ticks}${text.replace(/`/g, '\\`')}${ticks}`;
      }
      const content = inlineChildren(node);
      if (tag === 'strong' || tag === 'b') return content.trim() ? `**${content.trim()}**` : content;
      if (tag === 'em' || tag === 'i') return content.trim() ? `*${content.trim()}*` : content;
      return content;
    };
    const inlineChildren = (node) => Array.from(node.childNodes).map((child) => inline(child)).join('');
    const block = (node) => {
      if (node.nodeType === 3) return node.textContent.replace(/\s+/g, ' ');
      if (node.nodeType !== 1) return '';
      const tag = node.tagName.toLowerCase();
      if (/^h[1-6]$/.test(tag)) {
        const text = inlineChildren(node).trim();
        return text ? `${'\n'}${'#'.repeat(Number(tag[1]))} ${text}\n` : '';
      }
      if (tag === 'pre') {
        const code = node.textContent.replace(/\n+$/g, '');
        const lang = node.querySelector('code')?.className.match(/language-([^\s]+)/)?.[1] || node.getAttribute('data-language') || '';
        const fence = code.includes('```') ? '````' : '```';
        return `\n${fence}${lang}\n${code}\n${fence}\n`;
      }
      if (tag === 'table') {
        const rows = Array.from(node.querySelectorAll('tr'));
        if (!rows.length) return '';
        const format = (row) => Array.from(row.children).map((cell) => inlineChildren(cell).trim().replace(/\|/g, '\\|')).join(' | ');
        return `\n| ${format(rows[0])} |\n| ${Array.from(rows[0].children).map(() => '---').join(' | ')} |\n${rows.slice(1).map((row) => `| ${format(row)} |`).join('\n')}\n`;
      }
      if (tag === 'ul' || tag === 'ol') {
        return '\n' + Array.from(node.children).filter((item) => item.tagName.toLowerCase() === 'li').map((item, index) => {
          const text = blockChildren(item).trim().replace(/\n{2,}/g, '\n').replace(/\n/g, '\n  ');
          return `${tag === 'ol' ? `${index + 1}.` : '-'} ${text}`;
        }).join('\n') + '\n';
      }
      if (tag === 'blockquote') {
        const text = blockChildren(node).trim();
        return text ? '\n' + text.split('\n').map((line) => `> ${line}`).join('\n') + '\n' : '';
      }
      if (tag === 'hr') return '\n---\n';
      if (tag === 'img' || tag === 'a' || tag === 'code' || tag === 'br' || tag === 'strong' || tag === 'b' || tag === 'em' || tag === 'i') return inline(node);
      if (/^(p|div|section|article|li)$/.test(tag)) {
        const text = blockChildren(node).trim();
        return text ? `\n${text}\n` : '';
      }
      return blockChildren(node);
    };
    const blockChildren = (node) => Array.from(node.childNodes).map((child) => block(child)).join('');
    return blockChildren(clone).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  function escapeMarkdown(value) {
    return String(value || '').replace(/([\\`*_{}[\]()#+.!<>|-])/g, '\\$1');
  }

  function startRedirect() {
    if (!state.settings.redirectLinks) return;
    const go = () => {
      const target = normalizeRedirectTarget(new URLSearchParams(location.search).get('target'));
      if (target) location.replace(target);
    };
    const linked = document.querySelector('a[href^="http"]');
    if (linked?.href) {
      const target = normalizeHttpUrl(linked.href);
      if (target && !isCsdnHost(new URL(target).hostname)) {
        location.replace(target);
        return;
      }
    }
    if (document.body) go();
    else document.addEventListener('DOMContentLoaded', go, { once: true });
  }

  function normalizeRedirectTarget(raw) {
    let value = String(raw || '').trim();
    for (let i = 0; i < 3; i++) {
      const next = safeDecodeURIComponent(value);
      if (next === value) break;
      value = next;
    }
    return normalizeHttpUrl(value);
  }

  function startPassportGuard() {
    if (!state.settings.loginGuard) return;
    if (Date.now() - safeManualLoginAt() < LIMITS.loginIntentWindow) return;
    document.addEventListener('click', preventPassiveLogin, true);
    const stopHooks = installLoginHooks();
    const activateTip = () => {
      if (!app.loginTip?.isConnected) showLoginGuardTip();
    };
    if (document.body) activateTip();
    else document.addEventListener('DOMContentLoaded', activateTip, { once: true });
    app.loginStop = () => {
      stopHooks();
      document.removeEventListener('click', preventPassiveLogin, true);
      document.removeEventListener('DOMContentLoaded', activateTip);
    };
  }

  function onNavigationNavigate(event) {
    if (!state.settings.loginGuard || event.userInitiated) return;
    const destination = event.destination?.url || '';
    if (!/^https?:\/\/passport\.csdn\.net\//.test(destination)) return;
    if (Date.now() - safeManualLoginAt() < LIMITS.loginIntentWindow) return;
    event.preventDefault();
    showLoginGuardTip();
  }

  function preventPassiveLogin(event) {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const link = target.closest('a[href*="passport.csdn.net"]');
    if (!link || Date.now() - safeManualLoginAt() < LIMITS.loginIntentWindow) return;
    event.preventDefault();
    event.stopPropagation();
    showLoginGuardTip();
  }

  function installLoginHooks() {
    if (app.loginHooks.length) return () => {};
    const page = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
    const patch = (parent, name) => {
      let original;
      try { original = parent?.[name]; } catch { return; }
      if (typeof original !== 'function') return;
      const replacement = function (...args) {
        if (Date.now() - safeManualLoginAt() < LIMITS.loginIntentWindow) return original.apply(this, args);
        showLoginGuardTip();
        return undefined;
      };
      try {
        parent[name] = replacement;
        app.loginHooks.push(() => {
          if (parent[name] === replacement) parent[name] = original;
        });
      } catch { /* host object can be read-only */ }
    };
    patch(page.csdn?.loginBox, 'show');
    patch(page.csdn?.loginBox, 'showTip');
    patch(page.csdn?.loginBox, 'showAutoTip');
    const retry = setTimeout(installLoginHooks, 1000);
    app.loginHooks.push(() => clearTimeout(retry));
    return () => {
      for (const restore of app.loginHooks.reverse()) {
        try { restore(); } catch { /* host object may reject restore */ }
      }
      app.loginHooks = [];
    };
  }

  function safeManualLoginAt() {
    try { return Number(GM_getValue(KEYS.manualLoginAt, 0)) || 0; } catch { return 0; }
  }

  function showLoginGuardTip() {
    if (app.loginTip?.isConnected) return;
    app.loginTip = document.createElement('button');
    app.loginTip.type = 'button';
    app.loginTip.className = `${PREFIX}-login-tip`;
    app.loginTip.textContent = '已拦截自动登录，点此手动登录';
    app.loginTip.addEventListener('click', () => {
      try { GM_setValue(KEYS.manualLoginAt, Date.now()); } catch { /* storage is optional */ }
      location.href = 'https://passport.csdn.net/account/login';
    });
    document.body?.appendChild(app.loginTip);
    app.loginTipTimer = setTimeout(() => app.loginTip?.remove(), 8000);
  }

  function startObserver() {
    app.observer?.disconnect();
    if (!document.body) return;
    app.observer = new MutationObserver((records) => {
      if (document.hidden) return;
      for (const record of records) {
        if (record.target instanceof Element &&
            record.target.closest(`#${PREFIX}-panel, #${PREFIX}-toasts, .${PREFIX}-login-tip, .${PREFIX}-comment-copy, .${PREFIX}-latex-raw, .${PREFIX}-original`)) continue;
        for (const node of record.addedNodes) {
          if (node.nodeType !== 1) continue;
          if (node.matches?.(SCAN_TRIGGER)) stageNode(node);
          const matches = node.querySelectorAll?.(SCAN_TRIGGER);
          if (matches?.length) matches.forEach(stageNode);
        }
      }
      if (hasPendingWork()) scheduleScan();
    });
    app.observer.observe(document.body, { childList: true, subtree: true });
  }

  function hasPendingWork() {
    return !!(app.pendingComments.length || app.pendingCode.length ||
      app.pendingCopy.length || app.pendingImages.length || app.pendingLatex.length ||
      app.pendingRaw.length || app.pendingResources.length || app.pendingSearch.length ||
      app.pendingExport);
  }

  function enqueueCode(root) {
    if (!root || !(root instanceof Element)) return;
    for (const pre of collectNodes(root, CODE_SELECTOR)) {
      if (app.handledCode.has(pre) || pre.dataset.userCollapsed === '1') continue;
      app.pendingCode.push(pre);
    }
    if (!app.pendingCode.length) return;
    scheduleScan();
  }

  function enqueueComments(root) {
    if (!root || !(root instanceof Element)) return;
    const buttons = collectNodes(root, COMMENT_BUTTON_SELECTOR);
    const boxes = collectNodes(root, '.comment-box');
    if (buttons.length) app.pendingComments.push(...buttons);
    if (boxes.length) app.pendingCommentsRoots.push(...boxes);
    if (buttons.length || boxes.length || isCommentNode(root)) scheduleScan();
  }

  function enqueueButtons(kind = 'copy') {
    const content = document.querySelector('#content_views') || document.querySelector('#article_content');
    if (!content) return;
    if (kind === 'copy') {
      for (const button of content.querySelectorAll('.hljs-button')) {
        if (button.dataset.cseManagedCopy === '1') continue;
        app.pendingCopy.push(button);
      }
      if (app.pendingCopy.length) scheduleScan();
    }
  }

  function enqueueViewer() {
    if (!state.settings.originalImage) return;
    for (const viewer of document.querySelectorAll('.imgViewDom')) {
      if (viewer.querySelector('.img-preview-opt-box')) app.pendingImages.push(viewer);
    }
  }

  function enqueueArticleChunks() {
    if (app.route !== ROUTES.ARTICLE) return;
    const content = document.querySelector('#content_views') || document.querySelector('#article_content');
    if (!content) {
      if (state.settings.exportMarkdown) app.pendingExport = true;
      return;
    }
    if (state.settings.expandCode || state.settings.clickCodeExpand) enqueueCode(content);
    if (state.settings.expandComments || state.settings.commentCopy) enqueueComments(content);
    if (state.settings.latexTools) {
      for (const node of content.querySelectorAll(IMAGE_SELECTOR)) app.pendingLatex.push(node);
    }
    if (state.settings.latexRaw) {
      for (const node of content.querySelectorAll(IMAGE_SELECTOR)) app.pendingRaw.push(node);
    }
    enqueueViewer();
    if (state.settings.exportMarkdown) app.pendingExport = true;
    if (app.pendingLatex.length || app.pendingRaw.length || app.pendingImages.length || app.pendingExport) scheduleScan();
  }

  function enqueueImageViewer(node) {
    if (!node) return;
    const viewer = node instanceof Element ? (node.matches('.imgViewDom') ? node : node.closest?.('.imgViewDom') || node.querySelector?.('.imgViewDom')) : null;
    if (!viewer) return;
    app.pendingImages.push(viewer);
    scheduleScan();
  }

  function enqueueResources(root) {
    if (!root || !(root instanceof Element)) return;
    for (const node of collectNodes(root, '.resource-desc, .forbid, label.unfold-font, .cont.first-show.forbid > div.open')) {
      app.pendingResources.push(node);
    }
    for (const node of collectNodes(root, AD_SELECTORS.resource.join(','))) {
      app.pendingResources.push(node);
    }
    if (app.pendingResources.length) scheduleScan();
  }

  function enqueueSearch(root) {
    if (!root || !(root instanceof Element)) return;
    for (const node of collectNodes(root, AD_SELECTORS.searchMask.join(','))) {
      app.pendingSearch.push(node);
    }
    if (app.pendingSearch.length) scheduleScan();
  }

  function collectNodes(root, selector) {
    const out = [];
    if (root.matches?.(selector)) out.push(root);
    root.querySelectorAll?.(selector).forEach((node) => out.push(node));
    return out;
  }

  function isCommentNode(node) {
    return !!node?.closest?.('#pcCommentBox, #commentPage, .comment-list-box, .comment-box');
  }

  function processCode() {
    const nodes = app.pendingCode;
    app.pendingCode = [];
    for (const pre of nodes) {
      if (app.handledCode.has(pre) || pre.dataset.userCollapsed === '1') continue;
      app.handledCode.add(pre);
      expandCode(pre);
    }
  }

  function expandCode(pre) {
    if (!(pre instanceof Element) || pre.dataset.userCollapsed === '1') return;
    const button = pre.querySelector('.hide-preCode-bt, .look-more-preCode, .hide-preCode-box button');
    if (button) {
      try { button.click(); } catch { /* host handler might be absent */ }
    }
    pre.classList.remove('set-code-hide');
    pre.style.setProperty('height', 'auto', 'important');
    pre.style.setProperty('max-height', 'none', 'important');
    pre.style.setProperty('overflow', 'visible', 'important');
    if (!pre.dataset.cseExpandedOnce) {
      pre.dataset.cseExpandedOnce = '1';
      state.runtime.expanded++;
    }
  }

  function processComments() {
    const nodes = app.pendingComments;
    app.pendingComments = [];
    for (const button of nodes) {
      if (!button.isConnected) continue;
      if (app.handledComments.has(button)) continue;
      app.handledComments.add(button);
      button.dataset.csdnEnhanceClicked = '1';
      try { button.click(); } catch { /* host handler might be absent */ }
    }
    if (app.route === ROUTES.ARTICLE && state.settings.expandComments && !state.settings.hideComments) {
      document.querySelectorAll('#comment, #pcCommentBox, .comment-list-box').forEach((node) => {
        if (node.style.maxHeight) return;
        node.dataset.cseCommentHeight = node.style.maxHeight || '';
        node.style.setProperty('max-height', 'none', 'important');
      });
    }
  }

  function processCommentCopy() {
    const boxes = app.pendingCommentsRoots;
    app.pendingCommentsRoots = [];
    if (!state.settings.commentCopy) return;
    for (const box of boxes) {
      if (!box.isConnected || app.managedNodes.has(box)) continue;
      app.managedNodes.add(box);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `${PREFIX}-comment-copy`;
      button.textContent = '复制评论';
      button.title = '复制这条评论';
      box.appendChild(button);
    }
  }

  function processCopy() {
    const nodes = app.pendingCopy;
    app.pendingCopy = [];
    const content = document.querySelector('#content_views') || document.querySelector('#article_content');
    if (!content) return;
    for (const button of nodes) {
      if (!content.contains(button)) continue;
      if (!button.dataset.cseManagedCopy) {
        button.dataset.cseManagedCopy = '1';
        button.removeAttribute('onclick');
        button.setAttribute('data-title', '复制代码');
      }
      if (!button.dataset.title) button.setAttribute('data-title', '复制代码');
    }
  }

  function processLatex() {
    const nodes = app.pendingLatex;
    app.pendingLatex = [];
    if (!state.settings.latexTools) return;
    for (const node of nodes) {
      if (!node.isConnected || !extractLatexNode(node)) continue;
      if (!node.hasAttribute('data-cse-latex-ready')) {
        node.setAttribute('data-cse-latex-ready', '1');
        node.style.cursor = 'copy';
      }
    }
  }

  function processRawLatex() {
    const nodes = app.pendingRaw;
    app.pendingRaw = [];
    if (!state.settings.latexRaw) return;
    for (const node of nodes) {
      if (app.handledRaw.has(node) || !node.isConnected) continue;
      const latex = extractLatexNode(node);
      if (!latex) continue;
      app.handledRaw.add(node);
      node.dataset.cseLatexRaw = '1';
      const raw = document.createElement('span');
      raw.className = `${PREFIX}-latex-raw`;
      raw.textContent = latex;
      raw.title = '点击复制 LaTeX 源码';
      raw.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        copyText(latex).then((ok) => toast(ok ? '已复制 LaTeX 源码' : 'LaTeX 复制失败', ok ? 'ok' : 'err'));
      });
      node.hidden = true;
      node.insertAdjacentElement('afterend', raw);
    }
  }

  function processImageViewer() {
    const viewers = new Set(app.pendingImages);
    app.pendingImages = [];
    if (!state.settings.originalImage) return;
    for (const viewer of viewers) {
      if (!viewer.isConnected) continue;
      const active = viewer.querySelector('.swiper-slide-active img') || viewer.querySelector('img');
      const toolbar = viewer.querySelector('.img-preview-opt-box');
      if (!active || !toolbar) continue;
      const source = bestImageUrl(active);
      if (!source) continue;
      let button = toolbar.querySelector(`.${PREFIX}-original`);
      if (!button || !app.managedNodes.has(button)) {
        button?.remove();
        button = document.createElement('button');
        button.type = 'button';
        button.className = `${PREFIX}-original btn-img-preview fz-14 mx-8`;
        button.textContent = '原图';
        button.title = '在浏览器中打开原图';
        button.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
          if (button.dataset.source) window.open(button.dataset.source, '_blank', 'noopener,noreferrer');
        });
        toolbar.appendChild(button);
        app.managedNodes.add(button);
      }
      if (button.dataset.source !== source) {
        button.dataset.source = source;
        button.title = source;
      }
    }
  }

  function processResources() {
    const nodes = new Set(app.pendingResources);
    app.pendingResources = [];
    for (const node of nodes) {
      if (!node.isConnected) continue;
      if (state.settings.resourceClean && AD_SELECTORS.resource.some((selector) => node.matches?.(selector))) {
        recordResourceRestore(node, 'hidden');
        node.setAttribute('data-cse-resource-hidden', '1');
        node.style.display = 'none';
        continue;
      }
      if (state.settings.resourceExpand && node.matches?.('label.unfold-font, .cont.first-show.forbid > div.open')) {
        recordResourceRestore(node, 'hidden');
        node.setAttribute('data-cse-resource-hidden', '1');
        node.style.display = 'none';
        continue;
      }
      if (state.settings.resourceExpand && (node.matches?.('.resource-desc') || node.matches?.('.forbid'))) {
        recordResourceRestore(node, 'styles');
        node.style.setProperty('height', 'auto', 'important');
        node.style.setProperty('max-height', 'none', 'important');
        node.style.setProperty('overflow', 'auto', 'important');
      }
    }
  }

  function processSearch() {
    const nodes = new Set(app.pendingSearch);
    app.pendingSearch = [];
    for (const node of nodes) {
      if (!node.isConnected || node.dataset.cseHidden) continue;
      node.dataset.cseHidden = '1';
      node.setAttribute('data-cse-hidden', '1');
      node.style.display = 'none';
    }
  }

  function recordResourceRestore(node, kind) {
    if (node.dataset.cseRestoreRecorded) return;
    node.dataset.cseRestoreRecorded = '1';
    node.dataset.cseRestoreOrigin = node.style.cssText;
    app.resourceRestores.push({ node, origin: node.dataset.cseRestoreOrigin, kind });
  }

  function restoreResources() {
    for (const record of app.resourceRestores.reverse()) {
      const node = record.node;
      if (!node?.isConnected) continue;
      node.style.cssText = record.origin || '';
      node.removeAttribute('data-cse-resource-hidden');
      delete node.dataset.cseRestoreRecorded;
      delete node.dataset.cseRestoreOrigin;
    }
    app.resourceRestores = [];
  }

  function stageNode(node) {
    if (!isRelevantNode(node)) return;
    const content = document.querySelector('#content_views') || document.querySelector('#article_content');
    if (content && (content.contains(node) || node.contains(content))) {
      enqueueCode(node);
      enqueueButtons('copy');
      enqueueArticleChunks();
    }
    if (state.settings.cleaner) {
    for (const marker of collectNodes(node, AD_SELECTORS.common.join(','))) markDelayedOverlay(marker);
    }
    if (node.matches?.('.comment-box, .comment-list-box, #pcCommentBox, #commentPage, #btnMoreComment, .btn-readmore, .btn-read-reply, .comment_read_more_box button')) {
      enqueueComments(node);
    }
    if (node.closest?.('#pcCommentBox, #commentPage, .comment-list-box')) enqueueComments(node);
    if (node.matches?.('.resource-desc, .forbid, label.unfold-font, .cont.first-show.forbid > div.open') ||
        node.querySelector?.('.resource-desc, .forbid, label.unfold-font, .cont.first-show.forbid > div.open')) {
      enqueueResources(node);
    }
    if (node.matches?.(AD_SELECTORS.searchMask.join(',')) || node.querySelector?.(AD_SELECTORS.searchMask.join(','))) {
      enqueueSearch(node);
    }
    if (node.matches?.('#articleContentId, h1.title-article, .article-title-box h1') && state.settings.exportMarkdown) {
      app.pendingExport = true;
      scheduleScan();
    }
  }

  function isRelevantNode(node) {
    if (!(node instanceof Element)) return false;
    if (node.closest(`#${PREFIX}-panel, #${PREFIX}-toasts, .${PREFIX}-login-tip`)) return false;
    const tag = node.tagName;
    if (tag === 'STYLE' || tag === 'SCRIPT' || tag === 'LINK' || tag === 'META') return false;
    return true;
  }

  function markDelayedOverlay(node) {
    if (!node.isConnected || node.dataset.cseHidden) return;
    node.dataset.cseHidden = '1';
    node.setAttribute('data-cse-hidden', '1');
    node.style.display = 'none';
  }

  function scheduleScan(delay = LIMITS.scanDelay) {
    if (document.hidden || !state.settings.enabled) return;
    const now = Date.now();
    if (!app.scanFirstAt) app.scanFirstAt = now;
    clearTimeout(app.scanTimer);
    const invocation = ++app.invocation;
    const wait = Math.max(0, Math.min(delay, LIMITS.scanMaxWait - (now - app.scanFirstAt)));
    app.scanTimer = setTimeout(() => {
      app.scanTimer = 0;
      if (app.scanning || invocation !== app.invocation) return;
      app.scanning = true;
      app.scanFirstAt = 0;
      try {
        scanPending(invocation);
      } finally {
        setTimeout(() => {
          app.scanning = false;
          if (document.hidden) return;
          if (invocation === app.invocation && hasPendingWork()) scheduleScan();
        }, 0);
      }
    }, wait);
  }

  function scanPending() {
    if (app.route === ROUTES.ARTICLE) {
      enqueueArticleChunks();
      enqueueButtons('copy');
      if (state.settings.exportMarkdown && !document.getElementById(`${PREFIX}-export-button`)) mountExportButton();
      processComments();
      processCode();
      processCopy();
      processLatex();
      processRawLatex();
      processCommentCopy();
      processImageViewer();
    }
    if (app.route === ROUTES.SEARCH) processSearch();
    if (app.route === ROUTES.DOWNLOAD || app.route === ROUTES.WENKU) processResources();
    if (app.pendingExport && state.settings.exportMarkdown && !document.getElementById(`${PREFIX}-export-button`)) {
      mountExportButton();
    }
    app.pendingExport = false;
    state.runtime.cleaned = countVisibleHostBlocks();
    refreshPanel();
  }

  function countVisibleHostBlocks() {
    let count = 0;
    const selectors = [...AD_SELECTORS.common, ...AD_SELECTORS.articleAds, ...AD_SELECTORS.articleRecommend];
    for (const selector of selectors) {
      try { count += document.querySelectorAll(selector).length; } catch { /* host selector changed */ }
    }
    return count;
  }

  function refreshPanel() {
    if (!app.panel) return;
    app.panel.querySelector('[data-kpi="route"]').textContent = routeLabel(app.route);
    app.panel.querySelector('[data-kpi="clean"]').textContent = String(state.runtime.cleaned);
    app.panel.querySelector('[data-kpi="expand"]').textContent = String(state.runtime.expanded);
    app.panel.querySelector('[data-kpi="export"]').textContent = state.runtime.exportReady ? '就绪' : '未就绪';
    app.panel.querySelector('[data-status]').textContent = state.runtime.lastError || (state.settings.enabled ? '运行中' : '已关闭');
  }

  function routeLabel(route) {
    return {
      [ROUTES.ARTICLE]: '文章页',
      [ROUTES.BLOG]: '博客页',
      [ROUTES.SEARCH]: '搜索页',
      [ROUTES.DOWNLOAD]: '下载页',
      [ROUTES.WENKU]: '文库页',
      [ROUTES.DEVPESS]: '社区页',
      [ROUTES.LINK]: '中转页',
      [ROUTES.PASSPORT]: '登录页',
      [ROUTES.OTHER]: '其他页'
    }[route] || '其他页';
  }

  function toast(message, tone = 'info') {
    if (!document.body) return;
    let holder = document.getElementById(`${PREFIX}-toasts`);
    if (!holder) {
      holder = document.createElement('div');
      holder.id = `${PREFIX}-toasts`;
    holder.className = `${PREFIX}-scope`;
    holder.setAttribute('aria-live', 'polite');
    holder.setAttribute('aria-atomic', 'true');
      document.body.appendChild(holder);
    }
    let node = holder.querySelector(`.${PREFIX}-toast`);
    if (!node) {
      node = document.createElement('div');
      node.className = `${PREFIX}-toast`;
      node.setAttribute('role', 'status');
      holder.appendChild(node);
    }
    node.className = `${PREFIX}-toast ${PREFIX}-${tone}`;
    node.textContent = message;
    requestAnimationFrame(() => node.classList.add(`${PREFIX}-show`));
    clearTimeout(app.toastTimer);
    app.toastTimer = setTimeout(() => node.classList.remove(`${PREFIX}-show`), LIMITS.toast);
  }

  function openPanel() {
    if (app.panel) {
      app.panel.classList.add(`${PREFIX}-open`);
      refreshPanel();
      return;
    }
    installPanelCss();
    app.panel = document.createElement('section');
    app.panel.id = `${PREFIX}-panel`;
    app.panel.className = `${PREFIX}-scope ${PREFIX}-open`;
    app.panel.toggleAttribute('inert', false);
    app.panel.setAttribute('role', 'dialog');
    app.panel.setAttribute('aria-modal', 'true');
    app.panel.setAttribute('aria-labelledby', `${PREFIX}-title`);
    app.panel.innerHTML = `
      <header class="${PREFIX}-head">
        <span class="${PREFIX}-brand">${SCRIPT_ICON}</span>
        <h2 id="${PREFIX}-title" class="${PREFIX}-title">${META.name}</h2>
        <span class="${PREFIX}-ver">v${VERSION}</span>
        <span class="${PREFIX}-spacer"></span>
        <button type="button" class="${PREFIX}-icon" data-close aria-label="关闭">×</button>
      </header>
      <div class="${PREFIX}-kpis">
        <div class="${PREFIX}-kpi"><span>页面</span><strong data-kpi="route">-</strong></div>
        <div class="${PREFIX}-kpi"><span>命中</span><strong data-kpi="clean">0</strong></div>
        <div class="${PREFIX}-kpi"><span>展开</span><strong data-kpi="expand">0</strong></div>
        <div class="${PREFIX}-kpi"><span>导出</span><strong data-kpi="export">未就绪</strong></div>
      </div>
      <div class="${PREFIX}-body">
        <div class="${PREFIX}-section">
          <div class="${PREFIX}-setting"><div><b>启用脚本</b><p>关闭后移除本脚本产生的样式与按钮。</p></div><label class="${PREFIX}-switch"><input type="checkbox" data-setting="enabled" ${state.settings.enabled ? 'checked' : ''}><i></i></label></div>
        </div>
        <div class="${PREFIX}-section ${PREFIX}-options">
          ${Object.entries(FEATURE_META).map(([key, [title, desc]]) => `<div class="${PREFIX}-setting"><div><b>${title}</b><p>${desc}</p></div><label class="${PREFIX}-switch"><input type="checkbox" data-setting="${key}" ${state.settings[key] ? 'checked' : ''}><i></i></label></div>`).join('')}
        </div>
      </div>
      <footer class="${PREFIX}-foot">
        <span data-status>运行中</span>
        <button type="button" class="${PREFIX}-btn" data-reset>恢复默认</button>
        <button type="button" class="${PREFIX}-btn ${PREFIX}-primary" data-save>保存并应用</button>
      </footer>
    `;
    document.body.appendChild(app.panel);
    installPanelCss();
    app.panel.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closePanel();
    });
    app.panel.addEventListener('click', (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest('[data-close]')) closePanel();
      if (target.closest('[data-save]')) {
        const patch = {};
        app.panel.querySelectorAll('[data-setting]').forEach((input) => { patch[input.dataset.setting] = input.checked; });
        if (!state.settings.enabled && patch.enabled) {
          document.querySelectorAll('[data-cse-hidden], [data-cse-resource-hidden]').forEach((node) => {
            node.removeAttribute('data-cse-hidden');
            node.removeAttribute('data-cse-resource-hidden');
          });
        }
        saveSettings(patch);
        restart();
        toast('设置已应用', 'ok');
      }
      if (target.closest('[data-reset]')) {
        saveSettings({ ...DEFAULT_SETTINGS });
        app.panel.remove();
        app.panel = null;
        restart();
        openPanel();
        toast('已恢复默认设置', 'ok');
      }
    });
    refreshPanel();
  }

  function closePanel() {
    app.panel?.classList.remove(`${PREFIX}-open`);
    app.panel?.setAttribute('inert', '');
  }

  function restart() {
    disposeCapabilities();
    clearEnhancementMarks();
    app.route = ROUTES.OTHER;
    syncPage(true);
  }

  function installPanelCss() {
    if (document.getElementById(`${PREFIX}-panel-style`)) return;
    setStyle(`${PREFIX}-panel-style`, String.raw`
      .${PREFIX}-scope {
        color-scheme: dark;
        --cse-panel-bg:#0b1014; --cse-panel-bg-2:#101820; --cse-panel-bg-3:#17242e;
        --cse-panel-bd:#263641; --cse-panel-bd-strong:#506575;
        --cse-panel-fg:#e9eef2; --cse-panel-fg-2:#a3b1bb; --cse-panel-fg-3:#788892;
        --cse-panel-accent:#5bd68f; --cse-panel-accent-2:#3fbd76; --cse-panel-accent-fg:#07120c;
        --cse-panel-good:#5bd68f; --cse-panel-warn:#e5b35b; --cse-panel-bad:#ff7b72;
        font:13px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei UI","Noto Sans SC",sans-serif;
      }
      .${PREFIX}-scope, .${PREFIX}-scope * { box-sizing: border-box; }
      @media (prefers-color-scheme: light) {
        .${PREFIX}-scope:not(.${PREFIX}-dark) {
          color-scheme: light;
          --cse-panel-bg:#f7faf8; --cse-panel-bg-2:#ffffff; --cse-panel-bg-3:#eef4f1;
          --cse-panel-bd:#d5e0da; --cse-panel-bd-strong:#7f8e87;
          --cse-panel-fg:#101820; --cse-panel-fg-2:#4d5f68; --cse-panel-fg-3:#5f6f78;
          --cse-panel-accent:#147a4b; --cse-panel-accent-2:#0f633d; --cse-panel-accent-fg:#ffffff;
          --cse-panel-good:#1f7a4d; --cse-panel-warn:#8a5a00; --cse-panel-bad:#b83c3c;
        }
      }
      .${PREFIX}-head { display:flex; align-items:center; gap:8px; padding:14px 16px; border-bottom:1px solid var(--cse-panel-bd); }
      .${PREFIX}-brand { width:30px; height:30px; display:inline-flex; color:var(--cse-panel-accent); }
      .${PREFIX}-brand svg { width:24px; height:24px; }
      .${PREFIX}-title { margin:0; font-size:15px; font-weight:650; }
      .${PREFIX}-ver { padding:1px 7px; border:1px solid var(--cse-panel-bd); border-radius:999px; color:var(--cse-panel-fg-2); font-size:11px; }
      .${PREFIX}-spacer { flex:1; }
      .${PREFIX}-icon { width:30px; height:30px; border:0; border-radius:6px; background:transparent; color:var(--cse-panel-fg-2); cursor:pointer; font-size:18px; }
      .${PREFIX}-kpis { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:8px; padding:14px 16px; border-bottom:1px solid var(--cse-panel-bd); }
      .${PREFIX}-kpi { min-width:0; padding:10px; border:1px solid var(--cse-panel-bd); border-radius:10px; background:var(--cse-panel-bg-2); }
      .${PREFIX}-kpi span { display:block; color:var(--cse-panel-fg-3); font-size:11px; }
      .${PREFIX}-kpi strong { display:block; color:var(--cse-panel-fg); font:650 18px/1.2 ui-monospace,Consolas,monospace; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      .${PREFIX}-body { min-height:180px; overflow:auto; }
      .${PREFIX}-section { padding:14px 16px; }
      .${PREFIX}-section + .${PREFIX}-section { border-top:1px solid var(--cse-panel-bd); }
      .${PREFIX}-options { display:grid; gap:0; }
      .${PREFIX}-setting { display:flex; align-items:center; gap:16px; min-height:48px; padding:8px 0; }
      .${PREFIX}-setting + .${PREFIX}-setting { border-top:1px solid var(--cse-panel-bd); }
      .${PREFIX}-setting b { font-weight:650; }
      .${PREFIX}-setting p { margin:2px 0 0; color:var(--cse-panel-fg-2); font-size:12px; line-height:1.55; overflow-wrap:anywhere; }
      .${PREFIX}-switch { position:relative; width:40px; height:22px; flex:none; cursor:pointer; }
      .${PREFIX}-switch input { position:absolute; inset:0; opacity:0; cursor:pointer; }
      .${PREFIX}-switch i { display:block; width:40px; height:22px; border-radius:11px; background:var(--cse-panel-bd-strong); position:relative; }
      .${PREFIX}-switch i::after { content:''; position:absolute; top:3px; left:3px; width:16px; height:16px; border-radius:50%; background:var(--cse-panel-bg-2); transition:transform .22s; }
      .${PREFIX}-switch input:checked + i { background:var(--cse-panel-accent); }
      .${PREFIX}-switch input:checked + i::after { transform:translateX(18px); }
      .${PREFIX}-foot { display:flex; align-items:center; gap:8px; padding:12px 16px; border-top:1px solid var(--cse-panel-bd); background:var(--cse-panel-bg-2); }
      .${PREFIX}-foot span { flex:1; color:var(--cse-panel-fg-2); font-size:12px; }
      .${PREFIX}-btn { display:inline-flex; align-items:center; justify-content:center; min-height:32px; padding:5px 11px; border:1px solid var(--cse-panel-bd-strong); border-radius:6px; background:var(--cse-panel-bg-3); color:var(--cse-panel-fg); font:inherit; font-size:12px; cursor:pointer; }
      .${PREFIX}-btn.${PREFIX}-primary { border-color:var(--cse-panel-accent); background:var(--cse-panel-accent); color:var(--cse-panel-accent-fg); }
      #${PREFIX}-toasts { position:fixed; z-index:2147483002; left:50%; bottom:24px; display:flex; pointer-events:none; transform:translateX(-50%); }
      .${PREFIX}-toast { padding:9px 13px; border:1px solid var(--cse-panel-bd); border-radius:10px; background:var(--cse-panel-bg-3); color:var(--cse-panel-fg); opacity:0; transition:opacity .2s; }
      .${PREFIX}-toast.${PREFIX}-ok { border-color:var(--cse-panel-good); }
      .${PREFIX}-toast.${PREFIX}-err { border-color:var(--cse-panel-bad); }
      #${PREFIX}-panel { position:fixed; z-index:2147483000; top:max(24px,5vh); left:50%; transform:translateX(-50%); width:min(560px,calc(100vw - 24px)); max-height:min(84vh,760px); display:flex; flex-direction:column; overflow:hidden; background:var(--cse-panel-bg); color:var(--cse-panel-fg); border:1px solid var(--cse-panel-bd); border-radius:14px; box-shadow:0 24px 80px rgba(0,0,0,.34); opacity:0; visibility:hidden; pointer-events:none; transition:opacity .22s,visibility .22s; }
      #${PREFIX}-panel.${PREFIX}-open { opacity:1; visibility:visible; pointer-events:auto; }
      .${PREFIX}-toast.${PREFIX}-show { opacity:1; }
      .${PREFIX}-comment-copy { display:inline-flex; margin-top:6px; padding:2px 8px; border:1px solid var(--cse-panel-bd-strong); border-radius:6px; background:transparent; color:var(--cse-panel-fg-2); font:500 11px/1.4 -apple-system,BlinkMacSystemFont,"Microsoft YaHei UI",sans-serif; cursor:pointer; }
      .${PREFIX}-latex-raw { display:inline; margin:0 2px; padding:1px 4px; border:1px dashed var(--cse-panel-accent); border-radius:4px; background:var(--cse-panel-bg-2); color:var(--cse-panel-accent); font:12px/1.5 "Cascadia Code",Consolas,monospace; cursor:copy; }
      .${PREFIX}-login-tip { position:fixed; z-index:2147483003; top:64px; left:50%; transform:translateX(-50%); border:1px solid var(--cse-panel-accent); border-radius:10px; background:var(--cse-panel-bg); color:var(--cse-panel-fg); padding:9px 16px; font:13px/1.5 -apple-system,BlinkMacSystemFont,"Microsoft YaHei UI",sans-serif; cursor:pointer; }
      .${PREFIX}-scope :where(button,input,a,[tabindex]):focus-visible { outline:2px solid var(--cse-panel-accent); outline-offset:2px; }
      @media (prefers-reduced-motion: reduce) { .${PREFIX}-scope *, .${PREFIX}-scope *::before, .${PREFIX}-scope *::after { animation-duration:.01ms!important; transition-duration:.01ms!important; } }
      @media (max-width:520px) { .${PREFIX}-kpis { grid-template-columns:repeat(2,minmax(0,1fr)); } .${PREFIX}-scope button { min-height:44px; } }
    `);
  }

  function registerMenu() {
    if (typeof GM_registerMenuCommand !== 'function') return;
    GM_registerMenuCommand('打开 CSDN 增强面板', openPanel);
    GM_registerMenuCommand('一键导出 Markdown', () => {
      if (app.route !== ROUTES.ARTICLE) {
        toast('仅在文章页可导出', 'err');
        return;
      }
      const button = document.getElementById(`${PREFIX}-export-button`);
      if (button) exportArticle(button);
    });
  }
})();
