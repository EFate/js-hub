// ==UserScript==
// @name         GitHub 加速 & 增强助手
// @namespace    js-hub/github-accelerate
// @version      1.5.14
// @description  GitHub 镜像加速下载 + Release 增强显示：多源节点发现（双聚合接口 + 内置公益镜像池兜底 + 自建节点，统一管理测速）、直链交付（只管发射，兼容 Gopeed）；并对 Release 文件分组排序、显示下载量、精确时间、折叠日志。
// @author       EFate
// @copyright    2026 EFate
// @license      MIT
// @updateURL    https://raw.githubusercontent.com/EFate/js-hub/refs/heads/main/github-accelerate/github-accelerate.js
// @downloadURL  https://raw.githubusercontent.com/EFate/js-hub/refs/heads/main/github-accelerate/github-accelerate.js
// @icon         data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2232%22%20height%3D%2232%22%20viewBox%3D%220%200%2032%2032%22%20fill%3D%22none%22%20stroke%3D%22currentColor%22%20aria-hidden%3D%22true%22%3E%3Crect%20x%3D%221.5%22%20y%3D%221.5%22%20width%3D%2229%22%20height%3D%2229%22%20rx%3D%229%22%20fill%3D%22%23080d10%22%20stroke%3D%22%23263641%22%20stroke-width%3D%221%22%2F%3E%3Cg%20fill%3D%22none%22%20stroke%3D%22%235bd68f%22%20stroke-width%3D%222%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Cpath%20d%3D%22M10.5%209v14M12.5%209h3.7a3.3%203.3%200%200%201%203.3%203.3v1.2M21%2018v6m-2.5-2.5L21%2024l2.5-2.5%22%2F%3E%3Ccircle%20cx%3D%2210.5%22%20cy%3D%227.5%22%20r%3D%222%22%2F%3E%3Ccircle%20cx%3D%2210.5%22%20cy%3D%2225%22%20r%3D%222%22%2F%3E%3Ccircle%20cx%3D%2220%22%20cy%3D%2214%22%20r%3D%222%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E
// @match        *://github.com/*
// @match        *://gist.github.com/*
// @match        *://*.github.com/*
// @connect      api.akams.cn
// @connect      github.com
// @connect      codeload.github.com
// @connect      raw.githubusercontent.com
// @connect      *
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_xmlhttpRequest
// @grant        GM_addStyle
// @grant        GM_registerMenuCommand
// @grant        GM_unregisterMenuCommand
// @run-at       document-idle
// ==/UserScript==

/*
 * ============================================================================
 *  GitHub 加速助手 · 架构总览（单文件，自顶向下分层，禁止跨层反向依赖）
 * ============================================================================
 *
 *   L1  CONFIG      常量、存储键、默认设置、注入场景规则表、内置镜像池（唯一事实来源）
 *   L2  FOUNDATION  Utils 格式化 · Store 持久化 · Icons 内联 SVG · Log · Arch 纯函数
 *   L3  NETWORK     gmRequest · 节点多源降级 · 并发测速
 *   L4  STATE       Settings(三组偏好) + NodeStore（变更即广播）
 *   L5  CAPABILITY  Downloader 直链交付 · Injector 规则表驱动 · Enhancer 增强显示
 *   L6  VIEW        Entry(快捷入口) · Panel(节点/注入/增强/设置) · DlModal · Toast
 *   L7  BOOTSTRAP   装配 · Watcher(SPA 分级重扫：单 MutationObserver + turbo/pjax/soft-nav 三通道事件) · 菜单
 *
 *   依赖自上而下单向；SPA 重扫统一由 L7 Watcher 驱动 Injector/Enhancer，
 *   各能力模块只暴露幂等的 run/scan，不再自建监听器。
 *   性能红线：观察回调禁止 HTML 序列化；按下载/增强信号分级重扫，
 *   内部扫描期间忽略自触发变更，属性只观察 details[open]。
 *   节点仅在缓存过期时拉取，无常驻轮询。
 */

