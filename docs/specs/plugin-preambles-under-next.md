# A plugin's preamble reaches a Next host

## Problem Statement

A conciv plugin can ask for a module that runs in the host page before the host app does. It answers
the published `PREAMBLE` id from its own bundler `load` hook, and conciv puts that module in the page
ahead of everything else. On a Vite host this works.

On a Next host it does nothing at all, silently. The plugin registers, its `load` hook is never asked
for `PREAMBLE`, no module reaches the page, and nothing warns. The plugin author sees a feature that
works on one host and is quietly absent on another, with no error to follow.

The page plugin is the first casualty and shows the shape of the loss. React's refresh runtime
sets up a stub DevTools hook whose `inject` returns an id and never records the renderer, so by the
time anything else runs, `__REACT_DEVTOOLS_GLOBAL_HOOK__.renderers` is empty for good. The page
plugin's preamble module wraps `inject` before react-dom calls it and keeps the renderer. Measured on
`e2e/nextjs`, a Next host ends with `renderers: 0` and no renderer carrying `overrideProps`: conciv's
React DevTools tab has no tree, and the user cannot inspect or edit a single component of their app.

Next is not a niche host. A plugin that works on Vite and not on Next is a plugin that cannot be
recommended.

## Solution

The same contract, delivered through the hooks Next itself provides. A plugin keeps answering
`PREAMBLE` from its `load` hook with `enforce` for order, and conciv runs that source in the Next page
before the host app, synchronously, with nothing for the host to write and no file generated.

Three pieces carry it:

- the engine answers an HTTP route with the preamble sources it already collects for the Vite path
- `withConciv` registers a conciv module in Next's `instrumentationClientInject`, so Next runs it
  ahead of the host's own `instrumentation-client` and before hydration
- a loader registered for both Turbopack and webpack emits an ordered list of static imports
  and serves each preamble as its own module

A plugin author changes nothing. A plugin written against the Vite host works on Next unedited.

Every step of this was measured on `e2e/nextjs` with Next 16.4.3 under Turbopack before this spec was
written; the readings are in Further Notes.

## User Stories

1. As a plugin author, I want my `PREAMBLE` module to run on a Next host, so that my plugin behaves
   the same on every host conciv supports.
2. As a plugin author, I want to write the preamble once against the published `PREAMBLE` id, so that I
   never learn a second, Next-shaped API.
3. As a plugin author, I want my `enforce: 'pre'` ordering honored on Next, so that two plugins that
   both supply preambles resolve in the order I expect.
4. As a plugin author, I want a warning when my preamble cannot be delivered, so that a silent absence
   is never how I find out.
5. As a plugin author, I want the engine to name my plugin in that warning, so that I know which of
   my plugins failed.
6. As a plugin author, I want my preamble to run before any framework code, so that I can patch a
   global a framework defines at module evaluation.
7. As a conciv user on a Next app, I want the React DevTools tab to show my component tree, so that I
   can inspect what my app rendered.
8. As a conciv user on a Next app, I want to select a component and see its hooks, so that I can read
   the state it holds.
9. As a conciv user on a Next app, I want to edit a hook value from the panel and see my page change,
   so that I can try a value without editing code.
10. As a conciv user, I want conciv to behave the same whichever framework my app uses, so that I do
    not keep a mental list of which features my host supports.
11. As a host app developer, I want conciv to add nothing to my source, so that adopting it stays one
    line in `next.config`.
12. As a host app developer, I want no generated file in my project, so that nothing new appears in
    my working tree or my ignore list.
13. As a host app developer, I want my own `instrumentation-client` to keep working, so that adding
    conciv does not displace my analytics or error reporting setup.
14. As a host app developer, I want my own `instrumentationClientInject` entries kept, so that conciv
    composes with another wrapper such as a vendor's `withX`.
15. As a host app developer, I want my own `turbopack.rules` and `webpack` config kept, so that
    conciv does not overwrite my build.
16. As a host app developer, I want my page to boot even when conciv's engine is unreachable, so that
    a dev tool never blocks my app.
17. As a host app developer, I want conciv to add nothing to my production bundle, so that a dev tool
    costs me nothing in production.
18. As a host app developer on the webpack path rather than Turbopack, I want the same behavior, so
    that my bundler choice does not change what conciv can do.
19. As a conciv maintainer, I want one code path producing preamble sources for every host, so that a
    change to the mechanism cannot land on one host and miss another.
