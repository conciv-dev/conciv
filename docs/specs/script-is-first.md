# conciv's script is the first one the page runs

Status: proposed, not started. Independent of `feat/plugin-definition-split` and `spike/half-may-import`; it reuses
nothing from either and is built on `main`.

Everything below is a readout from a run on 2026-12-24/25 against `main` at `13f8122280`, not a deduction.
Reproduction at the end.

## 1. How the widget script reaches the page today, per path

Six mechanisms, one per path. Nothing in the codebase states them together.

| Path                            | How the script gets in                                                                                                | Where                                                                |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Vite, host has `index.html`     | `transformIndexHtml` returns a tag with `injectTo: 'head'`                                                            | `core/vite.ts:559`, `core/widget-middleware.ts:htmlTags`             |
| Vite, host renders its own HTML | a connect middleware buffers the response and rewrites it                                                             | `core/vite.ts:mountWidget` → `widget-middleware.ts:makeWidgetInject` |
| webpack                         | `new EntryPlugin(context, client, {name: undefined})` + an aliased `@conciv/widget-start`                             | `src/index.ts:serveWidgetInDevelopment`                              |
| rspack                          | the same code path, same two steps                                                                                    | `src/index.ts:serveWidgetInDevelopment`                              |
| Next.js, webpack                | nothing in the HTML; the user hand-writes `import '@conciv/it/plugin/nextjs/widget'` into `instrumentation-client.ts` | `src/nextjs/widget.ts`                                               |
| Next.js, Turbopack              | identical — same hand-written import, same file                                                                       | `src/nextjs/widget.ts`                                               |

Rollup and esbuild are `{}`, documented no-ops.

The two Vite paths serve one module, `/@conciv/widget.js`, built by `core/widget-module.ts`. webpack and rspack serve
a generated file, `.conciv/widget-client.<port>.gen.js`, which is one import of `core/widget-start.ts` and one call.
Next uses `core/widget-start.ts` directly. Two different page-entry texts for one job.

### What each path actually served

**Vite with `index.html`** (`e2e/vite-react`):

```html
<head>
  <script type="module">
    import { injectIntoGlobalHook } from "/@react-refresh"; …
  </script>
  <script type="module" src="/@vite/client"></script>
  <meta charset="UTF-8" />
  …
  <meta name="conciv-api-base" content="http://127.0.0.1:60333" />
  <meta name="conciv-widget" content="{}" />
  <script type="module" src="/@conciv/widget.js"></script>
</head>
<body>
  <div id="root"></div>
  <script type="module" src="/src/main.tsx"></script>
</body>
```

`injectTo: 'head'` is Vite's _append_: `injectToHead` replaces `([ \t]*)<\/head>` and puts tags before the closing tag
(`vite/dist/node/chunks/node.js:32410`). `head-prepend` is the other position and is what Vite uses for its own client
and what `@vitejs/plugin-react` uses for the refresh preamble. conciv uses neither. It is last in head, and ahead of
the app only because this host puts its entry in `<body>`.

**Vite where the host renders the HTML.** SvelteKit, TanStack Start, SolidStart and Astro never reach
`transformIndexHtml`; they go through `makeWidgetInject`, whose `injectInto` tries `</head>`, then `</body>`, then
prepends to the whole document (`widget-middleware.ts:66`). All four landed immediately before `</head>`. What sits
beside it differs, and that is where the ordering claim dies:

- **SvelteKit** has no script in head at all. Its bootstrap is an inline **classic** `<script>` in
  `<div style="display: contents">` calling `import(".../entry.js").then(kit => …)`. A classic inline script runs at
  parse time; a non-async module script runs after parsing. SvelteKit starts first.
- **TanStack Start** ends with `<script type="module" async src="/@id/virtual:tanstack-start-dev-client-entry">`.
  `async` opts out of document order: it runs when fetched. The smaller graph wins, and ours imports all of
  `@conciv/app`.
- **SolidStart** does the same, plus two inline classic scripts **above** our tag in head.
- **Astro** puts `/@vite/client` and the dev-toolbar entry above us; a real app's island scripts hoist into head too.

