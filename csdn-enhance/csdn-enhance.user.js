// ==UserScript==
// @name         CSDN 阅读增强助手
// @namespace    js-hub/csdn-enhance
// @version      1.0.4
// @description  CSDN 全站轻量增强：净化、阅读版式、侧栏/工具栏控制、复制/评论/图片/LaTeX 工具、登录守卫、外链直达和 Markdown 导出。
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
// @grant        GM_registerMenuCommand
// @grant        GM_setClipboard
// @noframes
// @run-at       document-start
// ==/UserScript==

(() => {
  'use strict';

  /*
   * Architecture:
   * L1 config / selectors / defaults
   * L2 pure domain functions: page routing, URL safety, LaTeX extraction, Markdown cleanup
   * L3 adapters: storage, clipboard, DOM, export
   * L4 state: validated settings + runtime diagnostics
   * L5 capabilities: purifier, reading tools, media tools, exporter, panel
   * L6 lifecycle: one MutationObserver + explicit route sync
   */

  const META = Object.freeze({
    id: 'csdn-enhance',
    name: 'CSDN 阅读增强助手',
    version: '1.0.4',
    namespace: 'js-hub/csdn-enhance',
    license: 'MIT',
    repository: 'https://github.com/EFate/js-hub'
  });
  const VERSION = '1.0.4';
  const PREFIX = 'cse';
  const KEYS = Object.freeze({
    settings: `${META.id}.settings.v1`
  });
  const LIMITS = Object.freeze({
    scanDelay: 120,
    maxWait: 720,
    toast: 2200
  });
  const DEFAULT_SETTINGS = Object.freeze({
    enabled: true,
    cleaner: true,
    focusLayout: true,
    compactToolbar: false,
    keepSidebar: true,
    hideLeftBlogAside: false,
    hideLeftNav: false,
    hideRightDirectory: false,
    hideComments: false,
    hideBottomToolbar: false,
    hideBottomRecommend: false,
    hideAiToolbar: false,
    autoExpand: true,
    expandComments: true,
    copyTools: true,
    commentCopy: true,
    mediaTools: true,
    loginGuard: true,
    searchWatermark: true,
    resourceExpand: true,
    resourceSidebarClean: true,
    redirectLinks: true,
    exportMarkdown: true
  });
  const FEATURE_LABELS = Object.freeze({
    cleaner: ['界面净化', '隐藏广告、登录提示和无关推荐'],
    focusLayout: ['专注版式', '收窄噪声并稳定正文阅读宽度'],
    compactToolbar: ['精简工具栏', '关闭不受欢迎的顶部促销与创作入口'],
    keepSidebar: ['保留阅读侧栏', '保留作者、目录等阅读相关侧栏'],
    hideLeftBlogAside: ['隐藏左侧博客信息', '关闭文章左侧的作者博客卡片'],
    hideLeftNav: ['隐藏左侧导航', '关闭文章左侧的站点导航'],
    hideRightDirectory: ['隐藏右侧目录', '关闭文章右侧目录与推荐栏'],
    hideComments: ['隐藏评论区', '关闭文章底部评论区域'],
    hideBottomToolbar: ['隐藏底部工具栏', '关闭底部悬浮操作栏'],
    hideBottomRecommend: ['隐藏底部推荐', '关闭文章底部推荐内容'],
    hideAiToolbar: ['隐藏 AI 伴读', '关闭底部与侧边 AI 入口'],
    autoExpand: ['自动展开', '展开全文与折叠代码块，尊重手动收起'],
    expandComments: ['展开评论', '自动展开评论与回复，保留评论内容'],
    copyTools: ['复制恢复', '恢复正文划选与代码复制按钮'],
    commentCopy: ['复制评论', '为每条评论添加轻量复制按钮'],
    mediaTools: ['原图 / LaTeX', '预览原图并复制公式源文本'],
    loginGuard: ['登录守卫', '阻止非主动的登录页跳转并保留手动登录'],
    searchWatermark: ['搜索水印', '清理 C 知道搜索页遮罩'],
    resourceExpand: ['展开资源介绍', '资源页自动展开完整介绍'],
    resourceSidebarClean: ['资源侧栏净化', '隐藏资源页推荐、用户信息与悬浮栏'],
    redirectLinks: ['外链直达', '跳过 link.csdn.net 中转页'],
    exportMarkdown: ['Markdown 导出', '把当前文章转换为本地 .md 文件']
  });
  const CLEANER_GROUPS = Object.freeze({
    common: [
      '.toolbar-advert', '.toolbar-adver-btn', '.toolbar-creative-mp',
      '#csdn-toolbar .icon-fire', '#marketingBox', '.simple-ad-slot', '.simple-ad-slot-right',
      '#dmp_ad_58', '#footerRightAds', '#recommendNps', '.csdn-side-toolbar',
      '.toolbar-btn-vip', '.member.slide-box', '.kp_bos_swiper',
      '.csdn-shop-window-common', '#csdn-shop-window', '#csdn-shop-window-top',
      '.csdn-new-user-gift-bubble', '.toolbar-notice-bubble', '.msg-bubble',
      '.passport-login-container', '.passport-login-mark', '.passport-login-tip-container',
      '.login-mark', '#passportbox', '.hide-article-box', '.hide-article-pos',
      '.blog-footer-bottom', '.bottom-pub-footer', '.article-copyright'
    ],
    article: [
      '.aside-box-footer', '#asideHotArticle', '#asideNewComments', '#asideNewNps',
      '#asideSearchArticle', '#blogColumnPayAdvert', '#recommendNps', '#asideWriteGuide',
      '.sidetool-writeguide-box', '.recommend-box', '.recommend-item-box',
      '.run-box', '.runner-box', '.course-card', '.simple-blue-card', '.ai-abstract-box',
      '.blog_tip_box', '.mediav_ad', '.recommend-ad-box', '.postTime',
      '.reward-user-box', '.shareSuggest', '.template-box', '.triplet-prompt',
      '.recommend-tit-mod', '.tool-active-list', '#treeSkill', '.swiper-slide-box-remuneration'
    ],
    sidebar: [
      '#addAdBox', '.recommend-top-adbox', '.indexSuperise', '#recommendAdBox',
      '.programmer1Box', '.programmer2Box', '.programmer3Box', '.programmer4Box',
      '.blog-expert-recommend-box', '.recommend-recommend-box', '.meau-gotop-box',
      '.to-reward', '.sidecolumn-deepseek', '.gitcode-qc-right-box', '#blogAiChat',
      '.sidetool-writeguide-box'
    ],
    modal: [
      '#csdn-redpack', '.csdn-redpack-lottery-btn-box', '.csdn-highschool-window',
      '.leftPop', '.totast-box', '.fouce_close_btn', '.toolbar-btns .msg-bubble'
    ],
    comment: ['.comment-sofa-flag']
  });
  const ARTICLE_LAYOUT_SELECTORS = Object.freeze({
    hideLeftBlogAside: ['aside.blog_container_aside'],
    hideLeftNav: ['aside.layout-sidebar-aside'],
    hideRightDirectory: ['#rightAsideConcision', '#rightAside', '.recommend-right_aside'],
    hideComments: ['#comment'],
    hideBottomToolbar: ['#toolBarBox', '#simple-sticky-userbar'],
    hideBottomRecommend: ['.recommend-box', '.more-article', '.article-show-more', '.recommend-card-box'],
    hideAiToolbar: ['.runner-box', '[class*="Container_"]:has([class^="chatMain"])', '#blogAiChat']
  });
  const RESOURCE_SEARCH_SELECTORS = Object.freeze({
    resourceRecommend: ['#recommend', '.layout-right', '.csdn-side-toolbar'],
    resourceIntro: ['.resource-desc', 'label.unfold-font'],
    searchMask: ['.cknow-mask', '.mask-cover', '.mask-cover-img', '[class*="maskCover"]']
  });
  const SCAN_TRIGGER_SELECTOR = [
    '#articleContentId', 'h1.title-article', '#article_content', '#content_views',
    'pre.set-code-hide', '.hljs-button', 'img.mathcode', 'img[src*="latex"]',
    '.imgViewDom', '.img-preview-opt-box', '.toc', '.article-copyright',
    '.comment-box', '.comment-list-box', '.new-opt-box', '.hljs-button',
    '.passport-login-container', '.login-mark', '.cknow-mask', '.mask-cover'
  ].join(',');

  /** @type {HTMLElement | null} */
  let earlyStyle = null;
  /** @type {HTMLElement | null} */
  let runtimeStyle = null;
  /** @type {HTMLElement | null} */
  let uiRoot = null;
  /** @type {MutationObserver | null} */
  let observer = null;
  let scanTimer = 0;
  let scanFirstAt = 0;
  let scanDirty = false;
  let scanning = false;
  let autoExpanded = new WeakSet();
  let titleHost = null;
  let lastRouteKey = '';
  let panelOpen = false;
  let lastFocus = null;
  let toastTimer = 0;
  let routeSyncBound = false;
  let scanInvocationId = 0;

  const state = {
    settings: readSettings(),
    runtime: {
      status: 'idle',
      route: getRoute(),
      cleaned: 0,
      expanded: 0,
      exportReady: false,
      lastError: ''
    }
  };

  const SCRIPT_ICON = String.raw`<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" aria-hidden="true"><rect x="1.5" y="1.5" width="29" height="29" rx="9" fill="#080d10" stroke="#263641" stroke-width="1"/><g fill="none" stroke="#5bd68f" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 7.5h8l3 3v3M9 7.5v17h14v-9"/><path d="M12 12h6M12 16h7M12 20h5"/><path d="M18.5 14.5l2.5 2.5-2.5 2.5M21 17h5"/></g></svg>`;
  const iconBook = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5V5.5Z"/><path d="M4 18.5A2.5 2.5 0 0 1 6.5 16H20M8 7h8M8 11h8"/></svg>';
  const iconGlobe = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18"/></svg>';
  const iconGear = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-2.83 2.83-.06-.06a1.7 1.7 0 0 0-1.88-.34 1.7 1.7 0 0 0-1 1.55V21h-4v-.09A1.7 1.7 0 0 0 9 19.37a1.7 1.7 0 0 0-1.88.34l-.06.06-2.83-2.83.06-.06A1.7 1.7 0 0 0 4.63 15H4.54v-4h.09A1.7 1.7 0 0 0 6.63 10a1.7 1.7 0 0 0-.34-1.88l-.06-.06 2.83-2.83.06.06A1.7 1.7 0 0 0 11 5.63V5.55h4v.09A1.7 1.7 0 0 0 12 7.63a1.7 1.7 0 0 0 1.88-.34l.06-.06 2.83 2.83-.06.06A1.7 1.7 0 0 0 16.37 10h.09v4h-.09a1.7 1.7 0 0 0-1.55 1Z"/></svg>';

  const COMMON_PURIFIER_SELECTORS = [...CLEANER_GROUPS.common, ...CLEANER_GROUPS.modal];
  const ARTICLE_PURIFIER_SELECTORS = [...CLEANER_GROUPS.common, ...CLEANER_GROUPS.article, ...CLEANER_GROUPS.modal, ...CLEANER_GROUPS.comment];
  const RESOURCE_PURIFIER_SELECTORS = [...CLEANER_GROUPS.common, ...CLEANER_GROUPS.sidebar, ...CLEANER_GROUPS.modal];
  const COMMON_PURIFIER_CSS = `:where(${COMMON_PURIFIER_SELECTORS.join(',')}) { display: none !important; }`;
  const ARTICLE_PURIFIER_CSS = `:where(${ARTICLE_PURIFIER_SELECTORS.join(',')}) { display: none !important; }`;
  const RESOURCE_PURIFIER_CSS = `:where(${RESOURCE_PURIFIER_SELECTORS.join(',')}) { display: none !important; }`;
  const FOCUS_CSS = String.raw`
    :is(#mainBox, .container > main, main .blog-content-box) { max-width: 1120px !important; }
    :is(main, #mainBox) { margin-left: auto !important; margin-right: auto !important; }
    :is(#article_content, #content_views) { max-width: 920px !important; margin-left: auto !important; margin-right: auto !important; }
    :is(#article_content, #content_views) :is(img, video, table, pre, .table-box) { max-width: 100% !important; }
  `;
  const EXPAND_CSS = String.raw`
    pre.set-code-hide, .article_content, .user-article.user-article-hide { height: auto !important; overflow: visible !important; }
    pre.set-code-hide .hide-preCode-box { display: none !important; }
    pre { max-height: none !important; }
    .comment-list-box { max-height: none !important; }
  `;
  const COPY_CSS = String.raw`
    :is(#content_views, #content_views pre, #content_views pre code, #content_views article) {
      user-select: text !important; -webkit-user-select: text !important;
    }
    .article-copyright { display: none !important; }
  `;
  const LOGIN_CSS = String.raw`
    .login-mark, .login-box, .passport-login-container { display: none !important; }
  `;
  const SEARCH_CSS = String.raw`
    :is(.cknow-mask, .mask-cover, .mask-cover-img, [class*="maskCover"]) { display: none !important; }
  `;
  const SIDEBAR_CSS = String.raw`
    :is(.blog_container_aside, #rightAside, .recommend-right, .recommend-right_aside) { display: block !important; }
    :is(#mainBox, .container > main) { min-width: 0 !important; }
  `;
  const ARTICLE_LAYOUT_CSS = Object.freeze({
    hideLeftBlogAside: 'aside.blog_container_aside { display: none !important; }',
    hideLeftNav: 'aside.layout-sidebar-aside { display: none !important; }',
    hideRightDirectory: ':is(#rightAsideConcision, #rightAside, .recommend-right_aside) { display: none !important; }',
    hideComments: '#comment { display: none !important; }',
    hideBottomToolbar: ':is(#toolBarBox, #simple-sticky-userbar) { display: none !important; }',
    hideBottomRecommend: ':is(.more-article, .article-show-more, .recommend-card-box) { display: none !important; }',
    hideAiToolbar: ':is(.runner-box, #blogAiChat, [class*="Container_"]:has([class^="chatMain"])) { display: none !important; }'
  });
  const TOOLBAR_CSS = String.raw`
    :is(.toolbar-btn-vip, .toolbar-btn-mp, .toolbar-btn-collect, .toolbar-btn-write,
        .toolbar-subMenu-box, .toolbar-menus > li[title*="课程"], .toolbar-menus > li[title*="插件"],
        .toolbar-menus > li[title*="认证"], .sidetool-writeguide-box) { display: none !important; }
  `;
  const RESOURCE_CSS = Object.freeze({
    resourceSidebarClean: ':is(#recommend, .layout-right, .csdn-side-toolbar) { display: none !important; }',
    resourceExpand: '.resource-desc { max-height: none !important; overflow: visible !important; } label.unfold-font { display: none !important; }'
  });
  const RESOURCE_ATTR_CSS = String.raw`
    [data-cse-resource-hidden="1"] { display: none !important; }
    [data-cse-resource-label="1"] { display: none !important; }
  `;
  const HOST_CSS = String.raw`
    #${PREFIX}-export-button {
      display: inline-flex; align-items: center; justify-content: center;
      min-height: 30px; padding: 4px 11px; margin-left: 10px;
      border: 1px solid var(--button-default-borderColor-rest, #506575); border-radius: 7px;
      background: var(--button-default-bgColor-rest, #17242e); color: var(--button-default-fgColor-rest, #e9eef2);
      font: 600 12px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei UI",sans-serif;
      cursor: pointer; vertical-align: middle;
    }
    #${PREFIX}-export-button:hover { border-color: var(--ghb-accent, #5bd68f); color: var(--ghb-accent, #5bd68f); }
    #${PREFIX}-export-button:focus-visible { outline: 2px solid #5bd68f; outline-offset: 2px; }
    .${PREFIX}-formula-copy {
      display: inline; margin: 0 2px; padding: 1px 4px; border: 1px dashed #8ab4f8; border-radius: 4px;
      background: #f3f8ff; color: #0b4f9c; font: 12px/1.5 "Cascadia Code",Consolas,monospace;
      cursor: copy; user-select: text !important;
    }
    .${PREFIX}-comment-copy {
      display: inline-flex; align-items: center; justify-content: center;
      min-height: 24px; padding: 2px 8px; margin-top: 6px;
      border: 1px solid var(--button-default-borderColor-rest, #506575); border-radius: 6px;
      background: transparent; color: var(--button-default-fgColor-rest, #a3b1bb);
      font: 500 11px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei UI",sans-serif;
      cursor: pointer;
    }
    .${PREFIX}-comment-copy:hover { color: var(--ghb-accent, #5bd68f); border-color: var(--ghb-accent, #5bd68f); }
    @media (prefers-reduced-motion: reduce) { .${PREFIX}-formula-copy { transition: none; } }
  `;
  const UI_CSS = String.raw`
    .${PREFIX}-scope {
      color-scheme: dark;
      --ghb-bg:#0b1014; --ghb-bg-2:#101820; --ghb-bg-3:#17242e;
      --ghb-bd:#263641; --ghb-bd-2:#1b2932; --ghb-bd-strong:#506575;
      --ghb-fg:#e9eef2; --ghb-fg-2:#a3b1bb; --ghb-fg-3:#788892;
      --ghb-accent:#5bd68f; --ghb-accent-2:#3fbd76; --ghb-accent-fg:#07120c;
      --ghb-accent-soft:rgba(91,214,143,.12); --ghb-good:#5bd68f; --ghb-warn:#e5b35b; --ghb-bad:#ff7b72; --ghb-info:#6cb6ff;
      --ghb-focus:#8be9b5; --ghb-focus-ring:0 0 0 3px rgba(91,214,143,.28);
      --ghb-overlay:rgba(0,0,0,.62); --ghb-shadow:0 20px 70px rgba(0,0,0,.42);
      font:13px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei UI","Noto Sans SC",sans-serif;
      color:var(--ghb-fg);
    }
    .${PREFIX}-scope, .${PREFIX}-scope * { box-sizing: border-box; }
    @media (prefers-color-scheme: light) {
      .${PREFIX}-scope:not(.${PREFIX}-dark) {
        color-scheme: light;
        --ghb-bg:#f7faf8; --ghb-bg-2:#fff; --ghb-bg-3:#eef4f1;
        --ghb-bd:#d5e0da; --ghb-bd-2:#e4ece7; --ghb-bd-strong:#7f8e87;
        --ghb-fg:#101820; --ghb-fg-2:#4d5f68; --ghb-fg-3:#5f6f78;
        --ghb-accent:#147a4b; --ghb-accent-2:#0f633d; --ghb-accent-fg:#fff;
        --ghb-accent-soft:rgba(20,122,75,.1); --ghb-good:#1f7a4d; --ghb-warn:#8a5a00; --ghb-bad:#b83c3c; --ghb-info:#1f6fb2;
        --ghb-focus:#147a4b; --ghb-focus-ring:0 0 0 3px rgba(20,122,75,.22);
        --ghb-overlay:rgba(8,18,14,.36); --ghb-shadow:0 20px 60px rgba(16,24,32,.16);
      }
    }
    .${PREFIX}-scope.${PREFIX}-light {
      color-scheme: light;
      --ghb-bg:#f7faf8; --ghb-bg-2:#fff; --ghb-bg-3:#eef4f1;
      --ghb-bd:#d5e0da; --ghb-bd-2:#e4ece7; --ghb-bd-strong:#7f8e87;
      --ghb-fg:#101820; --ghb-fg-2:#4d5f68; --ghb-fg-3:#5f6f78;
      --ghb-accent:#147a4b; --ghb-accent-2:#0f633d; --ghb-accent-fg:#fff;
      --ghb-accent-soft:rgba(20,122,75,.1); --ghb-good:#1f7a4d; --ghb-warn:#8a5a00; --ghb-bad:#b83c3c; --ghb-info:#1f6fb2;
      --ghb-focus:#147a4b; --ghb-focus-ring:0 0 0 3px rgba(20,122,75,.22);
      --ghb-overlay:rgba(8,18,14,.36); --ghb-shadow:0 20px 60px rgba(16,24,32,.16);
    }
    #${PREFIX}-overlay { position:fixed; inset:0; z-index:2147483001; background:var(--ghb-overlay); opacity:0; visibility:hidden; pointer-events:none; transition:opacity .22s,visibility .22s; }
    #${PREFIX}-overlay.${PREFIX}-open { opacity:1; visibility:visible; pointer-events:auto; }
    #${PREFIX}-panel {
      position:fixed; left:50%; top:50%; z-index:2147483002; width:560px; max-width:calc(100vw - 24px);
      max-height:min(84vh,760px); display:flex; flex-direction:column; overflow:hidden;
      background:var(--ghb-bg); border:1px solid var(--ghb-bd); border-radius:14px; box-shadow:var(--ghb-shadow);
      opacity:0; visibility:hidden; transform:translate(-50%,-46%) scale(.98); pointer-events:none;
      transition:opacity .22s,transform .22s cubic-bezier(.4,0,.2,1),visibility .22s;
    }
    #${PREFIX}-panel.${PREFIX}-open { opacity:1; visibility:visible; transform:translate(-50%,-50%) scale(1); pointer-events:auto; }
    .${PREFIX}-head { display:flex; align-items:center; gap:8px; padding:14px 16px; border-bottom:1px solid var(--ghb-bd-2); }
    .${PREFIX}-brand { width:30px; height:30px; display:inline-flex; align-items:center; justify-content:center; color:var(--ghb-accent); flex:none; }
    .${PREFIX}-brand svg { width:24px; height:24px; display:block; }
    .${PREFIX}-title { margin:0; font-size:15px; font-weight:650; }
    .${PREFIX}-ver { padding:1px 7px; border:1px solid var(--ghb-bd); border-radius:999px; color:var(--ghb-fg-2); font-size:11px; }
    .${PREFIX}-spacer { flex:1; }
    .${PREFIX}-tabs { display:flex; overflow-x:auto; border-bottom:1px solid var(--ghb-bd-2); background:var(--ghb-bg-2); }
    .${PREFIX}-tab { flex:1 0 auto; min-width:82px; min-height:38px; border:0; border-bottom:2px solid transparent; background:transparent; color:var(--ghb-fg-2); cursor:pointer; font:inherit; }
    .${PREFIX}-tab.${PREFIX}-on { color:var(--ghb-fg); border-bottom-color:var(--ghb-accent); font-weight:650; }
    .${PREFIX}-body { flex:1; overflow:auto; min-height:180px; }
    .${PREFIX}-page { display:none; }
    .${PREFIX}-page.${PREFIX}-on { display:block; }
    .${PREFIX}-section { padding:14px 16px; }
    .${PREFIX}-section + .${PREFIX}-section { border-top:1px solid var(--ghb-bd-2); }
    .${PREFIX}-setting { display:flex; align-items:center; gap:16px; min-height:48px; padding:8px 0; }
    .${PREFIX}-setting + .${PREFIX}-setting { border-top:1px solid var(--ghb-bd-2); }
    .${PREFIX}-copy { flex:1; min-width:0; }
    .${PREFIX}-setting-title { color:var(--ghb-fg); }
    .${PREFIX}-setting-desc { color:var(--ghb-fg-2); font-size:12px; line-height:1.55; overflow-wrap:anywhere; }
    .${PREFIX}-kpis { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:8px; margin-top:14px; }
    .${PREFIX}-kpi { min-width:0; padding:11px 12px; border:1px solid var(--ghb-bd); border-radius:10px; background:var(--ghb-bg-2); }
    .${PREFIX}-kpi-label { overflow:hidden; color:var(--ghb-fg-3); font-size:11px; text-overflow:ellipsis; white-space:nowrap; }
    .${PREFIX}-kpi-value { margin-top:4px; overflow:hidden; color:var(--ghb-fg); font:700 19px/1.15 var(--ghb-font, sans-serif); font-variant-numeric:tabular-nums; text-overflow:ellipsis; white-space:nowrap; }
    .${PREFIX}-kpi-meta { color:var(--ghb-fg-2); font-size:11px; }
    .${PREFIX}-btn { display:inline-flex; align-items:center; justify-content:center; min-height:32px; padding:5px 11px; border:1px solid var(--ghb-bd-strong); border-radius:6px; background:var(--ghb-bg-3); color:var(--ghb-fg); font:inherit; font-size:12px; cursor:pointer; }
    .${PREFIX}-btn:hover { border-color:var(--ghb-fg-3); }
    .${PREFIX}-btn.${PREFIX}-primary { border-color:var(--ghb-accent); background:var(--ghb-accent); color:var(--ghb-accent-fg); }
    .${PREFIX}-btn.${PREFIX}-primary:hover { background:var(--ghb-accent-2); }
    .${PREFIX}-icon-btn { width:30px; height:30px; border:0; border-radius:6px; background:transparent; color:var(--ghb-fg-2); cursor:pointer; font-size:18px; }
    .${PREFIX}-icon-btn:hover { background:var(--ghb-bg-3); color:var(--ghb-fg); }
    .${PREFIX}-switch { position:relative; width:40px; height:22px; flex:none; cursor:pointer; }
    .${PREFIX}-switch input { position:absolute; inset:0; width:100%; height:100%; margin:0; opacity:0; cursor:pointer; }
    .${PREFIX}-switch i { display:block; width:40px; height:22px; border-radius:11px; background:var(--ghb-bd-strong); position:relative; }
    .${PREFIX}-switch i::after { content:""; position:absolute; top:3px; left:3px; width:16px; height:16px; border-radius:50%; background:var(--ghb-bg-2); transition:transform .22s; }
    .${PREFIX}-switch input:checked + i { background:var(--ghb-accent); }
    .${PREFIX}-switch input:checked + i::after { transform:translateX(18px); }
    .${PREFIX}-footer { display:flex; justify-content:flex-end; gap:8px; padding:12px 16px; border-top:1px solid var(--ghb-bd-2); background:var(--ghb-bg-2); }
    #${PREFIX}-toasts { position:fixed; left:50%; bottom:24px; z-index:2147483004; display:flex; flex-direction:column; align-items:center; gap:8px; pointer-events:none; transform:translateX(-50%); }
    .${PREFIX}-toast { max-width:min(560px,calc(100vw - 32px)); padding:9px 13px; border:1px solid var(--ghb-bd); border-radius:10px; background:var(--ghb-bg-3); color:var(--ghb-fg); box-shadow:0 8px 24px rgba(0,0,0,.24); font-size:12px; line-height:1.55; overflow-wrap:anywhere; opacity:0; transform:translateY(10px); transition:opacity .22s,transform .22s; }
    .${PREFIX}-toast.${PREFIX}-ok { border-color:var(--ghb-good); }
    .${PREFIX}-toast.${PREFIX}-err { border-color:var(--ghb-bad); }
    .${PREFIX}-toast.${PREFIX}-show { opacity:1; transform:none; }
    .${PREFIX}-scope :where(button,input,textarea,select,a,[tabindex]):focus-visible { outline:2px solid var(--ghb-focus); outline-offset:2px; }
    @media (prefers-reduced-motion: reduce) { .${PREFIX}-scope *, .${PREFIX}-scope *::before, .${PREFIX}-scope *::after { animation-duration:.01ms!important; transition-duration:.01ms!important; } }
    .${PREFIX}-nav-card { display:flex; align-items:center; gap:12px; padding:12px; border:1px solid var(--ghb-bd); border-radius:10px; background:var(--ghb-bg-2); cursor:pointer; text-align:left; width:100%; color:var(--ghb-fg); }
    .${PREFIX}-nav-card:hover { border-color:var(--ghb-accent); }
    .${PREFIX}-nav-card + .${PREFIX}-nav-card { margin-top:8px; }
    .${PREFIX}-nav-icon { width:32px; height:32px; display:flex; align-items:center; justify-content:center; border-radius:8px; background:var(--ghb-bg-3); color:var(--ghb-accent); flex:none; }
    .${PREFIX}-nav-title { font-weight:650; }
    .${PREFIX}-nav-desc { color:var(--ghb-fg-2); font-size:12px; }
    .${PREFIX}-empty { padding:28px 16px; text-align:center; color:var(--ghb-fg-2); font-size:12px; }
    .${PREFIX}-page-tag { display:inline-flex; align-items:center; padding:2px 8px; border-radius:999px; background:var(--ghb-accent-soft); color:var(--ghb-accent); font-size:11px; font-weight:600; }
    @media (max-width:520px) { .${PREFIX}-kpis { grid-template-columns:repeat(2,minmax(0,1fr)); } .${PREFIX}-setting { align-items:flex-start; } .${PREFIX}-scope button { min-height:44px; } }
  `;

  state.settings = readSettings();
  installStartupStyle();
  registerMenu();

  if (document.readyState === 'loading' && !document.body) {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }

  function boot() {
    installStartupStyle();
    if (state.settings.loginGuard) installLoginGuard();
    if (isLinkPage()) {
      tryLinkRedirect();
      return;
    }
    if (!state.settings.enabled) return;
    if (isArticlePage() || isSearchPage() || isResourcePage()) startPage();
  }

  function isCsdnHost(hostname = location.hostname) {
    return hostname === 'csdn.net' || hostname.endsWith('.csdn.net');
  }

  function getRoute() {
    if (isArticlePage()) return 'article';
    if (isLinkPage()) return 'link';
    if (isSearchPage()) return 'search';
    if (isResourcePage()) return 'resource';
    return 'other';
  }

  function isArticlePage(pathname = location.pathname) {
    return isCsdnHost() && /\/article\/details\//.test(pathname);
  }

  function isLinkPage() {
    return location.hostname === 'link.csdn.net';
  }

  function isSearchPage() {
    return isCsdnHost() && (location.hostname === 'so.csdn.net' || location.pathname.startsWith('/so/'));
  }

  function isResourcePage() {
    return isCsdnHost() && (location.hostname === 'download.csdn.net' || location.hostname === 'wenku.csdn.net');
  }

  function normalizeUrl(value, base = location.href) {
    try {
      const url = new URL(String(value || ''), base);
      return /^https?:$/.test(url.protocol) ? url.href : '';
    } catch {
      return '';
    }
  }

  function decodeTarget(raw) {
    let value = String(raw || '').trim();
    for (let i = 0; i < 3 && value; i++) {
      try {
        const next = decodeURIComponent(value);
        if (next === value) break;
        value = next;
      } catch {
        break;
      }
    }
    return normalizeUrl(value);
  }

  function tryLinkRedirect() {
    if (!state.settings.enabled || !state.settings.redirectLinks) return;
    const target = decodeTarget(new URLSearchParams(location.search).get('target'));
    if (!target) return;
    replaceLocation(target);
  }

  function replaceLocation(value) {
    try {
      location.replace(value);
    } catch {
      location.href = value;
    }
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

  function installStartupStyle() {
    if (!state.settings.enabled || !document.documentElement) return;
    let style = document.getElementById(`${PREFIX}-preload-style`);
    if (!style) {
      style = document.createElement('style');
      style.id = `${PREFIX}-preload-style`;
      document.documentElement.appendChild(style);
    }
    style.textContent = buildRuntimeCss();
    earlyStyle = style;
    runtimeStyle = style;
  }

  function installStyle(id, css) {
    if (document.getElementById(id)) return document.getElementById(id);
    const style = document.createElement('style');
    style.id = id;
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);
    return style;
  }

  function startPage() {
    state.runtime.route = getRoute();
    installStartupStyle();
    ensureCleaner();
    if (isArticlePage()) {
      ensureCopyTools();
      ensureCommentCopy();
      ensureMediaTools();
      ensureExportButton();
      ensureExpand();
      ensureComments();
      if (state.settings.loginGuard) installPageLoginGuard();
    }
    if (isSearchPage() && state.settings.searchWatermark) removeSearchMasks();
    if (isResourcePage()) ensureResourceTools();
    startWatcher();
    state.runtime.status = 'ready';
  }

  function ensureCleaner() {
    if (!state.settings.cleaner) { state.runtime.cleaned = 0; return; }
    const groups = [CLEANER_GROUPS.common];
    if (isArticlePage()) groups.push(CLEANER_GROUPS.article, CLEANER_GROUPS.modal, CLEANER_GROUPS.comment);
    if (isResourcePage()) groups.push(CLEANER_GROUPS.sidebar, CLEANER_GROUPS.modal);
    state.runtime.cleaned = countSelectors(groups.flat());
  }

  function countSelectors(selectors) {
    let count = 0;
    for (const selector of selectors) {
      try { count += document.querySelectorAll(selector).length; } catch { /* host selector changed */ }
    }
    return count;
  }

  function ensureCopyTools() {
    if (!state.settings.copyTools) return;
    const content = document.querySelector('#content_views') || document.querySelector('#article_content') || document.body;
    if (!content) return;
    content.querySelectorAll('.hljs-button').forEach((button) => {
      if (button.getAttribute('data-cse-copy') === '1') return;
      button.setAttribute('data-cse-copy', '1');
      button.removeAttribute('onclick');
      button.setAttribute('data-title', '复制代码');
      button.addEventListener('click', (event) => {
        if (!state.settings.copyTools) return;
        event.preventDefault();
        event.stopPropagation();
        const host = button.closest('pre, .opt-box, .hljs') || button.parentElement;
        const codeNode = host?.querySelector('code') || button.parentElement?.querySelector('code');
        const code = codeNode?.innerText || codeNode?.textContent || '';
        copyText(code).then((ok) => {
          button.setAttribute('data-title', ok ? '已复制' : '复制失败');
          setTimeout(() => button.setAttribute('data-title', '复制代码'), 1800);
        });
      });
    });
  }

  function copyText(text) {
    if (!text) return Promise.resolve(false);
    if (typeof GM_setClipboard === 'function') {
      try { GM_setClipboard(text, 'text'); return Promise.resolve(true); } catch { /* fall through */ }
    }
    if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text).then(() => true).catch(() => legacyCopy(text));
    return Promise.resolve(legacyCopy(text));
  }

  function syncCopySelection() {
    document.querySelectorAll('#content_views, #article_content').forEach((content) => {
      if (!(content instanceof HTMLElement)) return;
      if (state.settings.copyTools) {
        content.style.setProperty('user-select', 'text', 'important');
        content.style.setProperty('-webkit-user-select', 'text', 'important');
      } else {
        content.style.removeProperty('user-select');
        content.style.removeProperty('-webkit-user-select');
      }
    });
  }

  function legacyCopy(text) {
    let area = null;
    try {
      area = document.createElement('textarea');
      area.value = text;
      area.readOnly = true;
      area.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      return !!ok;
    } catch {
      return false;
    } finally {
      area?.remove();
    }
  }

  function ensureMediaTools() {
    if (!state.settings.mediaTools) return;
    document.querySelectorAll('img.mathcode, img[src*="latex"], img[data-original*="latex"]').forEach((img) => {
      if (img.dataset.cseFormula === '1') return;
      img.dataset.cseFormula = '1';
      img.addEventListener('click', (event) => {
        if (!state.settings.mediaTools) return;
        const latex = extractLatex(img);
        if (!latex) return;
        event.preventDefault();
        event.stopPropagation();
        copyText(latex).then((ok) => toast(ok ? '已复制 LaTeX 原文' : 'LaTeX 复制失败', ok ? 'ok' : 'err'));
      }, true);
    });
  }

  function looksLikeLatex(value) {
    return /\\[A-Za-z]+|[_^]\{|[{}][^}]*\\[A-Za-z]+/.test(String(value || ''));
  }

  function decodeEntities(value) {
    const text = String(value || '').trim();
    if (!text.includes('&')) return text;
    const node = document.createElement('textarea');
    node.innerHTML = text.replace(/</g, '&lt;');
    return node.value.replace(/\u00a0/g, ' ').trim();
  }

  function extractUrlParam(raw, names) {
    if (!raw) return '';
    try {
      const url = new URL(raw, location.href);
      for (const name of names) {
        const found = url.searchParams.get(name);
        if (found) return decodeEntities(found);
      }
      return '';
    } catch {
      return '';
    }
  }

  function extractLatex(img) {
    if (!img) return '';
    const alt = img.getAttribute('alt') || '';
    if (alt.trim() && (img.classList.contains('mathcode') || looksLikeLatex(alt))) return decodeEntities(alt);
    for (const key of ['data-tex', 'data-latex', 'title']) {
      const value = img.getAttribute(key) || '';
      if (value && looksLikeLatex(value)) return decodeEntities(value);
    }
    return extractUrlParam(img.getAttribute('src') || '', ['tex', 'latex', 'formula', 'text']);
  }

  function ensureExpand() {
    if (!state.settings.autoExpand) return;
    let expandedNow = 0;
    document.querySelectorAll('pre.set-code-hide').forEach((pre) => {
      if (autoExpanded.has(pre) || pre.dataset.cseUserCollapsed === '1') return;
      autoExpanded.add(pre);
      const button = pre.querySelector('.hide-preCode-bt, .hide-preCode-box button, .read-more');
      if (button) {
        button.click();
        expandedNow++;
      }
      pre.classList.remove('set-code-hide');
    });
    state.runtime.expanded += expandedNow;
  }

  function ensureComments() {
    if (!state.settings.expandComments) return;
    document.querySelectorAll('.comment-list-box').forEach((box) => {
      box.style.maxHeight = 'none';
    });
    document.querySelectorAll('#btnMoreComment, .btn-readmore, .btn-read-reply').forEach((button) => {
      if (button.dataset.cseExpanded === '1') return;
      button.dataset.cseExpanded = '1';
      try { button.click(); } catch { /* host changed */ }
    });
  }

  function syncCommentCopyVisibility() {
    document.querySelectorAll(`.${PREFIX}-comment-copy`).forEach((node) => {
      node.hidden = !state.settings.commentCopy;
    });
  }

  function ensureCommentCopy() {
    if (!state.settings.commentCopy) return;
    document.querySelectorAll('.comment-box').forEach((box) => {
      if (box.dataset.cseCommentCopy === '1') return;
      box.dataset.cseCommentCopy = '1';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `${PREFIX}-comment-copy`;
      button.textContent = '复制评论';
      button.title = '复制这条评论';
      button.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        const text = box.querySelector('.new-comment, .comment-content, .comment')?.textContent?.trim() || '';
        copyText(text).then((ok) => {
          button.textContent = ok ? '已复制' : '复制失败';
          setTimeout(() => { button.textContent = '复制评论'; }, 1600);
        });
      });
      box.appendChild(button);
    });
  }

  function removeSearchMasks() {
    document.querySelectorAll('.cknow-mask, .mask-cover, .mask-cover-img, [class*="maskCover"]').forEach((node) => node.remove());
  }

  function ensureResourceTools() {
    if (state.settings.resourceSidebarClean) {
      document.querySelectorAll('#recommend, .layout-right, .csdn-side-toolbar').forEach((node) => node.setAttribute('data-cse-resource-hidden', '1'));
    } else {
      document.querySelectorAll('[data-cse-resource-hidden="1"]').forEach((node) => node.removeAttribute('data-cse-resource-hidden'));
    }
    if (state.settings.resourceExpand) {
      document.querySelectorAll('.resource-desc').forEach((node) => {
        if (!node.dataset.cseResourceExpanded) {
          node.dataset.cseResourceExpanded = node.style.maxHeight || '__none__';
        }
        node.style.maxHeight = 'none';
        node.style.overflow = 'visible';
      });
      document.querySelectorAll('label.unfold-font').forEach((node) => {
        node.dataset.cseResourceLabel = '1';
        node.hidden = true;
      });
    } else {
      document.querySelectorAll('[data-cse-resource-label="1"]').forEach((node) => {
        node.hidden = false;
        delete node.dataset.cseResourceLabel;
      });
      document.querySelectorAll('[data-cse-resource-expanded]').forEach((node) => {
        const original = node.dataset.cseResourceExpanded;
        if (original && original !== '__none__') node.style.maxHeight = original;
        else node.style.removeProperty('max-height');
        node.style.removeProperty('overflow');
        delete node.dataset.cseResourceExpanded;
      });
    }
  }

  function installLoginGuard() {
    if (window.__cseLoginGuard) return;
    window.__cseLoginGuard = true;
    document.addEventListener('click', (event) => {
      const target = event.target;
      if (target instanceof Element && target.closest('a[href*="passport.csdn.net"]')) {
        try { GM_setValue('csdnEnhance.manualLoginAt', Date.now()); } catch { /* storage unavailable */ }
      }
    }, true);
  }

  function installPageLoginGuard() {
    if (window.__csePageLoginGuard || !window.navigation?.addEventListener) return;
    window.__csePageLoginGuard = true;
    window.navigation.addEventListener('navigate', (event) => {
      if (!state.settings.loginGuard || event.userInitiated) return;
      const destination = event.destination?.url || '';
      if (!/^https?:\/\/passport\.csdn\.net\//.test(destination)) return;
      event.preventDefault();
      toast('已拦截自动登录跳转；可手动点击登录入口', 'err');
    });
  }

  function findTitleHost() {
    const title = document.querySelector('#articleContentId, h1.title-article, .article-title-box h1');
    if (!title) return null;
    return title.parentElement || title;
  }

  function routeLabel(route) {
    return route === 'article' ? 'CSDN 文章页'
      : route === 'search' ? 'CSDN 搜索页'
        : route === 'resource' ? 'CSDN 资源页'
          : route === 'link' ? 'CSDN 中转页' : '其他 CSDN 页面';
  }

  function getTitle() {
    const title = document.querySelector('#articleContentId, h1.title-article, .article-title-box h1');
    return (title?.textContent || document.title.replace(/\s*-\s*CSDN.*$/i, '')).trim() || 'CSDN article';
  }

  function ensureExportButton() {
    if (!state.settings.exportMarkdown) {
      document.getElementById(`${PREFIX}-export-button`)?.remove();
      state.runtime.exportReady = false;
      return;
    }
    if (!isArticlePage()) return;
    const host = findTitleHost();
    if (!host) return;
    if (titleHost !== host) { titleHost = host; }
    let button = document.getElementById(`${PREFIX}-export-button`);
    if (!button || !button.isConnected) {
      button = document.createElement('button');
      button.id = `${PREFIX}-export-button`;
      button.type = 'button';
      button.textContent = '导出 MD';
      button.title = '将当前文章导出为 Markdown';
      button.addEventListener('click', () => exportMarkdown(button));
      host.insertAdjacentElement('afterend', button);
    }
    state.runtime.exportReady = true;
  }

  function exportMarkdown(button) {
    const original = button.textContent;
    button.disabled = true;
    button.textContent = '转换中…';
    try {
      const content = document.querySelector('#article_content, #content_views');
      if (!content) throw new Error('未找到文章正文');
      const markdown = buildMarkdown(content, getTitle());
      const safeTitle = sanitizeFilename(getTitle());
      downloadText(`${safeTitle}.md`, markdown);
      toast('Markdown 已导出', 'ok');
    } catch (error) {
      state.runtime.lastError = error.message || '导出失败';
      toast(`导出失败：${state.runtime.lastError}`, 'err');
    } finally {
      button.disabled = false;
      button.textContent = original;
    }
  }

  function sanitizeFilename(value) {
    return String(value || 'CSDN article').replace(/[\\/:*?"<>|\r\n]+/g, '_').replace(/\s+/g, ' ').trim().slice(0, 120) || 'CSDN article';
  }

  function downloadText(filename, content) {
    if (typeof URL.createObjectURL !== 'function') throw new Error('当前浏览器不支持对象 URL 下载');
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => {
      if (typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url);
    }, 1000);
  }

  function htmlToMarkdown(root) {
    const clone = root.cloneNode(true);
    clone.querySelectorAll('style,script,iframe,noscript,button,input,select,textarea,.hide-preCode-box,.hljs-button,.toc,#main-toc,#hr-toc,[id*="-toc"]').forEach((node) => node.remove());
    clone.querySelectorAll('img').forEach((img) => {
      const src = normalizeUrl(img.getAttribute('src') || img.getAttribute('data-src') || '');
      if (src) img.setAttribute('src', src);
      img.removeAttribute('srcset');
    });
    clone.querySelectorAll('a').forEach((link) => {
      const href = normalizeUrl(link.getAttribute('href') || '');
      if (href) link.setAttribute('href', href);
    });
    const inline = (node) => {
      if (node.nodeType === 3) return node.textContent.replace(/\s+/g, ' ');
      if (node.nodeType !== 1) return '';
      const tag = node.tagName.toLowerCase();
      if (tag === 'br') return '\n';
      if (tag === 'img') {
        const src = node.getAttribute('src') || '';
        if (!src) return '';
        if (node.classList.contains('mathcode')) {
          const latex = extractLatex(node);
          if (latex) return '$' + latex.replace(/\$/g, '\\$') + '$';
        }
        return `![${(node.getAttribute('alt') || '').replace(/[\[\]]/g, '\\$&')}](${src})`;
      }
      if (tag === 'a') {
        const label = inlineChildren(node).trim();
        const href = node.getAttribute('href') || '';
        return href && label ? `[${label.replace(/[\[\]]/g, '\\$&')}](${href})` : label;
      }
      if (tag === 'code') {
        const code = node.textContent.replace(/`/g, '\\`');
        const ticks = node.textContent.includes('`') ? '``' : '`';
        return ticks + code + ticks;
      }
      const content = inlineChildren(node);
      if (tag === 'strong' || tag === 'b') return content.trim() ? `**${content.trim()}**` : content;
      if (tag === 'em' || tag === 'i') return content.trim() ? `*${content.trim()}*` : content;
      return content;
    };
    const inlineChildren = (node) => Array.from(node.childNodes).map((child) => inline(child)).join('');
    const indentBlock = (text) => text.split('\n').map((line) => '> ' + line).join('\n');
    const renderNode = (node) => {
      if (node.nodeType === 3) return node.textContent.replace(/\s+/g, ' ');
      if (node.nodeType !== 1) return '';
      const tag = node.tagName.toLowerCase();
      if (/^h[1-6]$/.test(tag)) {
        const text = inlineChildren(node).trim();
        return text ? `\n${'#'.repeat(Number(tag[1]))} ${text}\n` : '';
      }
      if (tag === 'pre') {
        const code = node.textContent.replace(/\n+$/, '');
        const lang = node.querySelector('code')?.className.match(/language-([^\s]+)/)?.[1] || '';
        return `\n\`\`\`${lang}\n${code}\n\`\`\`\n`;
      }
      if (tag === 'table') {
        const rows = Array.from(node.querySelectorAll('tr'));
        if (!rows.length) return '';
        const formatRow = (row) => Array.from(row.children)
          .map((cell) => inlineChildren(cell).trim().replace(/\|/g, '\\|')).join(' | ');
        const head = formatRow(rows[0]);
        const separator = Array.from(rows[0].children).map(() => '---').join(' | ');
        const body = rows.slice(1).map(formatRow);
        return `\n| ${head} |\n| ${separator} |\n${body.map((row) => `| ${row} |`).join('\n')}\n`;
      }
      if (tag === 'ul' || tag === 'ol') {
        const items = Array.from(node.children).filter((child) => child.tagName.toLowerCase() === 'li');
        return '\n' + items.map((item, index) => {
          const text = renderChildren(item).trim().replace(/\n{2,}/g, '\n').replace(/\n/g, '\n  ');
          return `${tag === 'ol' ? `${index + 1}.` : '-'} ${text}`;
        }).join('\n') + '\n';
      }
      if (tag === 'blockquote') {
        const text = renderChildren(node).trim();
        return text ? `\n${indentBlock(text)}\n` : '';
      }
      if (tag === 'hr') return '\n---\n';
      if (tag === 'img' || tag === 'a' || tag === 'code' || tag === 'br' || tag === 'strong' ||
          tag === 'b' || tag === 'em' || tag === 'i') return inline(node);
      if (/^(p|div|section|article|li)$/.test(tag)) {
        const text = renderChildren(node).trim();
        return text ? `\n${text}\n` : '';
      }
      return renderChildren(node);
    };
    const renderChildren = (node) => Array.from(node.childNodes).map((child) => renderNode(child)).join('');
    return renderChildren(clone)
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function buildMarkdown(content, title) {
    const body = htmlToMarkdown(content);
    return `# ${escapeMarkdown(title)}\n\n> 由 CSDN 阅读增强助手导出。图片和链接保留原始网络地址。\n\n${body}\n`;
  }

  function escapeMarkdown(value) {
    return String(value || '').replace(/([\\`*_{}[\]()#+.!<>|-])/g, '\\$1');
  }

  function startWatcher() {
    if (observer) return;
    observer = new MutationObserver((records) => {
      if (isMutationRelevant(records)) scheduleScan();
    });
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'open', 'aria-hidden']
    });
    scheduleScan();
    if (!routeSyncBound) {
      routeSyncBound = true;
      document.addEventListener('turbo:load', onRouteChange);
      document.addEventListener('pjax:end', onRouteChange);
      document.addEventListener('soft-nav:end', onRouteChange);
      window.addEventListener('popstate', onRouteChange);
      window.addEventListener('hashchange', onRouteChange);
      for (const method of ['pushState', 'replaceState']) {
        const original = window.history?.[method];
        if (typeof original !== 'function' || original.__cseWrapped) continue;
        const wrapped = function (...args) {
          const result = original.apply(this, args);
          onRouteChange();
          return result;
        };
        wrapped.__cseWrapped = true;
        window.history[method] = wrapped;
      }
    }
    document.addEventListener('click', onDocumentClick, true);
  }

  function isMutationRelevant(records) {
    for (const record of records) {
      if (record.target instanceof Element && record.target.closest(`#${PREFIX}-panel, #${PREFIX}-overlay`)) continue;
      if (record.type === 'attributes') {
        if (record.target?.matches?.('pre, .hljs-button, .imgViewDom, .mathcode, .toc, .article-copyright')) return true;
        continue;
      }
      for (const node of record.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.matches?.(SCAN_TRIGGER_SELECTOR) || node.querySelector?.(SCAN_TRIGGER_SELECTOR)) return true;
      }
    }
    return false;
  }

  function onDocumentClick(event) {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.matches('pre.set-code-hide')) {
      target.dataset.cseUserCollapsed = '1';
      return;
    }
    if (target.closest('.imgViewDom .img-preview-opt-box') && state.settings.mediaTools) {
      const image = document.querySelector('.imgViewDom .swiper-slide-active img');
      const toolbar = target.closest('.imgViewDom .img-preview-opt-box');
      if (!image || !toolbar || toolbar.querySelector(`.${PREFIX}-original`)) return;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `${PREFIX}-original btn-img-preview fz-14 mx-8`;
      button.textContent = '原图';
      button.title = '在浏览器中打开原图';
      button.addEventListener('click', () => {
        const src = normalizeUrl(image.currentSrc || image.getAttribute('src') || '');
        if (src) window.open(src, '_blank', 'noopener');
      });
      toolbar.appendChild(button);
    }
  }

  function scheduleScan() {
    if (document.hidden) return;
    scanDirty = true;
    const now = Date.now();
    if (!scanFirstAt) scanFirstAt = now;
    const remaining = Math.max(0, LIMITS.maxWait - (now - scanFirstAt));
    clearTimeout(scanTimer);
    const invocationId = ++scanInvocationId;
    scanTimer = setTimeout(() => {
      scanTimer = 0;
      if (scanning || invocationId !== scanInvocationId) return;
      scanning = true;
      scanFirstAt = 0;
      scanDirty = false;
      try {
        if (!isArticlePage() && !isSearchPage() && !isResourcePage()) return;
        ensureCleaner();
        if (isArticlePage()) {
          ensureCopyTools();
          ensureCommentCopy();
          ensureMediaTools();
          ensureExportButton();
          ensureExpand();
          ensureComments();
        }
        if (isSearchPage() && state.settings.searchWatermark) removeSearchMasks();
        if (isResourcePage()) ensureResourceTools();
      } catch (error) {
        state.runtime.lastError = error.message || '扫描失败';
      } finally {
        setTimeout(() => {
          scanning = false;
          if (scanDirty && invocationId === scanInvocationId) scheduleScan();
        }, 0);
      }
    }, Math.min(LIMITS.scanDelay, remaining));
  }

  function onRouteChange() {
    const next = location.pathname + location.search;
    if (next === lastRouteKey) return;
    lastRouteKey = next;
    state.runtime.route = getRoute();
    titleHost = null;
    document.getElementById(`${PREFIX}-export-button`)?.remove();
    document.querySelectorAll(`.${PREFIX}-comment-copy`).forEach((node) => node.remove());
    installStartupStyle();
    syncCopySelection();
    if ((isArticlePage() || isSearchPage() || isResourcePage()) && state.settings.enabled) {
      if (isArticlePage()) ensureExportButton();
      if (isResourcePage()) ensureResourceTools();
      scheduleScan();
    }
  }

  function ensureUi() {
    if (uiRoot) return uiRoot;
    installStyle(`${PREFIX}-ui-style`, UI_CSS);
    uiRoot = document.createElement('div');
    uiRoot.className = `${PREFIX}-scope`;
    uiRoot.innerHTML = `
      <div id="${PREFIX}-overlay" aria-hidden="true"></div>
      <section id="${PREFIX}-panel" role="dialog" aria-modal="true" aria-labelledby="${PREFIX}-title">
        <header class="${PREFIX}-head">
          <span class="${PREFIX}-brand" aria-hidden="true">${SCRIPT_ICON}</span>
          <h2 class="${PREFIX}-title" id="${PREFIX}-title">${META.name}</h2>
          <span class="${PREFIX}-ver">v${VERSION}</span>
          <span class="${PREFIX}-spacer"></span>
          <button class="${PREFIX}-icon-btn" type="button" data-close aria-label="关闭面板">×</button>
        </header>
        <nav class="${PREFIX}-tabs" role="tablist" aria-label="CSDN 阅读增强分类">
          <button class="${PREFIX}-tab ${PREFIX}-on" id="${PREFIX}-tab-overview" type="button" role="tab" aria-controls="${PREFIX}-page-overview" aria-selected="true" data-tab="overview" tabindex="0">概览</button>
          <button class="${PREFIX}-tab" id="${PREFIX}-tab-reading" type="button" role="tab" aria-controls="${PREFIX}-page-reading" aria-selected="false" data-tab="reading" tabindex="-1">阅读</button>
          <button class="${PREFIX}-tab" id="${PREFIX}-tab-site" type="button" role="tab" aria-controls="${PREFIX}-page-site" aria-selected="false" data-tab="site" tabindex="-1">站点</button>
          <button class="${PREFIX}-tab" id="${PREFIX}-tab-settings" type="button" role="tab" aria-controls="${PREFIX}-page-settings" aria-selected="false" data-tab="settings" tabindex="-1">设置</button>
        </nav>
        <div class="${PREFIX}-body">
          <section class="${PREFIX}-page ${PREFIX}-on" id="${PREFIX}-page-overview" role="tabpanel" aria-labelledby="${PREFIX}-tab-overview" data-page="overview">
            <div class="${PREFIX}-section">
              <p class="${PREFIX}-setting-desc">当前页面：${routeLabel(state.runtime.route)}。所有功能改动即时生效。</p>
              <span class="${PREFIX}-page-tag">${state.runtime.route === 'article' ? '阅读模式' : state.runtime.route === 'search' ? '搜索模式' : state.runtime.route === 'resource' ? '资源模式' : '待命'}</span>
              <div class="${PREFIX}-kpis">
                <div class="${PREFIX}-kpi"><div class="${PREFIX}-kpi-label">净化命中</div><div class="${PREFIX}-kpi-value" data-kpi="cleaned">${state.runtime.cleaned}</div><div class="${PREFIX}-kpi-meta">个干扰块</div></div>
                <div class="${PREFIX}-kpi"><div class="${PREFIX}-kpi-label">展开项</div><div class="${PREFIX}-kpi-value" data-kpi="expanded">${state.runtime.expanded}</div><div class="${PREFIX}-kpi-meta">代码 / 评论</div></div>
                <div class="${PREFIX}-kpi"><div class="${PREFIX}-kpi-label">导出入口</div><div class="${PREFIX}-kpi-value" data-kpi="export">${state.runtime.exportReady ? '就绪' : '未找到'}</div><div class="${PREFIX}-kpi-meta">标题栏按钮</div></div>
                <div class="${PREFIX}-kpi"><div class="${PREFIX}-kpi-label">运行状态</div><div class="${PREFIX}-kpi-value" data-kpi="status">${state.runtime.status}</div><div class="${PREFIX}-kpi-meta">${state.runtime.lastError || '无异常'}</div></div>
              </div>
            </div>
            <div class="${PREFIX}-section">
              <button class="${PREFIX}-nav-card" type="button" data-jump="reading"><span class="${PREFIX}-nav-icon">${iconBook}</span><div><div class="${PREFIX}-nav-title">阅读增强</div><div class="${PREFIX}-nav-desc">净化、版式、展开、复制和媒体工具</div></div></button>
              <button class="${PREFIX}-nav-card" type="button" data-jump="site"><span class="${PREFIX}-nav-icon">${iconGlobe}</span><div><div class="${PREFIX}-nav-title">站点工具</div><div class="${PREFIX}-nav-desc">登录守卫、外链直达、搜索水印</div></div></button>
              <button class="${PREFIX}-nav-card" type="button" data-jump="settings"><span class="${PREFIX}-nav-icon">${iconGear}</span><div><div class="${PREFIX}-nav-title">设置与导出</div><div class="${PREFIX}-nav-desc">总开关、目录保留与 Markdown 导出</div></div></button>
            </div>
          </section>
          <section class="${PREFIX}-page" id="${PREFIX}-page-reading" role="tabpanel" aria-labelledby="${PREFIX}-tab-reading" data-page="reading" hidden>
            <div class="${PREFIX}-section">${featureRows(['cleaner', 'focusLayout', 'keepSidebar', 'hideLeftBlogAside', 'hideLeftNav', 'hideRightDirectory', 'hideComments', 'hideBottomToolbar', 'hideBottomRecommend', 'hideAiToolbar', 'autoExpand', 'expandComments', 'copyTools', 'commentCopy', 'mediaTools'])}</div>
          </section>
          <section class="${PREFIX}-page" id="${PREFIX}-page-site" role="tabpanel" aria-labelledby="${PREFIX}-tab-site" data-page="site" hidden>
            <div class="${PREFIX}-section">${featureRows(['compactToolbar', 'loginGuard', 'searchWatermark', 'resourceExpand', 'resourceSidebarClean', 'redirectLinks'])}</div>
          </section>
          <section class="${PREFIX}-page" id="${PREFIX}-page-settings" role="tabpanel" aria-labelledby="${PREFIX}-tab-settings" data-page="settings" hidden>
            <div class="${PREFIX}-section">
              <div class="${PREFIX}-setting"><div class="${PREFIX}-copy"><div class="${PREFIX}-setting-title">启用脚本</div><div class="${PREFIX}-setting-desc">总开关；关闭后停止扫描并移除当前增强。</div></div><label class="${PREFIX}-switch" aria-label="启用脚本"><input type="checkbox" data-setting="enabled" ${state.settings.enabled ? 'checked' : ''}><i aria-hidden="true"></i></label></div>
              <div class="${PREFIX}-setting"><div class="${PREFIX}-copy"><div class="${PREFIX}-setting-title">导出 Markdown</div><div class="${PREFIX}-setting-desc">立即从正文生成当前文章 Markdown。</div></div><button class="${PREFIX}-btn ${PREFIX}-primary" type="button" data-action="export">导出</button></div>
              <div class="${PREFIX}-setting"><div class="${PREFIX}-copy"><div class="${PREFIX}-setting-title">版本与许可</div><div class="${PREFIX}-setting-desc">v${VERSION} · ${META.license} · <a href="${META.repository}" target="_blank" rel="noreferrer">仓库</a></div></div><span class="${PREFIX}-page-tag">MIT</span></div>
            </div>
          </section>
        </div>
        <footer class="${PREFIX}-footer">
          <button class="${PREFIX}-btn" type="button" data-close>关闭</button>
          <button class="${PREFIX}-btn ${PREFIX}-primary" type="button" data-save>保存设置</button>
        </footer>
        <div id="${PREFIX}-toasts" aria-live="polite" aria-atomic="true"></div>
      </section>
    `;
    document.body.appendChild(uiRoot);
    bindPanel();
    return uiRoot;
  }

  function featureRows(keys) {
    return keys.map((key) => {
      const [label, desc] = FEATURE_LABELS[key];
      return `
      <div class="${PREFIX}-setting">
        <div class="${PREFIX}-copy"><div class="${PREFIX}-setting-title">${label}</div><div class="${PREFIX}-setting-desc">${desc}</div></div>
        <label class="${PREFIX}-switch" aria-label="${label}">
          <input type="checkbox" data-setting="${key}" ${state.settings[key] ? 'checked' : ''}>
          <i aria-hidden="true"></i>
        </label>
      </div>`;
    }).join('');
  }

  function bindPanel() {
    const root = uiRoot;
    const panel = root.querySelector(`#${PREFIX}-panel`);
    const overlay = root.querySelector(`#${PREFIX}-overlay`);
    root.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', closePanel));
    overlay.addEventListener('click', closePanel);
    panel.addEventListener('keydown', onPanelKeydown);
    root.querySelectorAll('[data-tab]').forEach((tab) => {
      tab.addEventListener('click', () => activateTab(tab));
      tab.addEventListener('keydown', (event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        const tabs = [...root.querySelectorAll('[data-tab]')];
        const next = tabs[(tabs.indexOf(tab) + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
        activateTab(next);
        next.focus();
      });
    });
    root.querySelector('[data-action="export"]').addEventListener('click', () => {
      if (!isArticlePage()) { toast('请在 CSDN 文章页执行导出', 'err'); return; }
      exportMarkdown(document.getElementById(`${PREFIX}-export-button`) || document.createElement('button'));
    });
    root.querySelectorAll('[data-jump]').forEach((button) => {
      button.addEventListener('click', () => {
        const tab = root.querySelector(`[data-tab="${button.dataset.jump}"]`);
        if (tab) activateTab(tab);
      });
    });
    root.querySelector('[data-save]').addEventListener('click', () => {
      const patch = {};
      root.querySelectorAll('[data-setting]').forEach((input) => { patch[input.dataset.setting] = input.checked; });
      saveSettings(patch);
      toast('设置已保存，当前页面即时生效', 'ok');
      syncRuntime();
    });
  }

  function activateTab(tab) {
    const root = uiRoot;
    root.querySelectorAll('[data-tab]').forEach((node) => {
      const active = node === tab;
      node.classList.toggle(`${PREFIX}-on`, active);
      node.setAttribute('aria-selected', String(active));
      node.tabIndex = active ? 0 : -1;
    });
    root.querySelectorAll('[data-page]').forEach((page) => {
      const active = page.dataset.page === tab.dataset.tab;
      page.classList.toggle(`${PREFIX}-on`, active);
      page.hidden = !active;
    });
  }

  function openPanel() {
    ensureUi();
    lastFocus = document.activeElement;
    panelOpen = true;
    uiRoot.classList.toggle(`${PREFIX}-light`, !document.documentElement.matches('[data-color-mode="dark"], .dark'));
    uiRoot.querySelector(`#${PREFIX}-overlay`).classList.add(`${PREFIX}-open`);
    uiRoot.querySelector(`#${PREFIX}-panel`).classList.add(`${PREFIX}-open`);
    syncKpis();
    uiRoot.querySelector('[data-close]').focus();
  }

  function closePanel() {
    if (!uiRoot || !panelOpen) return;
    panelOpen = false;
    uiRoot.querySelector(`#${PREFIX}-overlay`).classList.remove(`${PREFIX}-open`);
    uiRoot.querySelector(`#${PREFIX}-panel`).classList.remove(`${PREFIX}-open`);
    if (lastFocus?.focus) lastFocus.focus();
  }

  function onPanelKeydown(event) {
    if (event.key === 'Escape') { event.preventDefault(); closePanel(); return; }
    if (event.key !== 'Tab') return;
    const panel = event.currentTarget;
    const nodes = [...panel.querySelectorAll('button,input,[tabindex]:not([tabindex="-1"])')].filter((node) => !node.disabled && node.getClientRects().length);
    if (!nodes.length) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }

  function syncRuntime() {
    if (!state.settings.enabled) {
      runtimeStyle?.remove();
      runtimeStyle = null;
      earlyStyle?.remove();
      document.getElementById(`${PREFIX}-export-button`)?.remove();
      document.querySelectorAll(`.${PREFIX}-comment-copy`).forEach((node) => node.remove());
      document.querySelectorAll('[data-cse-resource-hidden="1"],[data-cse-resource-label="1"],[data-cse-resource-expanded]').forEach((node) => {
        node.removeAttribute('data-cse-resource-hidden');
        node.removeAttribute('data-cse-resource-label');
        node.removeAttribute('data-cse-resource-expanded');
      });
      syncCopySelection();
      state.runtime.status = 'idle';
      observer?.disconnect();
      observer = null;
      return;
    }
    installStartupStyle();
    ensureCleaner();
    if (isArticlePage()) {
      ensureCopyTools();
      ensureMediaTools();
      ensureExportButton();
      ensureExpand();
      ensureComments();
      ensureCommentCopy();
    }
    if (isSearchPage() && state.settings.searchWatermark) removeSearchMasks();
    if (isResourcePage()) ensureResourceTools();
    syncCopySelection();
    syncCommentCopyVisibility();
    if (!observer) startWatcher();
    scheduleScan();
  }

  function buildRuntimeCss() {
    const articleLayoutCss = isArticlePage()
      ? Object.entries(ARTICLE_LAYOUT_CSS)
        .filter(([key]) => state.settings[key])
        .map(([, css]) => css)
        .join('\n')
      : '';
    const resourceCss = isResourcePage()
      ? Object.entries(RESOURCE_CSS)
        .filter(([key]) => state.settings[key])
        .map(([, css]) => css)
        .join('\n')
      : '';
    const purifierCss = isArticlePage() ? ARTICLE_PURIFIER_CSS
      : isResourcePage() ? RESOURCE_PURIFIER_CSS
        : COMMON_PURIFIER_CSS;
    return [
      HOST_CSS,
      state.settings.cleaner ? purifierCss : '',
      state.settings.focusLayout && isArticlePage() ? FOCUS_CSS : '',
      state.settings.autoExpand && isArticlePage() ? EXPAND_CSS : '',
      state.settings.copyTools && isArticlePage() ? COPY_CSS : '',
      state.settings.loginGuard ? LOGIN_CSS : '',
      state.settings.searchWatermark && isSearchPage() ? SEARCH_CSS : '',
      state.settings.keepSidebar && isArticlePage() ? SIDEBAR_CSS : '',
      articleLayoutCss,
      resourceCss,
      isResourcePage() ? RESOURCE_ATTR_CSS : '',
      state.settings.compactToolbar ? TOOLBAR_CSS : ''
    ].filter(Boolean).join('\n');
  }

  function syncKpis() {
    if (!uiRoot) return;
    const set = (key, value) => {
      const node = uiRoot.querySelector(`[data-kpi="${key}"]`);
      if (node) node.textContent = value;
    };
    set('cleaned', state.runtime.cleaned);
    set('expanded', state.runtime.expanded);
    set('export', state.runtime.exportReady ? '就绪' : '未找到');
    set('status', state.runtime.status);
  }

  function toast(message, tone = 'info') {
    if (!document.body) return;
    ensureUi();
    const holder = uiRoot.querySelector(`#${PREFIX}-toasts`);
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
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { node.classList.remove(`${PREFIX}-show`); }, LIMITS.toast);
  }

  function registerMenu() {
    if (typeof GM_registerMenuCommand !== 'function') return;
    const toggle = (key, label) => GM_registerMenuCommand(`${state.settings[key] ? '关闭' : '开启'}${label}`, () => {
      saveSettings({ [key]: !state.settings[key] });
      syncRuntime();
      toast(`${label}已${state.settings[key] ? '开启' : '关闭'}`, 'ok');
    });
    GM_registerMenuCommand('打开 CSDN 增强面板', openPanel);
    GM_registerMenuCommand('导出当前文章 Markdown', () => {
      if (!isArticlePage()) { toast('当前不是 CSDN 文章页', 'err'); return; }
      exportMarkdown(document.getElementById(`${PREFIX}-export-button`) || document.createElement('button'));
    });
    toggle('cleaner', '界面净化');
    toggle('copyTools', '复制恢复');
    toggle('exportMarkdown', 'Markdown 导出');
    toggle('loginGuard', '登录守卫');
    toggle('searchWatermark', '搜索水印清理');
    toggle('commentCopy', '复制评论');
    toggle('keepSidebar', '保留阅读侧栏');
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) scheduleScan();
  });
})();