20. As a conciv maintainer, I want the Next delivery proven by a browser test that does what a user
    does, so that a regression is caught by behavior and not by a snapshot.
21. As a conciv maintainer, I want the engine route tested where the engine's other routes are
    tested, so that its shape and its auth position stay with their neighbours.
22. As a conciv maintainer, I want no plugin named anywhere in the unplugin or the engine, so that
    the mechanism stays general.
23. As a security-minded maintainer, I want the preamble route reachable only from the loopback
    interface, so that nothing off this machine can read what a plugin would run in the page.
24. As a conciv maintainer, I want the preamble sources to arrive as module source rather than as text
    the page evaluates, so that no part of this mechanism needs `eval` or a `Function` constructor.
25. As a conciv maintainer, I want nothing in the preamble path to depend on winning a race, so that
    the behavior does not vary by machine speed.

## Solution Seams

Named first, because they decide the shape of everything below.

The feature crosses three packages, so three seams exist and the spec prefers the highest one in
each. The ideal of a single seam is not reachable here: a Turbopack bundle only exists inside a
running `next dev`, and the engine route belongs to a package that no Next host test builds.

- `e2e/nextjs/test/` — the top seam and the one that proves the feature. A real `next dev` under
  Turbopack, driven in a browser. Prior art: `e2e/vite-react/test/react-devtools.spec.ts`, which
  proves the Vite side by opening the React tab, selecting a component, editing a hook value and
  asserting the host page changed.
- `packages/backend-defaults/test/it/` — the engine route, beside the routes it joins. Prior art:
  `http.it.test.ts`, which already asserts `/health` and the CORS and auth positions of routes.
- `packages/unplugin/test/unit/nextjs.unit.test.ts` — the config merge only: that host entries and
  order survive. This is the lowest seam and earns its place only because a wrapper composing
  wrongly with another wrapper is invisible from the browser test.

No seam is added. No test reaches into the loader.

## Implementation Decisions

**The engine answers the preamble sources over HTTP.** The engine already collects them: the Vite path
calls `preambles()` on the started engine and gets `{plugin, source}[]` in `enforce` order. The route
answers exactly that, from exactly that call. The Vite path keeps getting them in process and is not
changed.

**The route is login-free and loopback-only.** A bundler loader has no trust token and no way to earn
one, so the route joins the engine's open path list beside `/health`. This is safe for the same
reason `/health` is: the engine binds `127.0.0.1` only. The route is read-only and answers a list a
plugin author put there deliberately.

**The loader validates the response with Zod.** It skips invalid entries and warns once with the
count and available plugin names. A failed request or malformed response produces a warning and
leaves the empty client module in place.

**`withConciv` registers conciv's module in `instrumentationClientInject`.** Next runs those module
specifiers in array order, ahead of the host's own `instrumentation-client` file, after the document
loads and before hydration begins. conciv's entry is appended to whatever the host already set, and
the host's entries keep their order, so composing with another wrapper works. `withConciv` already
owns and merges `env`, `turbopack` and `webpack` the same way.

**Each preamble is a separate module.** Both bundlers apply the loader to conciv's client file.
With no query, it reads `GET /preambles` and emits one static import per preamble in `enforce`
order. Each import targets `./conciv-preambles.js?<id>`. The ID is the same encoded plugin name
and digest used in Vite's script URL. Reordering plugins changes the import order. Editing a
preamble changes its module ID.

For a request with a query, the loader reads the current preambles and returns the matching source
as the entire module body. Static imports are legal and each module has its own top-level scope.
If the ID is stale the loader warns with the plugin name and query and emits an empty module.

**Only a successful lookup by ID is cacheable.** The loader calls `this.cacheable(false)` for the
import list, a failed read or a stale ID. Webpack rebuilds these modules on the next compilation.
Turbopack 16.4.3 tracks loader dependencies but ignores this flag. A change to the engine's HTTP
response alone does not invalidate the list under Turbopack.

**The engine port reaches the loader through the environment.** `withConciv` already writes
`NEXT_PUBLIC_CONCIV_PORT` into `process.env`, and the Turbopack loader worker inherits it. Measured.

**Nothing in the preamble path awaits at runtime.** Next guarantees only that synchronous, top-level
code completes before hydration; a promise started there is fire-and-forget. All the waiting happens
at compile time, in the loader. This is why the sources are compiled in rather than fetched by the
page, and it is what makes the result independent of machine speed.

