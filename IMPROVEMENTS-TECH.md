# VoltGarage — Technical Improvements

**Analysis date:** 2027-01-01
**Project type:** Static multi-page storefront demonstration (vanilla HTML, CSS, and JavaScript modules, built with Vite 8)
**Analysis mode:** Evidence-based technical improvement review
**Focus:** Project-wide technical implementation

## Improvement overview

The project has a clear layered structure: `js/main.js` bootstraps modules from `js/core/`, `js/services/`, `js/features/`, and `js/ui/`; `css/main.css` imports five partials; and one renderer, `scripts/html.mjs`, expands shared HTML for development, production, and validation. Each layer has an identifiable owner, and no circular imports were found in `js/`.

The remaining opportunities are local. Form logic still lives in the entry point, one document-head block is maintained in 16 copies, shared product helpers are owned by a page-level feature module, the listing initializers repeat one flow, and some code has outlived the features that used it. None of these affects current behavior.

## Proposed improvements

### IMP-TECH-01 — Move form validation and checkout simulation out of the entry point

- **Affected area:** Application bootstrap and form handling.
- **Evidence:** `js/main.js:30-209` (`initForms`); `scripts/tests/checkout-submission.test.mjs:10-13`; `scripts/tests/pattern-validation.test.mjs:8-11`; `README.md:263`.
- **Current implementation:** `initForms` occupies 180 of the 280 lines in `js/main.js`. It owns validation rules, Polish messages, ARIA error state, focus handling, and the simulated checkout. Every other feature is imported from its own module. Because `initForms` is not exported and importing `js/main.js` starts the application, two test files extract the function from source text with a regular expression and run it in a VM context.
- **Proposed improvement:** Move `initForms` unchanged into a dedicated module under `js/features/` and import it in `js/main.js` like the other initializers.
- **Expected engineering value:** The entry point is limited to bootstrapping, form logic gains a clear owner, and tests can import the production function instead of depending on its source formatting.
- **Implementation scope:** Relocate the function together with its `hasCartItems` import, then update the two test files, including the assertion at `scripts/tests/checkout-submission.test.mjs:366-372` that expects this import in `js/main.js`. Keep messages, `data-*` hooks, ARIA behavior, the native Netlify submission, and the fail-closed checkout unchanged.
- **Acceptance criteria:**
  - `js/main.js` contains no validation rules, field messages, or checkout submission logic.
  - Both test files import the initializer and no longer extract it from source text.
  - Initializer order and error isolation remain unchanged in `bootstrap-isolation.test.mjs`.
  - Existing validation and checkout assertions pass with the same messages.
- **Impact:** High
- **Effort:** Medium

### IMP-TECH-02 — Maintain the invariant document-head block in one shared partial

- **Affected area:** HTML templates, theme preload, and the CSP hash contract.
- **Evidence:** `index.html:42-64`; `pages/shop.html:45-67`; the same two blocks in all 16 HTML entries; `js/ui/theme.js:3`; `public/_headers:6`; `scripts/html.mjs:74-110`.
- **Current implementation:** The favicon and manifest links and the inline theme-preload script are repeated in all 16 documents, 23 lines each. The script body is byte-identical in every copy and matches the single SHA-256 hash authorized in `public/_headers`. Changing it requires 16 coordinated edits plus a new hash. The header, footer, and phone field already use `src/partials/`.
- **Proposed improvement:** Move the favicon, manifest, and theme-preload block into one partial in `src/partials/` and include it in every document head.
- **Expected engineering value:** One source for a security-relevant inline script and the shared icon links. The `vg_theme` storage key would be declared in two source files instead of 17.
- **Implementation scope:** Add one partial and replace the block in 16 documents using the existing include syntax. Keep page-specific metadata in each page. Keep font preloads there too, because `scripts/tests/font-contract.test.mjs:190-211` forbids them in shared partials. Indentation is part of the hashed script body, so update the hash in `public/_headers` if the partial's formatting changes it. Update the partial list in `README.md:47` and `README.md:262`.
- **Acceptance criteria:**
  - The theme-preload script and favicon links appear in exactly one canonical source file.
  - Each of the 16 rendered documents contains the block once, before the stylesheet link.
  - `csp-contract.test.mjs` and production package validation pass with one authorized script hash.
  - Stored and system theme preferences still apply before first paint.
- **Impact:** High
- **Effort:** Small

### IMP-TECH-03 — Give product links, image paths, and price formatting a neutral shared module

- **Affected area:** Product presentation helpers and feature-module dependencies.
- **Evidence:** `js/features/products.js:14-23`, `js/features/products.js:311-314`; `js/features/cart.js:1`, `js/features/cart.js:146-148`; `js/features/filters.js:1-2`.
- **Current implementation:** `js/features/products.js` renders listings and product details, and also defines the path and price helpers used by the cart and shop filter, exported under second names. It re-exports `fetchProducts`, so the cart reaches the catalog service through a feature module while the filter imports the service directly. The cart summary repeats the price format three times instead of calling the shared formatter.
- **Proposed improvement:** Move the product link, product image, and price helpers into one small module under `js/core/`, and have every consumer import from it and from `js/services/products.js` directly.
- **Expected engineering value:** The cart no longer depends on the product page module, each helper has one name, and the price format is defined once.
- **Implementation scope:** Relocate three helpers, remove the aliases and the re-export, use the shared formatter in `updateSummary`, and update imports in the affected tests. Keep `js/core/product-images.js` separate, because Node-based asset validation also uses it. Generated URLs must not change.
- **Acceptance criteria:**
  - `js/features/cart.js` imports nothing from `js/features/products.js`.
  - `fetchProducts` is exported only by `js/services/products.js`.
  - The whole-złoty price format is defined in one place.
  - Product links and image paths from the site root and `/pages/` remain identical in existing URL and image-variant tests.
