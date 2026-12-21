# Viewport emulation

Show a page at another viewport size — 390×844, 768×1024, anything — in the user's own browser tab, without
resizing the window, reloading, or opening an iframe. The page keeps its state, its scroll position and its open
dialogs, and reflows exactly as it would in a window of that size.

## Decisions

1. Its own plugin, `packages/plugins/viewport`, published as `@conciv/plugin-viewport`. The defaults ship no
   plugin, so it is opt-in.
2. It has a panel, and the panel holds its options.
3. An agent and a person drive it over one state: a tool for the agent, the panel for the person.
4. Emulation ends on a page reload.
5. It reaches the page through the page plugin's operation channel, taking that contract from
   `@conciv/protocol/page`. The page plugin itself is `@internal/plugin-page`, private and built in, so it is
   not a dependency; it has to be active at runtime, and the tool says so when it is not.

## Why not an iframe

Every other tool has a second rendering surface to resize. Storybook resizes its preview iframe
(`#storybook-preview-iframe`). Responsively and Responsive Viewer use one sandboxed iframe per device. Polypane
started on iframes and moved to Electron webviews. Chrome DevTools device mode is not in-page at all:
`Emulation.setDeviceMetricsOverride` over the DevTools Protocol, which is what Playwright drives.

An iframe reloads the app and loses the state, route and auth the user already has, which is the reason to do
this in their tab at all.

The closest relative is Google's `container-query-polyfill`: it transpiles `@container` into `@media`, the
inverse of our rewrite, with the same machinery. Its documented gaps — it handles only `<style>` and same-origin
`<link>`, and covers neither inline styles nor the CSSOM methods — are an independent checklist for our tests,
because those are exactly the cases this runtime has to cover.

---

# The package

Laid out as `packages/plugins/test-runner`, which is the closest complete model: engine part, rpc contract,
browser part with a panel, a pure machine, and the three test kinds.

```
packages/plugins/viewport/
  package.json          exports ., ./rpc, ./runtime, ./plugin-experimental
  tsdown.config.ts      node entries with dts, then a dts-only browser build for plugin-experimental
  vite.config.ts        experimental() + conciv() + concivTest({browser: true})
  uno.config.ts         pluginSheetConfig(import.meta.url)
  scripts/build-css.ts  buildPluginSheet(import.meta.url)
  src/
    runtime.ts          the emulation, framework-free; exports install()
    rewrite.ts          the pure CSS rewriters
    viewport-machine.ts the browser part's state
    rpc.ts              Rpc.define
    index.ts            engine part: tool, skill, rpc, bundler hooks
    tools.ts            the tool registration
    skill.ts            what the agent is told
    errors/errors.ts    the evlog catalog
    plugin-experimental.tsx  browser part: operation, panel, style, tool card
    viewport-panel.tsx  the panel view
  test/
    unit/rewrite.unit.test.ts
    unit/viewport-machine.unit.test.ts
    unit/api.unit.test.ts
    it/tools.it.test.ts
    e2e/viewport.e2e.test.tsx
```

## 1. The runtime, and how it reaches the page

