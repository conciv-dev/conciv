# Viewport Emulation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship `@conciv/plugin-viewport`, which shows the user's own page at another viewport size — in their tab, without an iframe or a reload — driven by an agent tool and by a panel.

**Architecture:** A framework-free runtime makes `<html>` the device box, rewrites size media queries through the CSSOM against a hidden probe iframe, and answers the page's own measurements for the device. It reaches the page as a virtual module injected through `ctx.bundler`. The engine part registers one in-tab tool that dispatches to the browser part over the page plugin's operation channel. The browser part owns a panel, a pure state machine and the registered page operation.

**Tech Stack:** Effect, zod, Solid, `@conciv/backend-plugin-api`, `@conciv/frontend-plugin-api`, `@conciv/protocol/page`, vitest (node + browser mode), tsdown, UnoCSS.

**Spec:** `docs/specs/viewport-emulation.md`

**Status of the evidence:** a throwaway prototype established that this works — pixel-identical to a really-resized window at 390×844 and 1280×800 in Chromium and Firefox, on a fixture, on a Tailwind+Radix admin template and on `tanstack.com`. That prototype has been deleted. Everything it taught is written into this plan and the spec as decisions and tests; no task copies code from it, and every behaviour below is proven again by a test in this package.

## Global Constraints

- Functions, not classes. No IIFEs. No code comments — lint deletes them. The one exception is named in Task 5.
- Avoid `any`, `as` and `@ts-ignore`.
- Engine files are plain `.ts` Node can type-strip: no JSX, no `enum`, no parameter properties.
- Every error comes from one evlog catalog via `defineErrorCatalog`; never `new Error`, never a tagged error class. Branch on `error.code`.
- zod validates every untrusted input where it enters.
- No code exists for tests: a test reaches the product through the rpc, the plugin API or the config.
- State is created by its owner and passed in; no module-level state.
- Solid: no raw `createSignal`/`createEffect` in new code.
- Spacing and size numbers come from the two lists in `packages/uno-preset/README.md`; icons carry no `size-*`.
- Nothing is added to `ui-kit-*` or the internal plugin ui.
- Branch `feat/viewport-plugin`. Commit locally; do not push, do not open a PR.
- Commit messages end with `Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>`.
- Run `fallow audit --format json --quiet --explain --gate-marker agent` before each commit; fix a `fail` verdict.
- Gate with `TURBO_CONCURRENCY=70% turbo run test --filter=@conciv/plugin-viewport` and the matching `typecheck`.

## Review Focus

- **A tab whose page never got the runtime**, because the app's earliest code sits in a Vite-optimized dependency. The tool must fail with `NO_RUNTIME` and its fix text, not hang and not report success. Test in Task 10.
- **A size the agent invents**: zero, negative, fractional, 40000. Refused at the contract, not turned into an unusable frame. Test in Task 1.
- **A stylesheet the page cannot read**, cross-origin. Touching `cssRules` throws; the pass must skip that sheet and finish the rest. Test in Task 4.
- **Non-size media queries staying live** while emulating — `print`, `prefers-color-scheme`, `hover`. A page that loses dark mode when emulated is worse than a wrong width. Test in Task 4.
- **The plugin disabled mid-emulation.** The page returns to its real size; a page stuck in a frame with no way out is unrecoverable without a reload. Test in Task 11.

---

## File Structure

| File                                                    | Responsibility                                                                                         |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `src/rpc.ts`                                            | The `Rpc.define` contract and its zod schemas. Imported by both parts, the terminal and other plugins. |
| `src/errors/errors.ts`                                  | The evlog catalog and its module augmentation.                                                         |
| `src/rewrite.ts`                                        | Pure string rewriters: media text, viewport units, `sizes`, `device-*` normalisation.                  |
| `src/frame.ts`                                          | The frame's CSS and the probe iframe.                                                                  |
| `src/surfaces.ts`                                       | The patched window and element surfaces, and their restore.                                            |
| `src/sheets.ts`                                         | The CSSOM pass: walk, rewrite, restore, and the watchers that catch new CSS.                           |
| `src/runtime.ts`                                        | `install()`: composes the above into one handle. Framework-free.                                       |
| `src/inject.ts`                                         | Pure helpers for the bundler hooks.                                                                    |
| `src/viewport-machine.ts`                               | The browser part's state.                                                                              |
| `src/tools.ts`, `src/skill.ts`, `src/index.ts`          | The engine part.                                                                                       |
| `src/plugin-experimental.tsx`, `src/viewport-panel.tsx` | The browser part.                                                                                      |