- **Impact:** Medium
- **Effort:** Small

### IMP-TECH-04 — Consolidate the four product-listing initializers into one shared flow

- **Affected area:** Catalog listings and `ItemList` structured data.
- **Evidence:** `js/features/products.js:100-112`, `js/features/products.js:114-119`, `js/features/products.js:121-210`; `js/features/filters.js:170-177`.
- **Current implementation:** The featured, related, new-arrivals, and sale initializers each repeat the same sequence: find the container, render loading, fetch, select products, render empty or populated output, and handle errors. They differ in selector, selection rule, messages, and card renderer; new arrivals and sale also update a result count and structured data. `renderGrid` and `renderSaleGrid` differ only in the card renderer, and the filter module repeats the mapping already defined in `mapProductsToItemList`.
- **Proposed improvement:** Introduce one internal listing function that receives these differences as options, and reuse the existing `ItemList` mapping in the shop filter.
- **Expected engineering value:** Loading, empty, error, and structured-data behavior is maintained once, while each listing declares only what is specific to it.
- **Implementation scope:** Limit changes to `js/features/products.js` and the mapping call in `js/features/filters.js`. Keep the four exported initializer names used by the bootstrap. Keep `renderCard` and `renderSaleCard` separate, because their markup and classes differ. Preserve all messages, selection rules, and the clearing of `ItemList` data on empty or failed new-arrivals and sale listings.
- **Acceptance criteria:**
  - The fetch, state, and error sequence for the four listings exists in one function.
  - The product-to-`ItemList` mapping is defined once and used by both modules.
  - Loading, populated, empty, and error output is unchanged for each listing.
  - `structured-data-urls.test.mjs` passes, and the featured and related listings, which have no direct behavioral test, are checked separately.
- **Impact:** Medium
- **Effort:** Small

### IMP-TECH-05 — Remove modules, events, and styles left behind by retired features

- **Affected area:** JavaScript core and UI modules, cart rendering, and CSS partials.
- **Evidence:** `js/ui/focus-trap.js:1-59`; `js/core/events.js:9-13`, `js/core/events.js:26-31`; `js/services/products.js:19-28`; `js/features/cart.js:101-103`; `css/partials/components.css:593-613`, `css/partials/components.css:643-648`, `css/partials/components.css:1261-1279`; `css/partials/base.css:164`; `css/partials/layout.css:11`, `css/partials/layout.css:20-22`; `css/partials/pages.css:160`.
- **Current implementation:** `createFocusTrap` has had no importer since commit `14630493` removed the project modal. `once` and `getEventBus` have no callers, and the three `products` events are emitted without a subscriber. The empty-cart branch in `buildCartItems` cannot run because its only caller handles that state first. The `.footer-form`, `.search-option`, `.grid-4`, and `.page--news` selectors match no markup in HTML or JavaScript.
- **Proposed improvement:** Delete these unreferenced parts in one focused cleanup.
- **Expected engineering value:** The source describes only active behavior, so maintainers do not preserve or extend contracts that nothing uses. ESLint does not currently report unused exports, so they remain unnoticed.
- **Implementation scope:** Remove only the items listed here. Keep the `app:error` event, the `cart:updated` event, and `.search-suggestions`, which styles the active `datalist`. Remove `.search-option`, `.grid-4`, and `.page--news` from grouped selectors without changing the remaining ones.
- **Acceptance criteria:**
  - A repository search finds no remaining references to the removed exports, events, or class names in `js/`, `css/`, or HTML sources.
  - Catalog load failures are still reported through `app:error`.
  - The empty-cart message and remaining component styles are unchanged.
  - JavaScript and CSS linting and the existing test suite pass.
- **Impact:** Low
- **Effort:** Small

## Selection summary

- **Basis for selection:** The proposals address ownership and duplication visible in the current source. Each preserves public behavior and needs no new dependency.
- **Dependencies:** IMP-TECH-03 should precede IMP-TECH-04, because both change `js/features/products.js` and its imports in `js/features/filters.js`. IMP-TECH-03 and IMP-TECH-05 both edit `js/features/cart.js`, in separate sections.
- **Independent work:** IMP-TECH-01 and IMP-TECH-02 can be implemented separately and in any order. IMP-TECH-05 has no functional dependency on the others.
- **Scope:** Four proposals are small and one is medium, which suits focused development sessions. Most of the effort in IMP-TECH-01 is test adaptation.

No active `PLAN.md`, audit, review, or other improvement report was present. Completed work recorded in the changelog and archived documents was excluded.

## Analysis limitations

- The review was static. No build, linter, test suite, or browser session was run, because project dependencies are not installed in the analyzed worktree.
- Head-block identity and the CSP hash match were confirmed with a read-only script across all 16 HTML entries. Unused selectors were identified by text search, so they should be rechecked before removal.
- Impact and effort are relative estimates, not measurements.