**webpack and rspack.** The only path where the bundler, not the document, decides. `EntryPlugin` with
`name: undefined` registers a _global_ entry, and `Compilation.js:3830` spreads `globalEntry.dependencies` ahead of
the named entry's own:

```js
// webpack 5.112.2, mode development
__webpack_require__('…/.conciv/widget-client.24170.gen.js')
let __webpack_exports__ = __webpack_require__('…/src/app.js')
```

```js
// @rspack/core 2.3.2 — same order, entry modules inlined
var _conciv_widget_start__rspack_import_0 = __webpack_require__("…/unplugin/dist/core/widget-start.js");
(0,…startConcivWidget)(24909, false)
…
window.__appRan = true
```

Genuinely first on both. Two notes from the same probe: the entry exists only in a watch/dev-server build
(`watchRun`), and `effect`, `zod` and `@tanstack/ai` became modules of a two-file host bundle. That weight comes from
exactly one of `widget-start.ts`'s two imports — see §6.

**Next.js**, `next dev` with Turbopack 16.4.3: the served HTML **contains no `conciv` string at all**. No
`conciv-api-base` meta, no script. Head opens with

```html
<script src="/_next/static/chunks/…react-dom_cjs_react-dom-client_development_….js" async="">
```

react-dom is already the first async chunk. Next decides when `instrumentation-client` runs relative to it.

## 2. Where the gap is, exactly

Not a platform limit. Two implementation choices:

1. **Four of six paths ship a module script.** A module script is deferred by spec, so it is ordered only against
   other _document_ scripts — never against the app's imports. The host decides whether its own entry is deferred (we
   win), `async` (we lose or race), or an inline classic script (it starts first), and three of the four measured
   server-rendered hosts chose `async` or inline.
2. **The one position still available is not taken.** `injectTo: 'head'` is append; `head-prepend` exists. The
   middleware has the same choice and makes the same one — `injectInto` has no prepend branch at all. Taking it buys
   ordering against other _head_ scripts, and nothing against an `async` entry.

On Next there is no position at all, because there is no HTML injection.

webpack and rspack are first for a reason no other path copies: the script is a **module of the host's entry chunk,
placed ahead of the app's**. Being early in the document is not the same property as being early in the graph.

## 3. Is "always first" possible? Measured: yes, on every path

A **classic** script (no `type="module"`) blocks the parser and runs before every module script in the document,
deferred or `async`, wherever the tag sits. Tested in a real browser: the probe installed
`__REACT_DEVTOOLS_GLOBAL_HOOK__` and was read back for whether `react-dom` registered a renderer into it.

| Host                                 | form           | probe ran at                        | scripts parsed | react-dom registered into our hook |
| ------------------------------------ | -------------- | ----------------------------------- | -------------- | ---------------------------------- |
| `e2e/vite-react` (entry in body)     | inline         | `readyState: loading`, 16.7 ms      | 3              | renderers: 1                       |
| `e2e/tanstack-start` (`async` entry) | inline         | `readyState: loading`, 231.8 ms     | 1              | renderers: 1                       |
| `e2e/vite-react`                     | external `src` | `readyState: loading`, 10.0–22.4 ms | 3              | renderers: 1                       |
| `e2e/tanstack-start` (`async` entry) | external `src` | `readyState: loading`, 12.3–14.2 ms | 1              | renderers: 1                       |

The TanStack rows are the decisive ones for the classic form: an `async` module entry is the case a deferred head
script has no ordering guarantee against, and a classic script still ran first. On `vite-react` the probe sat
_below_ `@react-refresh` and `@vite/client` and still ran before both — being classic is what wins, not position.
Position only decides against another classic script. React 19 rendered the external tag into its own `<head>`
without hoisting it or adding `async`.

**The module form was measured too, on both React hosts, and they disagree.** The same probe served as
`type="module"`, first in head:

| Host                 | `readyState`  | scripts | hook already there | react-dom into our hook |
| -------------------- | ------------- | ------- | ------------------ | ----------------------- |
| `e2e/tanstack-start` | `interactive` | 3       | no                 | **renderers: 1**        |
| `e2e/vite-react`     | `interactive` | 5       | **yes**            | **renderers: 0**        |