Package scaffolding is copied from `packages/plugins/test-runner`, which is the closest complete model, and belongs to Task 1.

---

### Task 1: Package, contract and errors

**Files:**

- Create: `packages/plugins/viewport/package.json`, `tsconfig.json`, `tsconfig.build.json`, `tsdown.config.ts`, `vite.config.ts`, `uno.config.ts`, `scripts/build-css.ts`
- Create: `src/rpc.ts`, `src/errors/errors.ts`
- Test: `test/unit/rpc.unit.test.ts`, `test/unit/api.unit.test.ts`

**Interfaces:**

- Consumes: nothing.
- Produces: `Viewport` (the contract), `SizeSchema`, `ViewportStateSchema`, `type ViewportState = {tabId: BrowserTabId; size: {width: number; height: number} | null; presetId: string | null}`, `viewportErrors` with `NO_RUNTIME`, `SIZE_REFUSED`, `PAGE`.

- [ ] **Step 1: Copy the scaffolding from `packages/plugins/test-runner`**

`package.json` named `@conciv/plugin-viewport` with `conciv.testBudget: 8`, exports `.`, `./rpc`, `./runtime`, `./plugin-experimental`; `tsdown.config.ts` with the node pass (`src/index.ts`, `src/rpc.ts`, `src/runtime.ts`, `dts`, `unbundle: true`, `fixedExtension: false`) and the dts-only browser pass for `src/plugin-experimental.tsx`; `vite.config.ts` with `experimental()`, `conciv()`, `concivTest({browser: true})`, `publicDir: false`; `uno.config.ts` with `pluginSheetConfig(import.meta.url)`; `scripts/build-css.ts` with `buildPluginSheet(import.meta.url)`. The page plugin is `@internal/plugin-page`, private and built in, so it is not a dependency: the page contract comes from `@conciv/protocol/page`. The two plugin APIs and `solid-js` are peer and dev.

- [ ] **Step 2: Write the failing contract test**

```ts
test('it takes a device size, refuses a size no device has, and takes null for off', () => {
  expect(SizeSchema.parse({width: 390, height: 844})).toEqual({width: 390, height: 844})
  for (const size of [
    {width: 0, height: 844},
    {width: -1, height: 844},
    {width: 390.5, height: 844},
    {width: 40_000, height: 844},
  ])
    expect(SizeSchema.safeParse(size).success).toBe(false)
  expect(ViewportStateSchema.parse({tabId, size: null, presetId: null}).size).toBeNull()
})
```

- [ ] **Step 3: Run it to verify it fails**

Run: `pnpm vitest run test/unit/rpc.unit.test.ts`
Expected: FAIL, `SizeSchema` is not defined.

- [ ] **Step 4: Implement `src/rpc.ts` and `src/errors/errors.ts`**

`SizeSchema` is `z.object({width, height})`, each `z.int().min(200).max(4000)`. `Viewport = Rpc.define({id: 'viewport', methods: {get, set}, events: {changed}})`. The catalog is `defineErrorCatalog('viewport', …)` with `message`, `why` and `fix` per entry, plus the `RegisteredErrorCatalogs` augmentation.

- [ ] **Step 5: Run the test to verify it passes**

Run: `pnpm vitest run test/unit/rpc.unit.test.ts`
Expected: PASS.

- [ ] **Step 6: Add the API snapshot and build**

`test/unit/api.unit.test.ts` copied from `packages/plugins/test-runner/test/unit/api.unit.test.ts`. Run `turbo run build --filter=@conciv/plugin-viewport`, then that file with `-u`, and commit the snapshot.

- [ ] **Step 7: Commit**

```bash
git add packages/plugins/viewport
git commit -m "feat(viewport): the plugin package, its rpc contract and its error catalog

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 2: The rewriters

**Files:**

- Create: `src/rewrite.ts`
- Test: `test/unit/rewrite.unit.test.ts`

**Interfaces:**

- Consumes: nothing.
- Produces: `sizeish(text): boolean`, `asProbeQuery(query): string`, `rewriteQuery(text, matches: (leaf: string) => boolean): string`, `rewriteUnits(value): string`, `literalUnits(value, size): string`, `rewriteSizes(text, matches, size): string`.

A media query is rewritten by replacing each size leaf with a constant the browser can evaluate — `(width >= 0px)` for true, `(width < 0px)` for false — as decided by the probe, leaving every other part untouched.

- [ ] **Step 1: Write the failing tests**

```ts
const matches = (leaf: string) => leaf.includes('max-width: 600px')