**The sources arrive as module source, not as text to evaluate.** The loader's return value is module
code the bundler parses. No `eval`, no `Function`, no `<script>`, and no file written to the host's
project.

**An engine read failure leaves the app free to boot.** A synchronous throw during preamble
evaluation has a different effect. Vite uses separate script tags. Next.js evaluates injected
entries in sequence before client startup, so a throw can stop later modules and prevent hydration.

**The engine's boot order already holds.** `register()` boots the engine from Next's server
instrumentation, which runs before Next serves anything, so by the time a client chunk compiles the
engine is up. Measured, not assumed.

**Production is untouched.** The widget start already refuses to mount outside development, and the
preamble path follows the same gate, so a production build carries none of this.

**No plugin is named in the unplugin or the engine.** The page plugin keeps its preamble source in its
own package, as it does for Vite, and reaches a Next host through the same general mechanism.

## Testing Decisions

A good test here does what a user does and asserts what the user sees. It drives the real product
through the browser against a real `next dev` and a real engine, with no mock, no sleep and no
assertion about how the source arrived. A test that asserted the loader's output string, or that a
route was called, would pass while the user's React tab stayed empty, which is exactly the failure
this feature exists to end.

**The feature's proof: `e2e/nextjs/test/`.** One browser test, mirroring
`e2e/vite-react/test/react-devtools.spec.ts`: open the React tab, see the host page's component tree,
select a component, edit a value from the panel, assert the host page changed. It fails on today's
code — it is the exact scenario measured at `renderers: 0` — and passes with this feature. The host
needs the page plugin loaded, which that host does not have today; adding it to the host's plugin
list is part of this work.

**The engine route: `packages/backend-defaults/test/it/http.it.test.ts`.** Its shape and that it
answers without a login, beside the existing `/health` and CORS cases.

**The config merge: `packages/unplugin/test/unit/nextjs.unit.test.ts`.** That a host's existing
`instrumentationClientInject`, `turbopack.rules` and `webpack` hook all survive `withConciv`, since a
wrapper that silently drops another wrapper's entry is invisible from the browser.

**Public surfaces move, so the tsnapi snapshots under `packages/unplugin/test/unit/__snapshots__`
regenerate** with one build and `vitest -u`.

**Test budgets** rise by exactly the cases added, each accounted in the commit body: `e2e/nextjs` by
one, `backend-defaults` and `unplugin` by what they add.

## Out of Scope

- Changes to Vite's delivery. Both hosts share the same preamble ID function.
- Isolating exceptions during module evaluation or resolving dependencies from the plugin's own
  package. Static imports must resolve where the host loads the preamble.
- Bundlers other than Turbopack and webpack. rspack, rollup and esbuild hosts keep today's behavior.
- Production builds. This is a development-only mechanism, as the widget already is.
- Any change to the plugin-facing API. `PREAMBLE`, `ctx.bundler.transform` and `enforce` stay exactly
  as published.
- Serving preamble sources to anything but a bundler loader. No browser fetches them.
- The Next pages router, beyond whatever follows from the same config hooks.
- Making the page plugin a default. It is added to the Next e2e host so the feature can be proven,
  not shipped on by default.

## Further Notes

The measurements this spec rests on, taken on `e2e/nextjs` with Next 16.4.3 under Turbopack, in a
throwaway worktree that was reverted:

| Claim                                                                   | Reading                                                              |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Baseline: a Next host loses every renderer                              | `renderers: 0`, no renderer with `overrideProps`                     |
| `instrumentationClientInject` is honored by Turbopack, not only webpack | injected module ran, `via: "inject"`, hook present with `renderers`  |
| Its code runs before react-dom registers                                | `__concivKeepsRenderers: true`, `renderers: 2`, `capable: true`      |
| A loader may be async                                                   | a 60 ms await inside it completed and its output reached the browser |
| A loader can target conciv's own module inside `node_modules`           | glob on the package's dist path matched                              |
| The engine is up when a client chunk compiles                           | HTTP 200 from the live engine inside the loader                      |
| The loader can find the engine                                          | `NEXT_PUBLIC_CONCIV_PORT` read from the loader worker's environment  |

Only `instrumentationClientInject` appears in Next's JavaScript build config; Turbopack's handling is
on the Rust side, which is why it was tested rather than read.

Next carries the same dead-override bug as every other React host. This feature does not work around
a Next defect; it delivers to Next the fix conciv already ships elsewhere.