On TanStack the deferred module reached the hook before `react-dom` registered. On `vite-react` it did not:
`@vitejs/plugin-react`'s refresh preamble is a `head-prepend` module, so it runs ahead of any module authored in the
document, and its `injectIntoGlobalHook` had already created the hook — `hadHook: true`, with nothing registering
into ours afterwards. The classic probe on that same host reported `hadHook: false` and `renderers: 1`.

So a module is not reliably first even when it is first _in the document_, because another module can be prepended
above it. What separates the forms is when they run: classic at `readyState: loading` with one script parsed, during
parsing; module at `interactive`, after it. Against host code that runs during parsing — SvelteKit's inline
bootstrap in `<body>` — a deferred module cannot win at all.

Classic is therefore the only form carrying a guarantee, and `vite-react` is a host where the module form
measurably loses rather than merely lacking one.

Next has no document position, so it was measured through `instrumentation-client.ts`, with a timestamp at the top of
a client component for comparison:

```
probe:    t=212.2 ms  readyState=interactive  scripts=33  renderersAtProbe: 0
appFirst: t=294.9 ms  readyState=interactive  scripts=78
```

Before the app's own client code (212 < 295) and before react-dom registered a renderer. Not first in the document —
after parse, after react-refresh created the hook — but first relative to the app, which is the property that matters.

## 4. The shape: first and non-blocking are two layers

The widget does not need to be first, and deliberately is not: `startConcivWidget` and the Vite page module both wait
for `DOMContentLoaded` and then dynamically `import('@conciv/app')`. "Is the widget script first" is the wrong
question.

So:

- **A prelude** — about a kilobyte, classic (no `type="module"`, no `async`, no `defer`), served from
  `/@conciv/prelude.js`. It is first. It sets `window.__CONCIV_API_BASE__`, consumes the magic-link code, installs
  whatever has to exist before the framework, and starts the widget with `import()`.
- **The widget** — unchanged. Same module, same `DOMContentLoaded` wait, same dynamic import, same dock renderer.

Measured, that is free: 1.1 KB of classic script gives `domInteractive` of 7.0 / 7.1 / 8.0 ms across three runs
against 6.5–7.8 ms for the script itself — run-to-run noise.

## 5. Any reason not to always add it?

One, and it is already answered: **CSP**. An inline script is refused by a `script-src` without `'unsafe-inline'`.
Measured on `e2e/vite-react` with the policy set through `server.headers`:

| CSP                           | bare inline | inline with `nonce` | external classic | react-dom into our hook | host app mounted |
| ----------------------------- | ----------- | ------------------- | ---------------- | ----------------------- | ---------------- |
| none (control)                | ran         | ran                 | ran, 21.2 ms     | renderers: 1            | **yes**          |
| `script-src 'self'`           | **blocked** | **blocked**         | ran, 11.8 ms     | renderers: 1            | **no**           |
| `script-src 'self' 'nonce-…'` | **blocked** | ran                 | ran, 32.6 ms     | renderers: 1            | **no**           |

Two findings. The external classic script ran under every policy and still won the race. And **a strict CSP already
breaks Vite dev with or without conciv**: `appMounted: false` in both CSP rows is `@vitejs/plugin-react`'s inline
refresh preamble being refused, nothing to do with us.

So the prelude is **external, not inline**, and then there is no reason not to add it on every path: no nonce
handling, no CSP detection, no fallback branch, and the `transformIndexHtml` path's inability to read a response
header stops mattering. The cost of external over inline is one render-blocking request: 11.8–32.6 ms to run against
6.5–7.8 ms inline, on a warm local dev server, once per page load.

The other things that would be reasons, checked and not found: it does not make streaming worse (the middleware
already buffers the whole response), it adds one tag rather than several, it rewrites none of the host's source
files, and a production build ships none of it.

## 6. Imports: what can live in the first script, and how a plugin gets code into it

A classic script is not a module. Measured:

