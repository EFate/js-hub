# ad-filter-hub Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Build the `ad-filter-hub` userscript and register it in js-hub.

**Architecture:** document-start CSS plus MutationObserver, with pure classifier functions, site rule packs, a content allowlist, and zero injected UI.

**Tech Stack:** Vanilla JavaScript, Tampermonkey/Violentmonkey userscript API, Node.js tests, bundled jsdom.

**Spec:** `docs/superpowers/specs/2026-11-28-ad-filter-hub-design.md`

## Global Constraints

- User instruction: no git commit or push unless explicitly requested.
- Script directory and filename must be kebab-case.
- Meta must include `@name`, `@namespace js-hub/ad-filter-hub`, `@version`, `@author EFate`, `@license MIT`, `@updateURL`, `@downloadURL`.
- Architecture path must be `.archify/ad-filter-hub-architecture.svg` and pass `node .skills/js-design-system/scripts/check_svg.js .archify/ad-filter-hub-architecture.svg`.
- No settings panel, floating button, global keyboard listener, `:has()`, `setInterval`, `@require`, or `GM_xmlhttpRequest`.

---

### Task 1: Write failing tests

**Files:**
- Create: `ad-filter-hub/test/test.js`

- [x] Write smoke tests for Meta, version, host normalization, content allowlist, classification, URL guard, and CSS output.
- [x] Write jsdom e2e tests for style injection, mutation sweep, click guard, and window.open guard.
- [x] Run `node ad-filter-hub/test/test.js` and confirm RED.

### Task 2: Implement userscript core

**Files:**
- Create: `ad-filter-hub/ad-filter-hub.user.js`

- [x] Implement UMD exports and Meta block.
- [x] Implement rule packs, global selectors, URL patterns, and content allowlist.
- [x] Implement pure classifier functions.
- [x] Implement CSS builder, sweep, install, click guard, and window.open guard.
- [x] Run tests until GREEN.

### Task 3: Mutation tests

**Files:**
- Modify: `ad-filter-hub/test/test.js`
- Modify: `ad-filter-hub/ad-filter-hub.user.js`

- [x] Add mutation tests for ad evidence priority, content allowlist, and URL guard.
- [x] Verify each mutation fails, then restore and verify GREEN.

### Task 4: Architecture diagram and docs

**Files:**
- Create: `.archify/ad-filter-hub-architecture.svg`
- Create: `ad-filter-hub/README.md`
- Create: `ad-filter-hub/update.md`
- Modify: `README.md`
- Modify: `index.html`

- [x] Generate the seven-layer SVG with version title.
- [x] Validate SVG with the repository checker.
- [x] Document installation, behavior, exclusions, and limitations.
- [x] Register the script in the root README and index page.

### Task 5: Browser verification and final checks

**Files:**
- No new files expected.

- [x] Run `node --check ad-filter-hub/ad-filter-hub.user.js`.
- [x] Run the test suite.
- [x] Inject the script with Chrome DevTools `initScript` on representative sites.
- [x] Verify ad nodes are hidden and content nodes remain.