test('each size leaf becomes a constant and every non-size part stays live', () => {
  expect(rewriteQuery('(max-width: 600px)', matches)).toBe('(width >= 0px)')
  expect(rewriteQuery('(min-width: 900px)', matches)).toBe('(width < 0px)')
  expect(rewriteQuery('print', matches)).toBe('print')
  expect(rewriteQuery('(prefers-color-scheme: dark)', matches)).toBe('(prefers-color-scheme: dark)')
  expect(rewriteQuery('screen and (max-width: 600px) and (hover: hover)', matches)).toBe(
    'screen and (width >= 0px) and (hover: hover)',
  )
  expect(rewriteQuery('not all and (max-width: 600px)', matches)).toBe('not all and (width >= 0px)')
  expect(rewriteQuery('(max-width: 600px), (prefers-reduced-motion: reduce)', matches)).toBe(
    '(width >= 0px), (prefers-reduced-motion: reduce)',
  )
})

test('a device feature is asked as its non-device twin, since the probe is a frame and not a screen', () => {
  expect(asProbeQuery('(min-device-width: 700px)')).toBe('(min-width: 700px)')
  expect(sizeish('(min-device-width: 700px)')).toBe(true)
  expect(sizeish('(prefers-color-scheme: dark)')).toBe(false)
})