(function () {
    'use strict';

    if (window.__ghBoostInjected) return;
    window.__ghBoostInjected = true;

    /* ======================================================================
     * L1 · CONFIG —— 常量、存储键、默认设置、注入场景规则表
     * ==================================================================== */

    const NS = 'ghBoost';
    const VERSION = '1.5.14';
    const VERSION_LABEL = 'v' + VERSION;
    const AUTHOR = 'EFate';
    const TAG = '[' + NS + ']';

    const K = {
        settings: NS + '_settings',
        nodes: NS + '_nodes',
        visible: NS + '_visible',
        updatedAt: NS + '_updated_at',
        fails: NS + '_fails',
        lastOk: NS + '_last_ok',
        custom: NS + '_custom_nodes'
    };

    const NODE_TTL = 60 * 60 * 1000;      // 节点缓存 1 小时
    const NODE_FAIL_LIMIT = 2;            // 连续失败 N 次后剔除候选
    const NODE_RETRY_MAX = 4;             // 自动下载最多轮换几个节点
    const PROBE_TIMEOUT = 4000;           // 单节点测速超时
    const PROBE_CONCURRENCY = 8;          // 并发测速路数
    const HEAD_TIMEOUT = 8000;            // 直链 HEAD 预检超时(冷启动 / 全败兜底)
    const HEAD_TIMEOUT_FAST = 2500;       // 有候选但无 fresh 时的短预检
    const PRECHECK_TTL = 5 * 60 * 1000;   // 5 分钟:命中此窗口的预检成功节点视为 fresh,直接 fire
    const DEGRADED_WINDOW = 60 * 1000;    // 预检全军覆没后的降级窗口:期间跳过逐个预检直接放行
    const LATENCY_FAST = 300;             // 延迟分档（ms）
    const LATENCY_MID = 800;
    const LATENCY_SCALE = 1500;           // 进度条满格基准
    const LATENCY_UNKNOWN = 99999;        // 内置节点未测速标记（排序沉底，显示「未测速」）
    const INJECT_DEBOUNCE = 260;          // 注入防抖

    /**
     * 节点接口源：按序尝试，哪家活着用哪家，无单点。
     * 两家返回格式不同，各自配解析器（见 L3 的 parseAkams / parseMxg）：
     *   api.akams.cn/github   → {code:200, data:[{url, speed}]}           speed = 延迟 ms
     *   git.mxg.pub/…/list    → {data:[{name, url, status, latency}]}     status: success/failed
     */
    const NODES_APIS = [
        { url: 'https://api.akams.cn/github', parse: parseAkams },
        { url: 'https://git.mxg.pub/api/github/list', parse: parseMxg }
    ];

    /**
     * 内置镜像池：双聚合接口全挂时的最后保险（本地连通性测速筛选，不依赖任何第三方接口）。
     * 均为长期维护的公益加速源，校验日期 2026-09，失效节点请自行增删。
     * 收录规则：仅收「前缀 + 完整 GitHub URL」兼容格式，可直接参与 mirrorUrl 直链拼装；
     * 路径拼接式 / 专用源（gitclone、jsdelivr 等）与该规则不兼容，未收入。
     * region 仅用于面板地区徽章（用户选节点时参考）。
     */
    const BUILTIN_MIRRORS = [
        // 原 v1.2 兜底六节点
        { url: 'https://gh-proxy.com', region: '多国' },
        { url: 'https://ghproxy.net', region: '英国' },
        { url: 'https://gh.llkk.cc', region: '多国' },
        { url: 'https://hub.ddayh.com', region: '多国' },
        { url: 'https://gh.con.sh', region: '多国' },
        { url: 'https://ghproxy.053000.xyz', region: '多国' },
        // 公益源 · 美国 Cloudflare CDN
        { url: 'https://gh.h233.eu.org', region: '美国' },
        { url: 'https://gh.ddlc.top', region: '美国' },
        { url: 'https://ghproxy.it', region: '美国' },
        { url: 'https://github.boki.moe', region: '美国' },
        { url: 'https://gh.jasonzeng.dev', region: '美国' },
        { url: 'https://gh.monlor.com', region: '美国' },
        { url: 'https://github.geekery.cn', region: '美国' },
        { url: 'https://github.ednovas.xyz', region: '美国' },
        { url: 'https://ghfile.geekertao.top', region: '美国' },
        { url: 'https://ghp.keleyaa.com', region: '美国' },
        { url: 'https://gh.chjina.com', region: '美国' },
        { url: 'https://ghpxy.hwinzniej.top', region: '美国' },
        { url: 'https://cdn.crashmc.com', region: '美国' },
        { url: 'https://git.yylx.win', region: '美国' },
        { url: 'https://gitproxy.mrhjx.cn', region: '美国' },
        { url: 'https://ghproxy.cxkpro.top', region: '美国' },
        { url: 'https://gh.xxooo.cf', region: '美国' },
        { url: 'https://gh.idayer.com', region: '美国' },
        { url: 'https://gh.zwy.one', region: '美国' },
        { url: 'https://ghproxy.monkeyray.net', region: '美国' },
        // 公益源 · 多区域 / 其他 CDN
        { url: 'https://hk.gh-proxy.org', region: '香港' },
        { url: 'https://cdn.gh-proxy.org', region: '日本' },
        { url: 'https://edgeone.gh-proxy.org', region: '多国' },
        { url: 'https://ghfast.top', region: '多国' },
        { url: 'https://wget.la', region: '多国' },
        // 查询串拼接式（mirrorUrl 对 ?/& 结尾免斜杠直拼）
        { url: 'https://down.npee.cn/?', region: '美国' }
    ];

    // 注入场景规则表：新增/调整位置只改这里，注入器是通用执行器
    const SCENARIOS = [
        {
            key: 'release-zip',
            label: 'Release 压缩包',
            desc: 'Release 页面的 Source code (zip / tar.gz)',
            defaultOn: true,
            selector: 'a[href*="codeload.github.com"]:not(.markdown-body a), a[href*="/archive/refs/"]:not(.markdown-body a), a[href*="/zipball/"]:not(.markdown-body a), a[href*="/tarball/"]:not(.markdown-body a)',
            container: (a) => a.closest('li, .Box-row, tr') || a.parentElement,
            name: (a) => a.textContent.trim() || 'Source code'
        },
        {
            key: 'release-asset',
            label: 'Release 附件',
            desc: 'Release 页面上传的二进制附件',
            defaultOn: true,
            selector: 'a[href*="/releases/download/"]:not(.markdown-body a)',
            container: (a) => a.closest('.Box-row, li, tr') || a.parentElement,
            name: (a) => a.textContent.trim()
        },
        {
            key: 'release-notes',
            label: '更新日志正文',
            desc: 'Release 更新日志里的下载链接，逐链接注入',
            defaultOn: true,
            inline: true,   // 正文一行常有多个下载链接，按钮紧跟各自链接而非挂在行尾
            selector: '.markdown-body a[href*="/releases/download/"], .markdown-body a[href*="codeload.github.com"], .markdown-body a[href*="/zipball/"], .markdown-body a[href*="/tarball/"]',
            container: (a) => a.closest('li, p, .markdown-body') || a.parentElement,
            name: (a) => Utils.filenameFromUrl(a.href)
        },
        {
            key: 'raw-file',
            label: 'Raw 原始文件',
            desc: '文件查看页的原始文件按钮',
            defaultOn: true,
            selector: '#raw-url, a[id="raw-url"], a[href*="/raw/"][href*="githubusercontent.com"], .js-blob-dropdown-content a[href*="raw"]',
            container: (a) => a.parentElement,
            name: (a) => a.textContent.trim() || 'Raw'
        },
        {
            key: 'clone-zip',
            label: 'Clone 弹框 ZIP',
            desc: '仓库页 Code 下拉框里的 Download ZIP',
            defaultOn: true,
            selector: 'details a[href*="codeload.github.com"], details a[href*="/archive/refs/"]',
            container: (a) => a.closest('li') || a.parentElement,
            name: () => 'Download ZIP'
        },
        {
            key: 'repo-archive',
            label: '仓库 Code 按钮',
            desc: '仓库主页 Code 下拉中的源码包',
            defaultOn: true,
            selector: 'a[data-ga-click*="download"], [data-view-component] a[href*="codeload.github.com"]',
            container: (a) => a.closest('li, .liststyle-none') || a.parentElement,
            name: () => 'Source code'
        },
        {
            key: 'lfs-file',
            label: 'LFS 大文件',
            desc: 'Git LFS 托管的大文件链接',
            defaultOn: true,
            selector: 'a[href*="/info/lfs/objects/"], table a[href*="lfs"]',
            container: (a) => a.closest('tr, li, .Box-row') || a.parentElement,
            name: (a) => a.textContent.trim()
        },
        {
            key: 'gist-raw',
            label: 'Gist 原始文件',
            desc: 'Gist 代码片段的 Raw 链接',
            defaultOn: true,
            hosts: ['gist.github.com'],
            selector: 'a[href*="/raw/"], .btn[href*="raw"]',
            container: (a) => a.parentElement,
            name: (a) => a.textContent.trim() || 'Raw'
        },
        {
            key: 'compare-diff',
            label: 'Patch / Diff',
            desc: 'Compare 与提交页面的 .patch / .diff',
            defaultOn: true,
            selector: 'a[href$=".patch"], a[href$=".diff"], a[href*=".patch?"], a[href*=".diff?"]',
            container: (a) => a.closest('li, .Box-row, .dropdown-item') || a.parentElement,
            name: (a) => a.textContent.trim() || 'Patch'
        },
        {
            key: 'generic',
            label: '通用兜底',
            desc: '其它带 download 属性的 GitHub 链接',
            defaultOn: true,
            selector: 'a[download][href*="github"]',
            container: (a) => a.closest('li, .Box-row, tr') || a.parentElement,
            name: (a) => a.textContent.trim()
        }
    ];

    const DEFAULT_INJECT = SCENARIOS.reduce((acc, s) => {
        acc[s.key] = s.defaultOn;
        return acc;
    }, {});

    const ENHANCE_DEFAULT = {
        groupSort: true,          // 文件按平台分组、按当前系统/架构排序、推荐安装包
        downloadCount: true,      // 显示各 Release 文件下载量（GitHub API）
        replaceTime: false,       // 相对时间 → 精确时间
        collapsibleNotes: true    // 更新日志可折叠
    };

    const DEFAULT_SETTINGS = {
        refreshOnStart: true,
        showLauncher: true,
        autoDownload: false,              // 全自动下载：开=自动选最快镜像直发（无感）；关=每次下载弹窗手选
        showPageButtons: true,     // GitHub 页面内注入镜像加速按钮的主开关
        lastTab: 'overview',
        inject: Object.assign({}, DEFAULT_INJECT),
        enhance: Object.assign({}, ENHANCE_DEFAULT)
    };


    /* ======================================================================
     * L2 · FOUNDATION —— 日志、工具、存储原语、图标
     * ==================================================================== */

    const Log = {
        info: (...a) => console.log(TAG, ...a),
        warn: (...a) => console.warn(TAG, ...a),
        error: (...a) => console.error(TAG, ...a)
    };

    const Utils = {
        esc(s) {
            return String(s == null ? '' : s)
                .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
        },
        shortDomain(url) {
            try {
                const h = new URL(url).hostname.replace(/^www\./, '');
                const p = h.split('.');
                return p.length > 2 ? p.slice(-2).join('.') : h;
            } catch {
                return String(url || '').slice(0, 24);
            }
        },
        filenameFromUrl(url) {
            try {
                const name = decodeURIComponent(new URL(url).pathname.split('/').filter(Boolean).pop() || '');
                const clean = name.replace(/[\\/:*?"<>|]/g, '_');
                if (clean) return clean;
            } catch { /* fallthrough */ }
            return 'download.bin';
        },
        bytes(n) {
            if (!n || n < 0) return '';
            const u = ['B', 'KB', 'MB', 'GB'];
            let i = 0;
            while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
            return (i === 0 ? n : n.toFixed(1)) + ' ' + u[i];
        },
        level(ms) {
            if (ms < LATENCY_FAST) return 'fast';
            if (ms < LATENCY_MID) return 'mid';
            return 'slow';
        },
        /**
         * 延迟档内随机：整体保持按延迟分档有序（fast → mid → slow → 未测速），
         * 但同档内部顺序随机。用于候选节点排序，在「优先选快」与
         * 「分散公益源压力」之间取平衡（档间有序保证体验，档内随机保证公平）。
         */
        tierShuffle(list) {
            const arr = (list || []).slice();
            if (arr.length < 2) return arr;
            const tier = (n) => (n.latency || 0) >= LATENCY_UNKNOWN ? 3
                : (n.latency || 0) >= LATENCY_MID ? 2
                : (n.latency || 0) >= LATENCY_FAST ? 1 : 0;
            const byTier = new Map();
            arr.forEach((n) => {
                const t = tier(n);
                if (!byTier.has(t)) byTier.set(t, []);
                byTier.get(t).push(n);
            });
            const out = [];
            [0, 1, 2, 3].forEach((t) => {
                const group = byTier.get(t) || [];
                for (let i = group.length - 1; i > 0; i--) {   // Fisher–Yates 档内洗牌
                    const j = Math.floor(Math.random() * (i + 1));
                    [group[i], group[j]] = [group[j], group[i]];
                }
                out.push(...group);
            });
            return out;
        },
        pct(ms) {
            return Math.max(2, Math.min(100, (ms / LATENCY_SCALE) * 100));
        },
        clock(ts) {
            if (!ts) return '—';
            return new Date(ts).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
        },
        /** 剪贴板：优先异步 API，失败回落到 execCommand */
        async copy(text) {
            try {
                await navigator.clipboard.writeText(text);
                return true;
            } catch { /* fallthrough */ }
            try {
                const ta = document.createElement('textarea');
                ta.value = text;
                ta.style.cssText = 'position:fixed;left:-9999px;top:0;';
                document.body.appendChild(ta);
                ta.select();
                const ok = document.execCommand('copy');
                ta.remove();
                return ok;
            } catch {
                return false;
            }
        }
    };

    const Store = {
        read(key, fallback) {
            try {
                const v = GM_getValue(key);
                return (v === undefined || v === null) ? fallback : v;
            } catch {
                return fallback;
            }
        },
        write(key, val) {
            try { GM_setValue(key, val); } catch (e) { Log.warn('写入失败', key, e); }
        },
        remove(key) {
            try { if (typeof GM_deleteValue === 'function') GM_deleteValue(key); } catch { /* noop */ }
        }
    };

    // 全部内联 SVG：规避 GitHub CSP 的 img-src 限制，也不再依赖任何外域图片
    // 图标来源唯一：入口、面板与下载弹窗都复用这一份内联 SVG。
    const SCRIPT_ICON = String.raw`<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" aria-hidden="true"><rect x="1.5" y="1.5" width="29" height="29" rx="9" fill="#080d10" stroke="#263641" stroke-width="1"/><g fill="none" stroke="#5bd68f" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.5 9v14M12.5 9h3.7a3.3 3.3 0 0 1 3.3 3.3v1.2M21 18v6m-2.5-2.5L21 24l2.5-2.5"/><circle cx="10.5" cy="7.5" r="2"/><circle cx="10.5" cy="25" r="2"/><circle cx="20" cy="14" r="2"/></g></svg>`;
    const Icons = {
        mark: SCRIPT_ICON,
        refresh: '<svg viewBox="0 0 24 24"><path d="M17.65 6.35A7.96 7.96 0 0 0 12 4c-4.42 0-8 3.58-8 8s3.58 8 8 8c3.73 0 6.84-2.55 7.73-6h-2.08A5.99 5.99 0 0 1 12 18c-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z"/></svg>',
        close: '<svg viewBox="0 0 24 24"><path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>',
        download: '<svg viewBox="0 0 24 24"><path d="M11 3h2v8h3l-4 4-4-4h3V3zM4 19h16v2H4z"/></svg>',
        copy: '<svg viewBox="0 0 24 24"><path d="M16 1H4a2 2 0 0 0-2 2v14h2V3h12V1zm3 4H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2z"/></svg>',
        bolt: '<svg viewBox="0 0 24 24"><path d="M14 2 5 13h5l-1 9 9-11h-5l1-9z"/></svg>',
        reset: '<svg viewBox="0 0 24 24"><path d="M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>'
    };
    /* ======================================================================
     * L2-b · FOUNDATION —— 增强显示工具（纯函数，无 DOM 依赖）
     *   规则表驱动：显式边界匹配「先 64 位后 32 位」，先识别元数据/文档/源码，
     *   再识别平台专属包与 OS 特征；排序按「组 → 架构 → 包类型」分层。
     *   只做「文件名 → 平台/架构/分组」与「当前环境 → OS/架构」的纯计算，
     *   不触碰 DOM；DOM 编排全部在 L5-c 的 Enhancer 中。
     * ==================================================================== */

    const Arch = {
        OS_OPTIONS: [
            { value: 'windows', label: 'Windows' },
            { value: 'mac', label: 'macOS' },
            { value: 'harmony', label: 'HarmonyOS' },
            { value: 'linux', label: 'Linux' },
            { value: 'android', label: 'Android' },
            { value: 'ios', label: 'iOS' }
        ],
        ARCH_OPTIONS: [
            { value: 'x86_64', label: 'x64' },
            { value: 'arm64', label: 'arm64' },
            { value: 'x86', label: 'x86' },
            { value: 'arm32', label: 'arm32' }
        ],
        ARCH_LABELS: {
            x86_64: 'x64', arm64: 'arm64', x86: 'x86', arm32: 'arm32',
            universal: 'universal', riscv64: 'riscv64', mips64: 'mips64',
            mips: 'mips', ppc: 'ppc'
        },
        MISMATCH_SCORE: { arm64: 20, x86_64: 15, x86: 10, arm32: 5 },

        /* 文件名解析规则表：统一显式边界，避免 harmony / darwin / warm 等子串误命中。 */
        ARCH_PATTERNS: [
            ['arm64', /(?:^|[^a-z0-9])(?:aarch64|arm64(?:e)?|armv8a?|apple[-_ ]?silicon)(?=$|[^a-z0-9])/],
            ['x86_64', /(?:^|[^a-z0-9])(?:x86[-_]?64|amd64|x64|win64|linux64|mac64)(?=$|[^a-z0-9])/],
            ['riscv64', /(?:^|[^a-z0-9])riscv64(?:gc)?(?=$|[^a-z0-9])/],
            ['arm32', /(?:^|[^a-z0-9])(?:armv[5-8](?:l|b)?|armhf|armel|arm32|armeabi(?:[-_]v7a)?|arm)(?=$|[^a-z0-9])/],
            ['x86', /(?:^|[^a-z0-9])(?:x86|i[3-6]86|ia32|win32|32[-_]?bit)(?=$|[^a-z0-9])/],
            ['mips64', /(?:^|[^a-z0-9])mips64(?=$|[^a-z0-9])/],
            ['mips', /(?:^|[^a-z0-9])mips(?:el|le)?(?=$|[^a-z0-9])/],
            ['ppc', /(?:^|[^a-z0-9])(?:ppc64(?:le)?|ppc)(?=$|[^a-z0-9])/],
            ['universal', /(?:^|[^a-z0-9])universal(?=$|[^a-z0-9])/]
        ],
        META_PATTERNS: [
            /\.(?:sig|minisig|asc|pem|gpg|blockmap)$/,
            /\.(?:sha(?:1|224|256|384|512)|md5)(?:sums?)?$/,
            /\.(?:checksums?|sums)(?:\.txt)?$/,
            /^(?:sha(?:1|224|256|384|512)|md5)sums?(?:\.txt)?$/,
            /\.(?:pdb|dsym|debug|sym|map)$/,
            /\.dsym\.zip$/,
            /\.(?:json|ya?ml|toml|ini|cfg)$/
        ],
        DOC_PATTERNS: [
            /\.(?:md|markdown|rst|adoc|txt|rtf|pdf)$/,
            /^install(?:[-_.].*)?\.(?:sh|ps1|bat|cmd)$/,
            /^(?:license|licence|copying|notice|authors|readme|changelog|changes)(?:[-_.].*)?$/,
            /^third[_-]?party[_-]?licenses?/
        ],
        ARCHIVE_EXT_RE: /\.(?:zip|tar\.gz|tgz|tar\.xz|txz|tar\.bz2|tbz2|tar\.zst|7z)$/,
        SOURCE_NAME_RE: /(?:^|[^a-z0-9])(?:source|sources|src)(?=$|[^a-z0-9])/,
        HARMONY_EXT_RE: /\.(?:hap|hsp)$/,
        HARMONY_NAME_RE: /(?:^|[^a-z0-9])(?:harmonyos|openharmony|ohos|hmos)(?=$|[^a-z0-9])/,
        MAC_EXT_RE: /\.(?:dmg|pkg)$|\.app\.(?:tar\.(?:gz|xz|zst|bz2)|zip)$/,
        MAC_NAME_RE: /(?:^|[^a-z0-9])(?:mac|macos|osx|darwin|macintosh)(?=$|[^a-z0-9])/,
        WIN_EXT_RE: /\.(?:exe|msi|msix|msixbundle|appx|appxbundle|msu)$/,
        WIN_NAME_RE: /(?:^|[^a-z0-9])(?:win|windows|win32|win64|win10|win11)(?=$|[^a-z0-9])/,
        LINUX_NAME_RE: /(?:^|[^a-z0-9])(?:linux|ubuntu|debian|fedora|rhel|centos|alpine|archlinux|manjaro|opensuse|suse|mint)(?=$|[^a-z0-9])/,
        ANDROID_NAME_RE: /(?:^|[^a-z0-9])android(?=$|[^a-z0-9])/,
        IOS_NAME_RE: /(?:^|[^a-z0-9])(?:ios|iphone|ipad)(?=$|[^a-z0-9])/,
        PORTABLE_NAME_RE: /(?:^|[^a-z0-9])(?:portable|standalone)(?=$|[^a-z0-9])/,
        INSTALLER_NAME_RE: /(?:^|[^a-z0-9])(?:setup|installer)(?=$|[^a-z0-9])/,
        INSTALLER_EXT_RE: /\.(?:exe|msi|msix|msixbundle|appx|appxbundle|dmg|pkg|deb|rpm|apk|aab|apks|xapk|ipa|tipa|hap|hsp|appimage|flatpak|snap|run)$/,

        normalizeName(name) {
            return String(name == null ? '' : name).trim().toLowerCase();
        },

        mapHintArch(architecture, bitness) {
            const arch = String(architecture || '').toLowerCase();
            const bits = String(bitness || '').toLowerCase();
            if (!arch) return null;
            if (/arm64|aarch64/.test(arch)) return 'arm64';
            if (/arm32|armv7|armhf/.test(arch)) return 'arm32';
            if (/x86_64|amd64|x64/.test(arch)) return 'x86_64';
            if (/(?:^|[^a-z0-9])arm(?:$|[^a-z0-9])/.test(arch)) return bits === '32' ? 'arm32' : 'arm64';
            if (/(?:^|[^a-z0-9])(?:x86|i[3-6]86)(?:$|[^a-z0-9])/.test(arch)) return bits === '64' ? 'x86_64' : 'x86';
            return null;
        },

        mapRendererArch(renderer) {
            const name = String(renderer || '').toLowerCase();
            if (!name) return null;
            if (/apple\s*(?:m\d|gpu|silicon)|adreno|mali|qualcomm|snapdragon|powervr/.test(name)) return 'arm64';
            if (/intel|amd|nvidia|radeon|geforce/.test(name)) return 'x86_64';
            return null;
        },

        getCurrentOS() {
            const ua = String(navigator.userAgent || '').toLowerCase();
            const hintPlatform = String((navigator.userAgentData && navigator.userAgentData.platform) || '').toLowerCase();
            const platform = String(hintPlatform || navigator.platform || '').toLowerCase();
            const hay = ua + ' ' + platform;
            if (/harmony|openharmony|arkweb|ohos/.test(hay)) return 'harmony';
            if (/android/.test(hay)) return 'android';
            const macLike = /macintosh|mac os x|macos|darwin/.test(hay) || /^mac/.test(platform);
            const touchMac = macLike && Number(navigator.maxTouchPoints) > 1;
            if (/(?:iphone|ipad|ipod)/.test(ua) || /^ios$/.test(hintPlatform)
                || (macLike && (/mobile/.test(ua) || touchMac))) return 'ios';
            if (macLike) return 'mac';
            if (/windows|win32|win64/.test(ua) || /^win/.test(platform)) return 'windows';
            if (/cros|chrome os|linux/.test(hay)) return 'linux';
            return 'unknown';
        },

        getCurrentArch() {
            const hints = navigator.userAgentData;
            const hinted = this.mapHintArch(
                hints && (hints.architecture || hints.arch),
                hints && hints.bitness
            );
            if (hinted) return hinted;
            const platform = String(navigator.platform || '').toLowerCase();
            const ua = String(navigator.userAgent || '').toLowerCase();
            const hay = platform + ' ' + ua;
            if (/aarch64|arm64|apple silicon/.test(hay)) return 'arm64';
            if (/armv[5-7]|armhf|armeabi|arm32/.test(hay)) return 'arm32';
            if (/armv8/.test(hay)) {
                const os = this.getCurrentOS();
                return (os === 'android' || os === 'harmony' || os === 'ios') ? 'arm64' : 'arm32';
            }
            if (/win64|x64|x86_64|amd64|wow64/.test(hay)) return 'x86_64';
            if (/i[3-6]86/.test(hay)) return 'x86';
            const os = this.getCurrentOS();
            if (os === 'mac') return /intel|ppc/.test(platform) ? 'x86_64' : 'arm64';
            if (os === 'ios' || os === 'harmony' || os === 'android') return 'arm64';
            return 'x86_64';
        },

        parseFileArch(name) {
            const n = this.normalizeName(name);
            for (const [arch, pattern] of this.ARCH_PATTERNS) {
                if (pattern.test(n)) return arch;
            }
            return null;
        },

        isMetaFile(n) { return this.META_PATTERNS.some((re) => re.test(n)); },
        isDocFile(n) { return this.DOC_PATTERNS.some((re) => re.test(n)); },
        isSourceNamedArchive(n) { return this.SOURCE_NAME_RE.test(n) && this.ARCHIVE_EXT_RE.test(n); },
        isHarmonyFile(n) { return this.HARMONY_EXT_RE.test(n) || this.HARMONY_NAME_RE.test(n); },
        isIosFile(n) { return /\.(?:ipa|tipa)$/.test(n) || this.IOS_NAME_RE.test(n); },
        isLinuxNamedApk(n) {
            return n.endsWith('.apk') && /(?:^|[^a-z0-9])(?:linux|alpine)(?=$|[^a-z0-9])/.test(n);
        },
        isAndroidFile(n) { return /\.(?:apk|aab|apks|xapk)$/.test(n) || this.ANDROID_NAME_RE.test(n); },
        isMacFile(n) { return this.MAC_EXT_RE.test(n) || this.MAC_NAME_RE.test(n); },
        isWindowsFile(n) { return this.WIN_EXT_RE.test(n) || this.WIN_NAME_RE.test(n); },
        isPortableWindowsArchive(n) { return this.ARCHIVE_EXT_RE.test(n) && this.PORTABLE_NAME_RE.test(n); },
        isGenericSourceArchive(n) { return /(?:\.tar\.gz|\.tgz)$/.test(n) && !this.parseFileArch(n); },

        linuxPackageGroup(n) {
            if (n.endsWith('.deb')) return { id: 'linux-deb', name: 'Debian', showTag: true };
            if (n.endsWith('.rpm')) return { id: 'linux-rpm', name: 'RedHat', showTag: true };
            if (n.endsWith('.appimage')) return { id: 'linux-appimage', name: 'AppImage', showTag: true };
            if (n.endsWith('.flatpak') || n.endsWith('.flatpakref')) return { id: 'linux-flatpak', name: 'Flatpak', showTag: true };
            if (n.endsWith('.pacman') || /\.pkg\.tar\.(?:xz|zst)$/.test(n)) return { id: 'linux-arch', name: 'Arch', showTag: true };
            if (n.endsWith('.snap') || this.LINUX_NAME_RE.test(n)) return { id: 'linux-other', name: 'Linux', showTag: true };
            return null;
        },

        parseFileGroup(name) {
            const n = this.normalizeName(name);
            if (this.isMetaFile(n)) return { id: 'meta', showTag: false };
            if (this.isDocFile(n)) return { id: 'docs', showTag: false };
            if (this.isSourceNamedArchive(n)) return { id: 'source', showTag: false };
            if (this.isHarmonyFile(n)) return { id: 'harmony', name: '鸿蒙', showTag: true };
            if (this.isIosFile(n)) return { id: 'ios', name: 'iOS', showTag: true };
            if (this.isLinuxNamedApk(n)) return { id: 'linux-other', name: 'Linux', showTag: true };
            if (this.isAndroidFile(n)) return { id: 'android', name: 'Android', showTag: true };
            if (this.isMacFile(n)) return { id: 'mac', name: 'Mac', showTag: true };
            if (this.isWindowsFile(n)) return { id: 'windows', name: 'Win', showTag: true };
            const linuxGroup = this.linuxPackageGroup(n);
            if (linuxGroup) return linuxGroup;
            if (this.isPortableWindowsArchive(n)) return { id: 'windows', name: 'Win', showTag: true };
            if (this.isGenericSourceArchive(n)) return { id: 'source', showTag: false };
            return { id: 'other', showTag: false };
        },

        // 分组 id → 样式类（linux-* 细分缺失时回退 linux-other，移动端合并）
        GROUP_CLASS: {
            windows: 'gh-group-win', mac: 'gh-group-mac', harmony: 'gh-group-harmony',
            'linux-deb': 'gh-group-linux-deb', 'linux-rpm': 'gh-group-linux-rpm',
            'linux-arch': 'gh-group-linux-arch', 'linux-appimage': 'gh-group-linux-appimage',
            'linux-flatpak': 'gh-group-linux-flatpak', docs: 'gh-group-docs'
        },
        getGroupClass(id) {
            return this.GROUP_CLASS[id]
                || (id.startsWith('linux') ? 'gh-group-linux-other'
                    : (id === 'android' || id === 'ios') ? 'gh-group-mobile' : 'gh-group-other');
        },
        getTagClass(id) {
            const g = this.getGroupClass(id);
            return g === 'gh-group-other' ? '' : g.replace('gh-group', 'gh-tag');
        },
        getArchLabel(arch) {
            return this.ARCH_LABELS[arch] || arch || '';
        },

        // 非当前 OS 时的组间排序基准分（当前 OS 组 = 10000 + 包管理器加分）
        GROUP_BASE: {
            windows: 9000, mac: 8000, 'linux-deb': 7000, 'linux-rpm': 6000,
            'linux-appimage': 5200, 'linux-flatpak': 5000, 'linux-arch': 4500,
            'linux-other': 4000, harmony: 3800, android: 3500, ios: 3000,
            other: 2000, docs: 1500, meta: -1000, source: -2000
        },

        // 架构分层：明确匹配 > universal > 未标注默认包 > 可兼容的 32 位包 > 明确不匹配（0 分）
        scoreArch(fileArch, currentArch) {
            if (!fileArch) return 400;
            if (fileArch === currentArch) return 1000;
            if (fileArch === 'universal') return 700;
            if (currentArch === 'x86_64' && fileArch === 'x86') return 120;
            if (currentArch === 'arm64' && fileArch === 'arm32') return 120;
            return this.MISMATCH_SCORE[fileArch] || 0;
        },

        scoreFileKind(name, groupId) {
            if (groupId === 'meta' || groupId === 'source' || groupId === 'docs') return 0;
            let score = 0;
            if (this.INSTALLER_EXT_RE.test(name)) score += 50;
            else if (this.ARCHIVE_EXT_RE.test(name)) score += 25;
            if (this.INSTALLER_NAME_RE.test(name)) score += 15;
            if (this.PORTABLE_NAME_RE.test(name)) score += 10;
            if (/(?:^|[^a-z0-9])(?:debug|symbols|symbol)(?=$|[^a-z0-9])/.test(name)) score -= 10;
            return score;
        },

        calculateMatchScore(fileName, currentOS, groupId, currentArch) {
            const name = this.normalizeName(fileName);
            const isCurrentOS = (groupId === currentOS) || groupId.startsWith(currentOS + '-');
            let groupScore = isCurrentOS ? 10000 : (this.GROUP_BASE[groupId] != null ? this.GROUP_BASE[groupId] : 0);
            if (isCurrentOS) {
                if (groupId === 'linux-deb') groupScore += 300;
                else if (groupId === 'linux-rpm') groupScore += 200;
                else if (groupId === 'linux-appimage' || groupId === 'linux-flatpak') groupScore += 100;
            }
            const archScore = this.scoreArch(this.parseFileArch(name), currentArch);
            const kindScore = this.scoreFileKind(name, groupId);
            // 先按组排序，再在组内比较架构与包类型，避免非当前组的架构分跨组倒挂。
            return groupScore * 10000 + archScore + kindScore;
        },

        isAuxiliaryFile(name) {
            const n = this.normalizeName(name);
            return /\.(?:sha(?:1|224|256|384|512)|md5)(?:sums?)?$/.test(n)
                || /\.(?:sha\d*sums?|md5sums?|checksums?|sums|sig|minisig|asc|pem|gpg|blockmap|pdb|dsym|debug|sym|map|patch|diff|delta|bsdiff)(?:\.txt)?$/.test(n)
                || /^(?:sha\d*sums?|md5sums?|checksums?|sums)(?:\.txt)?$/.test(n);
        },

        getFileNameFromLink(link) {
            const href = link && link.getAttribute ? (link.getAttribute('href') || '') : '';
            if (href) {
                let pathname = href;
                try { pathname = new URL(href, location.href).pathname; }
                catch { pathname = href.split(/[?#]/)[0]; }
                const raw = pathname.split('/').filter(Boolean).pop() || '';
                if (raw) {
                    try { return decodeURIComponent(raw); }
                    catch { return raw; }
                }
            }
            const span = link && link.querySelector ? (link.querySelector('.Truncate-text') || link) : null;
            return span && span.textContent ? span.textContent.trim() : '';
        },

        getRepoInfo() {
            const parts = location.pathname.split('/').filter(Boolean);
            if (parts.length >= 2) return { owner: parts[0], repo: parts[1] };
            return null;
        },

        formatCount(num) {
            const value = Number(num) || 0;
            if (value >= 1000000) return (value / 1000000).toFixed(1).replace(/\.0$/, '') + 'm';
            if (value >= 1000) return (value / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
            return String(value);
        }
    };

    /* ======================================================================
     * L3 · NETWORK —— Promise 化的 GM_xmlhttpRequest + 多源节点 + 并发测速
     * ==================================================================== */

    function gmRequest(opt) {
        return new Promise((resolve, reject) => {
            GM_xmlhttpRequest({
                method: opt.method || 'GET',
                url: opt.url,
                headers: opt.headers || {},
                responseType: opt.responseType || 'text',
                timeout: opt.timeout || 30000,
                onload(res) {
                    if (res.status >= 200 && res.status < 400) resolve(res);
                    else reject(new Error('HTTP ' + res.status));
                },
                onerror: () => reject(new Error('网络不可达')),
                ontimeout: () => reject(new Error('请求超时'))
            });
        });
    }

    /** 单节点测速：返回 { url, ok, ms } */
    function probeOne(url) {
        return new Promise((resolve) => {
            const start = Date.now();
            const target = url + (url.includes('?') ? '&' : '?') + '_=' + start + Math.random();
            let done = false;
            const finish = (ok) => {
                if (done) return;
                done = true;
                resolve({ url, ok, ms: Date.now() - start });
            };
            GM_xmlhttpRequest({
                method: 'GET',
                url: target,
                timeout: PROBE_TIMEOUT,
                // 有响应即视为「服务器活着」（镜像根路径返回 404 也说明服务在跑，属正常）；
                // 但 5xx 与 429 是明确的网关错误/限流，带上它们会把坏节点当低延迟好节点用。
                onload: (res) => finish(!(res.status >= 500 || res.status === 429)),
                onerror: () => finish(false),
                ontimeout: () => finish(false)
            });
        });
    }

    /** 并发测速：成功节点按延迟升序 */
    function probeMany(urls) {
        return new Promise((resolve) => {
            const out = [];
            const queue = urls.slice();
            let active = 0;
            let settled = false;

            const done = () => {
                if (settled) return;
                settled = true;
                clearTimeout(netTimer);
                resolve(out
                    .filter((r) => r.ok)
                    .sort((a, b) => a.ms - b.ms)
                    .map((r) => ({ url: r.url, latency: r.ms })));
            };

            const next = () => {
                while (active < PROBE_CONCURRENCY && queue.length) {
                    active++;
                    probeOne(queue.shift()).then((r) => {
                        out.push(r);
                        active--;
                        next();
                    });
                }
                if (active === 0 && queue.length === 0) done();
            };

            const netTimer = setTimeout(done, 30000); // 安全网：30 秒强制收口，收口后随 done 一并清理
            next();
        });
    }

    /** akams.cn：{code:200, data:[{url, speed}]}，speed = 延迟 ms（0/缺失视为无效） */
    function parseAkams(data) {
        if (!data || data.code !== 200 || !Array.isArray(data.data)) {
            throw new Error('akams 格式异常');
        }
        return data.data
            .map((n) => n && n.url ? { url: n.url, latency: Number(n.speed) || 0 } : null)
            .filter((n) => n && n.latency > 0 && n.latency < LATENCY_SCALE)
            .sort((a, b) => a.latency - b.latency);
    }

    /** mxg.pub：{data:[{name, url, status, latency}]}，只留 status=success 的（latency 为 ms） */
    function parseMxg(data) {
        if (!data || !Array.isArray(data.data)) {
            throw new Error('mxg.pub 格式异常');
        }
        return data.data
            .filter((n) => n && n.url && n.status === 'success'
                && n.latency > 0 && n.latency < LATENCY_SCALE)
            .map((n) => ({ url: n.url, latency: n.latency }))
            .sort((a, b) => a.latency - b.latency);
    }

    /** 接口源按序尝试：首个成功的源生效，两家格式不同各自解析 */
    async function nodesFromApi() {
        let lastErr = new Error('无可用节点接口');
        for (const api of NODES_APIS) {
            try {
                const res = await gmRequest({ url: api.url, timeout: 12000 });
                const data = typeof res.response === 'string' ? JSON.parse(res.response) : res.response;
                const list = api.parse(data);
                if (!list.length) throw new Error('接口返回空节点列表');
                return list;
            } catch (e) {
                lastErr = e;
                Log.warn('节点接口不可用 →', api.url, '(', e.message, ')');
            }
        }
        throw lastErr;
    }

    async function nodesFromProbe() {
        const list = await probeMany(BUILTIN_MIRRORS.map((m) => m.url));
        if (!list.length) throw new Error('内置节点全部不可达');
        return list;
    }

    /* ======================================================================
     * L4 · STATE —— 用户偏好(Settings) + 镜像节点(NodeStore)：唯一数据源，变更广播给视图层
     * ==================================================================== */

    /**
     * L4-a · STATE · Settings：用户偏好（持久化于 GM 存储），唯一读写口。
     *   load 与默认值合并，set 落盘；与下方 L4-b NodeStore 同属 STATE 层。
     */
    /** 设置的唯一读写口：load 负责与默认值合并，set 负责落盘 */
    const Settings = {
        data: Object.assign({}, DEFAULT_SETTINGS),

        load() {
            const saved = Store.read(K.settings, {}) || {};
            this.data = Object.assign({}, DEFAULT_SETTINGS, saved);
            this.data.inject = Object.assign({}, DEFAULT_INJECT, saved.inject || {});
            this.data.enhance = Object.assign({}, ENHANCE_DEFAULT, saved.enhance || {});
            delete this.data.tools;   // v1.5.0 已移除工具组，清理旧版本残留配置
            return this.data;
        },
        get() { return this.data; },
        set(patch) {
            Object.assign(this.data, patch);
            Store.write(K.settings, this.data);
        },
        setInject(key, on) {
            this.data.inject[key] = on;
            Store.write(K.settings, this.data);
        },
        reset() {
            this.data = Object.assign({}, DEFAULT_SETTINGS, {
                inject: Object.assign({}, DEFAULT_INJECT),
                enhance: Object.assign({}, ENHANCE_DEFAULT)
            });
            Store.write(K.settings, this.data);
        }
    };

    const NodeStore = {
        nodes: [],
        visible: [],
        updatedAt: 0,
        customs: [],         // 自建节点 URL 列表（持久化，面板可增删）
        hasVisible: false,   // 用户是否已有显式勾选（K.visible 写入即真；空数组代表主动「全不选」）
        fails: {},           // url → 连续失败次数（持久化，镜像失效的自我记忆）
        lastOk: {},          // url → 上次预检成功时间戳（持久化，新鲜度缓存）
        subs: [],

        subscribe(fn) { this.subs.push(fn); },
        emit() { this.subs.forEach((fn) => { try { fn(); } catch (e) { Log.warn('订阅回调异常', e); } }); },

        hydrate() {
            const cached = Store.read(K.nodes, []);
            if (Array.isArray(cached) && cached.length) {
                // 缓存同样并入内置镜像池：即使刷新接口全挂，内置源也在面板可见可测
                this.nodes = this.mergeBuiltin(cached.filter((n) => n && n.url));
                this.updatedAt = Store.read(K.updatedAt, 0);
            }
            const savedCustom = Store.read(K.custom, []);
            this.customs = (Array.isArray(savedCustom) ? savedCustom : [])   // 存储被外部改坏时不致崩掉 bootstrap
                .filter((u) => u && /^https?:\/\//.test(String(u)))
                .map((u) => String(u).replace(/\/+$/, ''));
            if (this.customs.length) {
                this.nodes = this.mergeBuiltin(this.nodes);
            }
            // 区分「从未初始化」与「用户显式全不选」：后者是空数组也必须原样保留，
            // 否则刷新页面会被 resetVisible() 静默改回 Top10（用户选择被覆盖）。
            const rawVisible = Store.read(K.visible, null);
            this.hasVisible = Array.isArray(rawVisible);
            this.visible = this.hasVisible ? rawVisible.slice() : [];
            this.fails = Store.read(K.fails, {}) || {};
            this.lastOk = Store.read(K.lastOk, {}) || {};
            this.pruneLastOk();
            this.pruneVisible();
            if (!this.hasVisible && this.nodes.length) this.resetVisible();
        },

        /**
         * 勾选表剪枝：只保留仍存在于节点池里的 URL。
         * 按「去尾斜杠」归一化比对并写回节点侧的规范 URL——
         * 旧版本内置源 URL 带尾斜杠（v1.6.0 起已去），直接严格比对会把
         * 老用户辛苦勾选的节点一次性清空（旧数据升级场景）。
         */
        pruneVisible() {
            if (!this.nodes.length) return;   // 节点池为空时无从剪枝，保留已保存的勾选
            const canon = new Map(this.nodes.map((n) => [String(n.url).replace(/\/+$/, ''), n.url]));
            const next = [];
            (this.visible || []).forEach((u) => {
                const hit = canon.get(String(u).replace(/\/+$/, ''));
                if (hit && !next.includes(hit)) next.push(hit);
            });
            const changed = next.length !== (this.visible || []).length
                || next.some((u, i) => u !== this.visible[i]);
            this.visible = next;
            if (changed) Store.write(K.visible, this.visible);
        },

        resetVisible() {
            this.visible = this.nodes.slice(0, 10).map((n) => n.url);
            this.hasVisible = true;   // 自动初始化同样落定为显式选择，避免反复触发
            Store.write(K.visible, this.visible);
        },

        setNodes(list) {
            const prev = this.nodes;
            this.nodes = this.dedupe(list);
            if (this.nodes.length) {
                this.updatedAt = Date.now();
                Store.write(K.nodes, this.nodes);
                Store.write(K.updatedAt, this.updatedAt);
                this.pruneVisible();
                if (!this.hasVisible) this.resetVisible();
            } else {
                // 全部来源失败：保留旧节点，绝不把界面清空
                this.nodes = prev;
            }
            this.emit();
        },

        /**
         * 节点去重：两家接口会返回相同的代理地址，且可能带/不带尾斜杠。
         * 以「去尾斜杠的 URL」为身份，重复时保留延迟更低的一条；
         * 内置/自建/地区标记做并集合并，避免标记在去重中丢失。
         */
        dedupe(list) {
            const best = new Map();   // 归一化 URL → {url, latency, ...标记}
            for (const n of (Array.isArray(list) ? list : [])) {
                if (!n || !n.url) continue;
                const raw = String(n.url);
                const key = raw.replace(/\/+$/, '');
                const latency = Number(n.latency) || 0;
                const old = best.get(key);
                if (!old) {
                    best.set(key, {
                        url: raw, latency,
                        builtin: !!n.builtin, custom: !!n.custom,
                        region: n.region || '', down: !!n.down
                    });
                } else {
                    best.set(key, {
                        url: latency < old.latency ? raw : old.url,
                        latency: Math.min(latency, old.latency),
                        builtin: old.builtin || !!n.builtin,
                        custom: old.custom || !!n.custom,
                        region: old.region || n.region || '',
                        down: !!n.down || !!old.down   // 不可达标记透传，防止 setNodes 重建对象时丢失
                    });
                }
            }
            return Array.from(best.values()).sort((a, b) => a.latency - b.latency);
        },

        /**
         * 合并内置镜像池 + 自建节点：无论聚合接口是否可用，两类节点始终纳入
         * 面板统一管理（显示、勾选、测速）。已在线列表中的节点优先（有实测延迟）；
         * 此前测出的延迟跨刷新保留（存于 this.nodes，不因重置为未测速）。
         */
        mergeBuiltin(list) {
            const incoming = Array.isArray(list) ? list : [];
            const known = new Set(incoming
                .map((n) => String(n.url).replace(/\/+$/, '')));
            const norm = (u) => String(u).replace(/\/+$/, '');
            const prevLat = new Map((this.nodes || [])
                .filter((n) => (n.builtin || n.custom) && n.latency < LATENCY_UNKNOWN)
                .map((n) => [norm(n.url), n.latency]));
            const lat = (u) => (prevLat.has(norm(u)) ? prevLat.get(norm(u)) : LATENCY_UNKNOWN);
            const extra = BUILTIN_MIRRORS
                .filter((m) => !known.has(norm(m.url)))
                .map((m) => ({ url: m.url, region: m.region, latency: lat(m.url), builtin: true }));
            const customExtra = (this.customs || [])
                .filter((u) => !known.has(norm(u)))
                .map((u) => ({ url: u, latency: lat(u), custom: true }));
            return incoming.concat(customExtra, extra);
        },

        /** 添加自建节点（面板输入）：归一化 + 校验 + 持久化 + 并入统一管理 */
        addCustom(url) {
            const u = String(url || '').trim().replace(/\/+$/, '');
            if (!/^https?:\/\/.+/.test(u)) return false;
            if (this.customs.includes(u)) return false;
            this.customs.push(u);
            Store.write(K.custom, this.customs);
            this.setNodes(this.mergeBuiltin(this.nodes));
            return true;
        },

        /** 移除自建节点：三处落盘同步清（自建表 / 节点池 / 勾选），防止下次 hydrate 复活 */
        removeCustom(url) {
            this.customs = this.customs.filter((u) => u !== url);
            Store.write(K.custom, this.customs);
            this.nodes = this.nodes.filter((n) => n.url !== url);
            this.visible = this.visible.filter((u) => u !== url);
            Store.write(K.nodes, this.nodes);
            Store.write(K.visible, this.visible);
            this.emit();
        },

        /**
         * 测速结果落库：测通的更新延迟；测挂的保留在池中沉底并标记 down（显示「不可达」，不删除，保持统一管理）。
         * 测速结果只带 {url, latency}，标记（内置/自建/地区）从当前池回填，防丢失。
         */
        applyProbe(list, failedUrls) {
            const failSet = new Set(failedUrls || []);
            const flags = new Map((this.nodes || []).map((n) => [n.url, n]));
            const enriched = (list || []).map((n) => {
                const prev = flags.get(n.url) || {};
                return {
                    url: n.url, latency: n.latency,
                    builtin: !!prev.builtin, custom: !!prev.custom, region: prev.region || ''
                };   // 测通节点重建对象时不带 down，不可达标记自动清除
            });
            const okUrls = new Set(enriched.map((n) => n.url));
            const rest = (this.nodes || [])
                .filter((n) => !okUrls.has(n.url))
                .map((n) => ({
                    url: n.url, latency: LATENCY_UNKNOWN,
                    builtin: !!n.builtin, custom: !!n.custom, region: n.region || '',
                    down: failSet.has(n.url) ? true : !!n.down   // 本轮测挂 → 标记不可达；未参与本轮 → 沿用旧标记
                }));
            this.setNodes(this.mergeBuiltin(enriched.concat(rest)));
        },

        setVisible(list) {
            this.visible = list.slice();
            this.hasVisible = true;   // 显式勾选（含全不选）从此固定，不再被自动重选覆盖
            Store.write(K.visible, this.visible);
            this.emit();
        },

        /** 下载成功：清零该节点的失败计数 */
        markOk(url) {
            delete this.fails[url];
            this.lastOk[url] = Date.now();
            const n = (this.nodes || []).find((m) => m.url === url);
            if (n) n.down = false;   // 内存即时清除不可达标记；落盘随下次 setNodes
            Store.write(K.fails, this.fails);
            Store.write(K.lastOk, this.lastOk);
        },

        /**
         * 批量预检成功：只写盘 2 次，而非 2N 次。
         * GM_setValue 是同步阻塞 API，测速后逐个写会让主线程明显卡顿。
         */
        markOkMany(urls) {
            const now = Date.now();
            (urls || []).forEach((u) => {
                if (!u) return;
                delete this.fails[u];
                this.lastOk[u] = now;
            });
            Store.write(K.fails, this.fails);
            Store.write(K.lastOk, this.lastOk);
        },
        pruneLastOk() {
            const cutoff = Date.now() - PRECHECK_TTL;
            let dirty = false;
            for (const k in this.lastOk) {
                if (this.lastOk[k] < cutoff) { delete this.lastOk[k]; dirty = true; }
            }
            if (dirty) Store.write(K.lastOk, this.lastOk);
        },

        /**
         * 下载失败：计数 +1。
         * 全军覆没时清空记忆——否则所有节点都会被永久剔除，再也回不到候选里。
         */
        markFail(url) {
            this.fails[url] = (this.fails[url] || 0) + 1;
            const anyAlive = this.nodes.some((n) => (this.fails[n.url] || 0) < NODE_FAIL_LIMIT);
            if (!anyAlive) this.fails = {};
            Store.write(K.fails, this.fails);
        },

        /**
         * 候选镜像（确定性）：纯查询，无副作用。
         * 先剔除连续失败超限的，再按用户勾选过滤；都没勾选则退回延迟最低的 10 个。
         * 输出按延迟升序 —— 手动弹窗、「最快节点下载」「复制链接」依赖此顺序，
         * 顺序必须稳定可预期（自动下载的分流请用 balanced()）。
         */
        candidates() {
            const alive = this.nodes.filter((n) => (this.fails[n.url] || 0) < NODE_FAIL_LIMIT);
            const pool = alive.length ? alive : this.nodes;
            const picked = pool.filter((n) => this.visible.includes(n.url));
            return picked.length ? picked : pool.slice(0, 10);
        },

        /**
         * 候选镜像（均衡型）：在确定性排序基础上做「延迟档内随机」。
         * 自动下载专用——延迟相近的节点质量相当，固定顺序会让全网用户集中
         * 打同几个最快源（羊群效应：公益源被打爆 → 限速 → 大家一起变慢）。
         * 手动弹窗必须用 candidates()，否则「最快节点」会名不副实。
         */
        balanced() {
            return Utils.tierShuffle(this.candidates());
        },
        isFresh(url) { return (this.lastOk[url] || 0) > Date.now() - PRECHECK_TTL; },
        /** 新鲜候选同样档内随机：自动路径才有分流意义 */
        freshCandidates() { return Utils.tierShuffle(this.candidates().filter((n) => this.isFresh(n.url))); },

        isStale() {
            return !this.nodes.length || (Date.now() - this.updatedAt > NODE_TTL);
        }
    };

    /** 节点加载：API → 内置测速 → 保留旧值；两条路径均并入内置镜像池统一管理 */
    async function loadNodes(reason) {
        try {
            NodeStore.setNodes(NodeStore.mergeBuiltin(await nodesFromApi()));
            Log.info(reason + '刷新：接口返回 ' + NodeStore.nodes.length + ' 个节点（含内置池）');
            return true;
        } catch (e) {
            Log.warn(reason + '刷新：接口失败 →', e.message);
        }
        try {
            NodeStore.setNodes(NodeStore.mergeBuiltin(await nodesFromProbe()));
            Log.info(reason + '刷新：内置测速得到 ' + NodeStore.nodes.length + ' 个节点');
            return true;
        } catch (e) {
            Log.warn(reason + '刷新：内置测速失败 →', e.message);
        }
        NodeStore.emit();
        return false;
    }

    /* ======================================================================
     * L5-a · CAPABILITY —— Downloader：只管「发射」，不接管下载
     *
     * 职责边界：
     *   脚本（本层）：挑选镜像 → HEAD 预检 → 原生 a[download] 点击
     *   浏览器原生通道：把下载事件交给默认下载器 或 Gopeed 浏览器扩展
     *   Gopeed 扩展：通过 chrome.downloads 事件监听原生下载并拦截
     *
     * 脚本一旦走 GM_download / blob / objectURL 中转，就绕开了原生下载事件，
     * Gopeed 永远拦不到——所以这里只有 clickAnchor 一条路径。
     * 镜像可用性靠 HEAD 预检判断：失败记入健康度并自动换下一个。
     * ==================================================================== */

    /** GitHub 原链 + 镜像前缀 → 镜像直链
     *  常规前缀以 / 拼接；以 ? & = 结尾的查询串式前缀（如 down.npee.cn/?）免斜杠直拼 */
    function mirrorUrl(githubUrl, nodeUrl) {
        if (!githubUrl || !nodeUrl) return '';
        const node = String(nodeUrl).replace(/\/+$/, '');
        const sep = /[?=&]$/.test(node) ? '' : '/';
        return node + sep + String(githubUrl).replace(/^\/+/, '');
    }

    /**
     * 通过原生 <a download> 触发浏览器下载事件。
     * 关键：Gopeed 浏览器扩展监听的就是这条原生事件——
     * 因此脚本只此一条路径，不中转、不接字节，确保下载工具能正常接管。
     */
    function clickAnchor(href, filename) {
        const a = document.createElement('a');
        a.href = href;
        if (filename) a.download = filename;
        a.rel = 'noopener';
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        setTimeout(() => a.remove(), 1000);
    }

    /** HEAD 预检：确认镜像真的能给文件，再把直链交给浏览器 */
    function precheck(url, timeoutMs) {
        return gmRequest({ url, method: 'HEAD', timeout: timeoutMs || HEAD_TIMEOUT })
            .then((res) => {
                const m = /content-length:\s*(\d+)/i.exec(res.responseHeaders || '');
                return { ok: true, size: m ? parseInt(m[1], 10) : -1 };
            })
            .catch((e) => ({ ok: false, error: (e && e.message) || '预检失败' }));
    }

    const Downloader = {
        degradedUntil: 0,   // 降级窗口截止时间（内存级，不持久化——重启浏览器即重置）

        /** 直链交付：原生 a[download] 点击，发射后即交还浏览器，脚本不再介入 */
        deliver(githubUrl, filename) {
            clickAnchor(githubUrl, filename);
        },

        /**
         * 自动模式两段式（先快后稳）：
         *   ① fast-path：fresh 候选（5 分钟内预检成功过）直接 fire，跳过预检 → 0ms
         *   ② 慢路径：逐个短预检（2.5s）轮换，失败换下一个
         *   ③ 兜底：全部失败时对最快节点直接放行一次（仍是 clickAnchor 原生通道）
         *
         * 注意：fast-path 故意不刷新 lastOk 时间戳——采用固定窗口而非滑动窗口，
         * 保证持续使用时仍会每 5 分钟重新验证一次，避免镜像悄悄失效却一直拿坏链接。
         * @returns Promise<{ok, nodeUrl?, blind?, size?, error?, trace:string[]}>
         */
        async runAuto(githubUrl, filename, hooks) {
            hooks = hooks || {};
            if (!NodeStore.nodes.length) await loadNodes('自动下载');
            const trace = [];
            // fast-path:fresh 候选直接 fire,跳过预检
            const fresh = NodeStore.freshCandidates().slice(0, NODE_RETRY_MAX);
            if (fresh.length) {
                const best = fresh[0];
                if (hooks.onNode) hooks.onNode(best, 1, 1, false);
                this.deliver(mirrorUrl(githubUrl, best.url), filename);
                return { ok: true, nodeUrl: best.url, blind: false, trace };
            }
            const list = NodeStore.balanced().slice(0, NODE_RETRY_MAX);
            if (!list.length) return { ok: false, error: '没有可用镜像节点', trace: [] };

            // 降级窗口：上一轮预检全军覆没，期间不再逐个预检（否则每次下载都白等
            // 4×2.5s 才走到兜底），直接对最快节点 blind 放行；预检一旦成功即清除窗口。
            if (Date.now() < this.degradedUntil) {
                const best = list[0];
                if (hooks.onNode) hooks.onNode(best, 1, 1, true);
                this.deliver(mirrorUrl(githubUrl, best.url), filename);
                trace.push('降级窗口 · 直发 ' + Utils.shortDomain(best.url));
                return { ok: true, nodeUrl: best.url, blind: true, trace };
            }

            for (let i = 0; i < list.length; i++) {
                const node = list[i];
                if (hooks.onNode) hooks.onNode(node, i + 1, list.length, false);
                const target = mirrorUrl(githubUrl, node.url);
                const head = await precheck(target, HEAD_TIMEOUT_FAST);
                if (head.ok) {
                    this.degradedUntil = 0;
                    NodeStore.markOk(node.url);
                    this.deliver(target, filename);
                    return { ok: true, nodeUrl: node.url, size: head.size, blind: false, trace };
                }
                // 405/501 = 该镜像不支持 HEAD 探测，属「测不出」而非「不可用」：
                // 计入失败会把好节点逐步踢出候选（失败数持久化，2 次即出局），故豁免。
                const headUnsupported = /^HTTP (405|501)$/.test(head.error || '');
                if (!headUnsupported) NodeStore.markFail(node.url);
                trace.push(Utils.shortDomain(node.url) + ' ✗ ' + head.error + (headUnsupported ? '（无 HEAD）' : ''));
                Log.warn('镜像预检失败 →', Utils.shortDomain(node.url), head.error, headUnsupported ? '(不支持 HEAD，不计失败)' : '');            }

            // 轮转耗尽：预检可能误判（部分镜像不支持 HEAD），对最快节点直接放行
            this.degradedUntil = Date.now() + DEGRADED_WINDOW;
            const best = list[0];
            if (hooks.onNode) hooks.onNode(best, list.length, list.length, true);
            this.deliver(mirrorUrl(githubUrl, best.url), filename);
            return { ok: true, nodeUrl: best.url, blind: true, trace };
        }
    };

    /* ======================================================================
     * L5-b · CAPABILITY —— Injector：规则表驱动，无硬编码 if/else 分支
     * ==================================================================== */

    const Injector = {
        timer: null,

        /**
         * 下载入口回调：由 L7 装配层注入（View.download，按全自动/手动弹窗分流）。
         * L5 能力层不反向依赖 L6 视图层——未装配时退化为直发浏览器。
         */
        onDownload(githubUrl, filename) {
            Downloader.deliver(githubUrl, filename || Utils.filenameFromUrl(githubUrl));
        },

        activeScenarios() {
            const cfg = Settings.get().inject;
            const host = location.hostname;
            return SCENARIOS.filter((s) => {
                if (!cfg[s.key]) return false;
                if (s.hosts && !s.hosts.includes(host)) return false;
                return true;
            });
        },

        build(githubUrl, filename) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'ghb-dl-btn';
            btn.title = '镜像加速下载';
            btn.dataset.ghbUrl = githubUrl;
            btn.setAttribute('aria-label', '镜像加速下载');
            btn.innerHTML = Icons.download + '<span>镜像下载</span>';
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                this.onDownload(githubUrl, filename || Utils.filenameFromUrl(githubUrl));
            });
            return btn;
        },

        attach(container, link, scenario) {
            if (!container || !link || !link.href) return;
            const href = link.href;
            const name = scenario.name(link) || Utils.filenameFromUrl(href);
            const existing = scenario.inline
                ? (link.nextElementSibling && link.nextElementSibling.matches('.ghb-dl-btn') ? link.nextElementSibling : null)
                : Array.from(container.children).find((el) => el.matches('.ghb-dl-btn'));
            if (existing) {
                // React/Turbo 可能保留链接节点但删掉按钮；按真实 DOM 校验，而不是信任一次性 dataset 标记。
                if (existing.dataset.ghbUrl === href) return;
                existing.remove();
            }
            const btn = this.build(href, name);
            btn.dataset.ghbUrl = href;
            if (scenario.inline) link.after(btn);
            else container.appendChild(btn);
        },

        run() {
            if (!Settings.get().showPageButtons) return;   // 主开关：关闭则页面内不注入按钮
            this.activeScenarios().forEach((s) => {
                let links;
                try {
                    links = document.querySelectorAll(s.selector);
                } catch {
                    return;
                }
                links.forEach((link) => {
                    this.attach(s.container(link), link, s);
                });
            });
        },

        schedule(delay) {
            clearTimeout(this.timer);
            this.timer = setTimeout(() => this.run(), delay || 0);
        }
        // SPA 重扫由 L7 Watcher 统一驱动（路由变化 / 相关 DOM 增量 / 兜底轮询）
    };
    /* ======================================================================
     * L5-c · CAPABILITY —— Enhancer：Release 增强显示
     *   Release 增强显示核心能力（DOM 编排层），四大能力均可独立开关、持久化于 Settings.enhance：
     *     groupSort        文件按平台分组、按当前系统/架构排序、推荐最可能安装包
     *     downloadCount    通过 GitHub API 显示各文件下载量
     *     replaceTime      相对时间 → 精确时间
     *     collapsibleNotes 更新日志可折叠
     *   主动排除冲突/冗余的部分：代理下拉（易与其他脚本重复）、回到顶部按钮。
     *   纯计算在 L2-b（Arch.*），本层只做 DOM 编排与数据获取。
     * ==================================================================== */

    const Enhancer = {
        _os: null,           // 用户手动覆盖的 OS
        _arch: null,         // 用户手动覆盖的架构
        _detectedArch: null, // UA-CH / 渲染器补充探测到的真实架构
        _boxes: [],          // 已登记处理的 release details
        _rowIds: new WeakMap(),
        _nextRowId: 1,

        active(key) { return !!Settings.get().enhance[key]; },

        rowId(row) {
            let id = this._rowIds.get(row);
            if (!id) {
                id = 'r' + (this._nextRowId++);
                this._rowIds.set(row, id);
            }
            return id;
        },

        currentArch() {
            return this._arch || this._detectedArch || Arch.getCurrentArch();
        },

        applyDetectedArch(arch) {
            if (!arch || this._arch || arch === (this._detectedArch || Arch.getCurrentArch())) return;
            this._detectedArch = arch;
            document.querySelectorAll('.gh-arch-select').forEach((select) => { select.value = arch; });
            this.pruneBoxes();
            this._boxes.forEach((details) => {
                if (this.active('groupSort')) this.formatAndSort(details);
            });
        },

        readRendererArch() {
            if (typeof WebGLRenderingContext === 'undefined') return null;
            try {
                const canvas = document.createElement('canvas');
                const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
                if (!gl) return null;
                const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
                const renderer = debugInfo
                    ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL)
                    : gl.getParameter(gl.RENDERER);
                const loseContext = gl.getExtension('WEBGL_lose_context');
                if (loseContext && loseContext.loseContext) loseContext.loseContext();
                return Arch.mapRendererArch(renderer);
            } catch {
                return null;
            }
        },

        async refineArch() {
            let arch = null;
            try {
                const hints = navigator.userAgentData;
                if (hints && typeof hints.getHighEntropyValues === 'function') {
                    const values = await hints.getHighEntropyValues(['architecture', 'bitness']);
                    arch = Arch.mapHintArch(values && values.architecture, values && values.bitness);
                }
            } catch {
                arch = null;
            }
            if (!arch) arch = this.readRendererArch();
            this.applyDetectedArch(arch);
        },

        isAssetDetails(details) {
            if (!details || details.closest('.markdown-body')) return false;
            if (details.classList.contains('gh-meta-files-wrapper') || details.classList.contains('gh-group-aux-wrapper')) return false;
            if (details.querySelector('a[href*="/releases/download/"], a[href*="/archive/"]')) return true;
            const summary = details.querySelector('summary');
            return !!(summary && /(?:assets?|downloads?|资产|附件|资源)/i.test(summary.textContent || ''));
        },

        /** 行内 meta 容器（平台标签 / 下载量共同挂载点），幂等创建 */
        ensureMetaContainer(row) {
            let mc = row.querySelector('.gh-meta-container');
            if (!mc) {
                mc = document.createElement('div');
                mc.className = 'gh-meta-container d-flex flex-items-center flex-shrink-0 mr-3';
                const right = row.querySelector('.col-md-6') || row.querySelector('.flex-auto.flex-justify-end');
                const sha = right ? right.querySelector('.flex-1') : null;
                if (sha) sha.insertBefore(mc, sha.firstChild);
                else if (right) right.insertBefore(mc, right.firstChild);
                else { const left = row.querySelector('.col-lg-6'); if (left) left.appendChild(mc); else row.appendChild(mc); }
            }
            return mc;
        },

        /* ---- 页面级扫描：releases 页做分组/下载量；全局做时间/日志 ---- */
        scan() {
            if (this.active('replaceTime')) this.replaceTimes();
            if (this.active('collapsibleNotes')) this.processNotes();

            if (!/^\/[^\/]+\/[^\/]+\/releases/.test(location.pathname)) return;
            const repo = Arch.getRepoInfo();
            if (!repo) return;
            if (!(this.active('groupSort') || this.active('downloadCount'))) return;

            document.querySelectorAll('details').forEach((details) => {
                if (!this.isAssetDetails(details)) return;
                this.processBox(details, repo, this.findTagName(details));
            });
        },
        // SPA 重扫由 L7 Watcher 统一驱动

        /* ---- 相对时间替换（兼容 Shadow DOM 与实际渲染层） ---- */
        replaceTimes() {
            document.querySelectorAll('relative-time:not([data-gh-replaced])').forEach((el) => {
                const dt = el.getAttribute('datetime');
                if (!dt) return;
                const d = new Date(dt);
                if (isNaN(d.getTime())) return;
                const pad = (n) => String(n).padStart(2, '0');
                const s = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' +
                          pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
                el.setAttribute('data-gh-replaced', '1');
                if (el.shadowRoot) el.shadowRoot.textContent = s;
                el.textContent = s;
                el.style.cssText = 'font-variant-numeric: tabular-nums;';
            });
        },

        /* ---- 更新日志手动折叠（默认展开） ---- */
        processNotes() {
            document.querySelectorAll('.markdown-body.tmp-my-3:not(.gh-notes-processed)').forEach((el) => {
                el.classList.add('gh-notes-processed');
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'gh-notes-toggle';
                btn.innerHTML = '<span class="gh-notes-chevron"></span>更新日志';
                btn.addEventListener('click', (e) => {
                    e.preventDefault();
                    const collapsed = el.classList.toggle('gh-notes-collapsed');
                    btn.classList.toggle('is-collapsed', collapsed);
                });
                el.parentNode.insertBefore(btn, el);
            });
        },

        findTagName(details) {
            const decode = (value) => {
                try { return decodeURIComponent(value); }
                catch { return value; }
            };
            const tagInHref = (href) => {
                const match = String(href || '').match(/\/releases\/tag\/([^?#]+?)\/?(?:[?#].*)?$/);
                return match ? decode(match[1]) : null;
            };
            const pathTag = tagInHref(location.pathname + location.search);
            if (pathTag) return pathTag;
            let node = details.parentElement;
            while (node && node !== document.body) {
                const tags = new Set();
                node.querySelectorAll('a[href*="/releases/tag/"]').forEach((link) => {
                    if (details.contains(link) || link.closest('.markdown-body')) return;
                    const tag = tagInHref(link.getAttribute('href'));
                    if (tag) tags.add(tag);
                });
                if (tags.size === 1) return tags.values().next().value;
                if (tags.size > 1) return null;
                node = node.parentElement;
            }
            return null;
        },

        /** 剪掉已脱离文档的 release 块：SPA 长会话下避免对僵尸 DOM 做无谓重排
         *  （块内不自建观察者，懒加载资产由全局 Watcher 命中后经 scan() 重排覆盖） */
        pruneBoxes() {
            this._boxes = this._boxes.filter((d) => d.isConnected);
        },

        /* ---- 处理单个 release 折叠块（幂等：首次登记监听，之后每次按需重排/重注控件） ----
         * 事件驱动（参考 include-fragment 懒加载机制）：资产列表就绪/变化统一由
         * L7 Watcher 的全局观察命中后驱动 scan() 到达此处，块内不再挂 MutationObserver。 */
        processBox(details, repo, tag) {
            const first = details.dataset.ghBox !== '1';
            details.dataset.ghBox = '1';

            if (first) {
                this.pruneBoxes();
                this._boxes.push(details);
                details.addEventListener('toggle', () => {
                    if (details.open && this.active('groupSort')) this.formatAndSort(details);
                });
            }

            this.injectControls(details, repo, tag);
            if (details.open && this.active('groupSort')) this.formatAndSort(details);
            if (details._assets) this.injectCounts(details, details._assets);
        },

        /** 通用下拉构造（OS / 架构共用）：写入选中值、同步页面同名下拉、全量重排 */
        buildSelect(cls, options, selected, onPick) {
            const sel = document.createElement('select');
            sel.className = cls;
            options.forEach((o) => {
                const opt = document.createElement('option');
                opt.value = o.value; opt.textContent = o.label;
                if (o.value === selected) opt.selected = true;
                sel.appendChild(opt);
            });
            sel.addEventListener('click', (e) => e.stopPropagation());
            sel.addEventListener('mousedown', (e) => e.stopPropagation());
            sel.addEventListener('change', () => {
                onPick(sel.value);
                document.querySelectorAll('.' + cls).forEach((s) => { s.value = sel.value; });
                this.pruneBoxes();   // 剪掉 SPA 跳转后脱离文档的旧块，避免对僵尸 DOM 做无谓重排
                this._boxes.forEach((d) => { if (this.active('groupSort')) this.formatAndSort(d); });
            });
            return sel;
        },

        /* ---- 注入/移除摘要区的控件（按开关实时生效，可关闭即移除） ---- */
        injectControls(details, repo, tag) {
            const summary = details.querySelector('summary');
            const titleSpan = summary ? (summary.querySelector('.d-inline-flex.flex-items-center') || summary) : null;
            if (!titleSpan) return;
            let dlBtn = titleSpan.querySelector('.gh-fetch-dl-btn');

            // 下载量按钮：以真实 DOM 为幂等依据，宿主重渲染后能自动补回；缺少 tag 时只做分组排序。
            if (this.active('downloadCount') && tag && repo) {
                if (!dlBtn) {
                    dlBtn = document.createElement('button');
                    dlBtn.type = 'button';
                    dlBtn.className = 'Button Button--secondary Button--small ml-3 gh-fetch-dl-btn';
                    dlBtn.innerHTML = '<span class="Button-content"><span class="Button-label">显示下载量</span></span>';
                    dlBtn.addEventListener('click', (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (details.dataset.ghFetching === '1') return;
                        details.dataset.ghFetching = '1';
                        dlBtn.querySelector('.Button-label').textContent = '获取中…';
                        dlBtn.disabled = true;
                        this.fetchCounts(repo, tag).then((assets) => {
                            details._assets = assets;
                            this.injectCounts(details, assets);
                            dlBtn.querySelector('.Button-label').textContent = '刷新下载量';
                        }).catch(() => {
                            dlBtn.querySelector('.Button-label').textContent = '获取失败(限流)';
                        }).finally(() => {
                            details.dataset.ghFetching = '';
                            dlBtn.disabled = false;
                        });
                    });
                    titleSpan.appendChild(dlBtn);
                }
                if (details._assets) this.injectCounts(details, details._assets);
            } else {
                if (dlBtn) dlBtn.remove();
                details.querySelectorAll('.gh-dl-count').forEach((el) => el.remove());
            }

            // OS / 架构 下拉 + 架构说明（与 groupSort 绑定，共用 buildSelect）
            if (this.active('groupSort')) {
                if (!titleSpan.querySelector('.gh-os-select')) {
                    titleSpan.appendChild(this.buildSelect(
                        'gh-os-select', Arch.OS_OPTIONS, this._os || Arch.getCurrentOS(),
                        (v) => { this._os = v; }));
                }
                if (!titleSpan.querySelector('.gh-arch-select')) {
                    titleSpan.appendChild(this.buildSelect(
                        'gh-arch-select', Arch.ARCH_OPTIONS, this.currentArch(),
                        (v) => { this._arch = v; }));

                    const help = document.createElement('button');
                    help.type = 'button';
                    help.className = 'gh-arch-help-btn';
                    help.textContent = '?';
                    help.title = '架构说明';
                    help.addEventListener('mousedown', (e) => e.stopPropagation());
                    help.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); this.showArchHelp(); });
                    titleSpan.appendChild(help);
                }
            } else {
                const os = titleSpan.querySelector('.gh-os-select');
                if (os) os.remove();
                const arch = titleSpan.querySelector('.gh-arch-select');
                if (arch) arch.remove();
                const help = titleSpan.querySelector('.gh-arch-help-btn');
                if (help) help.remove();
            }
        },

        /* ---- 分组排序核心 ---- */
        listParent(details, rows) {
            const remembered = details._listParent;
            if (remembered && details.contains(remembered)
                && !remembered.classList.contains('gh-group-aux-wrapper')
                && !remembered.classList.contains('gh-meta-files-wrapper')) return remembered;
            details._listParent = rows[0].parentNode;
            return details._listParent;
        },

        classifyRows(rows, os, arch) {
            rows.forEach((row) => {
                const link = row.querySelector('a[href*="/releases/download/"], a[href*="/archive/"], a[href*="/attestations/"]');
                let group = { id: 'other', showTag: false };
                let score = -1000000;
                let fileName = '';
                if (link) {
                    const href = link.getAttribute('href') || '';
                    fileName = Arch.getFileNameFromLink(link);
                    group = href.includes('/archive/') ? { id: 'source', showTag: false }
                        : href.includes('/attestations/') ? { id: 'meta', showTag: false }
                        : Arch.parseFileGroup(fileName);
                    score = Arch.calculateMatchScore(fileName, os, group.id, arch);
                }
                row.dataset.matchScore = String(score);
                row._group = group;
                row._link = link;
                row._file = fileName;
                row._arch = fileName ? Arch.parseFileArch(fileName) : null;
            });
        },

        sortState(rows, os, arch) {
            // 内容 + 节点身份签名：宿主替换同一 href 的节点、切换 OS/架构或增删文件都会触发重排；
            // 脚本自身重排后签名保持稳定，Watcher 下一轮扫描可以直接返回，避免 DOM 抖动。
            const sig = os + '|' + arch + '|' + rows
                .map((r) => this.rowId(r) + ':' + ((r._link && r._link.getAttribute('href')) || ''))
                .sort()
                .join('|');
            const beforeOrder = rows.map((r) => this.rowId(r)).join(',');
            const styled = rows.every((r) => this.isRowStyled(r, sig));
            return { sig, beforeOrder, styled };
        },

        isRowStyled(row, sig) {
            if (row.dataset.ghSortSig !== sig) return false;
            if (!row.classList.contains(Arch.getGroupClass(row._group.id))) return false;
            const platformTag = row.querySelector('.gh-platform-tag');
            if (row._group.showTag) {
                if (!platformTag || platformTag.textContent !== row._group.name
                    || !platformTag.classList.contains(Arch.getTagClass(row._group.id))) return false;
            } else if (platformTag) return false;
            const archTag = row.querySelector('.gh-arch-tag');
            if (row._arch) {
                if (!archTag || archTag.textContent !== Arch.getArchLabel(row._arch)) return false;
            } else if (archTag) return false;
            return true;
        },

        styleRow(row, sig) {
            row.style.borderTop = '';
            row.style.borderLeft = '';
            row.style.backgroundColor = '';
            Array.from(row.classList)
                .filter((c) => c.startsWith('gh-group-'))
                .forEach((c) => row.classList.remove(c));
            row.classList.add(Arch.getGroupClass(row._group.id));
            const mc = this.ensureMetaContainer(row);
            mc.querySelectorAll('.gh-platform-tag, .gh-arch-tag').forEach((t) => t.remove());
            if (row._group.showTag) {
                const tag = document.createElement('span');
                tag.className = 'Label gh-platform-tag ' + Arch.getTagClass(row._group.id) + ' mr-2';
                tag.textContent = row._group.name;
                mc.appendChild(tag);
            }
            if (row._arch) {
                const archTag = document.createElement('span');
                archTag.className = 'Label gh-arch-tag mr-2';
                archTag.textContent = Arch.getArchLabel(row._arch);
                mc.appendChild(archTag);
            }
            row.dataset.ghSortSig = sig;
        },

        appendGroupedRows(parent, sorted, styleRow) {
            let gid = null, seg = [];
            const flush = () => {
                if (!seg.length) return;
                const g = seg[0]._group.id;
                const main = [], aux = [];
                seg.forEach((r) => {
                    (Arch.isAuxiliaryFile(r._file || '') ? aux : main).push(r);
                });
                main.forEach((r) => { parent.appendChild(r); styleRow(r); });
                if (aux.length) {
                    const w = document.createElement('details');
                    w.className = 'gh-group-aux-wrapper ' + Arch.getGroupClass(g);
                    const s = document.createElement('summary');
                    s.textContent = '校验/增量文件 (' + aux.length + ')';
                    w.appendChild(s);
                    aux.forEach((r) => { w.appendChild(r); styleRow(r); });
                    parent.appendChild(w);
                }
                seg = [];
            };
            const normal = sorted.filter((r) => r._group.id !== 'meta');
            const meta = sorted.filter((r) => r._group.id === 'meta');
            normal.forEach((r) => { if (r._group.id !== gid) flush(); gid = r._group.id; seg.push(r); });
            flush();

            if (meta.length) {
                const w = document.createElement('details');
                w.className = 'gh-meta-files-wrapper';
                const s = document.createElement('summary');
                s.textContent = '签名 / 校验 / 元数据 (' + meta.length + ')';
                w.appendChild(s);
                meta.forEach((r) => { w.appendChild(r); styleRow(r); });
                parent.appendChild(w);
            }
        },

        moveShowAllToEnd(parent) {
            const showAll = Array.from(parent.children).find((c) =>
                !c.querySelector('a[href*="/releases/download/"], a[href*="/archive/"]') &&
                !c.classList.contains('gh-meta-files-wrapper') &&
                !c.classList.contains('gh-group-aux-wrapper') &&
                /show all|显示全部|显示所有/i.test(c.textContent || ''));
            if (showAll) parent.appendChild(showAll);
        },

        formatAndSort(details) {
            const rows = Array.from(details.querySelectorAll('li')).filter((r) =>
                r.querySelector('a[href*="/releases/download/"], a[href*="/archive/"], a[href*="/attestations/"]'));
            if (!rows.length) return;
            const parent = this.listParent(details, rows);
            const os = this._os || Arch.getCurrentOS();
            const arch = this.currentArch();
            this.classifyRows(rows, os, arch);
            const state = this.sortState(rows, os, arch);
            if (details.dataset.ghSortSig === state.sig
                && details.dataset.ghRowOrder === state.beforeOrder
                && state.styled) return;

            const originalIndex = new Map(rows.map((r, i) => [r, i]));
            const sorted = rows.slice().sort((a, b) =>
                (parseInt(b.dataset.matchScore, 10) - parseInt(a.dataset.matchScore, 10))
                || (originalIndex.get(a) - originalIndex.get(b)));
            rows.forEach((r) => r.remove());
            parent.querySelectorAll('.gh-meta-files-wrapper, .gh-group-aux-wrapper').forEach((w) => w.remove());
            this.appendGroupedRows(parent, sorted, (row) => this.styleRow(row, state.sig));
            this.moveShowAllToEnd(parent);
            const afterOrder = Array.from(details.querySelectorAll('li'))
                .filter((r) => r.querySelector('a[href*="/releases/download/"], a[href*="/archive/"], a[href*="/attestations/"]'))
                .map((r) => this.rowId(r))
                .join(',');
            details.dataset.ghSortSig = state.sig;
            details.dataset.ghRowOrder = afterOrder;
        },

        /* ---- 下载量：GitHub API ---- */
        async fetchCounts(repo, tag) {
            const res = await gmRequest({
                url: 'https://api.github.com/repos/' + encodeURIComponent(repo.owner) + '/' + encodeURIComponent(repo.repo) + '/releases/tags/' + encodeURIComponent(tag),
                headers: { 'Accept': 'application/vnd.github+json', 'User-Agent': 'GitHub-Boost-Helper/1.0.0' },
                timeout: 12000
            });
            const data = typeof res.response === 'string' ? JSON.parse(res.response) : res.response;
            if (!data || !Array.isArray(data.assets)) {
                throw new Error((data && data.message) || '响应缺少 assets');
            }
            return data.assets;
        },

        injectCounts(details, assets) {
            if (!assets) return;
            const exact = new Map();
            const folded = new Map();
            assets.forEach((asset) => {
                if (!asset || !asset.name) return;
                exact.set(asset.name, asset);
                const key = String(asset.name).toLowerCase();
                if (!folded.has(key)) folded.set(key, asset);
            });
            const rows = Array.from(details.querySelectorAll('li')).filter((r) =>
                r.querySelector('a[href*="/releases/download/"], a[href*="/archive/"]'));
            rows.forEach((row) => {
                const link = row.querySelector('a[href*="/releases/download/"], a[href*="/archive/"]');
                if (!link) return;
                const fn = Arch.getFileNameFromLink(link);
                const asset = exact.get(fn) || folded.get(fn.toLowerCase());
                if (!asset) return;
                let span = row.querySelector('.gh-dl-count');
                if (!span) {
                    span = document.createElement('span');
                    span.className = 'color-fg-muted flex-shrink-0 d-flex flex-items-center mr-2 gh-dl-count';
                    span.style.whiteSpace = 'nowrap';
                    span.innerHTML =
                        '<svg aria-hidden="true" height="16" viewBox="0 0 16 16" version="1.1" width="16" data-view-component="true" class="octicon octicon-download mr-1" style="flex-shrink:0;min-width:16px;">' +
                        '<path d="M2.75 14A1.75 1.75 0 0 1 1 12.25v-2.5a.75.75 0 0 1 1.5 0v2.5c0 .138.112.25.25.25h10.5a.25.25 0 0 0 .25-.25v-2.5a.75.75 0 0 1 1.5 0v2.5A1.75 1.75 0 0 1 13.25 14Z"></path>' +
                        '<path d="M7.25 7.689V2a.75.75 0 0 1 1.5 0v5.689l1.97-1.969a.749.749 0 1 1 1.06 1.06l-3.25 3.25a.749.749 0 0 1-1.06 0L4.22 6.78a.749.749 0 1 1 1.06-1.06l1.97 1.969Z"></path>' +
                        '</svg><span>' + Arch.formatCount(asset.download_count) + '</span>';
                    this.ensureMetaContainer(row).appendChild(span);
                } else {
                    const label = span.querySelector('span');
                    if (label) label.textContent = Arch.formatCount(asset.download_count);
                }
            });
        },

        /* ---- 架构说明弹窗（全局复用） ---- */
        _archModal: null,
        showArchHelp() {
            if (!this._archModal) {
                const overlay = document.createElement('div');
                overlay.className = 'gh-arch-help-overlay';
                overlay.innerHTML =
                    '<div class="gh-arch-help-modal">' +
                    '  <button type="button" class="gh-arch-help-close" aria-label="关闭">×</button>' +
                    '  <h3>设备架构说明</h3>' +
                    '  <p class="gh-arch-help-tip">架构指 CPU 指令集架构(ISA)，决定软件能否运行，不同架构一般不兼容。</p>' +
                    '  <table>' +
                    '    <thead><tr><th>架构</th><th>别名</th><th>常见设备</th><th>说明</th></tr></thead>' +
                    '    <tbody>' +
                    '      <tr><td><strong>x86</strong></td><td>i386、i686、32 位</td><td>老电脑、旧工控机</td><td>Intel/AMD 32 位，已逐渐淘汰</td></tr>' +
                    '      <tr><td><strong>x86_64</strong></td><td>amd64、x64</td><td>大多数 Windows/Linux PC</td><td>桌面与服务器最常见</td></tr>' +
                    '      <tr><td><strong>ARM32</strong></td><td>armv7、armeabi-v7a</td><td>老安卓手机、树莓派早期</td><td>32 位 ARM</td></tr>' +
                    '      <tr><td><strong>ARM64</strong></td><td>aarch64、arm64</td><td>新安卓 / 鸿蒙手机、平板、Apple Silicon、树莓派 3/4/5</td><td>移动设备主流</td></tr>' +
                    '      <tr><td><strong>Universal</strong></td><td>universal</td><td>macOS 通用包等</td><td>同时兼容 x64 与 ARM64，排序次于明确匹配当前架构的包</td></tr>' +
                    '    </tbody>' +
                    '  </table>' +
                    '  <p class="gh-arch-help-tip">排序依次考虑：所选系统 / 所选架构明确匹配 / universal / 未标注架构的默认包 / 不匹配架构。未标注架构的文件以发布说明为准。</p>' +
                    '</div>';
                overlay.querySelector('.gh-arch-help-close').addEventListener('click', () => { overlay.style.display = 'none'; });
                overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.style.display = 'none'; });
                overlay.style.display = 'none';
                document.body.appendChild(overlay);
                this._archModal = overlay;
            }
            this._archModal.style.display = 'flex';
        }
    };

    /* ======================================================================
     * L6 · VIEW —— 样式表 / 快捷入口 / 面板 / 下载弹窗 / Toast
     * ==================================================================== */

    const CSS = `
/* 主题色挂在 html 上：注入到页面里的按钮与 toast 不在 .ghb-scope 内，
   同样需要读到这些变量；明暗切换直接跟随 GitHub 的 data-color-mode */
html{
  --ghb-accent:#5bd68f; --ghb-accent-2:#3fbd76; --ghb-accent-fg:#07120c;
  --ghb-good:#5bd68f; --ghb-warn:#e5b35b; --ghb-bad:#ff7b72;
}
html[data-color-mode="light"]{
  --ghb-accent:#18794e; --ghb-accent-2:#11623e; --ghb-accent-fg:#ffffff;
}
.ghb-scope{
  --ghb-bg:#0b1014; --ghb-bg-2:#101820; --ghb-bg-3:#17242e;
  --ghb-bd:#263641; --ghb-bd-2:#1b2932;
  --ghb-fg:#e9eef2; --ghb-fg-2:#a3b1bb; --ghb-fg-3:#788892;
  --ghb-shadow:0 20px 70px rgba(0,0,0,.42);
  font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;
  color:var(--ghb-fg); font-size:13px; line-height:1.5;
}
.ghb-scope.ghb-light{
  --ghb-bg:#f7faf8; --ghb-bg-2:#ffffff; --ghb-bg-3:#eef4f1;
  --ghb-bd:#d5e0da; --ghb-bd-2:#e4ece7;
  --ghb-fg:#101820; --ghb-fg-2:#4d5f68; --ghb-fg-3:#66766f;
  --ghb-shadow:0 18px 48px rgba(16,24,32,.16);
}
.ghb-scope svg{width:1em;height:1em;fill:currentColor;flex:none;vertical-align:-.125em;}

/* ---------- 入口：body 级固定快捷入口，不向 React 页头插入节点 ---------- */
#ghb-launcher{
  position:fixed; right:18px; bottom:18px; z-index:2147483000;
  display:inline-flex; align-items:center; justify-content:center; gap:6px;
  height:36px; min-width:36px; padding:0 12px; margin:0;
  border:1px solid var(--ghb-bd); border-radius:999px;
  background:var(--ghb-bg-2); color:var(--ghb-fg); cursor:pointer;
  box-shadow:0 8px 24px rgba(0,0,0,.24); pointer-events:auto;
  font-family:inherit; font-size:12px; line-height:1;
  transition:background .15s, border-color .15s, color .15s, transform .15s;
}
#ghb-launcher:hover{background:var(--ghb-bg-3); border-color:var(--ghb-fg-3); transform:translateY(-1px);}
#ghb-launcher .ghb-lau-mark{width:18px;height:18px;display:flex;align-items:center;justify-content:center;flex:none;}
#ghb-launcher .ghb-lau-mark svg{width:18px;height:18px;}
@media (max-width:520px){#ghb-launcher{right:12px;bottom:12px;height:40px;padding:0 11px;}}

/* ---------- 遮罩 ---------- */
#ghb-overlay{
  position:fixed; inset:0; z-index:2147483001;
  background:rgba(0,0,0,.5); opacity:0; visibility:hidden; pointer-events:none;
  transition:opacity .2s, visibility .2s;
}
#ghb-overlay.ghb-open{opacity:1; visibility:visible; pointer-events:auto;}

/* ---------- 面板：居中，三 Tab ---------- */
#ghb-panel{
  position:fixed; left:50%; top:50%; z-index:2147483002;
  width:560px; max-width:calc(100vw - 28px); max-height:86vh;
  background:var(--ghb-bg); border:1px solid var(--ghb-bd);
  border-radius:16px; box-shadow:var(--ghb-shadow);
  display:flex; flex-direction:column; overflow:hidden;
  opacity:0; visibility:hidden; transform:translate(-50%,-46%) scale(.97); pointer-events:none;
  transition:opacity .22s, transform .22s cubic-bezier(.4,0,.2,1), visibility .22s;
}
#ghb-panel.ghb-open{opacity:1; visibility:visible; transform:translate(-50%,-50%) scale(1); pointer-events:auto;}

.ghb-head{display:flex; align-items:center; gap:10px; padding:14px 16px; border-bottom:1px solid var(--ghb-bd-2); flex:none;}
.ghb-head .ghb-mark{width:24px;height:24px;}
.ghb-head .ghb-mark svg{width:24px;height:24px;}
.ghb-head h2{margin:0; font-size:15px; font-weight:600; color:var(--ghb-fg);}
.ghb-head .ghb-ver{font-size:11px; color:var(--ghb-fg-2); border:1px solid var(--ghb-bd); border-radius:999px; padding:1px 7px;}
.ghb-head .ghb-spacer{flex:1;}
.ghb-icon-btn{
  width:28px; height:28px; display:flex; align-items:center; justify-content:center;
  border:none; border-radius:6px; background:transparent; color:var(--ghb-fg-2);
  cursor:pointer; font-size:16px; transition:background .15s, color .15s;
}
.ghb-icon-btn:hover{background:var(--ghb-bg-3); color:var(--ghb-fg);}

.ghb-tabs{display:flex; border-bottom:1px solid var(--ghb-bd-2); flex:none; background:var(--ghb-bg-2); overflow-x:auto; scrollbar-width:none;}
.ghb-tab{
  flex:1; padding:10px 0; border:none; background:transparent; cursor:pointer;
  font-family:inherit; font-size:13px; color:var(--ghb-fg-2);
  border-bottom:2px solid transparent; transition:color .15s, background .15s;
}
.ghb-tab:hover{color:var(--ghb-fg); background:var(--ghb-bg-3);}
.ghb-tab.ghb-on{color:var(--ghb-fg); font-weight:600; border-bottom-color:var(--ghb-accent);}

.ghb-body{flex:1; overflow-y:auto; min-height:180px;}
.ghb-body::-webkit-scrollbar{width:8px;}
.ghb-body::-webkit-scrollbar-thumb{background:var(--ghb-bd); border-radius:4px;}
.ghb-page{display:none;}
.ghb-page.ghb-on{display:block;}

/* ---------- 概览：先给结论，再给动作 ---------- */
.ghb-overview{padding:16px 16px 18px;}
.ghb-hero{display:flex; align-items:flex-start; justify-content:space-between; gap:14px; margin-bottom:14px;}
.ghb-eyebrow{display:block; margin-bottom:5px; color:var(--ghb-accent); font-size:10px; font-weight:700; letter-spacing:.12em;}
.ghb-hero h3{margin:0; color:var(--ghb-fg); font-size:18px; line-height:1.25; letter-spacing:-.02em;}
.ghb-hero p{margin:6px 0 0; max-width:390px; color:var(--ghb-fg-2); font-size:12px; line-height:1.65;}
.ghb-pill{display:inline-flex; align-items:center; gap:6px; flex:none; padding:5px 9px; border:1px solid var(--ghb-bd); border-radius:999px; background:var(--ghb-bg-2); color:var(--ghb-fg-2); font-size:11px; white-space:nowrap;}
.ghb-kpi-grid{display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; margin-bottom:12px;}
.ghb-kpi{position:relative; min-height:86px; padding:12px; border:1px solid var(--ghb-bd-2); border-radius:12px; background:var(--ghb-bg-2); overflow:hidden;}
.ghb-kpi::after{content:''; position:absolute; right:-18px; bottom:-24px; width:66px; height:66px; border-radius:50%; background:var(--ghb-accent-soft, rgba(91,214,143,.12));}
.ghb-kpi-label{display:flex; align-items:center; gap:6px; color:var(--ghb-fg-2); font-size:11px;}
.ghb-kpi-icon{width:20px; height:20px; display:inline-flex; align-items:center; justify-content:center; border-radius:6px; background:var(--ghb-accent-soft, rgba(91,214,143,.12)); color:var(--ghb-accent);}
.ghb-kpi-icon svg{width:13px; height:13px;}
.ghb-kpi-value{display:block; margin-top:7px; color:var(--ghb-fg); font-size:24px; font-weight:700; line-height:1; font-variant-numeric:tabular-nums;}
.ghb-kpi-help{display:block; margin-top:5px; color:var(--ghb-fg-3); font-size:10px;}
.ghb-overview-grid{display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px;}
.ghb-overview-card{padding:13px; border:1px solid var(--ghb-bd-2); border-radius:12px; background:var(--ghb-bg-2);}
.ghb-overview-card h4{margin:0; color:var(--ghb-fg); font-size:12px; font-weight:650;}
.ghb-overview-card p{margin:5px 0 11px; color:var(--ghb-fg-2); font-size:11px; line-height:1.55;}
.ghb-overview-actions{display:flex; flex-wrap:wrap; gap:6px;}
.ghb-overview-note{margin-top:10px; padding:9px 11px; border:1px solid var(--ghb-bd-2); border-radius:9px; background:var(--ghb-bg-3); color:var(--ghb-fg-2); font-size:11px; line-height:1.55;}
.ghb-overview-note b{color:var(--ghb-fg);}
.ghb-chip{display:inline-flex; align-items:center; gap:5px; padding:2px 7px; border:1px solid var(--ghb-bd); border-radius:999px; color:var(--ghb-fg-2); font-size:10px;}
.ghb-chip.ghb-chip-good{color:var(--ghb-good); border-color:color-mix(in srgb, var(--ghb-good) 45%, var(--ghb-bd));}
.ghb-chip.ghb-chip-warn{color:var(--ghb-warn); border-color:color-mix(in srgb, var(--ghb-warn) 45%, var(--ghb-bd));}
@media (max-width: 520px){.ghb-overview-grid{grid-template-columns:1fr;}.ghb-hero{flex-direction:column;}.ghb-kpi-value{font-size:21px;}}

.ghb-status{
  display:flex; align-items:center; gap:8px; padding:10px 16px;
  font-size:12px; color:var(--ghb-fg-2); border-bottom:1px solid var(--ghb-bd-2);
  background:var(--ghb-bg-2);
}
.ghb-dot{width:8px;height:8px;border-radius:50%;background:var(--ghb-fg-3);flex:none;}
.ghb-dot.ghb-online{background:var(--ghb-good);}
.ghb-dot.ghb-offline{background:var(--ghb-bad);}
.ghb-status .ghb-tail{margin-left:auto; color:var(--ghb-fg-3);}

.ghb-toolbar{display:flex; flex-wrap:wrap; gap:6px; padding:10px 16px; border-bottom:1px solid var(--ghb-bd-2);}
.ghb-btn{
  display:inline-flex; align-items:center; gap:5px; padding:5px 10px;
  border:1px solid var(--ghb-bd); border-radius:6px; background:var(--ghb-bg-3);
  color:var(--ghb-fg); font-family:inherit; font-size:12px; cursor:pointer;
  white-space:nowrap; transition:background .15s, border-color .15s, opacity .15s;
}
.ghb-btn:hover{background:var(--ghb-bd); border-color:var(--ghb-fg-3);}
.ghb-btn[disabled]{opacity:.5; pointer-events:none;}
.ghb-btn.ghb-primary{background:var(--ghb-accent); border-color:var(--ghb-accent); color:var(--ghb-accent-fg);}
.ghb-btn.ghb-primary:hover{background:var(--ghb-accent-2);}
.ghb-btn.ghb-danger:hover{background:var(--ghb-bad); border-color:var(--ghb-bad); color:#fff;}
.ghb-btn svg{font-size:14px;}
.ghb-spin{animation:ghb-spin 1s linear infinite;}
@keyframes ghb-spin{to{transform:rotate(360deg);}}

.ghb-field{display:flex; align-items:center; gap:8px; padding:6px 16px 10px;}
.ghb-input{
  flex:1; min-width:0; padding:6px 9px; border:1px solid var(--ghb-bd);
  border-radius:6px; background:var(--ghb-bg-2); color:var(--ghb-fg);
  font-family:inherit; font-size:13px;
}
.ghb-input:focus{outline:none; border-color:var(--ghb-accent);}

.ghb-list{padding:4px 0;}
.ghb-row{display:flex; align-items:center; gap:10px; padding:8px 16px; transition:background .12s;}
.ghb-row:hover{background:var(--ghb-bg-2);}
.ghb-cb{position:relative; width:16px; height:16px; flex:none; cursor:pointer;}
.ghb-cb input{position:absolute; inset:0; width:100%; height:100%; margin:0; opacity:0; cursor:pointer; z-index:1;}
.ghb-cb span{
  display:block; width:16px; height:16px; border:1.5px solid var(--ghb-bd);
  border-radius:4px; background:var(--ghb-bg); transition:background .15s, border-color .15s;
}
.ghb-cb input:checked + span{background:var(--ghb-accent); border-color:var(--ghb-accent);}
.ghb-cb input:checked + span::after{
  content:''; display:block; width:4px; height:8px; margin:1px 0 0 4.5px;
  border:solid #fff; border-width:0 2px 2px 0; transform:rotate(45deg);
}
.ghb-main{flex:1; min-width:0;}
.ghb-name{font-size:13px; color:var(--ghb-fg); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;}
.ghb-meta{display:flex; align-items:center; gap:6px; margin-top:3px; font-size:11px; color:var(--ghb-fg-2);}
.ghb-bar{height:3px; width:64px; border-radius:2px; background:var(--ghb-bg-3); overflow:hidden; flex:none;}
.ghb-bar i{display:block; height:100%; border-radius:2px;}
.ghb-tag{font-size:11px; padding:1px 6px; border-radius:999px; border:1px solid var(--ghb-bd); color:var(--ghb-fg-2);}
/* 文字色与进度条填充色分开，避免 .ghb-tag 被染成同色背景 */
.ghb-t-fast{color:var(--ghb-good);}
.ghb-t-mid{color:var(--ghb-warn);}
.ghb-t-slow{color:var(--ghb-bad);}
.ghb-f-fast{background:var(--ghb-good);}
.ghb-f-mid{background:var(--ghb-warn);}
.ghb-f-slow{background:var(--ghb-bad);}

.ghb-empty{padding:32px 16px; text-align:center; color:var(--ghb-fg-2); font-size:13px;}
.ghb-empty small{display:block; margin-top:6px; color:var(--ghb-fg-3);}
.ghb-hint{padding:10px 16px; font-size:12px; color:var(--ghb-fg-2); border-bottom:1px solid var(--ghb-bd-2); background:var(--ghb-bg-2);}

.ghb-setting{display:flex; align-items:center; gap:12px; padding:12px 16px; border-bottom:1px solid var(--ghb-bd-2);}
.ghb-setting:last-child{border-bottom:none;}
.ghb-setting .ghb-label{flex:1; min-width:0;}
.ghb-setting .ghb-lt{display:block; font-size:13px; font-weight:500; color:var(--ghb-fg);}
.ghb-setting .ghb-ld{display:block; font-size:11px; color:var(--ghb-fg-2); margin-top:2px;}
.ghb-switch{position:relative; width:40px; height:22px; flex:none; cursor:pointer;}
.ghb-switch input{position:absolute; inset:0; width:100%; height:100%; margin:0; opacity:0; cursor:pointer; z-index:1;}
.ghb-switch i{
  display:block; width:40px; height:22px; border-radius:11px;
  background:var(--ghb-bd); transition:background .22s; position:relative;
}
.ghb-switch i::after{
  content:''; position:absolute; top:3px; left:3px; width:16px; height:16px;
  border-radius:50%; background:#fff; transition:transform .22s cubic-bezier(.4,0,.2,1);
}
.ghb-switch input:checked + i{background:var(--ghb-accent);}
.ghb-switch input:checked + i::after{transform:translateX(18px);}

.ghb-about{padding:14px 16px; font-size:12px; color:var(--ghb-fg-2); border-top:1px solid var(--ghb-bd-2);}
.ghb-about b{color:var(--ghb-fg); font-weight:600;}

.ghb-foot{
  display:flex; align-items:center; justify-content:space-between; gap:8px;
  padding:8px 16px; border-top:1px solid var(--ghb-bd-2);
  background:var(--ghb-bg-2); font-size:11px; color:var(--ghb-fg-3); flex:none;
}

/* ---------- 下载弹窗 ---------- */
#ghb-dl{
  position:fixed; inset:0; z-index:2147483003; display:flex;
  align-items:center; justify-content:center;
  opacity:0; visibility:hidden; pointer-events:none; transition:opacity .2s, visibility .2s;
}
#ghb-dl.ghb-open{opacity:1; visibility:visible; pointer-events:auto;}
#ghb-dl .ghb-dl-bg{position:absolute; inset:0; background:rgba(0,0,0,.6);}
#ghb-dl .ghb-card{
  position:relative; width:440px; max-width:calc(100vw - 32px); max-height:80vh;
  background:var(--ghb-bg); border:1px solid var(--ghb-bd); border-radius:14px;
  box-shadow:var(--ghb-shadow); display:flex; flex-direction:column; overflow:hidden;
  transform:translateY(10px) scale(.98); transition:transform .22s cubic-bezier(.4,0,.2,1);
}
#ghb-dl.ghb-open .ghb-card{transform:none;}
.ghb-file{padding:10px 16px; background:var(--ghb-bg-2); border-bottom:1px solid var(--ghb-bd-2); flex:none;}
.ghb-file .ghb-f1{font-size:11px; color:var(--ghb-fg-2);}
.ghb-file .ghb-f2{font-size:13px; font-weight:600; color:var(--ghb-fg); word-break:break-all; margin-top:2px;}
.ghb-file .ghb-f3{display:flex; align-items:center; gap:8px; margin-top:8px; flex-wrap:wrap;}
.ghb-dl-sub{display:flex; justify-content:flex-end; padding:8px 16px 0; font-size:12px; color:var(--ghb-fg-2); flex:none;}
.ghb-nodes{flex:1; overflow-y:auto; padding:4px 0; min-height:120px;}
.ghb-nodes::-webkit-scrollbar{width:8px;}
.ghb-nodes::-webkit-scrollbar-thumb{background:var(--ghb-bd); border-radius:4px;}
.ghb-nrow{display:flex; align-items:center; gap:8px; padding:8px 16px;}
.ghb-nrow:hover{background:var(--ghb-bg-2);}
.ghb-nrow .ghb-nd{flex:1; min-width:0; font-size:13px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;}

/* ---------- 页面注入的下载按钮 ---------- */
.ghb-dl-btn{
  display:inline-flex; align-items:center; gap:4px; margin-left:6px;
  padding:2px 8px; border:1px solid var(--ghb-accent); border-radius:5px;
  background:transparent; color:var(--ghb-accent); font-family:inherit;
  font-size:12px; font-weight:500; line-height:1.5; cursor:pointer;
  vertical-align:middle; white-space:nowrap; flex:none; transition:background .15s, color .15s;
}
.ghb-dl-btn:hover{background:var(--ghb-accent); color:var(--ghb-accent-fg);}
.ghb-dl-btn svg{width:12px; height:12px; fill:currentColor;}

/* ---------- Toast ---------- */
#ghb-launcher:focus-visible,
#ghb-panel :focus-visible,
#ghb-dl :focus-visible{outline:2px solid var(--ghb-accent); outline-offset:2px;}
@media (prefers-reduced-motion: reduce){
  #ghb-launcher, #ghb-overlay, #ghb-panel, #ghb-dl, #ghb-toasts, .ghb-toast, .ghb-spin{
    animation-duration:.01ms !important; animation-iteration-count:1 !important; transition-duration:.01ms !important;
  }
}
#ghb-toasts{position:fixed; bottom:24px; left:50%; transform:translateX(-50%); z-index:2147483004; display:flex; flex-direction:column; gap:8px; align-items:center; pointer-events:none;}
.ghb-toast{
  display:flex; align-items:center; gap:8px; max-width:min(560px, calc(100vw - 32px));
  padding:9px 14px; border-radius:8px; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;
  font-size:13px; color:#fff; box-shadow:0 6px 20px rgba(0,0,0,.35);
  opacity:0; transform:translateY(12px); transition:opacity .22s, transform .22s;
}
.ghb-toast.ghb-show{opacity:1; transform:none;}
.ghb-toast.ghb-info{background:#1f6feb;}
.ghb-toast.ghb-ok{background:var(--ghb-good);}
.ghb-toast.ghb-warn{background:#9e6a03;}

    /* ---------- 增强显示：Release 分组 / 平台标签 / OS·架构下拉 / 折叠 / 架构说明 ---------- */
    .gh-group-win { border-left: 4px solid var(--color-accent-emphasis, #1f6feb) !important; background-color: var(--color-accent-subtle, rgba(56,139,253,0.1)) !important; }
    .gh-group-win:hover { background-color: var(--color-accent-muted, rgba(56,139,253,0.15)) !important; }
    .gh-group-win a[href*="/releases/download/"], .gh-group-win a[href*="/archive/"] { color: var(--color-accent-emphasis, #1f6feb) !important; }

    .gh-group-mac { border-left: 4px solid var(--color-done-emphasis, #8957e5) !important; background-color: var(--color-done-subtle, rgba(137,87,229,0.1)) !important; }
    .gh-group-mac:hover { background-color: var(--color-done-muted, rgba(137,87,229,0.15)) !important; }
    .gh-group-mac a[href*="/releases/download/"], .gh-group-mac a[href*="/archive/"] { color: var(--color-done-emphasis, #8957e5) !important; }

    .gh-group-harmony { border-left: 4px solid var(--color-success-emphasis, #2da44e) !important; background-color: var(--color-success-subtle, rgba(46,160,67,0.1)) !important; }
    .gh-group-harmony:hover { background-color: var(--color-success-muted, rgba(46,160,67,0.15)) !important; }
    .gh-group-harmony a[href*="/releases/download/"], .gh-group-harmony a[href*="/archive/"] { color: var(--color-success-emphasis, #2da44e) !important; }

    .gh-group-mobile { border-left: 4px solid #e3b341 !important; background-color: rgba(227,179,65,0.12) !important; }
    .gh-group-mobile:hover { background-color: rgba(227,179,65,0.18) !important; }
    .gh-group-mobile a[href*="/releases/download/"], .gh-group-mobile a[href*="/archive/"] { color: #e3b341 !important; }

    .gh-group-linux-rpm { border-left: 4px solid var(--color-danger-emphasis, #f85149) !important; background-color: var(--color-danger-subtle, rgba(248,81,73,0.1)) !important; }
    .gh-group-linux-rpm:hover { background-color: var(--color-danger-muted, rgba(248,81,73,0.15)) !important; }
    .gh-group-linux-rpm a[href*="/releases/download/"], .gh-group-linux-rpm a[href*="/archive/"] { color: var(--color-danger-emphasis, #f85149) !important; }

    .gh-group-linux-deb { border-left: 4px solid var(--color-severe-emphasis, #db6d28) !important; background-color: var(--color-severe-subtle, rgba(219,109,40,0.1)) !important; }
    .gh-group-linux-deb:hover { background-color: var(--color-severe-muted, rgba(219,109,40,0.15)) !important; }
    .gh-group-linux-deb a[href*="/releases/download/"], .gh-group-linux-deb a[href*="/archive/"] { color: var(--color-severe-emphasis, #db6d28) !important; }

    .gh-group-linux-arch { border-left: 4px solid var(--color-sponsors-emphasis, #bf4b8a) !important; background-color: var(--color-sponsors-subtle, rgba(191,75,138,0.1)) !important; }
    .gh-group-linux-arch:hover { background-color: var(--color-sponsors-muted, rgba(191,75,138,0.15)) !important; }
    .gh-group-linux-arch a[href*="/releases/download/"], .gh-group-linux-arch a[href*="/archive/"] { color: var(--color-sponsors-emphasis, #bf4b8a) !important; }

    .gh-group-linux-appimage { border-left: 4px solid #20c997 !important; background-color: rgba(32,201,151,0.1) !important; }
    .gh-group-linux-appimage:hover { background-color: rgba(32,201,151,0.15) !important; }
    .gh-group-linux-appimage a[href*="/releases/download/"], .gh-group-linux-appimage a[href*="/archive/"] { color: #20c997 !important; }

    .gh-group-linux-flatpak { border-left: 4px solid #0abda0 !important; background-color: rgba(10,189,160,0.1) !important; }
    .gh-group-linux-flatpak:hover { background-color: rgba(10,189,160,0.15) !important; }
    .gh-group-linux-flatpak a[href*="/releases/download/"], .gh-group-linux-flatpak a[href*="/archive/"] { color: #0abda0 !important; }

    .gh-group-linux-other { border-left: 4px solid var(--color-attention-emphasis, #9e6a03) !important; background-color: var(--color-attention-subtle, rgba(210,153,34,0.1)) !important; }
    .gh-group-linux-other:hover { background-color: var(--color-attention-muted, rgba(210,153,34,0.15)) !important; }
    .gh-group-linux-other a[href*="/releases/download/"], .gh-group-linux-other a[href*="/archive/"] { color: var(--color-attention-emphasis, #9e6a03) !important; }

    .gh-group-other { border-left: 4px solid transparent !important; }

    .gh-group-docs { border-left: 4px solid var(--borderColor-default, #30363d) !important; }
    .gh-group-docs a[href*="/releases/download/"], .gh-group-docs a[href*="/archive/"] { color: var(--fgColor-muted, #8b949e) !important; }

    .gh-platform-tag { background-color: transparent !important; }
    .gh-platform-tag.gh-tag-win { color: var(--color-accent-emphasis, #1f6feb) !important; border-color: var(--color-accent-emphasis, #1f6feb) !important; }
    .gh-platform-tag.gh-tag-mac { color: var(--color-done-emphasis, #8957e5) !important; border-color: var(--color-done-emphasis, #8957e5) !important; }
    .gh-platform-tag.gh-tag-harmony { color: var(--color-success-emphasis, #2da44e) !important; border-color: var(--color-success-emphasis, #2da44e) !important; }
    .gh-platform-tag.gh-tag-mobile { color: #e3b341 !important; border-color: #e3b341 !important; }
    .gh-platform-tag.gh-tag-linux-rpm { color: var(--color-danger-emphasis, #f85149) !important; border-color: var(--color-danger-emphasis, #f85149) !important; }
    .gh-platform-tag.gh-tag-linux-deb { color: var(--color-severe-emphasis, #db6d28) !important; border-color: var(--color-severe-emphasis, #db6d28) !important; }
    .gh-platform-tag.gh-tag-linux-arch { color: var(--color-sponsors-emphasis, #bf4b8a) !important; border-color: var(--color-sponsors-emphasis, #bf4b8a) !important; }
    .gh-platform-tag.gh-tag-linux-appimage { color: #20c997 !important; border-color: #20c997 !important; }
    .gh-platform-tag.gh-tag-linux-flatpak { color: #0abda0 !important; border-color: #0abda0 !important; }
    .gh-platform-tag.gh-tag-linux-other { color: var(--color-attention-emphasis, #9e6a03) !important; border-color: var(--color-attention-emphasis, #9e6a03) !important; }
    .gh-platform-tag.gh-tag-docs { color: var(--fgColor-muted, #8b949e) !important; border-color: var(--borderColor-default, #30363d) !important; }
    .gh-arch-tag {
      background-color: transparent !important;
      color: var(--fgColor-muted, #8b949e) !important;
      border-color: var(--borderColor-default, #30363d) !important;
      font-variant-numeric: tabular-nums;
    }

    .gh-os-select, .gh-arch-select {
      appearance: auto; cursor: pointer; font-size: 12px; font-weight: 500; line-height: 20px;
      padding: 3px 8px; margin-left: 8px;
      background-color: var(--button-default-bgColor-rest, var(--color-btn-bg, #21262d));
      border: 1px solid var(--button-default-borderColor-rest, var(--color-btn-border, rgba(240,246,252,0.1)));
      border-radius: 6px; color: var(--button-default-fgColor-rest, var(--color-btn-text, #c9d1d9));
    }
    .gh-os-select:hover, .gh-arch-select:hover {
      background-color: var(--button-default-bgColor-hover, var(--color-btn-hover-bg, #30363d));
      border-color: var(--button-default-borderColor-hover, var(--color-btn-hover-border, rgba(240,246,252,0.3)));
    }

    .gh-meta-files-wrapper > summary, .gh-group-aux-wrapper > summary {
      cursor: pointer; padding: 8px 16px; font-size: 12px; color: var(--fgColor-muted, var(--color-fg-muted, #8b949e));
      border-top: 1px solid var(--borderColor-muted, var(--color-border-muted, #30363d));
    }
    .gh-meta-files-wrapper > summary:hover, .gh-group-aux-wrapper > summary:hover { color: var(--fgColor-default, var(--color-fg-default, #e6edf3)); }
    .gh-group-aux-wrapper > li { border-left: none !important; background-color: transparent !important; }

    .gh-notes-toggle {
      appearance: none; background: none; border: none; padding: 0; margin: 0 0 8px;
      display: inline-flex; align-items: center; gap: 6px; cursor: pointer; user-select: none;
      color: var(--fgColor-muted, var(--color-fg-muted, #8b949e)); font-size: 14px; font-weight: 600;
    }
    .gh-notes-toggle:hover { color: var(--fgColor-default, var(--color-fg-default, #e6edf3)); }
    .markdown-body.gh-notes-collapsed { display: none !important; }
    .gh-notes-chevron { display: inline-block; width: 0; height: 0; border-left: 4px solid transparent; border-right: 4px solid transparent; border-top: 6px solid currentColor; transition: transform 0.12s ease; transform-origin: 50% 40%; }
    .gh-notes-toggle.is-collapsed .gh-notes-chevron { transform: rotate(-90deg); }

    .gh-arch-help-btn {
      appearance: none; width: 22px; height: 22px; line-height: 1; padding: 0; margin-left: 4px; flex-shrink: 0;
      display: inline-flex; align-items: center; justify-content: center; cursor: pointer; font-size: 12px; font-weight: 600;
      background-color: var(--button-default-bgColor-rest, var(--color-btn-bg, #21262d));
      border: 1px solid var(--button-default-borderColor-rest, var(--color-btn-border, rgba(240,246,252,0.1)));
      border-radius: 6px; color: var(--button-default-fgColor-rest, var(--color-btn-text, #c9d1d9));
    }
    .gh-arch-help-btn:hover { background-color: var(--button-default-bgColor-hover, var(--color-btn-hover-bg, #30363d)); border-color: var(--button-default-borderColor-hover, var(--color-btn-hover-border, rgba(240,246,252,0.3))); }

    .gh-arch-help-overlay { position: fixed; inset: 0; z-index: 2147482999; background-color: rgba(1,4,9,0.6); display: flex; align-items: center; justify-content: center; }
    .gh-arch-help-modal {
      background-color: var(--color-canvas-default, #0d1117); border: 1px solid var(--color-border-default, #30363d);
      border-radius: 8px; padding: 16px 20px; max-width: 92vw; max-height: 85vh; overflow: auto; position: relative;
      box-shadow: var(--shadow-floating-large, 0 8px 24px rgba(0,0,0,0.4));
    }
    .gh-arch-help-modal h3 { margin: 0 0 8px; font-size: 16px; }
    .gh-arch-help-tip { margin: 0 0 12px; font-size: 12px; color: var(--color-fg-muted, #8b949e); }
    .gh-arch-help-modal table { border-collapse: collapse; width: 100%; font-size: 13px; }
    .gh-arch-help-modal th, .gh-arch-help-modal td { border: 1px solid var(--color-border-default, #30363d); padding: 6px 10px; text-align: left; vertical-align: top; }
    .gh-arch-help-modal th { background-color: var(--color-canvas-subtle, #161b22); font-weight: 600; }
    .gh-arch-help-close {
      position: absolute; top: 6px; right: 10px; background: none; border: none; color: var(--color-fg-muted, #8b949e);
      cursor: pointer; font-size: 22px; line-height: 1; padding: 0;
    }
    .gh-arch-help-close:hover { color: var(--color-fg-default, #e6edf3); }
    .gh-dl-count { font-size: 12px; }

.ghb-toast.ghb-err{background:#b62324;}
`;

    const View = {
        el: {},

        /* ---------- 主题跟随 GitHub 明暗模式 ---------- */
        theme() {
            const mode = document.documentElement.getAttribute('data-color-mode');
            if (mode === 'light' || mode === 'dark') return mode;
            return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
        },
        applyTheme() {
            const light = this.theme() === 'light';
            [this.el.launcher, this.el.panel, this.el.dl].forEach((n) => {
                if (n) n.classList.toggle('ghb-light', light);
            });
        },

        mount() {
            GM_addStyle(CSS);

            const launcher = document.createElement('button');
            launcher.id = 'ghb-launcher';
            launcher.className = 'ghb-scope';
            launcher.type = 'button';
            launcher.title = '打开 GitHub 加速助手';
            launcher.setAttribute('aria-label', '打开 GitHub 加速助手');
            launcher.setAttribute('aria-controls', 'ghb-panel');
            launcher.setAttribute('aria-expanded', 'false');
            launcher.innerHTML =
                '<span class="ghb-lau-mark">' + Icons.mark + '</span><span>加速</span>';
            // GitHub 页头可能由 React/Turbo 接管；固定入口挂到 body，避免插队、错位和宿主重渲染吞掉点击。
            document.body.appendChild(launcher);

            const overlay = document.createElement('div');
            overlay.id = 'ghb-overlay';
            document.body.appendChild(overlay);

            const panel = document.createElement('div');
            panel.id = 'ghb-panel';
            panel.className = 'ghb-scope';
            document.body.appendChild(panel);

            const dl = document.createElement('div');
            dl.id = 'ghb-dl';
            dl.className = 'ghb-scope';
            dl.innerHTML =
                '<div class="ghb-dl-bg"></div>' +
                '<div class="ghb-card">' +
                '  <div class="ghb-head">' +
                '    <span class="ghb-mark">' + Icons.mark + '</span>' +
                '    <h2>镜像加速下载</h2>' +
                '    <span class="ghb-spacer"></span>' +
                '    <button class="ghb-icon-btn" id="ghb-dl-refresh" title="刷新节点">' + Icons.refresh + '</button>' +
                '    <button class="ghb-icon-btn" id="ghb-dl-close" title="关闭">' + Icons.close + '</button>' +
                '  </div>' +
                '  <div class="ghb-file">' +
                '    <div class="ghb-f1">下载文件</div>' +
                '    <div class="ghb-f2" id="ghb-dl-name">-</div>' +
                '    <div class="ghb-f3">' +
                '      <button class="ghb-btn ghb-primary" id="ghb-dl-fast">' + Icons.bolt + '最快节点下载</button>' +
                '      <button class="ghb-btn" id="ghb-dl-copy">' + Icons.copy + '复制链接</button>' +
                '    </div>' +
                '  </div>' +
                '  <div class="ghb-dl-sub"><span id="ghb-dl-count"></span></div>' +
                '  <div class="ghb-nodes" id="ghb-dl-nodes"></div>' +
                '  <div class="ghb-foot"><span>' + VERSION_LABEL + '</span><span>作者 ' + AUTHOR + '</span></div>' +
                '</div>';
            document.body.appendChild(dl);

            Object.assign(this.el, { launcher, overlay, panel, dl });
            this.applyTheme();

            const mo = new MutationObserver(() => this.applyTheme());
            mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-color-mode', 'data-dark-theme', 'data-light-theme'] });

            this.Panel.mount(panel);
            this.DlModal.mount(dl);
            this.bindLauncher(launcher, overlay);
            // 入口已嵌入宿主页头，无需悬浮或拖拽。
        },

        bindLauncher(launcher, overlay) {
            launcher.addEventListener('click', () => this.Panel.toggle());
            overlay.addEventListener('click', () => this.Panel.toggle());
        },

        /** body 被 Turbo 整体替换后，重新挂回入口和浮层，事件监听仍绑定在原节点上。 */
        ensureMounted() {
            if (!document.body || !this.el.launcher) return;
            [this.el.launcher, this.el.overlay, this.el.panel, this.el.dl].forEach((node) => {
                if (node && node.parentNode !== document.body) document.body.appendChild(node);
            });
            this.applyLauncherVisible();
        },

        restoreLauncherPos() {
            this.ensureMounted();
        },

        /** 快捷入口显示状态的唯一写入口：设置项、DOM、面板勾选框三者同步 */
        setLauncherVisible(on) {
            Settings.set({ showLauncher: !!on });
            this.applyLauncherVisible();
        },

        applyLauncherVisible() {
            const on = !!Settings.get().showLauncher;
            if (this.el.launcher) this.el.launcher.style.display = on ? 'flex' : 'none';
            const cb = document.getElementById('ghb-s-launcher');
            if (cb) cb.checked = on;
        },

        /** 统一下载入口：由 autoDownload 分流——开=全自动最快节点直发（无感）；关=弹窗手选（脚本不接管下载） */
        download(githubUrl, filename) {
            if (!githubUrl) { this.Toast.err('链接无效'); return; }
            const name = filename || Utils.filenameFromUrl(githubUrl);
            if (Settings.get().autoDownload) this.autoDownload(githubUrl, name);
            else this.DlModal.open(githubUrl, name);
        },

        /**
         * 全自动：fresh 候选直接 fire，否则轮换预检。
         * 两个体验保障：
         *   ① 延迟展示 sticky —— fast-path 常在 150ms 内完成，立刻弹 toast 会一闪而过反而碍眼
         *   ② try/finally 释放 _autoBusy —— 异常时若不释放，自动下载将永久卡死只能刷新页面
         */
        async autoDownload(githubUrl, filename) {
            if (this._autoBusy) { this.Toast.warn('已有下载任务在进行中'); return; }
            this._autoBusy = true;
            let sticky = null;
            const timer = setTimeout(() => {
                sticky = this.Toast.sticky('正在选择最快镜像…');
            }, 150);
            const done = (kind, msg) => { sticky ? sticky[kind](msg) : this.Toast[kind](msg); };
            try {
                const r = await Downloader.runAuto(githubUrl, filename, {
                    onNode: (node, i, n, last) => {
                        if (sticky) sticky.update('(' + i + '/' + n + ') 预检 ' + Utils.shortDomain(node.url) + (last ? '（兜底直连）' : '') + '…');
                    }
                });
                clearTimeout(timer);
                if (r.ok && r.blind) done('warn', '镜像预检均失败，已对最快节点直接放行 · ' + filename);
                else if (r.ok) done('ok', '已交给浏览器下载 · ' + filename + '（' + Utils.shortDomain(r.nodeUrl) + '）');
                else done('err', r.error + '｜可点「复制链接」手动下载');
            } catch (e) {
                clearTimeout(timer);
                done('err', '下载失败：' + ((e && e.message) || '未知错误'));
                Log.error('自动下载异常', e);
            } finally {
                clearTimeout(timer);
                this._autoBusy = false;   // 异常路径也必须释放，否则功能永久卡死
            }
        },

        /** 按钮旋转态包装：执行期间加 ghb-spin 并禁用，结束（含异常路径）统一恢复 */
        async spinLoad(btn, task) {
            const svg = btn.querySelector('svg');
            if (svg) svg.classList.add('ghb-spin');
            btn.disabled = true;
            try { return await task(); }
            finally {
                if (svg) svg.classList.remove('ghb-spin');
                btn.disabled = false;
            }
        },

        /* ---------- Toast ---------- */
        Toast: {
            host() {
                let h = document.getElementById('ghb-toasts');
                if (!h) {
                    h = document.createElement('div');
                    h.id = 'ghb-toasts';
                    h.setAttribute('role', 'status');
                    h.setAttribute('aria-live', 'polite');
                    h.setAttribute('aria-atomic', 'false');
                    document.body.appendChild(h);
                }
                return h;
            },

            show(msg, kind, ms) {
                // 懒创建：初始化完成前的提示不会被静默丢弃
                const host = this.host();
                const t = document.createElement('div');
                t.className = 'ghb-toast ghb-' + (kind || 'info');
                t.textContent = msg;
                host.appendChild(t);
                requestAnimationFrame(() => t.classList.add('ghb-show'));
                setTimeout(() => {
                    t.classList.remove('ghb-show');
                    setTimeout(() => t.remove(), 260);
                }, ms || (kind === 'err' ? 4200 : 2400));
            },

            /** 常驻状态提示：自动下载过程的反馈载体，结束时收敛为普通 toast */
            sticky(text) {
                const t = document.createElement('div');
                t.className = 'ghb-toast ghb-info';
                t.textContent = text;
                this.host().appendChild(t);
                requestAnimationFrame(() => t.classList.add('ghb-show'));
                let gone = false;
                const close = () => {
                    if (gone) return;
                    gone = true;
                    t.classList.remove('ghb-show');
                    setTimeout(() => t.remove(), 260);
                };
                return {
                    update(msg) { if (!gone) t.textContent = msg || text; },
                    ok(msg) { close(); View.Toast.ok(msg); },
                    warn(msg) { close(); View.Toast.warn(msg); },
                    err(msg) { close(); View.Toast.err(msg); }
                };
            },

            ok: (m) => View.Toast.show(m, 'ok'),
            warn: (m) => View.Toast.show(m, 'warn'),
            err: (m) => View.Toast.show(m, 'err'),
            info: (m) => View.Toast.show(m, 'info')
        },

        /* ---------- 管理面板 ---------- */
        Panel: {
            open: false,
            root: null,

            trapFocus(e) {
                if (e.key !== 'Tab' || !this.open) return;
                const nodes = this.root.querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href],[tabindex]:not([tabindex="-1"])');
                const list = [...nodes].filter((node) => node.offsetParent !== null);
                if (!list.length) return;
                const first = list[0];
                const last = list[list.length - 1];
                if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
                else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
            },

            mount(root) {
                this.root = root;
                root.setAttribute('role', 'dialog');
                root.setAttribute('aria-modal', 'true');
                root.setAttribute('aria-labelledby', 'ghb-panel-title');
                root.addEventListener('keydown', (e) => { if (e.key === 'Tab') this.trapFocus(e); });
                root.setAttribute('aria-hidden', 'true');
                root.tabIndex = -1;
                root.innerHTML =
                    '<div class="ghb-head">' +
                    '  <span class="ghb-mark">' + Icons.mark + '</span>' +
                    '  <h2 id="ghb-panel-title">GitHub 加速助手</h2>' +
                    '  <span class="ghb-ver">' + VERSION_LABEL + '</span>' +
                    '  <span class="ghb-spacer"></span>' +
                    '  <button class="ghb-icon-btn" id="ghb-panel-close" title="关闭" aria-label="关闭设置面板">' + Icons.close + '</button>' +
                    '</div>' +
                    '<div class="ghb-tabs" role="tablist" aria-label="GitHub 加速助手功能">' +
                    '  <button class="ghb-tab" id="ghb-tab-overview" role="tab" aria-controls="ghb-page-overview" aria-selected="false" data-tab="overview">概览</button>' +
                    '  <button class="ghb-tab" id="ghb-tab-nodes" role="tab" aria-controls="ghb-page-nodes" aria-selected="false" tabindex="-1" data-tab="nodes">节点</button>' +
                    '  <button class="ghb-tab" id="ghb-tab-inject" role="tab" aria-controls="ghb-page-inject" aria-selected="false" tabindex="-1" data-tab="inject">注入</button>' +
                    '  <button class="ghb-tab" id="ghb-tab-enhance" role="tab" aria-controls="ghb-page-enhance" aria-selected="false" tabindex="-1" data-tab="enhance">增强</button>' +
                    '  <button class="ghb-tab" id="ghb-tab-settings" role="tab" aria-controls="ghb-page-settings" aria-selected="false" tabindex="-1" data-tab="settings">设置</button>' +
                    '</div>' +
                    '<div class="ghb-body">' +
                    '  <div class="ghb-page" role="tabpanel" id="ghb-page-overview" aria-labelledby="ghb-tab-overview"></div>' +
                    '  <div class="ghb-page" role="tabpanel" id="ghb-page-nodes" aria-labelledby="ghb-tab-nodes"></div>' +
                    '  <div class="ghb-page" role="tabpanel" id="ghb-page-inject" aria-labelledby="ghb-tab-inject"></div>' +
                    '  <div class="ghb-page" role="tabpanel" id="ghb-page-enhance" aria-labelledby="ghb-tab-enhance"></div>' +
                    '  <div class="ghb-page" role="tabpanel" id="ghb-page-settings" aria-labelledby="ghb-tab-settings"></div>' +
                    '</div>' +
                    '<div class="ghb-foot"><span>作者 ' + AUTHOR + '</span><span id="ghb-panel-count"></span></div>';

                root.querySelector('#ghb-panel-close').addEventListener('click', () => this.toggle());
                root.querySelectorAll('.ghb-tab').forEach((btn) => {
                    btn.addEventListener('click', () => this.switch(btn.dataset.tab));
                    btn.addEventListener('keydown', (e) => {
                        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
                        const tabs = [...root.querySelectorAll('.ghb-tab')];
                        const index = tabs.indexOf(btn);
                        const next = tabs[(index + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
                        e.preventDefault();
                        this.switch(next.dataset.tab);
                        next.focus();
                    });
                });
                this.renderOverviewPage();
                this.renderNodesPage();
                this.renderInjectPage();
                this.renderEnhancePage();
                this.renderSettingsPage();
                this.switch(Settings.get().lastTab || 'overview');
            },

            toggle() {
                this.open = !this.open;
                View.el.panel.classList.toggle('ghb-open', this.open);
                View.el.overlay.classList.toggle('ghb-open', this.open);
                View.el.panel.setAttribute('aria-hidden', this.open ? 'false' : 'true');
                if (View.el.launcher) View.el.launcher.setAttribute('aria-expanded', this.open ? 'true' : 'false');
                if (this.open) {
                    this._lastFocus = document.activeElement;
                    this.refresh();
                    View.el.panel.focus();
                } else if (this._lastFocus && typeof this._lastFocus.focus === 'function') {
                    this._lastFocus.focus();
                } else if (View.el.launcher) {
                    View.el.launcher.focus();
                }
            },

            switch(tab) {
                // 旧版本可能残留已废弃页签（如 tools），回落到节点页
                if (!this.root.querySelector('#ghb-page-' + tab)) tab = 'nodes';
                Settings.set({ lastTab: tab });
                this.root.querySelectorAll('.ghb-tab').forEach((b) => {
                    const on = b.dataset.tab === tab;
                    b.classList.toggle('ghb-on', on);
                    b.setAttribute('aria-selected', on ? 'true' : 'false');
                    b.tabIndex = on ? 0 : -1;
                });
                this.root.querySelectorAll('.ghb-page').forEach((p) => {
                    const on = p.id === 'ghb-page-' + tab;
                    p.classList.toggle('ghb-on', on);
                    p.hidden = !on;
                    p.setAttribute('aria-hidden', on ? 'false' : 'true');
                });
            },

            refresh() {
                this.renderOverviewPage();
                this.renderNodesPage();
                this.renderInjectPage();
                this.renderEnhancePage();
                this.renderSettingsPage();
            },

            renderOverviewPage() {
                const page = this.root.querySelector('#ghb-page-overview');
                if (!page) return;
                const st = Settings.get();
                const nodes = NodeStore.nodes || [];
                const candidates = NodeStore.candidates();
                const measured = nodes.map((n) => n.latency || 0).filter((ms) => ms > 0 && ms < LATENCY_UNKNOWN);
                const avg = measured.length ? Math.round(measured.reduce((a, b) => a + b, 0) / measured.length) + 'ms' : '—';
                const injectOn = Object.keys(st.inject || {}).filter((k) => st.inject[k]).length;
                const enhanceOn = Object.keys(st.enhance || {}).filter((k) => st.enhance[k]).length;
                const ready = candidates.length > 0 && !NodeStore.isStale();
                const statusText = ready ? '节点就绪' : nodes.length ? '候选待刷新' : '等待同步';
                page.innerHTML =
                    '<div class="ghb-overview">' +
                    '  <div class="ghb-hero">' +
                    '    <div><span class="ghb-eyebrow">GITHUB TOOLKIT</span><h3>下载加速与 Release 增强</h3>' +
                    '      <p>把镜像选择、页内下载入口和 Release 信息增强收在一个低噪音控制台里。</p></div>' +
                    '    <span class="ghb-pill"><span class="ghb-dot ' + (ready ? 'ghb-online' : '') + '"></span>' + statusText + '</span>' +
                    '  </div>' +
                    '  <div class="ghb-kpi-grid">' +
                    '    <div class="ghb-kpi"><div class="ghb-kpi-label"><span class="ghb-kpi-icon">' + Icons.bolt + '</span>可用镜像</div><b class="ghb-kpi-value">' + candidates.length + '</b><span class="ghb-kpi-help">' + nodes.length + ' 个已同步</span></div>' +
                    '    <div class="ghb-kpi"><div class="ghb-kpi-label"><span class="ghb-kpi-icon">' + Icons.refresh + '</span>平均延迟</div><b class="ghb-kpi-value">' + avg + '</b><span class="ghb-kpi-help">' + (measured.length ? measured.length + ' 个已完成测速' : '尚无测速样本') + '</span></div>' +
                    '    <div class="ghb-kpi"><div class="ghb-kpi-label"><span class="ghb-kpi-icon">' + Icons.download + '</span>页面注入</div><b class="ghb-kpi-value">' + injectOn + '</b><span class="ghb-kpi-help">个下载场景已启用</span></div>' +
                    '    <div class="ghb-kpi"><div class="ghb-kpi-label"><span class="ghb-kpi-icon">' + Icons.mark + '</span>Release 增强</div><b class="ghb-kpi-value">' + enhanceOn + '</b><span class="ghb-kpi-help">项展示能力已启用</span></div>' +
                    '  </div>' +
                    '  <div class="ghb-overview-grid">' +
                    '    <div class="ghb-overview-card"><h4>镜像节点</h4><p>' + (candidates.length ? '候选队列可用，下载会自动优先选择低延迟节点。' : '先刷新节点，脚本才能为下载链接选择可用镜像。') + '</p><div class="ghb-overview-actions"><button class="ghb-btn ghb-primary" id="ghb-ov-refresh">' + Icons.refresh + '刷新节点</button><button class="ghb-btn" id="ghb-ov-probe">' + Icons.bolt + '全部测速</button><button class="ghb-btn" id="ghb-ov-nodes">管理节点</button></div></div>' +
                    '    <div class="ghb-overview-card"><h4>页面与 Release</h4><p>页面按钮按场景注入；Release 资产采用懒加载监听，展开后会自动补齐入口。</p><div class="ghb-overview-actions"><button class="ghb-btn" id="ghb-ov-inject">配置注入</button><button class="ghb-btn" id="ghb-ov-enhance">配置增强</button></div></div>' +
                    '  </div>' +
                    '  <div class="ghb-overview-note"><b>状态摘要</b> · ' + (Settings.get().autoDownload ? '全自动下载已开启' : '手动选择下载节点') + ' · ' + (Settings.get().showPageButtons ? '页内按钮已开启' : '页内按钮已关闭') + ' · 版本 ' + VERSION_LABEL + '</div>' +
                    '</div>';
                const refresh = page.querySelector('#ghb-ov-refresh');
                if (refresh) refresh.addEventListener('click', (e) => this.onRefresh(e.currentTarget));
                const probe = page.querySelector('#ghb-ov-probe');
                if (probe) probe.addEventListener('click', (e) => this.onProbe(e.currentTarget));
                const nodesBtn = page.querySelector('#ghb-ov-nodes');
                if (nodesBtn) nodesBtn.addEventListener('click', () => this.switch('nodes'));
                const injectBtn = page.querySelector('#ghb-ov-inject');
                if (injectBtn) injectBtn.addEventListener('click', () => this.switch('inject'));
                const enhanceBtn = page.querySelector('#ghb-ov-enhance');
                if (enhanceBtn) enhanceBtn.addEventListener('click', () => this.switch('enhance'));
            },

            renderNodesPage() {
                const page = this.root.querySelector('#ghb-page-nodes');
                const nodes = NodeStore.nodes;
                const online = nodes.length > 0;
                // 只统计已测速节点：未测速用 99999 占位，算进来会得出“最快 99999ms”这种假数据
                const lats = nodes.map((n) => n.latency || 0).filter((ms) => ms > 0 && ms < LATENCY_UNKNOWN);
                const summary = !online ? '暂无可用节点'
                    : lats.length
                        ? nodes.length + ' 个节点 · 最快 ' + Math.min.apply(null, lats) +
                          'ms · 平均 ' + Math.round(lats.reduce((a, b) => a + b, 0) / lats.length) + 'ms'
                        : nodes.length + ' 个节点 · 待测速';

                page.innerHTML =
                    '<div class="ghb-status">' +
                    '  <span class="ghb-dot ' + (online ? 'ghb-online' : 'ghb-offline') + '"></span>' +
                    '  <span>' + Utils.esc(summary) + '</span>' +
                    '  <span class="ghb-tail">更新 ' + Utils.clock(NodeStore.updatedAt) + '</span>' +
                    '</div>' +
                    '<div class="ghb-toolbar">' +
                    '  <button class="ghb-btn" id="ghb-n-refresh">' + Icons.refresh + '刷新节点</button>' +
                    '  <button class="ghb-btn" id="ghb-n-probe">' + Icons.bolt + '全部测速</button>' +
                    '  <button class="ghb-btn" id="ghb-n-all">全选</button>' +
                    '  <button class="ghb-btn" id="ghb-n-none">全不选</button>' +
                    '  <button class="ghb-btn" id="ghb-n-top">Top10</button>' +
                    '</div>' +
                    '<div class="ghb-field"><input class="ghb-input" id="ghb-n-filter" placeholder="筛选域名…" value="' +
                        Utils.esc(this.filter || '') + '"></div>' +
                    '<div class="ghb-field"><input class="ghb-input" id="ghb-n-add" placeholder="添加自建节点，如 https://gh.example.com">' +
                        '<button class="ghb-btn" id="ghb-n-add-btn">添加</button></div>' +
                    '<div class="ghb-list" id="ghb-n-list"></div>';

                page.querySelector('#ghb-n-refresh').addEventListener('click', (e) => this.onRefresh(e.currentTarget));
                page.querySelector('#ghb-n-probe').addEventListener('click', (e) => this.onProbe(e.currentTarget));
                page.querySelector('#ghb-n-all').addEventListener('click', () => {
                    NodeStore.setVisible(NodeStore.nodes.map((n) => n.url));
                    View.Toast.info('已全选 ' + NodeStore.nodes.length + ' 个节点');
                });
                page.querySelector('#ghb-n-none').addEventListener('click', () => {
                    NodeStore.setVisible([]);
                    View.Toast.info('已取消全部勾选');
                });
                page.querySelector('#ghb-n-top').addEventListener('click', () => {
                    NodeStore.setVisible(NodeStore.nodes.slice(0, 10).map((n) => n.url));
                    View.Toast.info('已恢复延迟最低的 10 个节点');
                });
                const filter = page.querySelector('#ghb-n-filter');
                filter.addEventListener('input', () => { this.filter = filter.value; this.renderList(); });
                const addBtn = page.querySelector('#ghb-n-add-btn');
                const addInput = page.querySelector('#ghb-n-add');
                const submitAdd = () => {
                    const url = (addInput.value || '').trim();
                    if (!NodeStore.addCustom(url)) {
                        View.Toast.warn('请输入合法的节点地址（http/https），且不能与现有节点重复');
                        return;
                    }
                    addInput.value = '';
                    View.Toast.ok('自建节点已加入：' + Utils.shortDomain(url.replace(/\/+$/, '')));
                };
                addBtn.addEventListener('click', submitAdd);
                addInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') submitAdd(); });
                this.renderList();
            },

            renderList() {
                const list = this.root.querySelector('#ghb-n-list');
                if (!list) return;
                const kw = (this.filter || '').trim().toLowerCase();
                const nodes = NodeStore.nodes.filter((n) => !kw || n.url.toLowerCase().includes(kw));

                if (!nodes.length) {
                    list.innerHTML = '<div class="ghb-empty">没有匹配的节点' +
                        (NodeStore.nodes.length ? '' : '<br>正在后台自动获取…') +
                        '<small>也可点击「刷新节点」手动重试</small></div>';
                    return;
                }

                list.innerHTML = nodes.map((n) => {
                    const unknown = (n.latency || 0) >= LATENCY_UNKNOWN;
                    const ms = n.latency || 0;
                    const lv = Utils.level(unknown ? LATENCY_SCALE : ms);
                    const on = NodeStore.visible.includes(n.url);
                    const tags =
                        (n.builtin ? '<span class="ghb-tag" style="margin-left:6px;">内置</span>' : '') +
                        (n.custom ? '<span class="ghb-tag" style="margin-left:6px;">自建</span>' : '') +
                        (n.region ? '<span class="ghb-tag" style="margin-left:6px;">' + Utils.esc(n.region) + '</span>' : '');
                    return '<div class="ghb-row">' +
                        '<label class="ghb-cb"><input type="checkbox" class="ghb-n-cb" data-url="' + Utils.esc(n.url) + '"' +
                            (on ? ' checked' : '') + '><span></span></label>' +
                        '<div class="ghb-main">' +
                        '  <div class="ghb-name" title="' + Utils.esc(n.url) + '">' + Utils.esc(Utils.shortDomain(n.url)) + tags + '</div>' +
                        '  <div class="ghb-meta ghb-t-' + lv + '"><span class="ghb-bar"><i class="ghb-f-' + lv +
                        '" style="width:' + (unknown ? 2 : Utils.pct(ms)) + '%"></i></span><span>' +
                                (unknown ? (n.down ? '不可达' : '未测速') : ms + 'ms') + '</span></div>' +
                        '</div>' +
                        '<button class="ghb-btn ghb-n-test" data-url="' + Utils.esc(n.url) + '">测速</button>' +
                        (n.custom ? '<button class="ghb-btn ghb-n-del" data-url="' + Utils.esc(n.url) + '">删</button>' : '') +
                        '</div>';
                }).join('');

                list.querySelectorAll('.ghb-n-cb').forEach((cb) => {
                    cb.addEventListener('change', () => {
                        const next = new Set(NodeStore.visible);
                        cb.checked ? next.add(cb.dataset.url) : next.delete(cb.dataset.url);
                        NodeStore.setVisible(Array.from(next));
                    });
                });
                list.querySelectorAll('.ghb-n-test').forEach((b) => {
                    b.addEventListener('click', () => this.onTest(b));
                });
                list.querySelectorAll('.ghb-n-del').forEach((b) => {
                    b.addEventListener('click', () => {
                        NodeStore.removeCustom(b.dataset.url);
                        View.Toast.info('已移除自建节点');
                    });
                });

                const count = this.root.querySelector('#ghb-panel-count');
                if (count) count.textContent = '已启用 ' + NodeStore.visible.length + ' / ' + NodeStore.nodes.length;
            },

            async onRefresh(btn) {
                const ok = await View.spinLoad(btn, () => loadNodes('手动'));
                ok ? View.Toast.ok('已刷新，共 ' + NodeStore.nodes.length + ' 个节点')
                   : View.Toast.err('刷新失败，请检查网络或稍后重试');
            },

            async onProbe(btn) {
                if (!NodeStore.nodes.length) { View.Toast.warn('暂无节点可测速'); return; }
                const urls = NodeStore.nodes.map((n) => n.url);
                const list = await View.spinLoad(btn, () => probeMany(urls));
                if (!list.length) {   // 全挂：不重排延迟，只把全部节点标记为不可达（此前会停留在「未测速」）
                    NodeStore.nodes.forEach((n) => { n.down = true; });
                    NodeStore.setNodes(NodeStore.nodes.slice());
                    View.Toast.err('全部节点均不可达');
                    return;
                }
                NodeStore.markOkMany(list.map((n) => n.url));
                const okUrls = new Set(list.map((n) => n.url));
                NodeStore.applyProbe(list, urls.filter((u) => !okUrls.has(u)));   // 测挂节点保留池中沉底并标记不可达，不删除
                View.Toast.ok('测速完成，' + list.length + ' 个节点已就绪');
            },

            onTest(btn) {
                const url = btn.dataset.url;
                const old = btn.textContent;
                btn.disabled = true;
                btn.textContent = '…';
                probeOne(url).then((r) => {
                    btn.textContent = r.ok ? r.ms + 'ms' : '不可达';
                    btn.style.color = r.ok ? 'var(--ghb-good)' : 'var(--ghb-bad)';
                    const node = NodeStore.nodes.find((n) => n.url === url);
                    if (node) {
                        if (r.ok) {
                            node.latency = r.ms;
                            node.down = false;
                        } else {
                            NodeStore.markFail(url);        // 失败记忆与下载/预检路径一致
                            node.latency = LATENCY_UNKNOWN;
                            node.down = true;               // 延迟区持久显示「不可达」，不再停留「未测速」
                        }
                        NodeStore.setNodes(NodeStore.nodes.slice().sort((a, b) => a.latency - b.latency));
                    }
                    setTimeout(() => {
                        btn.textContent = old;
                        btn.style.color = '';
                        btn.disabled = false;
                    }, 2600);
                });
            },

            switchRow(id, title, desc, checked, key) {
                return '<div class="ghb-setting">' +
                    '  <label class="ghb-label" for="' + id + '">' +
                    '    <span class="ghb-lt">' + Utils.esc(title) + '</span>' +
                    '    <span class="ghb-ld">' + Utils.esc(desc || '') + '</span>' +
                    '  </label>' +
                    '  <span class="ghb-switch"><input type="checkbox" id="' + id + '"' +
                            (key ? ' data-key="' + key + '"' : '') +
                            (checked ? ' checked' : '') + '><i></i></span>' +
                    '</div>';
            },

            bindSwitches(page, onToggle) {
                page.querySelectorAll('.ghb-switch input').forEach((cb) => {
                    cb.addEventListener('change', () => onToggle(cb));
                });
            },

            renderInjectPage() {
                const page = this.root.querySelector('#ghb-page-inject');
                const cfg = Settings.get().inject;
                page.innerHTML =
                    '<div class="ghb-hint">控制各位置「镜像下载」按钮的显示。改动立即生效，已渲染的按钮需刷新页面才移除。</div>' +
                    SCENARIOS.map((s) => this.switchRow('ghb-inj-' + s.key, s.label, s.desc, cfg[s.key], s.key)).join('');

                this.bindSwitches(page, (cb) => {
                    Settings.setInject(cb.dataset.key, cb.checked);
                    const s = SCENARIOS.find((x) => x.key === cb.dataset.key);
                    View.Toast.info((cb.checked ? '已开启「' : '已关闭「') + (s ? s.label : cb.dataset.key) + '」');
                    Injector.schedule(150);
                });
            },

            renderSettingsPage() {
                const page = this.root.querySelector('#ghb-page-settings');
                const s = Settings.get();

                page.innerHTML =
                    this.switchRow('ghb-s-autorefresh', '启动时刷新节点', '打开页面时若缓存过期则自动拉取最新节点', s.refreshOnStart) +
                    this.switchRow('ghb-s-launcher', '显示快捷入口', '固定右下角；关闭后可用油猴菜单「打开加速面板」呼出', s.showLauncher) +
                    this.switchRow('ghb-s-pagebtn', '显示页面内镜像按钮', '关闭后 GitHub 页面不出现注入的加速按钮，可用面板或右下角快捷入口手动打开弹窗', s.showPageButtons) +
                    this.switchRow('ghb-s-auto', '全自动下载', '开启：自动选最快镜像直发（无感，失败自动换下一个）；关闭：每次下载先弹窗手选镜像', s.autoDownload) +
                    '<div class="ghb-setting">' +
                    '  <span class="ghb-label"><span class="ghb-lt">恢复默认设置</span>' +
                    '  <span class="ghb-ld">清空节点缓存与全部偏好</span></span>' +
                    '  <button class="ghb-btn ghb-danger" id="ghb-s-reset">' + Icons.reset + '重置</button>' +
                    '</div>' +
                    '<div class="ghb-about">' +
                    '  <b>' + VERSION_LABEL + '</b> · 作者 ' + AUTHOR + '<br>' +
                    '  本脚本不接管下载：只负责挑选可用镜像并生成直链，下载一律走浏览器原生通道，Gopeed / IDM 等工具可正常接管。<br>' +
                    '  若浏览器无反应，点「复制链接」粘贴进下载工具即可。' +
                    '</div>';

                page.querySelector('#ghb-s-autorefresh').addEventListener('change', (e) => {
                    Settings.set({ refreshOnStart: e.target.checked });
                });
                page.querySelector('#ghb-s-auto').addEventListener('change', (e) => {
                    Settings.set({ autoDownload: e.target.checked });
                    View.Toast.info(e.target.checked
                        ? '已开启全自动：自动选最快镜像，失败自动换下一个'
                        : '已切换为手动：每次下载先弹窗手选镜像');
                });
                page.querySelector('#ghb-s-pagebtn').addEventListener('change', (e) => {
                    Settings.set({ showPageButtons: e.target.checked });
                    View.Toast.info('页面内镜像按钮已' + (e.target.checked ? '开启' : '关闭') + ',刷新页面后生效');
                });
    
                page.querySelector('#ghb-s-launcher').addEventListener('change', (e) => {
                    View.setLauncherVisible(e.target.checked);
                    View.Toast.info('快捷入口已' + (e.target.checked ? '显示' : '隐藏'));
                });
                page.querySelector('#ghb-s-reset').addEventListener('click', () => {
                    resetAll();
                    View.restoreLauncherPos();
                    this.refresh();
                    View.Toast.ok('已恢复默认设置');
                });
            },
            renderEnhancePage() {
                const page = this.root.querySelector('#ghb-page-enhance');
                if (!page) return;
                const cfg = Settings.get().enhance;
                const rows = [
                    { key: 'groupSort', t: '文件分组排序', d: '按平台分组、按当前系统/架构排序，高亮最可能安装的包，并提供 OS / 架构手动切换' },
                    { key: 'downloadCount', t: '显示下载量', d: '通过 GitHub API 显示每个 Release 文件的下载次数（受 API 限流影响）' },
                    { key: 'replaceTime', t: '相对时间转精确时间', d: '将「2 days ago」替换为「YYYY-MM-DD HH:MM:SS」' },
                    { key: 'collapsibleNotes', t: '更新日志可折叠', d: '给 Release 更新日志增加折叠开关，默认展开' }
                ];
                page.innerHTML =
                    '<div class="ghb-hint">Release 增强显示：文件分组排序、下载量、精确时间、日志折叠，均可独立开关。改动即时生效，部分需刷新页面。</div>' +
                    rows.map((r) => this.switchRow('ghb-e-' + r.key, r.t, r.d, cfg[r.key], r.key)).join('');

                this.bindSwitches(page, (cb) => {
                    togglePref('enhance', cb.dataset.key,
                        (rows.find((x) => x.key === cb.dataset.key) || {}).t, Enhancer);
                });
            },
        },

        /* ---------- 下载弹窗 ---------- */
        DlModal: {
            url: '',
            name: '',
            root: null,

            mount(root) {
                this.root = root;
                root.querySelector('.ghb-dl-bg').addEventListener('click', () => this.close());
                root.querySelector('#ghb-dl-close').addEventListener('click', () => this.close());
                root.querySelector('#ghb-dl-refresh').addEventListener('click', (e) => this.onRefresh(e.currentTarget));
                root.querySelector('#ghb-dl-copy').addEventListener('click', () => this.onCopy());
                root.querySelector('#ghb-dl-fast').addEventListener('click', () => this.onFastest());
                root.querySelector('#ghb-dl-nodes').addEventListener('click', (e) => {
                    const b = e.target.closest('.ghb-dl-go');
                    if (b) this.onDownload(b.dataset.node, b);
                });
                document.addEventListener('keydown', (e) => {
                    if (e.key === 'Escape' && root.classList.contains('ghb-open')) this.close();
                });
            },

            open(githubUrl, filename) {
                this.url = githubUrl || '';
                this.name = filename || Utils.filenameFromUrl(githubUrl);
                this.root.querySelector('#ghb-dl-name').textContent = this.name;
                this.renderNodes();
                this.root.classList.add('ghb-open');

                if (!NodeStore.nodes.length) loadNodes('弹窗').then(() => this.renderNodes());
            },

            close() {
                this.root.classList.remove('ghb-open');
            },

            nodes() { return NodeStore.candidates(); },

            renderNodes() {
                const host = this.root.querySelector('#ghb-dl-nodes');
                const list = this.nodes();
                const count = this.root.querySelector('#ghb-dl-count');
                if (count) count.textContent = list.length + ' 个节点';

                if (!list.length) {
                    host.innerHTML = '<div class="ghb-empty">暂无可用节点<br>正在后台自动获取…' +
                        '<small>可点击右上角刷新按钮重试</small></div>';
                    return;
                }
                host.innerHTML = list.map((n) => {
                    const unknown = (n.latency || 0) >= LATENCY_UNKNOWN;
                    const ms = n.latency || 0;
                    return '<div class="ghb-nrow">' +
                        '<span class="ghb-nd" title="' + Utils.esc(n.url) + '">' + Utils.esc(Utils.shortDomain(n.url)) + '</span>' +
                        '<span class="ghb-tag ghb-t-' + Utils.level(unknown ? LATENCY_SCALE : ms) + '">' +
                            (unknown ? (n.down ? '不可达' : '未测速') : ms + 'ms') + '</span>' +
                        '<button class="ghb-btn ghb-dl-go" data-node="' + Utils.esc(n.url) + '">' +
                            Icons.download + '下载</button>' +
                        '</div>';
                }).join('');
            },

            async onRefresh(btn) {
                await View.spinLoad(btn, () => loadNodes('弹窗'));
                this.renderNodes();
                View.Toast.info('节点已刷新');
            },

            async onCopy() {
                const list = this.nodes();
                if (!list.length) { View.Toast.warn('暂无节点，无法生成镜像链接'); return; }
                const url = mirrorUrl(this.url, list[0].url);
                const ok = await Utils.copy(url);
                View.Toast.show(ok ? '已复制最快节点链接，可粘贴进下载工具' : '复制失败，请手动复制', ok ? 'ok' : 'err');
            },

            onFastest() {
                const list = this.nodes();
                if (!list.length) { View.Toast.warn('暂无可用节点'); return; }
                this.onDownload(list[0].url);
            },

            async onDownload(nodeUrl, btn) {
                const target = mirrorUrl(this.url, nodeUrl);
                if (!target) { View.Toast.err('链接拼装失败'); return; }
                // fast-path:fresh 候选直接 fire
                if (NodeStore.isFresh(nodeUrl)) {
                    this.close();
                    Downloader.deliver(target, this.name);
                    View.Toast.ok('已交给浏览器下载 · ' + this.name + '｜Gopeed 等工具会自动接管');
                    return;
                }

                if (btn) { btn.disabled = true; btn.textContent = '预检中…'; }
                const head = await precheck(target, HEAD_TIMEOUT_FAST);

                // 405/501 = 该镜像不支持 HEAD 探测（「测不出」而非「不可用」）：
                // 与自动路径的兜底一致，直接放行；计入健康度会把好节点逐步踢出候选。
                const headUnsupported = /^HTTP (405|501)$/.test(head.error || '');
                if (!head.ok && !headUnsupported) {
                    NodeStore.markFail(nodeUrl);
                    if (btn) { btn.disabled = false; btn.innerHTML = Icons.download + '下载'; }
                    View.Toast.err('该节点预检失败（' + head.error + '），已记入健康度，试试其他节点');
                    return;
                }
                if (head.ok) NodeStore.markOk(nodeUrl);
                this.close();
                Downloader.deliver(target, this.name);
                View.Toast.ok('已交给浏览器下载 · ' + this.name + '｜Gopeed 等工具会自动接管');
            }
        }
    };

    /* ======================================================================
     * L7 · BOOTSTRAP —— 装配 · Watcher(SPA 统一重扫) · 菜单 · 生命周期
     * ==================================================================== */

    /** 统一偏好开关：面板与油猴菜单共用同一条路径，杜绝两处逻辑漂移 */
    function togglePref(group, key, label) {
        const s = Settings.get();
        const next = !s[group][key];
        s[group][key] = next;
        Store.write(K.settings, s);
        View.Toast.info('「' + label + '」已' + (next ? '启用' : '禁用') + '，页面即时生效');
        // 通过统一 Watcher 执行，让排序产生的 DOM 变更进入自触发忽略窗口。
        Watcher.schedule(0, SCAN_ALL, true);
        refreshMenu();
    }

    /* ---- Watcher：SPA 分级重扫（全脚本唯一的 DOM/路由监听者） ----
     * 性能约束：
     *   ① 新增节点只按下载/增强两类窄信号分流，避免无关 React 变更触发全量扫描；
     *   ② 只观察 details[open] 属性，不再对 href/hidden/data-target 做全树属性监听；
     *   ③ 扫描期间忽略脚本自身排序/注入产生的 MutationRecord；连续变更最多延后 900ms；
     *   ④ Release 短延迟补扫每轮只保留一个，避免每次扫描再派生一次扫描。 */
    const RELEASE_PATH_RE = /^\/[^/]+\/[^/]+\/releases/;
    const isReleasePage = () => RELEASE_PATH_RE.test(location.pathname);
    const INJECT_HIT_SEL = [
        'a[href*="codeload"]', 'a[href*="/releases/download"]', 'a[href*="/archive/"]',
        'a[href*="/zipball/"]', 'a[href*="/tarball/"]', '#raw-url',
        'a[href*="/raw/"]', 'a[download]', 'a[href$=".patch"]', 'a[href$=".diff"]',
        'a[href*="/info/lfs/"]'
    ].join(',');
    const ENHANCE_HIT_SEL = [
        'relative-time', '.markdown-body', 'include-fragment', 'turbo-frame',
        'details', '[data-test-selector="release-card"]'
    ].join(',');
    const SCAN_INJECT = 1;
    const SCAN_ENHANCE = 2;
    const SCAN_ALL = SCAN_INJECT | SCAN_ENHANCE;
    const OWN_UI_SEL = '#ghb-launcher,#ghb-overlay,#ghb-panel,#ghb-dl,#ghb-toasts';

    const isOwnUi = (node) => {
        if (!node || node.nodeType !== 1) return false;
        if (node.matches && node.matches(OWN_UI_SEL)) return true;
        return !!(node.closest && node.closest(OWN_UI_SEL));
    };
    const containsHit = (node, selector) => {
        try { return !!(node.matches(selector) || node.querySelector(selector)); } catch { return false; }
    };

    const Watcher = {
        _timer: null,
        _settleTimer: null,
        _routeTimer: null,
        _mask: 0,
        _settle: false,
        _firstAt: 0,
        _scanning: false,

        scan(mask) {
            this._scanning = true;
            try {
                View.ensureMounted();
                if ((mask || SCAN_ALL) & SCAN_INJECT) {
                    try { Injector.run(); } catch (e) { Log.warn('Injector 异常', e); }
                }
                if ((mask || SCAN_ALL) & SCAN_ENHANCE) {
                    try { Enhancer.scan(); } catch (e) { Log.warn('Enhancer 异常', e); }
                }
            } finally {
                // MutationObserver 的微任务回调会先于 0ms 定时器执行，因此能完整吞掉本轮内部写入。
                setTimeout(() => { this._scanning = false; }, 0);
            }
        },

        schedule(ms, mask, settle) {
            this._mask |= (mask || SCAN_ALL);
            this._settle = this._settle || !!settle;
            const now = Date.now();
            if (!this._timer) this._firstAt = now;
            clearTimeout(this._timer);
            const maxWait = Math.max(0, 900 - (now - this._firstAt));
            const delay = Math.min(Math.max(0, ms || 0), maxWait);
            this._timer = setTimeout(() => {
                this._timer = null;
                const pending = this._mask || SCAN_ALL;
                const shouldSettle = this._settle;
                this._mask = 0;
                this._settle = false;
                this._firstAt = 0;
                this.scan(pending);
                // Release 资产常经历“先空壳、后替换”的两帧；每轮只补扫一次。
                if (shouldSettle && isReleasePage()) {
                    clearTimeout(this._settleTimer);
                    this._settleTimer = setTimeout(() => this.scan(SCAN_ALL), 280);
                }
            }, delay);
        },

        routeChanged() {
            View.ensureMounted();
            this.schedule(0, SCAN_ALL, true);
            clearTimeout(this._routeTimer);
            this._routeTimer = setTimeout(() => this.schedule(80, SCAN_ALL, true), 420);
        },

        start() {
            this.schedule(120, SCAN_ALL, true);
            let lastHref = location.href;
            const mo = new MutationObserver((records) => {
                if (this._scanning) return;
                if (location.href !== lastHref) {
                    lastHref = location.href;
                    this.routeChanged();
                    return;
                }
                let mask = 0;
                for (const m of records) {
                    if (isOwnUi(m.target)) continue;
                    if (m.type === 'attributes') {
                        if (m.target && m.target.matches && m.target.matches('details')) mask |= SCAN_ALL;
                        continue;
                    }
                    for (const n of m.addedNodes) {
                        if (n.nodeType !== 1 || isOwnUi(n)) continue;
                        if (n === document.body || n.tagName === 'BODY') {
                            mask |= SCAN_ALL;
                        } else {
                            if (containsHit(n, INJECT_HIT_SEL)) mask |= SCAN_INJECT;
                            if (containsHit(n, ENHANCE_HIT_SEL)) mask |= SCAN_ENHANCE;
                        }
                        if (mask === SCAN_ALL) break;
                    }
                    if (mask === SCAN_ALL) break;
                }
                // Release 页的下载行与增强排序共用一套资产列表；只要命中任一类信号就整页重扫。
                if (mask && isReleasePage()) mask = SCAN_ALL;
                if (mask) this.schedule(INJECT_DEBOUNCE, mask, true);
            });
            // 只监听结构变化与 details 展开；宿主高频改 href/hidden/data-target 时不再唤醒扫描。
            mo.observe(document.documentElement, {
                childList: true,
                subtree: true,
                attributes: true,
                attributeFilter: ['open']
            });
            document.addEventListener('turbo:load', () => this.routeChanged());
            document.addEventListener('pjax:end', () => this.routeChanged());
            document.addEventListener('soft-nav:end', () => this.routeChanged());
            document.addEventListener('soft-nav:react-done', () => this.routeChanged());
            document.addEventListener('turbo:frame-load', () => this.schedule(40, SCAN_ALL, true));
            document.addEventListener('include-fragment-replace', () => this.schedule(40, SCAN_ALL, true));
            document.addEventListener('toggle', (e) => {
                if (e.target && e.target.matches && e.target.matches('details')) this.schedule(40, SCAN_ALL, true);
            }, true);
        }
    };

    /* ---- 油猴菜单：emoji 前缀分组（原「─── 组名 ───」占位行是死菜单项，已移除） ----
     * 开关项标签带「：开 ✓ / ：关」状态，任何切换后 refreshMenu() 重注册保持一致。 */
    let menuCmds = [];

    const onOff = (v) => v ? '：开 ✓' : '：关';

    function buildMenuItems() {
        const st = Settings.get();
        const eh = st.enhance;
        return [
            ['🚀 打开加速面板', () => { if (!View.Panel.open) View.Panel.toggle(); }],
            ['🔄 刷新镜像节点', () => loadNodes('菜单').then((ok) =>
                ok ? View.Toast.ok('已刷新 ' + NodeStore.nodes.length + ' 个节点') : View.Toast.err('刷新失败'))],
            ['👁 快捷入口' + onOff(st.showLauncher), () => {
                View.setLauncherVisible(!Settings.get().showLauncher);
                View.Toast.info('快捷入口已' + (Settings.get().showLauncher ? '显示' : '隐藏'));
                refreshMenu();
            }],
            ['⚡ 全自动下载' + onOff(st.autoDownload), () => {
                Settings.set({ autoDownload: !Settings.get().autoDownload });
                View.Toast.info('全自动下载已' + (Settings.get().autoDownload ? '开启' : '关闭'));
                refreshMenu();
            }],
            ['✨ 分组排序' + onOff(eh.groupSort), () => togglePref('enhance', 'groupSort', '文件分组排序')],
            ['✨ 显示下载量' + onOff(eh.downloadCount), () => togglePref('enhance', 'downloadCount', '显示下载量')],
            ['✨ 精确时间' + onOff(eh.replaceTime), () => togglePref('enhance', 'replaceTime', '相对时间替换')],
            ['✨ 日志折叠' + onOff(eh.collapsibleNotes), () => togglePref('enhance', 'collapsibleNotes', '更新日志折叠')],
            ['⚙️ 重置全部设置', () => {
                resetAll();
                View.restoreLauncherPos();
                View.Toast.ok('已重置，刷新页面后生效');
            }]
        ];
    }

    function refreshMenu() {
        if (typeof GM_registerMenuCommand !== 'function') return;
        if (typeof GM_unregisterMenuCommand === 'function') {
            menuCmds.forEach((h) => { try { GM_unregisterMenuCommand(h); } catch (e) { /* 忽略 */ } });
        }
        menuCmds = [];
        buildMenuItems().forEach(([label, fn]) => {
            menuCmds.push(GM_registerMenuCommand(label, fn || (() => {})));
        });
    }

    /** 清空全部持久化数据并恢复默认（油猴菜单与设置页共用，避免两处逻辑漂移） */
    function resetAll() {
        Settings.reset();
        Store.remove(K.nodes); Store.remove(K.visible); Store.remove(K.updatedAt);
        Store.remove(K.fails); Store.remove(K.lastOk); Store.remove(K.custom);
        NodeStore.nodes = []; NodeStore.visible = []; NodeStore.customs = [];
        NodeStore.hasVisible = false;
        NodeStore.updatedAt = 0; NodeStore.fails = {}; NodeStore.lastOk = {};
        NodeStore.emit();
    }

    function bootstrap() {
        Settings.load();
        NodeStore.hydrate();

        View.mount();
        View.restoreLauncherPos();

        // 状态变更 → 面板/弹窗自动重绘，无需手工调用刷新
        NodeStore.subscribe(() => {
            View.Panel.renderOverviewPage();
            View.Panel.renderList();
            View.DlModal.renderNodes();
        });

        refreshMenu();
        Injector.onDownload = (u, n) => View.download(u, n);   // 装配层注入下载入口（解除 L5→L6 依赖）
        try { Enhancer.scan(); } catch (e) { Log.warn('Enhancer 异常', e); }
        Watcher.start();   // 唯一的 SPA 监听者：驱动 Injector / Enhancer 重扫
        Enhancer.refineArch().catch((e) => Log.warn('架构探测异常', e));

        // 仅缓存过期才拉节点：旧版每次开页都发「后台刷新」请求，徒增网络压力
        if (NodeStore.isStale() && Settings.get().refreshOnStart) {
            loadNodes('启动');
        }

        // 单次结束后再排下次，避免常驻 interval 与页面生命周期脱节；隐藏页不刷新节点。
        const scheduleNodeRefresh = () => {
            setTimeout(() => {
                if (!document.hidden && NodeStore.isStale()) loadNodes('定时');
                scheduleNodeRefresh();
            }, NODE_TTL);
        };
        scheduleNodeRefresh();
    }

    try {
        bootstrap();
    } catch (err) {
        Log.error('初始化失败', err);
    }
})();
