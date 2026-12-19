# Does the viewport runtime have to run before the app's modules?

A spike. Everything below is measured against the two example apps on this branch
(`spike/viewport-timing`, which is `origin/main` plus a cherry-pick of `f15428758a` so the Next.js
example loads the viewport plugin). No plugin source was changed; the only edits are throwaway probe
modules in the two example apps, which are not committed.

## How it was measured

Two probe modules were imported from the home route of each example app, so they are ordinary app
modules in the app's own graph:

- `conciv-probe`: at module scope, `const early = window.matchMedia('(max-width: 600px)')` plus a
  `change` listener that counts events, a rendered `<pre>` readout repainted on `change` and on
  `resize`, and a second readout that calls `window.matchMedia` fresh on every read.
- `conciv-probe2`: at module scope, wraps `Element.prototype.getBoundingClientRect` (adding 1000px to
  the root element's `x` and counting root calls), wraps `window.matchMedia` (counting calls),
  defines an own `window.innerWidth` getter returning `1234`, and appends a `<style>` carrying
  `#conciv-probe-css{color:rgb(1,2,3)}@media (max-width: 600px){#conciv-probe-css{color:rgb(9,9,9)}}`
  plus the element it targets.

Each run opened the page in headless Chromium at a real window of 1280x900, authorized the widget
with the login code printed by the dev server, opened the Viewport panel and typed 390 and 844 into
its width and height inputs. Turning emulation off was driven by calling
`window.__concivViewport.set(null)` directly, not through the panel.

Because `conciv-probe2` wraps `window.matchMedia` itself, the question 1 readouts come from a run
with `conciv-probe` alone; the question 2 and 3 readouts come from runs with both.

Servers: `apps/examples/tanstack-start` on Vite 8.3.5 (`vite dev`, port 3311) and
`apps/examples/nextjs-app` on Next.js 16.4.3 with Turbopack (`next dev`, port 3312).

## 1. Does it break a realistic app?

At an emulated 390x844, with `window.innerWidth` reading 390 in both apps:

| App                            | Bundler                 | Runtime arrives           | module-scope `mql.matches` | `change` events on it | lazy `matchMedia(...).matches` |
| ------------------------------ | ----------------------- | ------------------------- | -------------------------- | --------------------- | ------------------------------ |
| `apps/examples/tanstack-start` | Vite 8.3.5              | early (injected import)   | `true`                     | 1                     | `true`                         |
| `apps/examples/nextjs-app`     | Turbopack (Next 16.4.3) | late (widget `install()`) | `false`                    | 0                     | `true`                         |

Those are the four readouts. On Vite the module-scope list is the emulated one from the start
(`Object.getOwnPropertyDescriptor(early, 'matches') !== undefined` is `true` at page load, and
`window.__concivViewport` already exists before any app module runs). On Turbopack nothing is
installed at page load; `window.__concivViewport` appears only once the widget is authorized and the
viewport plugin mounts, and the module-scope list taken before that stays a native
`MediaQueryList` bound to the real 1280px window: it reports `false` at 390x844 and never fires.

The lazy readout is correct on both. A list created after install — modelled by a third readout
created on the first read where `window.__concivViewport` exists — is correct on both and received
one `change` event when emulation was applied, and a second when it was removed.

So the late path breaks exactly the apps that read `matchMedia` at module scope or in a component
that mounts before the widget. CSS-driven responsiveness is unaffected: the probe's own
`@media (max-width: 600px)` rule resolves identically on both paths, the marked element computing
`rgb(9, 9, 9)` under emulation and `rgb(1, 2, 3)` with it off.

## 2. What else is captured at install time, and would a late install miss it?

Three different moments have to be kept apart: the runtime _module_ being evaluated, `install()`
running, and the _first emulation_ (`set()` with a size). Only the first two move when delivery
moves; `set()` is user-driven and always runs after the app's modules on either path.

### Captured when the runtime module is evaluated (`frame.ts:68`, `const originals = capture()`)

| Value                                                        | Used by                                                                             | Verdict                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Element.prototype.getBoundingClientRect`                    | `FrameHandle.origin()` (`frame.ts:125`)                                             | **Loses something, measured.** With the app's +1000px root wrapper in place, `__concivViewport.box()` reported `x: 1445` on Turbopack and `x: 445` on Vite. The late capture is the app's wrapper; the early one is the native method.                                                                                                                                                        |
| `Element.prototype.clientHeight` getter (`readClientHeight`) | `reserve()`, the scrollbar-band decision (`frame.ts:103`)                           | **Loses something by the same mechanism**, not measured separately — no shim was installed on these two getters, so this verdict rests on the code path, which is identical to the row above.                                                                                                                                                                                                 |
| `Element.prototype.scrollHeight` getter (`readScrollHeight`) | `reserve()` (`frame.ts:103`)                                                        | As above.                                                                                                                                                                                                                                                                                                                                                                                     |
| `window.matchMedia`, bound (`originals.askReal`)             | `FrameHandle.probe()` when the probe iframe has no `contentWindow` (`frame.ts:122`) | **Loses something, measured indirectly.** The app wrapper's call counter rose from 21 to 39 across apply-and-undo on Turbopack, so the runtime routes through the app's `matchMedia`; on Vite the runtime's own binding is native and the app's wrapper sits above it (`window.matchMedia === appWrapper` stayed `true` throughout). Observable only if the app's wrapper lies about a query. |

### Captured when `install()` runs (`runtime.ts:23-28`)

| Value                                                                                                                           | Used by                                                                                     | Verdict                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `real.innerWidth` / `real.innerHeight`, from `nativeSize()` walking from `window` for the first own getter (`runtime.ts:91-97`) | the Viewport panel's and overlay's "real size" readouts (`plugin-experimental.tsx:122,136`) | **Loses something, measured.** With the app's own `window.innerWidth` getter returning `1234`, `__concivViewport.real.innerWidth()` returned `1234` on Turbopack and `1280` on Vite. Late, the "real device size" the panel shows is whatever the app put there. |
| `askReal = window.matchMedia.bind(window)` (`runtime.ts:23`)                                                                    | the non-emulated fallback inside the patched `matchMedia` and `handle.probe`                | Same as the `frame.ts` binding above.                                                                                                                                                                                                                            |
| the `matchMedia` replacement itself (`patchMedia`, `surfaces.ts:303`)                                                           | every `matchMedia` call made after install                                                  | **Loses something, measured.** This is question 1: lists taken before install are never bound to the frame.                                                                                                                                                      |

### Captured at the first emulation, not at install

`patchSurfaces` captures and replaces, at `set()` time: `Element.prototype`'s
`getBoundingClientRect`, `getClientRects`, `clientWidth`, `clientHeight`, `scrollTop`, `scrollLeft`,
`scrollHeight`, `scrollWidth`; `Range.prototype`'s `getBoundingClientRect` and `getClientRects`;
`window.IntersectionObserver`; `MouseEvent.prototype`'s `clientX`, `clientY`, `x`, `y`, `pageX`,
`pageY`; `Touch.prototype`'s `clientX`, `clientY`, `pageX`, `pageY`; and `Document.prototype`'s
`elementFromPoint`, `elementsFromPoint`, `caretPositionFromPoint`, `caretRangeFromPoint`
(`surfaces.ts:24-40,108-149`). `applySheets` likewise replaces `CSSStyleSheet.prototype`'s
`insertRule`, `replace` and `replaceSync`, `CSSGroupingRule.prototype.insertRule`, the
`adoptedStyleSheets` setter on `Document.prototype` and `ShadowRoot.prototype`, and
`Element.prototype.attachShadow` (`sheets.ts:122-215`).

**Verdict for all of them: a late install loses nothing.** They are taken when the user asks for a
size, which is after the app's modules under either delivery. Measured for
`getBoundingClientRect`: the app's wrapper was in place on the prototype on both paths right up to
the moment emulation was applied, so the plugin wrapped the app's wrapper on both.

Stylesheets already present or adopted are in the same group: `applySheets` sweeps `document` and
every open shadow root at `set()` time (`sheets.ts:39-53`) and keeps up afterwards through the
patches above. **No loss, measured:** the `<style>` the app appends at module scope is rewritten
identically on both paths.

## 3. Can the ledger record someone else's patch as the "previous" value?

Yes — and early injection does not change that, because the ledger is written at `set()` time, never
at install. Measured on both apps: with the app's `getBoundingClientRect` wrapper installed at module
scope, the prototype holds the plugin's patch during emulation
(`Element.prototype.getBoundingClientRect === appWrapper` is `false`) and holds the app's wrapper
again after `set(null)` (`true`), identically on Vite and Turbopack. That is the correct restore —
the ledger puts back what was there, not the native method — so nothing about install-time ordering
makes it undo more or less cleanly.

Two related facts fell out of the same runs. `patchMedia` is applied _before_
`const emulation = ledger.mark()` (`runtime.ts:45-46`), so the `matchMedia` replacement is outside
every `ledger.undo(emulation)`: after `set(null)` the runtime's `matchMedia` is still in place on
Turbopack, and on Vite it is still underneath the app's wrapper. And the install-time captures listed
in question 2 are plain closures rather than ledger entries, so nothing reverses them either; a
wrong `real.innerWidth` stays wrong for the life of the page.

## Verdict

Early injection is required for correctness, not merely nicer, but the loss is narrower than the
patch surface suggests. Only three things move with delivery — the `matchMedia` replacement, the
`real` size accessors, and `frame.ts`'s module-scope `originals` — and all three were measured wrong
on the late path: a module-scope `MediaQueryList` reports `false` and never fires at 390x844, the
panel's "real" width reads the app's shim instead of the device, and the frame's origin is read
through the app's own `getBoundingClientRect`. Everything else, including the whole of
`patchSurfaces`, the stylesheet rewriting and the ledger's restore behaviour, is taken at the first
emulation and is therefore identical on both paths. An app that reads viewport size only through CSS
sees no difference at all, which is why emulation looks like it works on Turbopack today.