test('a declaration keeps a variable so it follows the frame; an attribute gets literal pixels', () => {
  expect(rewriteUnits('width: 50vw')).toBe('width: calc(50 * var(--conciv-vw, 1vw))')
  expect(rewriteUnits('background: url(a-50vw.png)')).toBe('background: url(a-50vw.png)')
  expect(literalUnits('50vw', {width: 390, height: 844})).toBe('195px')
  expect(rewriteSizes('(max-width: 600px) 100vw, 50vw', matches, {width: 390, height: 844})).toBe(
    '(width >= 0px) 390px, 195px',
  )
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm vitest run test/unit/rewrite.unit.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `src/rewrite.ts`**

`rewriteQuery` walks the text and recurses into a parenthesised group that is itself nested or negated, so `not` and `or` are handled by structure rather than by special cases. The unit regex skips `url()` and quoted strings. `sizeish` covers `width`, `height`, `aspect-ratio`, `orientation` and their `device-` forms. An attribute cannot hold `var()`, which is why `literalUnits` exists beside `rewriteUnits`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm vitest run test/unit/rewrite.unit.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/plugins/viewport/src/rewrite.ts packages/plugins/viewport/test/unit/rewrite.unit.test.ts
git commit -m "feat(viewport): the media query, viewport unit and sizes rewriters

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 3: The frame and the window surfaces

**Files:**

- Create: `src/frame.ts`, `src/surfaces.ts`
- Test: `test/e2e/frame.e2e.test.ts`

Browser mode from here on: this needs real layout and a real CSSOM. It mounts no widget, so it is cheap.

**Interfaces:**

- Consumes: nothing.
- Produces: `openFrame(size): FrameHandle` with `{close(): void; probe(query: string): boolean; origin(): {x: number; y: number}}`, and `patchSurfaces(frame): () => void` returning its own undo.

The frame sizes `<html>` to the target, anchors it top-left, gives it `contain: layout` so `position: fixed` children resolve against it and `overflow: auto` so the page scrolls, and makes `<body>` the scroll container. It is anchored top-left so that frame coordinates and viewport coordinates share an origin; a centred frame offsets everything read against the real viewport by the centring margin.

- [ ] **Step 1: Write the failing tests**

```ts
test('the page lays out at the size, and the frame sits at the origin', () => {
  const frame = openFrame({width: 390, height: 844})
  const undo = patchSurfaces(frame)
  expect(document.documentElement.getBoundingClientRect()).toMatchObject({x: 0, y: 0, width: 390})
  expect(window.innerWidth).toBe(390)
  expect(window.innerHeight).toBe(844)
  expect(document.documentElement.clientWidth).toBe(390)
  undo()
  frame.close()
})

test('scrolling runs through the page, and documentElement answers for it', async () => {
  // with a tall page: window.scrollTo(0, 300); expect window.scrollY, documentElement.scrollTop to be 300
  // and document.scrollingElement to still be documentElement
})

test('everything is put back when it closes', () => {
  // after undo() and close(): innerWidth is the real one, no --conciv- custom property is left on <html>,
  // and documentElement has no inline width
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm vitest run test/e2e/frame.e2e.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `src/frame.ts`**

One `<style>` element carrying the frame rules, custom properties for the size and the `vw`/`vh`/`vmin`/`vmax` units, and a hidden iframe sized to the target whose `matchMedia` answers `probe()`. `close()` removes both and every property it set.

- [ ] **Step 4: Implement `src/surfaces.ts`**

Patch `innerWidth`, `innerHeight`, `matchMedia`, `outerWidth`, `outerHeight`, `screen.*`, `scrollX`/`scrollY`, `scrollTo`/`scroll`/`scrollBy`, `pageXOffset`/`pageYOffset`, `html.clientWidth`/`clientHeight`, and delegate `documentElement`'s scroll accessors to the scroller while `document.body.scrollTop` answers 0, as a standards-mode page does. `matchMedia` returns a real `MediaQueryList`-shaped target whose `matches` reads the probe and which fires `change` when the size changes. **`visualViewport.width` and `.height` are deliberately not patched** — see Task 6.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `pnpm vitest run test/e2e/frame.e2e.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add packages/plugins/viewport/src/frame.ts packages/plugins/viewport/src/surfaces.ts packages/plugins/viewport/test/e2e/frame.e2e.test.ts
git commit -m "feat(viewport): the device frame and the window surfaces that answer for it

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 4: The stylesheet pass

**Files:**

- Create: `src/sheets.ts`
- Test: `test/e2e/sheets.e2e.test.ts`

**Interfaces:**

- Consumes: `src/rewrite.ts`, the frame's `probe`.
- Produces: `applySheets(frame): () => void` — rewrites every readable sheet and returns its own restore.

- [ ] **Step 1: Write the failing tests**

```ts
test('a narrow rule applies, a wide one does not, and a non-size query is left alone', () => {
  // @media (max-width: 600px) .box {outline: 1px solid red}  -> applies at 390
  // @media (min-width: 900px) .box {outline: 2px dashed blue} -> does not
  // @media (prefers-color-scheme: dark) and @media print keep answering for the real browser
})

test('viewport units follow the frame', () => {
  // .wide {width: 50vw} is 195px at 390 wide
})

test('a stylesheet the page cannot read is skipped and the rest still applies', () => {
  // with a cross-origin <link> in the document, the narrow rule above still applies and nothing throws
})

test('every sheet is byte-identical after restore', () => {
  // capture cssText of each readable rule before, apply, restore, compare
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm vitest run test/e2e/sheets.e2e.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `src/sheets.ts`**

Walk `document.styleSheets`, `document.adoptedStyleSheets`, `@import`ed sheets and nested grouping rules; for each rule with a media list, rewrite its `mediaText` through `rewriteQuery` against the probe; for each style declaration, rewrite viewport units; for `source[media]` and `[sizes]` attributes, the attribute forms. Keep originals in a `WeakMap` and restore from it. Reading `cssRules` is wrapped so an unreadable sheet is counted and skipped. Probe reads are batched before writes.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm vitest run test/e2e/sheets.e2e.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/plugins/viewport/src/sheets.ts packages/plugins/viewport/test/e2e/sheets.e2e.test.ts
git commit -m "feat(viewport): rewrite every readable stylesheet for the frame, and put it back

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 5: CSS that arrives while emulating

**Files:**

- Modify: `src/sheets.ts`
- Test: add to `test/e2e/sheets.e2e.test.ts`

**Interfaces:**

- Consumes: Task 4.
- Produces: `applySheets` also watches for new CSS until its restore runs.

- [ ] **Step 1: Write the failing tests**

```ts
test('CSS that arrives after the frame opens is rewritten too', () => {
  // a <style> appended now; a rule added with insertRule; a constructed sheet pushed onto adoptedStyleSheets;
  // a sheet replaced with replaceSync - each one's narrow rule applies at 390
})

test('a shadow root created while emulating is rewritten, and the widget's own root is left alone', () => {
  // attachShadow + adoptedStyleSheets -> narrow rule applies
  // a host carrying data-conciv-root -> its sheet is untouched
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm vitest run test/e2e/sheets.e2e.test.ts -t 'arrives after'`
Expected: FAIL, late CSS keeps its original media text.

- [ ] **Step 3: Implement the watchers**

A `MutationObserver` over the document and each registered shadow root for `childList`, `characterData` and the `style`, `media` and `sizes` attributes; patched `insertRule`, `replace`, `replaceSync` and the `adoptedStyleSheets` setters on both `Document` and `ShadowRoot`; a capturing `load` listener for late `<link>`s; and `attachShadow` wrapped to register new roots, skipping any host carrying `data-conciv-root`, which is how the widget stays out. All of it is undone by the restore from Task 4.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm vitest run test/e2e/sheets.e2e.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/plugins/viewport/src/sheets.ts packages/plugins/viewport/test/e2e/sheets.e2e.test.ts
git commit -m "feat(viewport): catch stylesheets that arrive while the frame is open

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 6: Geometry, input and poppers

**Files:**

- Modify: `src/surfaces.ts`
- Test: `test/e2e/geometry.e2e.test.ts`

**Interfaces:**

- Consumes: Task 3.
- Produces: no new exports; `patchSurfaces` also covers rects, pointer coordinates, hit testing and root-less `IntersectionObserver`.

This task carries the one comment the repo's no-comment rule allows, on the two lines it is about.

- [ ] **Step 1: Write the failing tests**

```ts
test('a click lands on what is under it, by mouse and by touch', async () => {
  // elementFromPoint and a dispatched pointer/touch at the same point agree on the target
})

test('a root-less IntersectionObserver reports the frame as its root', async () => {
  // rootBounds is 390 x 844, not the real window
})

test('a popper in the page is held by the frame, and one in the top layer by the real window', () => {
  // the clipping rect a positioner would compute: 390 x 844 for a page element,
  // the real innerWidth/innerHeight for an element in the top layer
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm vitest run test/e2e/geometry.e2e.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement the geometry and input patches**

Shift `getBoundingClientRect` and `getClientRects` on `Element` and `Range` by the frame origin, and the same for `MouseEvent` and `Touch` coordinate pairs and `document.*FromPoint`. Wrap `IntersectionObserver` so a root-less observer takes the scroller as its root while emulating, rebuilding each observer when the size changes; the rebuild makes every callback fire again for its targets, which lazy loading tolerates and impression counting does not.

- [ ] **Step 4: Leave `visualViewport.width` and `.height` unpatched, with the reason recorded**

Positioning libraries read `visualViewport` as their root boundary, and a clipping rect always intersects it, so faking it clips the widget's own menus to the device instead of the window — measured 390×844 for a top-layer element with the patch on, and the real window size with it off, in both browsers. Off is right for both sides, because a page element is clipped by the frame as a scrollable ancestor anyway. The cost is that an app reading `visualViewport` sees the real window; on a desktop browser nothing does, since there is no on-screen keyboard and no pinch zoom. Record that as a comment on those two lines in `src/surfaces.ts` — the only comment in this package.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `pnpm vitest run test/e2e/geometry.e2e.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add packages/plugins/viewport/src/surfaces.ts packages/plugins/viewport/test/e2e/geometry.e2e.test.ts
git commit -m "feat(viewport): rects, pointers and poppers resolve against the frame

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 7: Scroll locks and classic scrollbars

**Files:**

- Modify: `src/frame.ts`, `src/surfaces.ts`
- Test: `test/e2e/frame.e2e.test.ts`

**Interfaces:**

- Consumes: Tasks 3 and 6.
- Produces: no new exports.

- [ ] **Step 1: Write the failing tests**

```ts
test('an app that locks scroll with body{position:fixed} paints where a real narrow window paints', () => {
  // a sticky header inside the locked body sits at y = 0, not at -scrollTop
})

test('with classic scrollbars the content box matches a real narrow window', () => {
  // documentElement.clientWidth and a position:fixed element are the device width minus the scrollbar
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm vitest run test/e2e/frame.e2e.test.ts -t 'locks scroll'`
Expected: FAIL.

- [ ] **Step 3: Implement both**

When `body` computes to `position: fixed`, it is no longer the scroller: move the scroller, the observer root and the scroll delegation to `<html>`, driven from the mutation pass rather than a timer. For classic scrollbars, measure the scrollbar once and reserve it as a transparent border on the frame, hiding the inner one — geometry then matches a real window, at the cost of the strip not being painted.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm vitest run test/e2e/frame.e2e.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/plugins/viewport/src packages/plugins/viewport/test/e2e/frame.e2e.test.ts
git commit -m "feat(viewport): an app scroll lock and classic scrollbars land where a real window lands

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 8: The runtime handle

**Files:**

- Create: `src/runtime.ts`
- Test: `test/e2e/runtime.e2e.test.ts`

**Interfaces:**

- Consumes: Tasks 3–7.
- Produces: `install(): ViewportRuntime` where `ViewportRuntime = {set(size: {width: number; height: number} | null): void; size(): {width: number; height: number} | null; real: {innerWidth(): number; innerHeight(): number; matchMedia(query: string): MediaQueryList}}`. `install()` is idempotent per document.

- [ ] **Step 1: Write the failing test**

```ts
test('one handle turns it on, changes size without a reload, and turns it off clean', () => {
  const runtime = install()
  expect(install()).toBe(runtime)
  runtime.set({width: 390, height: 844})
  expect(window.innerWidth).toBe(390)
  runtime.set({width: 1280, height: 800})
  expect(window.innerWidth).toBe(1280)
  expect(performance.getEntriesByType('navigation')).toHaveLength(1)
  runtime.set(null)
  expect(window.innerWidth).toBe(runtime.real.innerWidth())
  expect(document.documentElement.getAttribute('style') ?? '').not.toContain('--conciv-')
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm vitest run test/e2e/runtime.e2e.test.ts`
Expected: FAIL, `install` is not defined.

- [ ] **Step 3: Implement `src/runtime.ts`**

Compose frame, surfaces and sheets; hold the current size; on `set`, tear down and rebuild rather than mutating in place, so there is one path. Dispatch `resize` on `window` and `visualViewport` afterwards and re-check the media query lists it handed out.

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm vitest run test/e2e/runtime.e2e.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/plugins/viewport/src/runtime.ts packages/plugins/viewport/test/e2e/runtime.e2e.test.ts
git commit -m "feat(viewport): one install() handle over the frame, the surfaces and the sheets

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 9: The state machine

**Files:**

- Create: `src/viewport-machine.ts`
- Test: `test/unit/viewport-machine.unit.test.ts`

**Interfaces:**

- Consumes: nothing.
- Produces: `ViewportMachine.initial`, `ViewportMachine.transition(state, event)`, with `State` on `status` of `off | applying | on | clearing | disposed` carrying `attempt`.

- [ ] **Step 1: Write the failing tests**

```ts
test('a second request supersedes the first, and the first answer is dropped when it lands late', () => {
  const first = transition(initial, {type: 'requested', size: {width: 390, height: 844}})
  expect(first.effects).toEqual([{type: 'apply', attempt: 1, size: {width: 390, height: 844}}])
  const second = transition(first.state, {type: 'requested', size: {width: 1280, height: 800}})
  expect(transition(second.state, {type: 'applied', attempt: 1, size: {width: 390, height: 844}})).toEqual({
    state: second.state,
    effects: [],
  })
  expect(transition(second.state, {type: 'applied', attempt: 2, size: {width: 1280, height: 800}}).state).toMatchObject(
    {status: 'on'},
  )
})

test('a failure reports and returns to off, and disposed absorbs everything after it', () => {
  // failed -> {status: 'off'} with a report-failed effect; after disposed, a request changes nothing
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm vitest run test/unit/viewport-machine.unit.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `src/viewport-machine.ts`**

First line `export * as ViewportMachine from './viewport-machine.js'`. Pure, no Solid and no Effect imports, following `packages/plugins/test-runner/src/follow-machine.ts`: an event whose `attempt` is not the current one returns the state unchanged.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm vitest run test/unit/viewport-machine.unit.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/plugins/viewport/src/viewport-machine.ts packages/plugins/viewport/test/unit/viewport-machine.unit.test.ts
git commit -m "feat(viewport): the state machine, which drops a superseded answer

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 10: The engine part

**Files:**

- Create: `src/inject.ts`, `src/tools.ts`, `src/skill.ts`, `src/index.ts`
- Test: `test/unit/inject.unit.test.ts`, `test/it/tools.it.test.ts`

**Interfaces:**

- Consumes: Task 1's contract and errors, and `Definition as PageDefinition` from `@conciv/protocol/page`.
- Produces: the default-exported `Plugin.define({id: 'viewport', effect})`, and the tool `viewport_set` with input `{width, height, tabId?}` and output `ViewportState`.

- [ ] **Step 1: Write the failing injection test**

```ts
test('it prepends its import to an app module once, and leaves its own module and non-app ids alone', () => {
  expect(withRuntimeImport('export const a = 1')).toBe(`import ${JSON.stringify(RUNTIME_ID)}\nexport const a = 1`)
  expect(withRuntimeImport(withRuntimeImport('export const a = 1'))).toBe(withRuntimeImport('export const a = 1'))
  expect(claims('/src/main.tsx')).toBe(true)
  expect(claims(RUNTIME_ID)).toBe(false)
  expect(claims('/src/app.css')).toBe(false)
})
```

- [ ] **Step 2: Run it, implement `src/inject.ts`, run it again**

Run: `pnpm vitest run test/unit/inject.unit.test.ts`
`claims` excludes virtual ids and the runtime's own; `withRuntimeImport` is a string prepend that is a no-op when already present. A bundler hook that throws disables the plugin (`packages/backend-app-api/src/core/plugin.ts:165-181`), so these never throw.
Expected: FAIL, then PASS.

- [ ] **Step 3: Write the failing tool test**

```ts
test('the agent is told about the tool, and a tab whose page has no runtime says so', async ({
  createEngine,
  expect,
}) => {
  const engine = await createEngine({plugins: ['@conciv/plugin-viewport']}, {})
  await engine.reply(TestLLM.text('I will look at it narrow'))
  await engine.session.send('Show me this at 390 wide')
  const [request] = await engine.requests()
  expect(request?.system.join('\n')).toContain('<id>viewport</id>')
  expect(request?.tools.map((tool) => tool.name)).toEqual(expect.arrayContaining(['viewport_set']))
  // and a call with no page open fails with the NO_RUNTIME message
})
```

Read `packages/plugins/test-runner/test/it/tools.it.test.ts` first for the fixture's call and failure helpers.

- [ ] **Step 4: Run it to verify it fails**

Run: `pnpm vitest run test/it/tools.it.test.ts`
Expected: FAIL, the plugin offers no tool.

- [ ] **Step 5: Implement `src/skill.ts`, `src/tools.ts` and `src/index.ts`**

The skill says what the tool does, that the page keeps its state, that `null` clears it and that a reload clears it too. The tool's options are `{namespace: 'viewport', permission: 'viewport', codemode: false, inTab: true}`, so the platform resolves the tab and passes `context.tab`; `execute` asserts the permission, then calls `ctx.rpc(PageDefinition).operate({sessionId, tabId: tool.tab.id, name: 'viewport.set', input, reading: false})`, mapping a gone tab or an unsupported answer to `NO_RUNTIME`. `index.ts` registers the tool, the skill, the rpc handlers and the bundler hooks.

- [ ] **Step 6: Run the test to verify it passes**

Run: `turbo run build --filter=@conciv/plugin-viewport` then `pnpm vitest run test/it/tools.it.test.ts`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add packages/plugins/viewport/src packages/plugins/viewport/test
git commit -m "feat(viewport): the engine part, an in-tab tool that asks before it reflows the page

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 11: The browser part

**Files:**

- Create: `src/plugin-experimental.tsx`, `src/viewport-panel.tsx`
- Test: `test/e2e/viewport.e2e.test.tsx`

**Interfaces:**

- Consumes: `install()` (Task 8), `ViewportMachine` (Task 9), `Viewport` (Task 1).
- Produces: the default-exported `Plugin.define({stores, setup})`, the page operation `viewport.set`, and `Contract.define<ViewportApi, 'viewport'>('viewport')` with `{size(): Size | null; set(size: Size | null): void}`.

- [ ] **Step 1: Write the failing tests**

```ts
test('the person picks a size, the page reflows, and Off puts it back', async ({createEngine}) => {
  // renderInTestApp({engine, plugins: [VIEWPORT]}); click the Viewport tab; click 390 x 844
  // assert innerWidth, the narrow rule applying, a 100vw element at 390; click Off; assert each returns
})

test('turning the plugin off while the page is emulated puts the page back', async ({createEngine}) => {
  // emulate, disable the plugin, assert innerWidth is real and no --conciv- property is left
})

test('the agent reflows the page from its tool call and the card shows the size', async () => {
  // useFakeEngine(createFakeEngine(servePluginBundle(VIEWPORT_BUILD, ...))) with
  // FakeLLM.toolCall('c1', 'viewport_set', {width: 390, height: 844})
})
```

Read `packages/plugins/test-runner/test/e2e/tests-panel.e2e.test.tsx` first: it is the model for both harnesses, including `servePluginBundle` over `../../dist/*.cjs`.

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm vitest run test/e2e/viewport.e2e.test.tsx`
Expected: FAIL, no Viewport tab.

- [ ] **Step 3: Implement `src/viewport-panel.tsx`**

The presets (390×844, 768×1024, 1280×800, Off) as `ctx.ui.Button`s, a custom width and height as two `ctx.ui.TextInput`s, and the current size. Props in, no state of its own.

- [ ] **Step 4: Implement `src/plugin-experimental.tsx`**

`Plugin.define({stores: {view: Store.project(SavedViewport, {presetId: null})}, setup})`. In `setup`: `ctx.add(Style, pluginCss)`; the machine driven with Solid batches as in `packages/plugins/test-runner/src/follow-dispatch.ts:8-24` and cleanup as in `packages/plugins/test-runner/src/follow.ts:69-74,90-97`; `ctx.add(PageOperation, {name: 'viewport.set', run})` answering the plain state object, since a non-JSON answer is refused; `ctx.add(Panel, {id: 'viewport', region: 'pane', list, render})` with a pinned tab, reading the session getters without destructuring; `ctx.add(ToolRegistry, {name: 'viewport_set', render})` with `OpaqueUi.toInternal(ctx.ui)`; `ctx.provide(ViewportContract, …)`. `onCleanup` clears emulation.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `turbo run build --filter=@conciv/plugin-viewport` then `pnpm vitest run test/e2e/viewport.e2e.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add packages/plugins/viewport/src packages/plugins/viewport/test/e2e
git commit -m "feat(viewport): the panel, the page operation and the tool card

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 12: The widget reads its own root node

**Files:**

- Modify: the width-dependent reads in `packages/frontend-defaults/src`
- Test: add to `packages/plugins/viewport/test/e2e/viewport.e2e.test.tsx`

The widget floats above the frame at the real window size, so a breakpoint read from `window` is wrong while emulating — and was already the wrong question for the docked surface, which is `100%` of its container rather than of the window.

- [ ] **Step 1: Find every call site**

With the frame open in the e2e harness, wrap `window.matchMedia` and log the stack of each call from `packages/`. List the files before changing any.

- [ ] **Step 2: Write the failing test**

```ts
test('the widget keeps its own size while the page is emulated', async ({createEngine}) => {
  // with the frame at 390 x 844, the widget's panel is as wide as the real window, not 390
})
```

- [ ] **Step 3: Run it to verify it fails**

Run: `pnpm vitest run test/e2e/viewport.e2e.test.tsx -t 'keeps its own size'`
Expected: FAIL, the widget narrows with the page.

- [ ] **Step 4: Move each call site onto the widget's root node**

Measure the element Ark's environment provides (`packages/ui-kit-system/src/environment.tsx` wraps `@ark-ui/solid/environment`) with a `@solid-primitives/resize-observer` primitive, instead of `window.matchMedia`.

- [ ] **Step 5: Run the test and the shell's suite**

Run: the test above, then `turbo run test --filter=@internal/frontend-defaults`
Expected: PASS, no regression.

- [ ] **Step 6: Commit**

```bash
git commit -am "fix(frontend-defaults): the widget's breakpoints read its own root node, not the window

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 13: Changeset and branch gate

- [ ] **Step 1: Write the changeset**

Name `@conciv/plugin-viewport`, plus `@conciv/app` because Task 12 touches `@internal/frontend-defaults`, which ships in the widget.

- [ ] **Step 2: Verify coverage**

Run: `pnpm conciv-publish check-changesets --require-coverage --base origin/main`
Expected: PASS.

- [ ] **Step 3: Gate the branch**

Run: `TURBO_CONCURRENCY=70% pnpm test:affected`, `pnpm typecheck:affected`, `pnpm build:affected`, `pnpm lint`, `pnpm format`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add .changeset
git commit -m "chore(viewport): changeset for the viewport plugin

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Self-Review

**Spec coverage.** The runtime is Tasks 3–8, one testable slice each rather than one big port. Injection is Task 10. The contract is Task 1, the engine part Task 10, the browser part Task 11, the machine Task 9, the widget Task 12, release Task 13. Dropped from the spec: the pixel proof — behaviour is proven by the e2e assertions on real document facts, and there is no second real window to compare against in this repo's test runner.

**No prototype dependency.** No task copies code from anywhere. Every behaviour the deleted prototype demonstrated is restated here as a test that has to pass against new code.

**Type consistency.** `ViewportState`, `SizeSchema` and `viewportErrors` come from Task 1 and are used under those names in Tasks 10 and 11. `openFrame`/`patchSurfaces`/`applySheets` are produced in Tasks 3–5 and composed in Task 8. The operation name is `viewport.set` in both Task 10's dispatch and Task 11's registration; the tool is `viewport_set` in Tasks 10, 11 and 12.

**Review Focus coverage.** No runtime in the tab → Task 10. An invented size → Task 1. An unreadable stylesheet → Task 4. Non-size queries staying live → Task 4. Disabled mid-emulation → Task 11.

**Proportion.** Thirteen tasks against a spec of comparable length; the only full code blocks are tests, which are the decisions an implementer cannot make alone.

---

Plan saved to `docs/superpowers/plans/2026-12-17-viewport-emulation.md`. Review when you are back; nothing starts until you say so.

For execution I recommend **subagent-driven** — a fresh implementer per task and a fresh reviewer between them — because Tasks 3–8 hand each other exact interfaces, and Task 12 reaches outside the plugin into code every user runs.