`src/runtime.ts` is framework-free and exports `install()`. It makes `<html>` the device box — sized to the
target, anchored top-left, `contain: layout` so `position: fixed` children resolve against it, `overflow: auto`,
with `<body>` as the scroll container — rewrites every readable stylesheet's size media queries against a hidden
probe iframe, and answers the page's own measurements for the device. The mechanism and its evidence are in
[the spike appendix](#appendix-the-spike).

It reaches the page because the plugin's definition declares it, and the build splits that definition in two:

```ts
export default Plugin.define({
  enforce: 'pre',
  hooks: defineBundlerHook((ctx) => ctx.inject(() => install())),
  setup(ctx) { … },
})
```

`experimental()` (`packages/frontend-plugin-api/src/vite.ts`) emits three artifacts from that one source: the widget
half, which keeps `setup` in a chunk the widget fetches on demand; `dist/runtime-entry.js`, the half the host page
loads — `enforce`, every function the declaration hands to `ctx.inject` and only what those reach, bundled into one
file with no import left in it (a `node:` module reaching it fails the build), calling them inside a `try`/`catch`
and recording the call under the plugin's id on `window.__concivHooks`, which the app drains when it registers the
plugin (so the error is reported and the functions run once); and `dist/bundler-hooks.js`, the declaration itself,
which runs inside the bundler, where its `transform`, `resolveId` and `load` may read files.

`@conciv/unplugin` delivers that file to the app's own module graph, the same way for every bundler
(`packages/unplugin/src/core/prelude.ts`): it stages each configured plugin's emitted file as
`node_modules/@conciv/hooks/<name>.js` with a `sideEffects: true` manifest, then prepends
`import "@conciv/hooks/<name>"` to every app module it claims — through unplugin's own transform on Vite, webpack,
rspack, rollup and esbuild, and through a Turbopack loader on Next
(`packages/unplugin/src/nextjs/prelude-loader.ts`). The staging exists because Turbopack resolves a package
specifier and nothing else: an absolute path outside the app root fails, a `virtual:` id is treated as an external
module, and `turbopack.resolveAlias` maps a specifier to another specifier rather than to a file.

Consequences, all read rather than assumed:

- **It is a module, not a classic script.** ESM evaluates imports before the body and ours is first, so it runs
  ahead of the app's module graph. It does not beat a module the app puts in `<head>` before its entry, nor a
  blocking classic script.
- **HTML is out of reach.** Injection is gated to `isScriptModule(id)` — `''`, `.js`, `.jsx`, `.mjs`, `.cjs`,
  `.ts`, `.tsx`, `.mts`, `.cts` (`plugin-bundlers.ts:4-9`) — to modules inside the app's root, and never to
  `node_modules`. There is no `transformIndexHtml` for a plugin.
- **A throw in the plugin's hook costs one feature, not the app.** Unguarded it kills the client graph: the
  server-rendered HTML stays on screen with no hydration, no client module, no widget, and links falling back to
  full page loads. The emitted entry's `try`/`catch` is what makes the same failure cost the plugin alone, and the
  app reports it on register — a `console.error` before the widget exists reaches nothing conciv can see.
- **The import names no entry**, so it is prepended to every claimed module and deduplicated by the module system.
- **The staged copy is taken when the config is evaluated.** A plugin rebuilt while the dev server runs serves the
  copy from start time, and restarting the engine alone does not refresh it — the dev server has to restart. Staging
  also drops the copies of plugins the config no longer lists, so a removed plugin leaves nothing behind.
- **A store without a writable `node_modules` gets nothing.** Staging writes `node_modules/@conciv/hooks/`, so Yarn
  PnP, which has no `node_modules` at all, is out of reach of this mechanism and no plugin's hooks reach a PnP app's
  page; that is not worked around and not detected. A `pnpm install` during a session prunes the staged folder as an
  unknown directory, which the unplugin's transform notices — it checks the staged file still exists before each
  injection, reports the first miss and stops injecting a specifier that would no longer resolve. The loader paths on
  Next carry the specifier in their options and do not re-check, so there a pruned staging costs a broken import until
  the dev server restarts.
- **A directory plugin gets no hooks half.** The file is found by resolving the plugin entry's own
  `package.json`, so a plugin under `conciv/plugins/<name>` resolves to the app's manifest, where no
  `dist/runtime-entry.js` exists, and nothing is injected.

**Measure before trusting:** Vite pre-bundles `node_modules`, and those chunks may not pass through the hook. An
app whose earliest code lives in an optimized dep would run before the runtime. `spike/order.mjs` is the
instrument.

## 2. The RPC contract

`src/rpc.ts`, the one module the engine part, the browser part, the terminal and other plugins import
(`packages/plugins/test-runner/src/rpc.ts` is the model):

```ts
export const Viewport = Rpc.define({
  id: 'viewport',
  methods: {
    get: {input: z.object({tabId: BrowserTabId}), output: ViewportStateSchema},
    set: {input: z.object({tabId: BrowserTabId, size: SizeSchema.nullable()}), output: ViewportStateSchema},
  },
  events: {changed: {schema: ViewportStateSchema}},
})
```

Another plugin's **engine part** calls it with `ctx.rpc(Viewport)` — `RpcDomain` is both callable and a registrar
(`packages/backend-plugin-api/src/effect/rpc.ts:24-29`), which is how the design plugin drives the page plugin
(`packages/plugins/design/src/check/page.ts:43`). Another plugin's **browser part** follows
`ctx.provide`/`ctx.use` (`packages/frontend-plugin-api/src/context.ts:53`, `:67`), which returns a
`Live<T>` of `pending | active | inactive` (`core.ts:86-98`). The contract's id must be `viewport` or
`viewport.<name>`, or `ctx.provide` throws (`core.ts:387`).

## 3. The engine part

`Plugin.define({id, effect})` exactly as `packages/plugins/test-runner/src/index.ts:58-77`: parse `ctx.options`
with zod, register the tool, add the skill, register the rpc, and add the bundler hooks.

**The tool is in-tab.** `Tool.Options.inTab` (`packages/protocol/src/schema/tool.ts:56-62`): the platform adds an
optional `tabId` to the input the agent sees, picks the tab — the one named, else the caller's, else the visible
tab focused last — fails the call when there is none, and calls `execute` with the tab on `context.tab`
(`:44-46`, `:136`). So the plugin never resolves tabs itself.

Registered as `packages/plugins/page/src/tools.ts:128-150` does:

```ts
yield *
  ctx.tool.transform((editor) => {
    editor.namespace({name: 'viewport', description: '…'})
    editor.add({
      name: 'set',
      description: '…',
      input: SetInput,
      output: ViewportStateSchema,
      options: {namespace: 'viewport', permission: 'viewport', codemode: false, inTab: true},
      execute: (input, tool) => apply(input, tool),
    })
  })
```

A hyphen in the name makes the engine skip the registration, so it is `set`. It is a direct tool rather than
code-mode, like `test_runner_run`.

**It asks before it acts**, through `context.permission.assert` (`tool.ts:40-42`), under the `viewport`
permission name — the page plugin groups its tools under one name the same way (`tools.ts:143`).

**It dispatches through the page plugin**, following `packages/plugins/design/src/check/page.ts:41-80`:

```ts
const page = ctx.rpc(PageDefinition)
const value =
  yield * page.operate({sessionId: tool.sessionId, tabId: tool.tab.id, name: 'viewport.set', input, reading: false})
```

`reading: false` is load-bearing: a reading call is re-sent once when its tab reloads, a changing call never is
(`packages/protocol/src/page.ts:602-604`), and changing calls are serialised per tab
(`packages/plugins/page/src/connection.ts:346`).

**The skill** is a `Skill.Info` added with `ctx.skill.transform`, written as
`packages/plugins/test-runner/src/skill.ts`: what the tool does, when to reach for it, and that it is a changing
call. Without it the tool exists and is never chosen.

**Errors** are one evlog catalog in `src/errors/errors.ts` with the `RegisteredErrorCatalogs` augmentation:
`NO_RUNTIME` (the tab has no runtime), `SIZE_REFUSED`, `PAGE` (the page answered badly). Never `new Error`, never
a tagged class; branch on `error.code`.

## 4. The browser part

`Plugin.define({setup, stores})`, modelled on `packages/plugins/test-runner/src/plugin-experimental.tsx:338-383`.

```ts
ctx.add(Style, pluginCss)
ctx.add(PageOperation, {name: 'viewport.set', run: (input, signal) => …})
ctx.add(Panel, {id: 'viewport', region: 'pane', list: () => [tab], render: (props) => <ViewportPanel … />})
ctx.add(ToolRegistry, {name: 'viewport_set', render})
ctx.provide(ViewportContract, {size, set})
```

- `PageOperation` is `{name, run(input: Json, signal): Promise<Json>}`
  (`packages/frontend-plugin-api/src/page.ts:36-40`). The page plugin's browser part dispatches by name
  (`packages/plugins/page/src/attachment.ts:39`). A name it does not find answers `UNSUPPORTED`, whose message
  already tells the user to reload so the page runs the engine's version (`:20-25`); a `run` that rejects becomes
  `handler-error` (`:47`); a non-JSON return is refused (`:43-45`). So `run` answers the plain state object.
- `Panel` is `{id, region: 'pane', list, render}` (`registries.ts:97-166`). `list` and `render` are reactive and
  re-run when another session is routed: read the getters, never destructure the session, and cache the tab
  object outside the render. The tab is `pinned`, as the Tests tab is.
- The sheet is the plugin's own: `uno.config.ts` is `pluginSheetConfig(import.meta.url)`, `scripts/build-css.ts`
  calls `buildPluginSheet(import.meta.url)`, `build:css` runs before `build`, and the browser part imports
  `./.generated/css.js`.
- The panel draws with `ctx.ui` — `Icon`, `Button`, `IconButton`, `Tooltip`, `Menu`, `Switch`, `TextInput` and
  the rest (`host-apis.ts:1090` onwards). A tool card needs the richer internal set (`BasicTool`, `Chip`,
  `StatusDot`, `Empty`), which built-in and published plugins alike take with `OpaqueUi.toInternal(ctx.ui)`, as
  the test-runner card does (`plugin-experimental.tsx:15`, `:379`). Spacing, sizes and icons follow
  `packages/uno-preset/README.md`.

### State is a machine; live data is a machine too

`src/viewport-machine.ts` follows the repo's convention — first line
`export * as ViewportMachine from './viewport-machine.js'`, a `State` union on `status`, `Event` and `Effect`
unions, a pure `transition(state, event): {state, effects}`, and an `attempt` counter that drops a stale answer
(`state.attempt !== event.attempt` → no-op). The models are
`packages/plugins/test-runner/src/follow-machine.ts:37-80` and
`packages/plugins/recorder/src/panel-machine.ts:42-59`. No Solid and no Effect imports, so it tests in node.

States: `off`, `applying`, `on`, `clearing`. The counter is what makes two fast clicks, or a tool call landing
between them, resolve deterministically.

The driver is the test-runner's shape (`src/follow.ts`): a `SubscriptionRef` holding the view, a `Semaphore(1)`
serialising dispatch, effects performed outside the transition, `Effect.addFinalizer` dispatching `disposed`, and
a Solid bridge of `createStore` + `reconcile` with `onCleanup` interrupting the fiber. The runtime for it is
`ManagedRuntime.make(Layer.empty)` created in `setup` with `onCleanup(() => void runtime.dispose())`
(`plugin-experimental.tsx:341-342`).

**Where solid-query belongs, and where it does not.** A request/response read from the engine is a `useQuery`
with keys from the oRPC utils (`makeQueryUtils(ctx.client)`), hooks imported from `@conciv/client`, options
passed as a function, signals read inside it, the result never destructured — as the insights panel does. A
_live_ feed is not a query: the test-runner follows `client.event.subscribe` into a machine, and viewport's live
state is page state that never leaves the browser, so it is the machine. Do not wrap the live path in a query,
and do not hand-roll a fetch for a plain read.

### Stored state

The key is known up front, so it is declared, not opened at runtime:

```ts
Plugin.define({stores: {view: Store.project(SavedViewport, {presetId: null})}, setup})
```

`Store.project` is `packages/frontend-plugin-api/src/core.ts:269-273`; the host loads global and project stores
**before setup**, so `ctx.stores.view.value` is never undefined (`:260-268`). The stored key is
`plugin.viewport.view` (`:233-236`). Writes are `ctx.stores.view.update((draft) => …)` or `.set(next)`; returning
a replacement from `update` is a compile error (`:304-322`). `ctx.storage.store` is for keys only known at
runtime and is not used here.

What is stored is the last preset chosen, not the live size.

## 5. Keeping the widget out of the frame

The widget is in a shadow root: `packages/frontend-defaults/src/app/page-host-provider.tsx:78-92` creates
`div[data-conciv-root]` at `position: fixed; inset: 0`, calls `attachShadow({mode: 'open'})`, and line 102 sets
`root.adoptedStyleSheets = [widgetSheet()]`. Two problems solve themselves:

- **Its CSS is never rewritten.** The runtime reaches a shadow root only through its patched `attachShadow`, and
  skips hosts carrying `data-conciv-root`. A DOM check, so it holds in dev, in a build and in vitest alike.
- **Its geometry needs one thing done for it.** With the frame anchored top-left the frame origin is `(0, 0)`, so
  the rect shift is a no-op. But `contain: layout` on `<html>` makes it the containing block for every
  `position: fixed` descendant, and the widget's host is exactly that — measured at 390px wide with the frame at
  390×844, against a real window of 1280. The containment is not negotiable, since it is what pins an app's own
  fixed elements to the device, so the host is lifted into the top layer while the frame is open, which is the
  only escape from it, and put back exactly as it was when the frame closes.

A shadow root does not isolate the window object, so two things remain, and neither is free:

1. **Widget breakpoints must read the widget's root node, not the window.** The widget is `fixed; inset: 0` at
   real window size on a page and `100%` of its container in a dock, so the window was never the right question;
   Ark's `EnvironmentProvider` (`packages/ui-kit-system/src/environment.tsx`) is what hands code that root node.
   Evaluation order does not save us: the widget calls `matchMedia` when components mount — the order probe
   measured 1266–1324ms against modules at 240–450ms — and `innerWidth` is read at call time regardless.
2. **zag's positioner needs a boundary.** `@floating-ui/dom` computes the viewport rect in `getViewportRect` from
   `html.clientWidth`/`clientHeight` or `visualViewport.width`/`.height`, all four patched by the runtime, and
   `getWindow(element)` is element-derived, so the environment hands zag the same numbers. The seam is zag's own:
   `@zag-js/popper@1.47.0` `PositioningOptions.boundary`
   (`dist/types.d.ts:92-97`) takes a `Boundary` or a function. Set it to the widget host and collision — and the
   `--available-width`/`--available-height` the size middleware writes — is computed against that rect.

The spike solved both by sniffing `new Error().stack` for conciv module URLs. That is deleted, not ported: it
depends on URLs that differ between dev, a build and vitest, and it costs a stack capture on every
`getBoundingClientRect`.

Item 2 changes `ui-kit-system`'s positioner defaults, so it needs the maintainer's yes before it is written.

## 6. Edge cases

| Case                                         | Behaviour                                                                                                                                                                                                                                                                                                                                                 |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Page reload                                  | Emulation ends; the panel offers the last preset as one click. The dispatch channel already says so: a changing call is never re-sent when its tab reloads (`page.ts:602-604`). Re-applying would need the size synchronously at parse time, and the only synchronous store in the page is `localStorage` — the hand-built state the plugin rules forbid. |
| A tab on an older build                      | The page answers `UNSUPPORTED`, which already says to reload so the page matches the engine (`attachment.ts:20-25`). The tool surfaces that text.                                                                                                                                                                                                         |
| Engine restart                               | `ctx.client` is new after a restart, so it is read where it is called, never captured (`core.ts:112-125`). A `server.connected` event means read again (`follow.ts:30-33`). The frame is DOM and is unaffected.                                                                                                                                           |
| Plugin reload or disable                     | Everything from `ctx.add` is withdrawn and `ctx.signal` aborts; the cleanup turns emulation off. The runtime stays installed and idle.                                                                                                                                                                                                                    |
| Tab closed mid-call                          | The channel answers `tab_gone` with `dispatched` (`design/check/page.ts:34-38`); the tool maps it to its own error.                                                                                                                                                                                                                                       |
| No tab                                       | `inTab` fails the call before `execute` runs (`tool.ts:56-62`).                                                                                                                                                                                                                                                                                           |
| Two calls at once                            | Serialised per tab by the page plugin (`connection.ts:346`), and the machine's `attempt` drops a stale answer.                                                                                                                                                                                                                                            |
| SPA navigation                               | The frame is on `<html>` and survives; new sheets are caught by the observer and the patched CSSOM methods.                                                                                                                                                                                                                                               |
| HMR                                          | Proven in the spike: CSS hot updates stay emulated.                                                                                                                                                                                                                                                                                                       |
| Shadow root created later                    | `attachShadow` is wrapped; a new root is rewritten and observed at once, except under `data-conciv-root`.                                                                                                                                                                                                                                                 |
| Widget unmounted                             | `mountConciv` returns `{unmount}`; same path as a disable.                                                                                                                                                                                                                                                                                                |
| App locks scroll with `body{position:fixed}` | Detected from computed style; scroller, observer root and scroll delegation move to `<html>`. A lock that mutates nothing observable is missed.                                                                                                                                                                                                           |
| Classic scrollbars                           | Geometry exact; the 15px strip is not painted.                                                                                                                                                                                                                                                                                                            |

## 7. Tests

Budget lives in `package.json` under `conciv.testBudget`, as every plugin's does. One `describe` per user flow,
consecutive steps in one test, roles and names, no sleeps.

**`test/unit`** — node, nothing started.

- `rewrite.unit.test.ts`: `rewriteQuery` over nested, `not`, `or` and mixed queries; `rewriteSizes`;
  `literalUnits`; `device-*` normalisation. Pure strings, no DOM.
- `viewport-machine.unit.test.ts`: the stale-answer guard, the four transitions, and that `disposed` absorbs
  everything after it.
- `api.unit.test.ts`: the tsnapi snapshot every published package carries.

**`test/it/tools.it.test.ts`** — the real engine, as `packages/plugins/test-runner/test/it/tools.it.test.ts`:

```ts
const engine = await createEngine({plugins: ['@conciv/plugin-viewport']}, {})
await engine.reply(TestLLM.text('I will check the phone layout'))
await engine.session.send('Show me this at 390px')
const [request] = await engine.requests()
```

It proves the skill reaches the system prompt (`request.system` contains the skill id), the tool is offered under
its namespace, and `engine.session.tool('viewport_set').call({…})` fails with the declared error when no tab is
open. `createEngine` loads the **built** plugin, so the run needs a build first.

**`test/e2e/viewport.e2e.test.tsx`** — vitest browser mode, Chromium. The test document is the host page, so the
runtime really emulates it. Two harnesses, both used by the test-runner's own e2e
(`test/e2e/tests-panel.e2e.test.tsx`):

- `renderInTestApp({engine, plugins: [VIEWPORT]})` with the real engine, for the panel journey. It renders the
  plugin's panels in a minimal shell and returns `{composer}`
  (`packages/frontend-test-utils/src/frontend-test-utils.tsx:420-483`).
- `useFakeEngine(createFakeEngine(servePluginBundle(VIEWPORT_BUILD, …)))` with
  `FakeLLM.toolCall('c1', 'viewport_set', {width: 390, height: 844})`, for the agent journey against the **built**
  browser bundle, loaded through `import.meta.glob` over `../../dist/*.cjs`.

The flows:

1. _A person picks a size and puts it back._ Open the Viewport tab, click 390×844, and assert against the
   document: an element under `@media (max-width: 600px)` takes its narrow value, `matchMedia` matches and fired
   `change`, `innerWidth` is 390, a `100vw` element is 390 wide. Click Off; assert each returns.
2. _The agent sets the size during a reply._ The fake-engine harness, answering the permission card as a user
   does, then the same document facts plus the tool card in the thread.
3. _The cases that were bugs._ A shadow root with `adoptedStyleSheets` takes its narrow colour; an app locking
   scroll with `body{position:fixed}` paints where a real narrow window paints; a root-less
   `IntersectionObserver` reports the frame as its root; a touch hits the element under it.
4. _The widget is not emulated._ With the frame on, the widget's own panel keeps its real size and its popovers
   land in place.
5. _Teardown._ Disabling the plugin leaves the page at its real size.

**Not automatable here:** pixel parity against a really-resized window needs two real windows and Playwright,
which lives only in the root `e2e/`, where nothing plugin-related goes. The pixel script stays in the plugin and
is run by hand; the suite above proves behaviour. This one needs the maintainer's call.

## 8. Order of work

1. The bundler hooks — virtual module plus prepended import — proved with `spike/order.mjs` against a dep-heavy
   app, so the optimized-dependency case is measured.
2. The runtime and rewriters moved into `src/`, with their unit tests. The stack sniff deleted.
3. The machine, with its unit tests.
4. The rpc contract, then the engine part: tool, skill, permission, dispatch. Its `it` test.
5. The browser part: operation, panel, sheet, tool card, provided contract. Its `e2e` tests.
6. The widget's root-node breakpoints and, with the maintainer's yes, the kit's positioner boundary.

---

# Appendix: the spike

`spike/viewport-emulation`, worktree `../aidx-viewport-spike`.

**Evidence.** A pixel proof compares an emulated frame against a really-resized window: 0 pixels different at
390×844 and 1280×800, at the top, scrolled and with a modal open, in Chromium and Firefox, on a fixture, on
`satnaing/shadcn-admin` and on `tanstack.com`. Emotion dev and speedy caches agree; CSS HMR stays emulated; a
toggle costs about 30ms. A limits probe (`spike/limits/`) compares every surface a page can read across four app
patterns, five steps each, in both browsers.

**Fixed in the spike.** Shadow-root stylesheets; `screen.*` and `outerWidth/Height`; `documentElement` scroll
accessors; `body.scrollTop`; `visualViewport` offsets; `@media (min-device-width: …)`; root-less
`IntersectionObserver`; `Touch` coordinates; `img[sizes]`; a `body{position:fixed}` scroll lock; and classic
scrollbar geometry.

**Ceilings.** `<html>` can never be the scroller — the root element's `scrollTop` and `scrollTo` always address
the viewport, measured. Chromium will not downgrade to a smaller cached image. Firefox resolves `position: sticky`
inside a fixed subtree differently from Chromium. A child iframe is its own window.

**Tradeoffs.** The frame is anchored top-left, because the centring margin was itself a 28px offset for anything
resolved against the real viewport. With classic scrollbars the band is reserved as a transparent border, so
every rect matches and the strip is unpainted — 10440 of 10550 differing pixels on the app page and 7050 of 7050
on the fixture lie inside it. Toggling rebuilds every `IntersectionObserver`, so callbacks fire again.

**Out of scope.** Painting a fake scrollbar; injecting into child iframes; device pixel ratio, user agent or
touch emulation; copying browser session data.