- **`import` statements are impossible.** Wrapped in a block, an `import` is a parse error before any resolver runs.
  Hoisted above the block, the specifier resolves against the _app's_ folder rather than the code's own origin, and
  an absolute path leaves the project, which Turbopack refuses even for a file that is on disk.
- **`import()` works.** From the classic script: resolved at 25.6 ms with the block itself at 16.6 ms. That is how the
  prelude reaches the widget, and how anything large reaches the page.

That gives the rule a plugin author has to be told, as a rule rather than a discovery: **code that must run before the
host framework can only be self-contained text.** No bare imports, no externals, no `@conciv/*`, no `node:`.
Everything else it needs, it fetches with `import()` after it has installed what had to be installed.

The prelude therefore has one slot a plugin can occupy: a block of self-contained text, concatenated into the served
`/@conciv/prelude.js` in a declared order. Two consequences to design to, both measured:

- **Size is the author's budget, not ours.** 113,844 bytes of plausible plugin-shaped text in the first script cost
  17–28 ms of synchronous work before first paint (`domInteractive` 25.2 / 31.6 / 38.1 ms against 7.0 / 7.1 / 8.0 ms
  at 1.1 KB). Small text that must be first belongs there; anything large belongs behind the `import()` the prelude
  already makes.
- **Order is declared, not incidental.** Two plugins contributing text need a stated order, and `enforce` on the
  plugin definition is the existing word for it: `pre`, then unset, then `post`, ties broken by the order the app's
  config lists the plugins in.

How a plugin's text gets _produced_ is out of scope here (§8) — this spec covers the slot, its constraints and its
ordering.

### What conciv's own prelude has to stop importing

`widget-start.ts`, which the prelude replaces, has two imports. Measured, only one is a problem.

**`@conciv/client/magic-link` is already clean.** Its built entry is 1,330 bytes and imports one thing,
`MAGIC_LINK_PARAM` from `@conciv/protocol/magic-link`, whose built file is 503 bytes with **zero imports**. The
`@conciv/client` package lists 20 dependencies, `effect`, `zod`, `solid-js` and `@tanstack/ai-client` among them, and
the subpath export reaches none of them. `consumeMagicLinkCode` — the URL-fragment work that must run before a host
router reads the URL — therefore bundles into a self-contained prelude as it stands.

**`@conciv/types/config-types` is the whole of the weight.** Its built entry opens
`import { Result } from "effect"` and `import { z } from "zod"`, which is why the probe build above carried
`effect/dist/*`, `zod/v4/*` and `@tanstack/ai`.

And at the prelude's own call site it buys nothing. `readLogRedact` is

```ts
if (sources.flag !== undefined) return sources.flag
const fromEnv = LogRedactSchema.safeParse(sources.env) // the only zod use
if (fromEnv.success) return fromEnv.data
return sources.config ?? false
```

and `widget-start.ts:20` calls it as `readLogRedact({config: redact})`, with no `env`. `safeParse(undefined)` fails,
so the function returns `sources.config ?? false` and the zod branch cannot be taken. On Vite, webpack and rspack,
`effect` and `zod` enter the host's dev bundle to evaluate a branch that never runs. Only `nextjs/widget.ts:6` passes
`env`, and there the value is a build-inlined `"true"` or `"false"`.

So the prelude's redact read is a boolean passthrough plus, on Next, one of two string literals. It must reach no
schema. `LogRedactSchema` stays where it is for the config paths that validate untrusted input; this is only about
the one call the prelude makes. Which shape resolves it — a dependency-free read of its own, or splitting
`readLogRedact` so the boolean path carries no schema — is left to the implementation.

Two corrections this section earned once it was built:

- **There are two call sites to fix, not one.** `nextjs/widget.ts` imports `readLogRedact` directly and pulls
  `effect` and `zod` into the Next client bundle on its own, independently of `widget-start.ts`.
- **"Self-contained text" has two readings and only one is right.** Written by hand, the prelude duplicates
  `@conciv/client/magic-link`, and the copy diverges: the first attempt dropped the `__NA` strip that keeps a
  resyncing host router from writing the code back, and filtered the fragment by whole part rather than by key, so a
  URL carrying the parameter twice kept one. Produced by bundling that module with zero externals, it cannot
  diverge, because the real bytes are in the served file. The hand-written reading is the one a reader reaches for
  first, because it needs no build change — which is exactly why it is wrong.
