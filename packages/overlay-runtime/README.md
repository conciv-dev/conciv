# @internal/overlay-runtime

## Overview

Applies an overlay to a live document and reports per-op health. It is the C-02 interpreter: data in, DOM effects out, no
code from the page or the overlay ever runs.

## Interface

```ts
applyOverlay(doc, overlay, {mode: 'live' | 'preview', observe?, onHealth?}): {health(): OpHealth[], dispose(): void}
resolveAnchor(doc, anchor): {element, status: 'applied' | 'moved' | 'missing', strategy?}
```

- Anchors resolve in order: `css` (with `nth`), each `alt`, `role` plus `text`, then `text`. A `css` hit is `applied`, a
  later strategy is `moved`, no hit is `missing`. The role-text and text strategies wait until the document has left
  `loading`.
- `css` is one constructed stylesheet adopted by the document, or one `<style>` element when adoption is missing.
- `observe` keeps one `MutationObserver` that re-applies at most once per animation frame, so ops wait for a target that
  is not there yet and follow a single-page app. `popstate` and the Navigation API re-evaluate `routes` and `route`.
  An op with `observe: false` is applied once.
- `live` honours `routes` and `route`; `preview` ignores them, because the user is looking at the page.
- `dispose()` undoes every op in reverse order and removes the stylesheet. The accessible tree is the same afterwards.
- Guard v0: an op whose target (or `move.to`) is or contains an `input[type=password]`, an `[autocomplete^=cc-]` field or
  a cross-origin `iframe` is `blocked` and the page is untouched. The guard is re-checked on every pass, so a form added
  after the overlay was kept blocks the op. It is an under-approximation of the SEC-16 class list (M-03 to M-04).
- Inserted HTML is parsed with `DOMParser` and refused (`error`, `unsafe-html`) unless every element and attribute is on
  the SafeHtml allowlist. A stylesheet with `@import` or a non-`data:` `url()` is refused and reported as the op id `:css`.
- `onHealth` is an additive extension to the C02 contract: it is called when the health list changes, so a host can
  report without a second observer.
- Status `ambiguous` of the architecture is not produced: the first match wins. Contract question for M-03.

## Invariants

- Private to conciv and never published: its module export points at `src` and the packages that use it inline it into
  their own builds.
- `src/overlay-runtime.ts` is the module entry and `src/global.ts` the entry of the browser global. `build` (`tsdown`,
  `tsdown.config.ts`) writes `dist/overlay-runtime.global.js` as one IIFE, exported as `./global`, that declares
  `var __concivOverlay = {applyOverlay, resolveAnchor}`.
- It has no runtime dependencies and no state outside the handle a call returns. `@internal/overlay` is a type-only
  devDependency.
- No `eval`, no `new Function`, no remote fetch.

## Side Effects

- `build` script (`package.json`): writes `dist/overlay-runtime.global.js`.
- `applyOverlay` mutates `doc` and, with `observe`, registers one observer and a few listeners that `dispose()` removes.

## Verification

- Typecheck and lint: `pnpm turbo run typecheck --filter=@internal/overlay-runtime` at the repo root (turbo runs the builds it
  needs first), then `pnpm lint`.
- Tests: `pnpm turbo run test --filter=@internal/overlay-runtime`. The one browser file, `test/e2e/overlay-runtime.e2e.test.ts`,
  covers every op kind through roles and text, dispose against an accessible-tree snapshot, each anchor strategy, the
  guard, a single-page app and unsafe input.
