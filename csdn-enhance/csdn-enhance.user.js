// ==UserScript==
// @name         CSDN 阅读增强助手
// @namespace    js-hub/csdn-enhance
// @version      2.0.1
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
    version: '2.0.1',
    license: 'MIT',
    repository: 'https://github.com/EFate/js-hub'
  });
  const VERSION = '2.0.1';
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
  const FEATURE_GROUPS = Object.freeze({
    reading: {
      title: '阅读体验',
      desc: '正文版式、内容展开与复制工具，只作用于文章页。',
      items: {
        readingLayout: ['阅读版式', '按文章路由稳定正文宽度，不改正文结构'],
        expandArticle: ['展开全文', '解除正文裁剪并触发明确的展开按钮'],
        expandCode: ['展开代码块', '解除代码高度并隐藏折叠遮罩'],
        clickCodeExpand: ['点击代码展开', '点击折叠代码区域时展开'],
        expandComments: ['展开评论', '解除评论高度并单次点击更多/回复'],
        copyTools: ['复制恢复', '恢复正文选择与代码复制，去掉复制尾巴'],
        commentCopy: ['复制评论', '为评论正文提供轻量复制入口'],
        latexTools: ['LaTeX 工具', '点击公式复制源码，支持可逆原文显示'],
        latexRaw: ['LaTeX 原文', '在正文公式位置显示可复制的原始源码'],
        originalImage: ['查看原图', '在 CSDN 灯箱工具栏补充高清原图入口'],
        underlineLinks: ['正文链接下划线', '增强正文链接的可识别性']
      }
    },
    site: {
      title: '站点与净化',
      desc: '清理广告、登录遮罩和推荐位；搜索与资源页分别应用自己的规则。',
      items: {
        cleaner: ['页面净化', '首屏 CSS 隐藏广告、登录遮罩和无关推荐'],
        compactToolbar: ['精简顶栏', '隐藏促销、课程和创作类顶栏入口'],
        loginGuard: ['登录守卫', '只阻止自动登录跳转，保留用户主动登录'],
        searchMask: ['搜索遮罩', '清理搜索页遮罩层'],
        resourceExpand: ['资源介绍展开', '展开下载/文库资源介绍'],
        resourceClean: ['资源侧栏净化', '隐藏资源推荐、用户卡和悬浮栏'],
        redirectLinks: ['外链直达', '跳过 link.csdn.net 中的安全中转']
      }
    },
    layout: {
      title: '布局收敛',
      desc: '这些开关默认关闭，只有需要彻底专注时才隐藏宿主结构。',
      items: {
        keepSidebar: ['保留阅读侧栏', '保留作者与目录侧栏，不复制宿主节点'],
        hideLeftBlogAside: ['隐藏左侧博客卡', '隐藏文章页左侧作者卡片'],
        hideLeftNav: ['隐藏左侧导航', '隐藏文章页左侧站点导航'],
        hideRightDirectory: ['隐藏右侧目录', '隐藏右侧目录与推荐栏'],
        hideComments: ['隐藏评论区', '只隐藏评论容器，不删除评论数据'],
        hideBottomToolbar: ['隐藏底部工具栏', '隐藏文章底部悬浮操作栏'],
        hideBottomRecommend: ['隐藏底部推荐', '隐藏文章末尾推荐内容'],
        hideAiToolbar: ['隐藏 AI 伴读', '隐藏底部与右侧 AI 阅读入口']
      }
    },
    manage: {
      title: '导出与管理',
      desc: '本地导出与运行维护；不发送文章内容。',
      items: {
        exportMarkdown: ['Markdown 导出', '克隆正文并导出本地 Markdown']
      }
    }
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
    loginTip: null,
    panelOverlay: null,
    panelOpener: null,
    panelTab: 'overview',
    panelDirty: false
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
    if (!state.settings.enabled) {
      document.getElementById(`${PREFIX}-panel-style`)?.remove();
      document.getElementById(`${PREFIX}-panel`)?.remove();
      document.getElementById(`${PREFIX}-overlay`)?.remove();
      document.getElementById(`${PREFIX}-toasts`)?.remove();
      document.documentElement.classList.remove(`${PREFIX}-html`);
      document.getElementById(`${PREFIX}-preload-style`)?.remove();
      return;
    }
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
    if (route === ROUTES.SEARCH && state.settings.searchMask && state.settings.cleaner) {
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
      if (node.style.display === 'none') {
        node.style.display = node.dataset.cseRestoreDisplay || '';
      }
      node.removeAttribute('data-cse-hidden');
      node.removeAttribute('data-cse-resource-hidden');
      delete node.dataset.cseHidden;
      delete node.dataset.cseRestoreDisplay;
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
    document.querySelectorAll('[data-cse-code-origin]').forEach((pre) => {
      pre.style.cssText = pre.dataset.cseCodeOrigin || '';
      if (pre.dataset.cseCodeHadClass === '1') pre.classList.add('set-code-hide');
      delete pre.dataset.cseCodeOrigin;
      delete pre.dataset.cseCodeHadClass;
    });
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
        setTimeout(() => {
          if (button.isConnected) {
            button.dataset.title = '复制代码';
          }
        }, 1800);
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
      if (target.closest(`#${PREFIX}-panel, #${PREFIX}-overlay`)) return;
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
    let button = ensureExportButton();
    return () => {
      document.getElementById(`${PREFIX}-export-button`)?.remove();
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

  function ensureExportButton() {
    const existing = document.getElementById(`${PREFIX}-export-button`);
    if (existing?.isConnected) return existing;
    existing?.remove();
    return mountExportButton();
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
    const source = document.querySelector('#article_content') || document.querySelector('#content_views');
    if (!source) {
      toast('未找到文章正文', 'err');
      return;
    }
    if (source.textContent.length > LIMITS.exportChars) {
      toast('文章过大，无法安全导出', 'err');
      return;
    }
    const label = button.textContent;
    button.disabled = true;
    button.textContent = '转换中…';
    try {
      const markdown = `# ${escapeMarkdown(getTitle())}\n\n> 原文：${location.href}\n\n${htmlToMarkdown(source)}\n`;
      if (!markdown.trim()) throw new Error('正文为空，无法导出');
      downloadText(`${sanitizeFilename(getTitle())}.md`, markdown);
      state.runtime.lastError = '';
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
        const codeNode = node.querySelector('code');
        const code = (codeNode || node).textContent.replace(/\n+$/g, '');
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
      if (tag === 'figure' || tag === 'figcaption' || tag === 'dl' || tag === 'details' || tag === 'summary' || tag === 'video' || tag === 'audio') {
        const text = blockChildren(node).trim();
        if (!text) return '';
        if (tag === 'video' || tag === 'audio') {
          const source = normalizeHttpUrl(node.getAttribute('src') || node.querySelector('source')?.getAttribute('src') || '');
          return source ? `\n[${tag === 'video' ? '视频' : '音频'}](${source})\n${text}\n` : `\n${text}\n`;
        }
        return `\n${text}\n`;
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
    const linkedNode = document.querySelector('.loading-color2, #loadingUrl, .link-loading, a[data-url]');
    const linked = compactText(linkedNode?.textContent || '') ||
      normalizeHttpUrl(linkedNode?.getAttribute?.('data-url') || '') ||
      '';
    const target = normalizeRedirectTarget(linked);
    if (target && new URL(target).hostname !== 'link.csdn.net') {
      location.replace(target);
      return;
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
    let retry = 0;
    let attempts = 0;
    const retryInstall = () => {
      const hooks = app.loginHooks.filter((restore) => restore.name !== 'cancelRetry');
      if (hooks.length || attempts >= 5) return;
      attempts++;
      retry = setTimeout(retryInstall, 800);
    };
    patch(page.csdn?.loginBox, 'show');
    patch(page.csdn?.loginBox, 'showTip');
    patch(page.csdn?.loginBox, 'showAutoTip');
    retryInstall();
    app.loginHooks.push(function cancelRetry() { clearTimeout(retry); });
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
    const roots = new Set();
    for (const pre of nodes.slice(0, LIMITS.scanBudget)) {
      if (app.handledCode.has(pre) || pre.dataset.userCollapsed === '1') continue;
      app.handledCode.add(pre);
      const content = document.querySelector('#content_views') || document.querySelector('#article_content');
      if (content) roots.add(content);
      expandCode(pre);
    }
    return roots;
  }

  function expandCode(pre) {
    if (!(pre instanceof Element) || pre.dataset.userCollapsed === '1') return;
    if (!pre.dataset.cseCodeOrigin) {
      pre.dataset.cseCodeOrigin = pre.style.cssText;
      if (pre.classList.contains('set-code-hide')) pre.dataset.cseCodeHadClass = '1';
    }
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
    for (const button of nodes.slice(0, LIMITS.scanBudget)) {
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
    for (const box of boxes.slice(0, LIMITS.scanBudget)) {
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
    for (const button of nodes.slice(0, LIMITS.scanBudget)) {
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
    for (const node of nodes.slice(0, LIMITS.scanBudget)) {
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
    for (const node of nodes.slice(0, LIMITS.scanBudget)) {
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
      if (!node.isConnected) continue;
      recordHiddenNode(node);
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
    node.dataset.cseRestoreDisplay = node.style.display;
    node.dataset.cseHidden = '1';
    node.setAttribute('data-cse-hidden', '1');
    node.style.display = 'none';
  }

  function recordHiddenNode(node) {
    if (!(node instanceof Element) || node.dataset.cseHidden) return;
    node.dataset.cseRestoreDisplay = node.style.display;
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
      if (state.settings.exportMarkdown) {
        ensureExportButton();
        state.runtime.exportReady = !!document.getElementById(`${PREFIX}-export-button`);
      }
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
    if (app.pendingExport && state.settings.exportMarkdown) ensureExportButton();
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
    if (app.panelTab === 'overview') switchPanelTab('overview', { focus: false });
    const set = (key, value) => {
      const node = app.panel.querySelector(`[data-kpi="${key}"]`);
      if (node) node.textContent = value;
    };
    set('route', routeLabel(app.route));
    set('clean', String(state.runtime.cleaned));
    set('expand', `展开 ${state.runtime.expanded}`);
    set('export', state.runtime.exportReady ? '就绪' : '未就绪');
    const enabledCount = Object.keys(DEFAULT_SETTINGS).filter((key) => state.settings[key]).length;
    set('enabled', String(enabledCount));
    const routeMeta = app.panel.querySelector('[data-kpi="route-meta"]');
    if (routeMeta) routeMeta.textContent = routeDetail(app.route);
    const status = app.panel.querySelector('[data-status]');
    if (status) status.textContent = state.runtime.lastError || (state.settings.enabled ? '运行中' : '已关闭');
    const stateText = state.settings.enabled
      ? (state.runtime.lastError ? '需要处理' : '运行中')
      : '已关闭';
    app.panel.querySelectorAll('[data-runtime-state]').forEach((node) => { node.textContent = stateText; });
    const exportAction = app.panel.querySelector('[data-action="export"]');
    if (exportAction) {
      const ready = app.route === ROUTES.ARTICLE && state.runtime.exportReady;
      exportAction.disabled = !ready;
      exportAction.setAttribute('aria-disabled', String(!ready));
      exportAction.textContent = ready ? '导出当前文章' : (app.route === ROUTES.ARTICLE ? '准备导出…' : '仅文章页可导出');
    }
    const exportKpi = app.panel.querySelector('[data-kpi="export"]');
    exportKpi?.classList.toggle(`${PREFIX}-tone-good`, state.runtime.exportReady);
    exportKpi?.classList.toggle(`${PREFIX}-tone-warn`, !state.runtime.exportReady && app.route === ROUTES.ARTICLE);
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

  function routeDetail(route) {
    if (!state.settings.enabled) return '已关闭 · 可重新启用';
    if (state.runtime.lastError) return '需要检查设置';
    if (route === ROUTES.ARTICLE) return state.runtime.exportReady ? '正文工具与导出已就绪' : '正在等待正文';
    if (route === ROUTES.SEARCH) return state.settings.searchMask ? '搜索遮罩已启用' : '搜索遮罩已关闭';
    if (route === ROUTES.DOWNLOAD || route === ROUTES.WENKU) return state.settings.resourceClean ? '资源页净化已启用' : '资源页净化已关闭';
    if (route === ROUTES.LINK) return state.settings.redirectLinks ? '外链直达已启用' : '外链直达已关闭';
    if (route === ROUTES.PASSPORT) return state.settings.loginGuard ? '登录守卫已启用' : '登录守卫已关闭';
    return '管理器菜单始终可用';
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
      app.panelOpener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      app.panel.classList.add(`${PREFIX}-open`);
      app.panel.removeAttribute('inert');
      app.panelOverlay?.classList.add(`${PREFIX}-open`);
      refreshPanel();
      focusPanel();
      return;
    }
    app.panelOpener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    installPanelCss();
    app.panelOverlay = document.createElement('div');
    app.panelOverlay.id = `${PREFIX}-overlay`;
    app.panelOverlay.className = `${PREFIX}-scope`;
    app.panelOverlay.setAttribute('data-panel-overlay', '1');
    app.panel = document.createElement('section');
    app.panel.id = `${PREFIX}-panel`;
    app.panel.className = `${PREFIX}-scope ${PREFIX}-open`;
    app.panel.toggleAttribute('inert', false);
    app.panel.setAttribute('role', 'dialog');
    app.panel.setAttribute('aria-modal', 'true');
    app.panel.setAttribute('aria-labelledby', `${PREFIX}-title`);
    app.panel.setAttribute('aria-describedby', `${PREFIX}-desc`);
    app.panel.innerHTML = `
      <header class="${PREFIX}-head">
        <span class="${PREFIX}-brand" aria-hidden="true">${SCRIPT_ICON}</span>
        <h2 id="${PREFIX}-title" class="${PREFIX}-title">${META.name}</h2>
        <span class="${PREFIX}-ver">v${VERSION}</span>
        <span class="${PREFIX}-spacer"></span>
        <button type="button" class="${PREFIX}-icon" data-close aria-label="关闭面板">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M3.5 3.5l9 9m0-9l-9 9"/></svg>
        </button>
      </header>
      <nav class="${PREFIX}-tabs" role="tablist" aria-label="功能分类">
        <button type="button" class="${PREFIX}-tab ${PREFIX}-on" id="${PREFIX}-tab-overview" role="tab" aria-selected="true" aria-controls="${PREFIX}-page-overview" data-tab="overview">概览</button>
        <button type="button" class="${PREFIX}-tab" id="${PREFIX}-tab-reading" role="tab" aria-selected="false" aria-controls="${PREFIX}-page-reading" data-tab="reading">阅读</button>
        <button type="button" class="${PREFIX}-tab" id="${PREFIX}-tab-site" role="tab" aria-selected="false" aria-controls="${PREFIX}-page-site" data-tab="site">站点</button>
        <button type="button" class="${PREFIX}-tab" id="${PREFIX}-tab-manage" role="tab" aria-selected="false" aria-controls="${PREFIX}-page-manage" data-tab="manage">管理</button>
        <button type="button" class="${PREFIX}-tab" id="${PREFIX}-tab-about" role="tab" aria-selected="false" aria-controls="${PREFIX}-page-about" data-tab="about">关于</button>
      </nav>
      <div class="${PREFIX}-body" id="${PREFIX}-body">
        <section class="${PREFIX}-page ${PREFIX}-on" id="${PREFIX}-page-overview" role="tabpanel" aria-labelledby="${PREFIX}-tab-overview" data-page="overview">
          <div class="${PREFIX}-overview">
            <div class="${PREFIX}-overview-hero">
              <span class="${PREFIX}-eyebrow">CSDN / reading workspace</span>
              <h3 class="${PREFIX}-overview-title">少一点噪声，多一点专注。</h3>
              <p class="${PREFIX}-overview-desc" id="${PREFIX}-desc">当前页面的净化、阅读工具和导出状态都在这里。设置按任务分组，不会把打开面板变成面对一长串开关。</p>
            </div>
            <div class="${PREFIX}-kpis" aria-label="运行状态摘要">
              <div class="${PREFIX}-kpi ${PREFIX}-tone-good"><span>页面</span><strong data-kpi="route">-</strong><small data-kpi="route-meta">规则已装载</small></div>
              <div class="${PREFIX}-kpi"><span>启用能力</span><strong data-kpi="enabled">0</strong><small>共 ${Object.keys(DEFAULT_SETTINGS).length} 项</small></div>
              <div class="${PREFIX}-kpi"><span>本次命中</span><strong data-kpi="clean">0</strong><small>净化与推荐块</small></div>
              <div class="${PREFIX}-kpi"><span>导出</span><strong data-kpi="export">未就绪</strong><small data-kpi="expand">展开 0</small></div>
            </div>
            <div class="${PREFIX}-quick-actions">
              <button type="button" class="${PREFIX}-btn ${PREFIX}-primary" data-action="export" aria-label="导出当前文章为 Markdown">导出当前文章</button>
              <button type="button" class="${PREFIX}-btn" data-go-tab="reading">调整阅读</button>
              <button type="button" class="${PREFIX}-btn" data-go-tab="site">打开净化</button>
            </div>
            <div class="${PREFIX}-note" role="status"><span class="${PREFIX}-dot" aria-hidden="true"></span><span>当前状态：<b data-runtime-state>运行中</b>。入口失效时仍可通过脚本管理器菜单打开本面板。</span></div>
          </div>
        </section>
        <section class="${PREFIX}-page" id="${PREFIX}-page-reading" role="tabpanel" aria-labelledby="${PREFIX}-tab-reading" data-page="reading" hidden>
          ${renderFeatureSection(FEATURE_GROUPS.reading)}
        </section>
        <section class="${PREFIX}-page" id="${PREFIX}-page-site" role="tabpanel" aria-labelledby="${PREFIX}-tab-site" data-page="site" hidden>
          ${renderFeatureSection(FEATURE_GROUPS.site)}
          ${renderFeatureSection(FEATURE_GROUPS.layout)}
        </section>
        <section class="${PREFIX}-page" id="${PREFIX}-page-manage" role="tabpanel" aria-labelledby="${PREFIX}-tab-manage" data-page="manage" hidden>
          ${renderFeatureSection(FEATURE_GROUPS.manage)}
          <div class="${PREFIX}-section">
            <div class="${PREFIX}-section-head"><h3 class="${PREFIX}-section-title">脚本总开关</h3><span class="${PREFIX}-tag">可恢复</span></div>
            <div class="${PREFIX}-setting"><div class="${PREFIX}-setting-copy"><div class="${PREFIX}-setting-title">启用脚本</div><div class="${PREFIX}-setting-desc">关闭后移除本脚本产生的样式、按钮与事件监听。</div></div><label class="${PREFIX}-switch"><input type="checkbox" data-setting="enabled" ${state.settings.enabled ? 'checked' : ''} aria-label="启用脚本"><i aria-hidden="true"></i></label></div>
            <div class="${PREFIX}-alert ${PREFIX}-alert-warn">关闭总开关会立即恢复宿主原本的界面。重新启用后会重新装载当前路由能力。</div>
          </div>
        </section>
        <section class="${PREFIX}-page" id="${PREFIX}-page-about" role="tabpanel" aria-labelledby="${PREFIX}-tab-about" data-page="about" hidden>
          <div class="${PREFIX}-section">
            <div class="${PREFIX}-section-head"><h3 class="${PREFIX}-section-title">关于本脚本</h3><span class="${PREFIX}-tag">MIT</span></div>
            <p class="${PREFIX}-section-desc">版本 <span class="${PREFIX}-mono">v${VERSION}</span> · 只处理 CSDN 页面；不接入账号、Cookie 或发布接口。Markdown 导出在本地生成。</p>
            <div class="${PREFIX}-about-grid">
              <div class="${PREFIX}-about-card"><span>运行模型</span><b>路由驱动 · 单观察器</b></div>
              <div class="${PREFIX}-about-card"><span>隐私</span><b>本地处理 · 不上传</b></div>
              <div class="${PREFIX}-about-card"><span>许可证</span><b>MIT</b></div>
              <div class="${PREFIX}-about-card"><span>入口</span><b>管理器菜单 / 标题栏</b></div>
            </div>
            <div class="${PREFIX}-license">本脚本允许使用、复制、修改、合并、发布、分发、再许可和销售；再分发时保留版权声明与许可声明。脚本按“现状”提供，不附带明示或暗示担保。<a href="https://github.com/EFate/js-hub/blob/main/LICENSE" target="_blank" rel="noopener noreferrer">查看完整许可证</a></div>
          </div>
        </section>
      </div>
      <footer class="${PREFIX}-foot">
        <span data-status>运行中</span><span class="${PREFIX}-dirty" data-dirty hidden>有未保存更改</span>
        <span class="${PREFIX}-spacer"></span>
        <button type="button" class="${PREFIX}-btn" data-reset>恢复默认</button>
        <button type="button" class="${PREFIX}-btn ${PREFIX}-primary" data-save>保存并应用</button>
      </footer>
    `;
    app.panelOverlay.appendChild(app.panel);
    document.body.appendChild(app.panelOverlay);
    installPanelCss();
    app.panelOverlay.addEventListener('click', (event) => {
      if (event.target === app.panelOverlay) closePanel();
    });
    app.panel.addEventListener('keydown', onPanelKeydown);
    app.panel.addEventListener('change', onPanelChange);
    app.panel.addEventListener('click', onPanelClick);
    refreshPanel();
    focusPanel();
  }

  function renderFeatureSection(group) {
    return `<div class="${PREFIX}-section">
      <div class="${PREFIX}-section-head"><h3 class="${PREFIX}-section-title">${group.title}</h3><span class="${PREFIX}-tag">${Object.keys(group.items).length} 项</span></div>
      <p class="${PREFIX}-section-desc">${group.desc}</p>
      <div class="${PREFIX}-options">
        ${Object.entries(group.items).map(([key, [title, desc]]) => `<div class="${PREFIX}-setting"><div class="${PREFIX}-setting-copy"><div class="${PREFIX}-setting-title">${title}</div><div class="${PREFIX}-setting-desc">${desc}</div></div><label class="${PREFIX}-switch"><input type="checkbox" data-setting="${key}" ${state.settings[key] ? 'checked' : ''} aria-label="${title}"><i aria-hidden="true"></i></label></div>`).join('')}
      </div>
    </div>`;
  }

  function focusPanel() {
    if (!app.panel) return;
    app.panel.setAttribute('tabindex', '-1');
    const target = app.panel.querySelector('[data-tab].' + `${PREFIX}-on`) || app.panel.querySelector('[data-action="export"]') || app.panel;
    requestAnimationFrame(() => target.focus?.());
  }

  function onPanelKeydown(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      closePanel();
      return;
    }
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      const tabs = Array.from(app.panel?.querySelectorAll('[data-tab]') || []);
      const current = document.activeElement;
      const index = tabs.indexOf(current);
      if (index < 0) return;
      event.preventDefault();
      const delta = event.key === 'ArrowRight' ? 1 : -1;
      const next = tabs[(index + delta + tabs.length) % tabs.length];
      switchPanelTab(next.dataset.tab);
      return;
    }
    if (event.key !== 'Tab' || !app.panel) return;
    const focusable = Array.from(app.panel.querySelectorAll('button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])'))
      .filter((node) => !node.disabled && !node.hidden && node.getClientRects().length > 0);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function onPanelChange(event) {
    const target = event.target;
    if (!(target instanceof Element) || !target.matches('input[data-setting]')) return;
    if (target.dataset.setting === 'hideComments' && target.checked) {
      const expand = app.panel?.querySelector('[data-setting="expandComments"]');
      if (expand) expand.checked = false;
      toast('隐藏评论区会关闭评论展开，避免冲突', 'warn');
    }
    app.panelDirty = true;
    const dirty = app.panel?.querySelector('[data-dirty]');
    if (dirty) dirty.hidden = false;
    refreshPanel();
  }

  function onPanelClick(event) {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest('[data-close]')) { closePanel(); return; }
    const tab = target.closest('[data-tab]');
    if (tab) { switchPanelTab(tab.dataset.tab); return; }
    const goTab = target.closest('[data-go-tab]');
    if (goTab) { switchPanelTab(goTab.dataset.goTab); return; }
    if (target.closest('[data-async-action]')) return;
    if (target.closest('[data-action="export"]')) {
      if (app.route !== ROUTES.ARTICLE) { switchPanelTab('about'); toast('仅在文章页可导出', 'err'); return; }
      const button = ensureExportButton();
      if (!button) { toast('文章标题尚未出现，请稍后再试', 'err'); return; }
      exportArticle(button);
      return;
    }
    if (target.closest('[data-save]')) {
      const patch = {};
      app.panel.querySelectorAll('[data-setting]').forEach((input) => { patch[input.dataset.setting] = input.checked; });
      saveSettings(patch);
      app.panelDirty = false;
      const dirty = app.panel.querySelector('[data-dirty]');
      if (dirty) dirty.hidden = true;
      restart();
      toast('设置已应用', 'ok');
      return;
    }
    if (target.closest('[data-reset]')) {
      saveSettings({ ...DEFAULT_SETTINGS });
      app.panelDirty = false;
      const dirty = app.panel.querySelector('[data-dirty]');
      if (dirty) dirty.hidden = true;
      app.panel.querySelectorAll('[data-setting]').forEach((input) => {
        if (Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, input.dataset.setting)) input.checked = DEFAULT_SETTINGS[input.dataset.setting];
      });
      restart();
      refreshPanel();
      toast('已恢复默认设置', 'ok');
    }
  }

  function switchPanelTab(tabName, options = {}) {
    if (!app.panel || !tabName) return;
    const tabs = Array.from(app.panel.querySelectorAll('[data-tab]'));
    const pages = Array.from(app.panel.querySelectorAll('[data-page]'));
    if (!tabs.some((tab) => tab.dataset.tab === tabName) || !pages.some((page) => page.dataset.page === tabName)) return;
    app.panelTab = tabName;
    for (const tab of tabs) {
      const active = tab.dataset.tab === tabName;
      tab.classList.toggle(`${PREFIX}-on`, active);
      tab.setAttribute('aria-selected', String(active));
      tab.setAttribute('tabindex', active ? '0' : '-1');
    }
    for (const page of pages) {
      const active = page.dataset.page === tabName;
      page.classList.toggle(`${PREFIX}-on`, active);
      page.hidden = !active;
    }
    const activeTab = tabs.find((tab) => tab.dataset.tab === tabName);
    if (options.focus !== false) activeTab?.focus();
  }

  function closePanel() {
    if (!app.panel) return;
    if (!app.panel.classList.contains(`${PREFIX}-open`)) return;
    app.panel?.classList.remove(`${PREFIX}-open`);
    app.panel?.setAttribute('inert', '');
    app.panelOverlay?.classList.remove(`${PREFIX}-open`);
    app.panel?.remove();
    app.panelOverlay?.remove();
    app.panel = null;
    app.panelOverlay = null;
    const opener = app.panelOpener;
    app.panelOpener = null;
    requestAnimationFrame(() => opener?.focus?.());
  }

  function restart() {
    disposeCapabilities();
    closePanel();
    clearEnhancementMarks();
    app.route = ROUTES.OTHER;
    syncPage(true);
  }

  function installPanelCss() {
    if (document.getElementById(`${PREFIX}-panel-style`)) return;
    setStyle(`${PREFIX}-panel-style`, String.raw`
      .${PREFIX}-scope {
        color-scheme: dark;
        --ghb-bg:#0b1014; --ghb-bg-2:#101820; --ghb-bg-3:#17242e;
        --ghb-bd:#263641; --ghb-bd-2:#1b2932; --ghb-bd-strong:#506575;
        --ghb-fg:#e9eef2; --ghb-fg-2:#a3b1bb; --ghb-fg-3:#788892;
        --ghb-accent:#5bd68f; --ghb-accent-2:#3fbd76; --ghb-accent-fg:#07120c;
        --ghb-accent-soft:rgba(91,214,143,.12);
        --ghb-good:#5bd68f; --ghb-warn:#e5b35b; --ghb-bad:#ff7b72; --ghb-info:#6cb6ff;
        --ghb-focus:#8be9b5; --ghb-focus-ring:0 0 0 3px rgba(91,214,143,.28);
        --ghb-overlay:rgba(0,0,0,.62);
        --ghb-shadow:0 20px 70px rgba(0,0,0,.42);
        --ghb-shadow-sm:0 8px 24px rgba(0,0,0,.24);
        --ghb-font:-apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei UI","Noto Sans SC",sans-serif;
        --ghb-mono:"Cascadia Code","SFMono-Regular",Consolas,"Liberation Mono",monospace;
        --ghb-text-xs:11px; --ghb-text-sm:12px; --ghb-text-md:13px; --ghb-text-lg:15px;
        --ghb-space-1:4px; --ghb-space-2:8px; --ghb-space-3:12px; --ghb-space-4:16px; --ghb-space-5:24px;
        --ghb-radius-sm:6px; --ghb-radius-md:10px; --ghb-radius-lg:14px; --ghb-radius-pill:999px;
        --ghb-motion-fast:.15s; --ghb-motion-base:.22s; --ghb-motion-ease:cubic-bezier(.4,0,.2,1);
        --ghb-z-overlay:2147483001; --ghb-z-panel:2147483002; --ghb-z-toast:2147483004;
        font:13px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei UI","Noto Sans SC",sans-serif;
        font-family:var(--ghb-font);
      }
      .${PREFIX}-scope, .${PREFIX}-scope * { box-sizing:border-box; }
      @media (prefers-color-scheme: light) {
        .${PREFIX}-scope:not(.${PREFIX}-dark) {
          color-scheme: light;
          --ghb-bg:#f7faf8; --ghb-bg-2:#ffffff; --ghb-bg-3:#eef4f1;
          --ghb-bd:#d5e0da; --ghb-bd-2:#e4ece7; --ghb-bd-strong:#7f8e87;
          --ghb-fg:#101820; --ghb-fg-2:#4d5f68; --ghb-fg-3:#5f6f78;
          --ghb-accent:#147a4b; --ghb-accent-2:#0f633d; --ghb-accent-fg:#ffffff;
          --ghb-accent-soft:rgba(20,122,75,.10);
          --ghb-good:#1f7a4d; --ghb-warn:#8a5a00; --ghb-bad:#b83c3c; --ghb-info:#1f6fb2;
          --ghb-focus:#147a4b; --ghb-focus-ring:0 0 0 3px rgba(20,122,75,.22);
          --ghb-overlay:rgba(8,18,14,.36);
          --ghb-shadow:0 20px 60px rgba(16,24,32,.16);
          --ghb-shadow-sm:0 8px 20px rgba(16,24,32,.10);
        }
      }
      .${PREFIX}-scope { font-family:var(--ghb-font); font-size:var(--ghb-text-md); line-height:1.5; color:var(--ghb-fg); }
      .${PREFIX}-scope button,.${PREFIX}-scope input,.${PREFIX}-scope select,.${PREFIX}-scope textarea { font:inherit; }
      #${PREFIX}-overlay { position:fixed; inset:0; z-index:var(--ghb-z-overlay); background:var(--ghb-overlay); opacity:0; visibility:hidden; pointer-events:none; transition:opacity var(--ghb-motion-base) ease,visibility var(--ghb-motion-base) ease; }
      #${PREFIX}-overlay.${PREFIX}-open { opacity:1; visibility:visible; pointer-events:auto; }
      #${PREFIX}-panel { position:fixed; left:50%; top:50%; z-index:var(--ghb-z-panel); width:560px; max-width:calc(100vw - 24px); max-height:min(84vh,760px); display:flex; flex-direction:column; overflow:hidden; background:var(--ghb-bg); border:1px solid var(--ghb-bd); border-radius:var(--ghb-radius-lg); box-shadow:var(--ghb-shadow); color:var(--ghb-fg); opacity:0; visibility:hidden; transform:translate(-50%,-46%) scale(.98); pointer-events:none; transition:opacity var(--ghb-motion-base) var(--ghb-motion-ease),transform var(--ghb-motion-base) var(--ghb-motion-ease),visibility var(--ghb-motion-base) var(--ghb-motion-ease); }
      #${PREFIX}-panel.${PREFIX}-open { opacity:1; visibility:visible; transform:translate(-50%,-50%) scale(1); pointer-events:auto; }
      .${PREFIX}-head { display:flex; align-items:center; gap:var(--ghb-space-2); padding:14px 16px; border-bottom:1px solid var(--ghb-bd-2); flex:none; }
      .${PREFIX}-brand { width:30px; height:30px; display:inline-flex; align-items:center; justify-content:center; flex:none; color:var(--ghb-accent); }
      .${PREFIX}-brand svg { width:24px; height:24px; display:block; }
      .${PREFIX}-title { margin:0; color:var(--ghb-fg); font-size:var(--ghb-text-lg); font-weight:650; letter-spacing:-.01em; }
      .${PREFIX}-ver { padding:1px 7px; border:1px solid var(--ghb-bd); border-radius:var(--ghb-radius-pill); color:var(--ghb-fg-2); font-size:var(--ghb-text-xs); white-space:nowrap; }
      .${PREFIX}-spacer { flex:1; }
      .${PREFIX}-icon { width:30px; height:30px; border:0; border-radius:var(--ghb-radius-sm); background:transparent; color:var(--ghb-fg-2); cursor:pointer; display:inline-flex; align-items:center; justify-content:center; }
      .${PREFIX}-icon svg { width:16px; height:16px; }
      .${PREFIX}-icon:hover { background:var(--ghb-bg-3); color:var(--ghb-fg); }
      .${PREFIX}-tabs { display:flex; flex:none; overflow-x:auto; border-bottom:1px solid var(--ghb-bd-2); background:var(--ghb-bg-2); scrollbar-width:none; }
      .${PREFIX}-tabs::-webkit-scrollbar { display:none; }
      .${PREFIX}-tab { flex:1 0 auto; min-width:78px; min-height:38px; padding:0 12px; border:0; border-bottom:2px solid transparent; background:transparent; color:var(--ghb-fg-2); font-size:var(--ghb-text-md); cursor:pointer; transition:color var(--ghb-motion-fast),background var(--ghb-motion-fast),border-color var(--ghb-motion-fast); }
      .${PREFIX}-tab:hover { color:var(--ghb-fg); background:var(--ghb-bg-3); }
      .${PREFIX}-tab.${PREFIX}-on { color:var(--ghb-fg); font-weight:650; border-bottom-color:var(--ghb-accent); }
      .${PREFIX}-body { flex:1; overflow-y:auto; min-height:180px; scrollbar-width:thin; scrollbar-color:var(--ghb-bd) transparent; }
      .${PREFIX}-body::-webkit-scrollbar { width:8px; }
      .${PREFIX}-body::-webkit-scrollbar-thumb { background:var(--ghb-bd); border-radius:4px; }
      .${PREFIX}-page { display:none; }
      .${PREFIX}-page.${PREFIX}-on { display:block; }
      .${PREFIX}-overview { display:grid; gap:var(--ghb-space-4); padding:var(--ghb-space-4); }
      .${PREFIX}-overview-hero { display:grid; gap:5px; }
      .${PREFIX}-eyebrow { color:var(--ghb-fg-3); font-size:10px; font-weight:700; letter-spacing:.12em; text-transform:uppercase; overflow-wrap:anywhere; }
      .${PREFIX}-overview-title { margin:0; color:var(--ghb-fg); font-size:18px; font-weight:680; line-height:1.25; letter-spacing:-.02em; }
      .${PREFIX}-overview-desc { margin:0; max-width:48ch; color:var(--ghb-fg-2); font-size:var(--ghb-text-sm); line-height:1.65; }
      .${PREFIX}-kpis { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:var(--ghb-space-2); }
      .${PREFIX}-kpi { min-width:0; padding:11px 12px; border:1px solid var(--ghb-bd); border-radius:var(--ghb-radius-md); background:var(--ghb-bg-2); }
      .${PREFIX}-kpi span,.${PREFIX}-kpi small { display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      .${PREFIX}-kpi span { color:var(--ghb-fg-3); font-size:var(--ghb-text-xs); }
      .${PREFIX}-kpi strong { display:block; margin-top:4px; overflow:hidden; color:var(--ghb-fg); font-size:19px; font-weight:700; font-variant-numeric:tabular-nums; line-height:1.15; text-overflow:ellipsis; white-space:nowrap; }
      .${PREFIX}-kpi small { margin-top:3px; color:var(--ghb-fg-2); font-size:var(--ghb-text-xs); }
      .${PREFIX}-kpi.${PREFIX}-tone-good { border-color:color-mix(in srgb,var(--ghb-good) 42%,var(--ghb-bd)); }
      .${PREFIX}-kpi.${PREFIX}-tone-warn { border-color:color-mix(in srgb,var(--ghb-warn) 42%,var(--ghb-bd)); }
      .${PREFIX}-quick-actions { display:flex; flex-wrap:wrap; align-items:center; gap:var(--ghb-space-2); }
      .${PREFIX}-note { display:flex; align-items:center; gap:var(--ghb-space-2); padding:9px 11px; border:1px solid var(--ghb-bd); border-radius:var(--ghb-radius-sm); background:var(--ghb-bg-2); color:var(--ghb-fg-2); font-size:var(--ghb-text-sm); }
      .${PREFIX}-dot { width:7px; height:7px; flex:none; border-radius:50%; background:var(--ghb-accent); box-shadow:0 0 0 4px var(--ghb-accent-soft); }
      .${PREFIX}-section { padding:14px 16px; }
      .${PREFIX}-section + .${PREFIX}-section { border-top:1px solid var(--ghb-bd-2); }
      .${PREFIX}-section-head { display:flex; align-items:baseline; gap:var(--ghb-space-2); margin-bottom:var(--ghb-space-2); }
      .${PREFIX}-section-title { margin:0; color:var(--ghb-fg); font-size:var(--ghb-text-md); font-weight:650; }
      .${PREFIX}-section-desc { margin:0 0 10px; color:var(--ghb-fg-2); font-size:var(--ghb-text-sm); line-height:1.65; }
      .${PREFIX}-tag { padding:1px 7px; border:1px solid var(--ghb-bd); border-radius:var(--ghb-radius-pill); color:var(--ghb-fg-2); font-size:var(--ghb-text-xs); white-space:nowrap; }
      .${PREFIX}-setting { display:flex; align-items:center; gap:16px; min-height:48px; padding:8px 0; }
      .${PREFIX}-setting + .${PREFIX}-setting { border-top:1px solid var(--ghb-bd-2); }
      .${PREFIX}-setting-copy { flex:1; min-width:0; }
      .${PREFIX}-setting-title { color:var(--ghb-fg); font-size:var(--ghb-text-md); font-weight:650; overflow-wrap:anywhere; }
      .${PREFIX}-setting-desc { margin-top:2px; color:var(--ghb-fg-2); font-size:var(--ghb-text-sm); line-height:1.55; overflow-wrap:anywhere; }
      .${PREFIX}-switch { position:relative; width:40px; height:22px; flex:none; cursor:pointer; }
      .${PREFIX}-switch input { position:absolute; inset:0; width:100%; height:100%; margin:0; opacity:0; cursor:pointer; z-index:1; }
      .${PREFIX}-switch i { display:block; width:40px; height:22px; border-radius:11px; background:var(--ghb-bd-strong); position:relative; transition:background var(--ghb-motion-base); }
      .${PREFIX}-switch i::after { content:''; position:absolute; top:3px; left:3px; width:16px; height:16px; border-radius:50%; background:var(--ghb-bg-2); transition:transform var(--ghb-motion-base) var(--ghb-motion-ease); }
      .${PREFIX}-switch input:checked + i { background:var(--ghb-accent); }
      .${PREFIX}-switch input:checked + i::after { transform:translateX(18px); }
      .${PREFIX}-alert { padding:9px 11px; border:1px solid var(--ghb-bd); border-left:3px solid var(--ghb-info); border-radius:var(--ghb-radius-sm); background:var(--ghb-bg-2); color:var(--ghb-fg-2); font-size:var(--ghb-text-sm); line-height:1.6; }
      .${PREFIX}-alert.${PREFIX}-alert-warn { border-left-color:var(--ghb-warn); }
      .${PREFIX}-about-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:var(--ghb-space-2); margin-top:var(--ghb-space-3); }
      .${PREFIX}-about-card { min-width:0; padding:10px 11px; border:1px solid var(--ghb-bd); border-radius:var(--ghb-radius-md); background:var(--ghb-bg-2); }
      .${PREFIX}-about-card span { display:block; color:var(--ghb-fg-3); font-size:var(--ghb-text-xs); }
      .${PREFIX}-about-card b { display:block; margin-top:4px; color:var(--ghb-fg); font-size:var(--ghb-text-sm); overflow-wrap:anywhere; }
      .${PREFIX}-license { margin-top:var(--ghb-space-3); padding:12px 13px; border:1px solid var(--ghb-bd); border-radius:var(--ghb-radius-sm); background:var(--ghb-bg-2); color:var(--ghb-fg-2); font-size:var(--ghb-text-sm); line-height:1.7; }
      .${PREFIX}-license a { display:inline-block; margin-top:4px; color:var(--ghb-accent); }
      .${PREFIX}-mono { font-family:var(--ghb-mono); color:var(--ghb-fg); }
      .${PREFIX}-foot { display:flex; align-items:center; gap:var(--ghb-space-2); padding:12px 16px; border-top:1px solid var(--ghb-bd-2); background:var(--ghb-bg-2); flex:none; }
      .${PREFIX}-foot [data-status] { flex:1; min-width:0; color:var(--ghb-fg-2); font-size:var(--ghb-text-sm); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      .${PREFIX}-dirty { color:var(--ghb-warn); font-size:var(--ghb-text-xs); white-space:nowrap; }
      .${PREFIX}-btn { display:inline-flex; align-items:center; justify-content:center; gap:6px; min-height:32px; padding:5px 11px; border:1px solid var(--ghb-bd-strong); border-radius:var(--ghb-radius-sm); background:var(--ghb-bg-3); color:var(--ghb-fg); font-size:var(--ghb-text-sm); cursor:pointer; white-space:nowrap; transition:background var(--ghb-motion-fast),border-color var(--ghb-motion-fast),color var(--ghb-motion-fast),opacity var(--ghb-motion-fast); }
      .${PREFIX}-btn:hover { background:var(--ghb-bd); border-color:var(--ghb-fg-3); }
      .${PREFIX}-btn[disabled],.${PREFIX}-btn[aria-disabled="true"] { opacity:.5; cursor:not-allowed; pointer-events:none; }
      .${PREFIX}-btn.${PREFIX}-primary { border-color:var(--ghb-accent); background:var(--ghb-accent); color:var(--ghb-accent-fg); }
      .${PREFIX}-btn.${PREFIX}-primary:hover { border-color:var(--ghb-accent-2); background:var(--ghb-accent-2); }
      #${PREFIX}-toasts { position:fixed; z-index:var(--ghb-z-toast); left:50%; bottom:24px; display:flex; flex-direction:column; align-items:center; gap:8px; max-width:min(560px,calc(100vw - 32px)); transform:translateX(-50%); pointer-events:none; }
      .${PREFIX}-toast { display:flex; align-items:center; gap:8px; max-width:100%; padding:9px 13px; border:1px solid var(--ghb-bd); border-radius:var(--ghb-radius-md); background:var(--ghb-bg-3); color:var(--ghb-fg); box-shadow:var(--ghb-shadow-sm); font-size:var(--ghb-text-sm); opacity:0; transform:translateY(10px); transition:opacity var(--ghb-motion-base),transform var(--ghb-motion-base) var(--ghb-motion-ease); }
      .${PREFIX}-toast::before { content:''; width:7px; height:7px; flex:none; border-radius:50%; background:var(--ghb-info); }
      .${PREFIX}-toast.${PREFIX}-ok { border-color:var(--ghb-good); }
      .${PREFIX}-toast.${PREFIX}-ok::before { background:var(--ghb-good); }
      .${PREFIX}-toast.${PREFIX}-err { border-color:var(--ghb-bad); }
      .${PREFIX}-toast.${PREFIX}-err::before { background:var(--ghb-bad); }
      .${PREFIX}-toast.${PREFIX}-show { opacity:1; transform:none; }
      .${PREFIX}-comment-copy { display:inline-flex; margin-top:6px; padding:2px 8px; border:1px solid var(--ghb-bd-strong); border-radius:var(--ghb-radius-sm); background:transparent; color:var(--ghb-fg-2); font:500 11px/1.4 var(--ghb-font); cursor:pointer; }
      .${PREFIX}-latex-raw { display:inline; margin:0 2px; padding:1px 4px; border:1px dashed var(--ghb-accent); border-radius:4px; background:var(--ghb-bg-2); color:var(--ghb-accent); font:12px/1.5 var(--ghb-mono); cursor:copy; }
      .${PREFIX}-login-tip { position:fixed; z-index:2147483003; top:64px; left:50%; transform:translateX(-50%); border:1px solid var(--ghb-accent); border-radius:var(--ghb-radius-md); background:var(--ghb-bg); color:var(--ghb-fg); padding:9px 16px; font:13px/1.5 var(--ghb-font); cursor:pointer; }
      .${PREFIX}-scope :where(button,input,a,[tabindex]):focus-visible { outline:2px solid var(--ghb-focus); outline-offset:2px; }
      .${PREFIX}-scope .${PREFIX}-switch input:focus-visible + i { box-shadow:var(--ghb-focus-ring); }
      @media (pointer:coarse) { .${PREFIX}-btn,.${PREFIX}-icon,.${PREFIX}-tab { min-height:44px; } .${PREFIX}-icon { width:44px; height:44px; } }
      @media (prefers-reduced-motion: reduce) { .${PREFIX}-scope *, .${PREFIX}-scope *::before, .${PREFIX}-scope *::after { animation-duration:.01ms!important; animation-iteration-count:1!important; transition-duration:.01ms!important; scroll-behavior:auto!important; } }
      @media (max-width:640px) { .${PREFIX}-kpis { grid-template-columns:repeat(2,minmax(0,1fr)); } .${PREFIX}-about-grid { grid-template-columns:1fr; } }
      @media (max-width:520px) { #${PREFIX}-panel { width:calc(100vw - 20px); max-height:88vh; border-radius:12px; } .${PREFIX}-head { padding:12px 14px; } .${PREFIX}-section { padding:12px 14px; } .${PREFIX}-foot { padding:10px 14px; flex-wrap:wrap; } .${PREFIX}-overview { padding:14px; } .${PREFIX}-quick-actions .${PREFIX}-btn { flex:1 1 calc(50% - var(--ghb-space-2)); } .${PREFIX}-kpi strong { font-size:17px; } }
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
      const button = ensureExportButton();
      if (button) exportArticle(button);
      else toast('文章标题尚未出现，请稍后再试', 'err');
    });
  }
})();