- **`import()` from the prelude depends on the serving pipeline, not only the browser.** The specifier is an absolute
  filesystem path, and it only reaches the page because Vite's import analysis rewrites it to `/@fs/…`. When that
  path does not exist Vite fails the whole module with `Failed to resolve import`, so the failure is loud. Anything
  else that wants to `import()` from this position inherits the same dependency.

## 7. What changes, per path

| Path                | Today                                                            | After                                                                                                                          |
| ------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Vite + `index.html` | `type="module"` + `src="/@conciv/widget.js"`, `injectTo: 'head'` | drop `type`, `src="/@conciv/prelude.js"`, `injectTo: 'head-prepend'`, hook `order: 'post'` so it lands above Vite's own client |
| Vite middleware     | injected before `</head>`                                        | the same tag injected after the opening `<head …>`; `injectInto` gains a prepend branch and keeps today's fallbacks            |
| webpack             | global `EntryPlugin`                                             | unchanged — already first in the entry chunk                                                                                   |
| rspack              | global `EntryPlugin`                                             | unchanged                                                                                                                      |
| Next.js, webpack    | the user's `import` in `instrumentation-client`                  | unchanged in shape; that import is the anchor, and the prelude is what it pulls                                                |
| Next.js, Turbopack  | the same                                                         | the same                                                                                                                       |

`head-prepend` ordering, from Vite's own code: prepend replaces `<head[^>]*>` with `match + tags`, so the **last**
injector to prepend ends up closest to `<head>`; `order: 'post'` is therefore what puts conciv above Vite's client.
Against module scripts this does not matter — being classic already decides it — so it is worth taking only because
it also orders conciv against _classic_ scripts a host puts in head, which is SolidStart's case.

`/@conciv/prelude.js` is served by the plugin that serves `/@conciv/widget-dock.js` today. It **replaces**
`/@conciv/widget.js` rather than joining it: once both Vite paths inject the prelude, nothing emits the page module,
so its route, its resolved id and the `'page'` surface that built it are deleted. The dock keeps its own id and its
module script, because Vite DevTools imports that renderer as a module.

Unchanged everywhere: `mountConciv`, the `DOMContentLoaded` wait, the dynamic import of `@conciv/app`, the dock
renderer, the `conciv-api-base` and `conciv-widget` metas, and engine boot.

## 8. Out of scope

- How a plugin's before-the-framework text is produced or split out of its source. This spec defines the slot, its
  constraints and its order; filling it is separate work.
- Rollup and esbuild, which stay documented no-ops.
- Streaming server-rendered responses.
- Production builds, which ship no conciv.

## Reproducing

Each served-HTML readout came from starting the host's dev server and fetching it. `curl 127.0.0.1` is refused by
these hosts; use `localhost`.

```
cd e2e/vite-react     && pnpm exec vite --port 5991 --strictPort
cd e2e/svelte         && pnpm exec vite dev --port 5992 --strictPort
cd e2e/tanstack-start && pnpm exec vite dev --port 5993 --strictPort
cd e2e/astro          && pnpm exec astro dev --port 5994
cd e2e/solid-start    && pnpm exec vite dev --port 5995 --strictPort
cd e2e/nextjs         && pnpm exec next dev --port 5996
```

The ordering readouts came from a Playwright page against those servers, with a probe script placed at the top of the
host's head (`index.html`, the root route's `<head>`, or `instrumentation-client.ts` on Next) that installs
`__REACT_DEVTOOLS_GLOBAL_HOOK__` and records `performance.now()`, `document.readyState` and `document.scripts.length`;
the page is then read for `__REACT_DEVTOOLS_GLOBAL_HOOK__.renderers.size`. The CSP rows set
`server.headers['Content-Security-Policy']` in the host's Vite config and read the same probe plus the blocked-script
console messages. The webpack and rspack entry order came from a two-module probe build in `packages/unplugin` whose
`dist/main.js` startup calls are quoted in §1.
