# ad-filter-hub Design Spec

## Goal

Build a universal Tampermonkey/Violentmonkey userscript that removes the high-confidence ad forms discovered in the js-hub browser audit, without touching normal video, manga, novel, or site navigation content.

## Non-goals

- Do not build a settings panel or injected UI.
- Do not block login, paid areas, search result pages, or ad landing pages in this version.
- Do not rely on network-level request blocking APIs.
- Do not use broad selectors that can match ordinary content.

## Architecture

- L1 Meta and configuration: version, rules, URL patterns, storage-free state.
- L2 Data: site rule packs and global high-confidence selectors.
- L3 Classification: pure functions with content allowlist and ad evidence priority.
- L4 Execution: document-start CSS, MutationObserver sweep, click guard, window.open guard.
- L5 Site packs: explicit rules for audited hosts.
- L6 UI: zero injected UI.
- L7 Watcher: DOM mutations and SPA history changes trigger re-sweep.

## Filtering contract

1. Ad evidence wins over content heuristics.
2. Protected content selectors win only when no ad evidence exists.
3. Generic rules require explicit ad tokens such as `ad-item`, `ad-placement`, `xqbj-component-ssp-`, `hg-ssp-`, `exo-native-widget-item`, `sponsored`, `HereByAD`, `tsyndicate`.
4. Site packs may use stronger host-specific selectors.
5. `window.open` is blocked only for URLs matching explicit ad URL patterns.

## Files

- `ad-filter-hub/ad-filter-hub.user.js`
- `ad-filter-hub/README.md`
- `ad-filter-hub/update.md`
- `ad-filter-hub/test/test.js`
- `.archify/ad-filter-hub-architecture.svg`
- `README.md`
- `index.html`

## Testing

- Node smoke tests for Meta, version, selectors, host normalization, content allowlist, classification, URL guard, and CSS output.
- jsdom e2e tests for document-start style injection, mutation sweep, click guard, and window.open guard.
- Mutation tests for the content allowlist, ad evidence priority, and URL guard.
- Chrome DevTools validation using `navigate_page` `initScript` on representative audited sites.

## Delivery

- No git commit unless explicitly requested.
- All docs and script paths use repository-relative paths.
