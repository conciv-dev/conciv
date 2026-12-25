# A plugin's first-in-the-page code is produced in Node, not shipped to the browser

Status: proposed, not started. Successor to `script-is-first.md`, which built the prelude and proved it is the
page's first script on every bundler path.

Reuses nothing from `feat/plugin-definition-split` or `spike/half-may-import`.

## The shape

A plugin declares, on its **engine** definition, a hook that runs in the bundler's Node context and **returns the
code** that must run before the host framework:

```ts
export default Plugin.define({
  id: 'page',
  enforce: 'pre',
  prelude: () => installReactBridgeSource(),
  setup(ctx) { … },
})
```

The function runs in Node, at config time, and produces text. `@conciv/unplugin` collects what every declared
plugin returns, orders it, and concatenates it into the page's first script.

That is the whole mechanism. What makes it simple is what it is _not_: the function is not the browser code and is
never turned into the browser code. It is a producer of text, running where the bundler runs.

## Why the obvious alternatives are not this

Three shapes were considered and each fails on something measured.

**The hook is the browser function, and conciv serialises it.** Fails twice over, measured on the page plugin, the
one real user of the existing API. Node cannot import the module that holds it — both browser entries answer
`SyntaxError: The requested module 'js-beautify' does not provide an export named 'html'`, and the entry that does
import is the engine side, which carries no such field. And its source is not runnable alone: `installReactBridge`
references `instrument`, `pageErrors` and `causeFrom`, all module-scope imports, so inlining `String(fn)` throws
`instrument is not defined` at the first call. Collecting the bindings a stringified function reaches is dependency
analysis, which is the rejected compiler under another name.

**A compiler lifts the function out of the plugin's source.** The two rejected branches. Not revisited.

**The hook is registered from `setup`, like `ctx.bundler.transform`.** This is closer to working than it looks, and
fails for a reason worth stating exactly.

`ctx.bundler` is **not** inert generally: `index.ts` wires `makePluginBundlerHooks` twice, once for webpack and
rspack and once for Vite, so a plugin's `transform`, `resolveId` and `load` run on four of the six paths today.
Turbopack is the only one where the worker boundary stops them.

What stops it for the prelude is earlier than that. `withConciv` never touches an engine — it picks a port and sets
env. The engine boots in `register()`, which Next calls from instrumentation **after** the config has been read. So
at the moment Next needs the prelude's text, on _either_ bundler, there is no engine to ask. Turbopack's worker is a
second reason, not the first.

And `transform` is the wrong verb regardless: those three hooks serve modules, and a classic script cannot carry an
`import`, so there is no module for them to supply. A plugin could only contribute through a new registration such
as `ctx.bundler.prelude(() => text)`, which is not one of the three it has.

So a `setup`-time registration would give preludes on Vite, webpack and rspack and leave Next without them — the
path with no document position at all, and half the reason this work exists.

A **field on the engine definition, holding a Node function that returns text**, avoids all three. The engine entry
imports in Node, so the field is reachable at config time. The function emits code rather than being code, so
nothing is serialised and no binding is lost. And it is read from the definition, not from a running engine, so a
Turbopack loader is no different from a Vite config.

## Where it lives, and what leaves

**Added** to `@conciv/backend-plugin-api`: the field, beside `id` and `setup`, plus `enforce`. The engine-side
definition is `{id, setup}` today, so this is purely additive.

**Removed** from `@conciv/frontend-plugin-api`: `beforeRegister`, and `enforce` with it if nothing else uses it,
along with its validation in `frontend-app-api/src/plugin/module.ts` and its dispatch in
`frontend-app-api/src/plugin/host.tsx`. Nothing browser-side is needed for this, and keeping it would leave two
ways to ask for the same thing — one of which cannot deliver it.

`beforeRegister` is not merely redundant, it is a false promise today. Its documentation reads "For page-wide hooks
that must exist before the host page's own code reads them", and it is dispatched from the widget's plugin host,
which exists only after the prelude waits for `DOMContentLoaded`, `import('@conciv/app')` resolves, `mountConciv`
builds the host, and the plugin's module loads. The host framework booted long before the first of those. The page
plugin's React bridge installs from it, after `react-dom` has registered its renderer.

Pre-release, v0: it is deleted, not deprecated.

## What the producer may do, and what the text may be

The producer is ordinary Node code. It may read a file, resolve a dependency's built output, interpolate the
plugin's options, or return a constant. What it returns is constrained, and the constraints are measured, not
chosen:

- **No `import` statements in the returned text.** In a block an `import` is a parse error before any resolver runs;
  hoisted above the block its specifier resolves against the _app's_ folder rather than the plugin's, and an
  absolute path leaves the project, which Turbopack refuses even for a file on disk.
- **`import()` works** — it resolved at 25.6 ms against the classic block's own 16.6 ms. Anything large arrives that
  way, after the first moment.
- **Size is the plugin's budget.** 113,844 bytes of plugin-shaped text in the first script cost 17–28 ms of
  synchronous work before first paint, against nothing measurable at 1.1 KB.

A build-time refusal enforces the first rule, naming the plugin whose text carries the import. A prelude that threw
at parse time is the failure this whole line of work exists to prevent, so it must not be silent.

## Who bundles the text, and why the author does for now

The rule is that the returned text carries no `import` statements. That constrains the text, not the authoring:
conciv's own prelude imports `@conciv/client/magic-link` freely and tsdown's second config emits a 1,929-byte iife
with it inlined. A plugin can do the same. The question is who runs that step, and the two answers force different
field types.

**The author produces text — `prelude: () => string`.** The author adds a second build config emitting an iife, and
the producer reads it. Costs about twelve lines of build config per plugin, a boilerplate `readFileSync`, and three
places that must agree: the entry, the output path and the producer. An author who forgets the config ships a
plugin whose file does not exist, which is the failure conciv itself hit and needed `PRELUDE_BUNDLE_NOT_BUILT` for;
every plugin would need its own version of it. In exchange conciv runs no bundler, owns no one else's build errors,
and the producer can interpolate — options, a port, a flag — because it is a function.

**Conciv bundles — `prelude: './src/prelude.ts'`.** The author writes one file with normal imports and nothing else.
But the field stops being a function, so nothing can be interpolated; conciv runs rolldown at dev-server config time
on every start and needs caching and invalidation it does not have; `rolldown` becomes a hard dependency of a
published package; and bundling someone else's source makes their tsconfig, JSX settings and target conciv's
problem, with their compile errors surfacing as conciv's.

**Taken: the author produces text.** Measured, the only plugin that needs this has a trivial bundle — `bippy` is
3,513 bytes with zero dependencies — so the cost that would justify conciv taking the step over is not there yet.
A function is also strictly more capable than a path, and the move is additive in one direction only: the field can
later accept a path as well, while anything built on "it is just a file" breaks the first time a value has to go
into it.

The signal to revisit is duplication: two or three plugins landing with near-identical build configs is when the
step belongs in conciv.

## Ordering

`pre`, then unset, then `post`, ties broken by the order the app's config lists the plugins in — the meaning
`enforce` already has in the plugin API, moved to where the declaration now is.

## How it reaches each path

The unplugin reads `ConcivConfig.plugins` — already a list of package names or paths, already handed to it —
resolves each entry, imports its engine entry in Node, and calls the producer. Effect and zod are already in the
unplugin's Node graph through `@conciv/backend`, so importing an engine entry adds no new weight to a dev server's
config step.

- **Vite, both pipelines.** The texts join the existing concatenation in the served `/@conciv/prelude.js`, between
  the bundle that defines `startConcivPrelude` and the generated block that calls it — so plugin code runs after the
  api base is set and the login code consumed, and before the widget is imported.
- **webpack and rspack.** The same texts go into the generated `.conciv/widget-client.<port>.gen.js`, ahead of its
  `startConcivWidget` call, landing in the entry chunk's first evaluated module.
- **Next, both bundlers.** `withConciv` already runs in Node and already reads the config, so it calls the producers
  there; `instrumentation-client` carries the texts ahead of the widget import — the anchor measured at 212 ms
  against the app's own client code at 295 ms, and before `react-dom` registered a renderer.

### Why Next has no tag, and why that is forced

Next is the one path where conciv's first code is not a classic script in the document, and that asymmetry is not a
compromise. `instrumentation-client` is the earliest hook Next offers, read out of `next@16.4.3`'s own dev client
entry (`dist/client/app-next-dev.js`):

```js
require('./app-webpack')
const _appbootstrap = require('./app-bootstrap')
const instrumentationModules = require('../lib/require-instrumentation-client')
appBootstrap((assetPrefix) => {
  const {hydrate} = require('./app-index')
  hydrate(instrumentationModules, assetPrefix)
})
```

The instrumentation require is top-level in that entry, evaluated before `appBootstrap` runs at all.

The alternatives are each later or unavailable to a config wrapper:

- **`next/script` with `strategy="beforeInteractive"`** is the obvious candidate and is _later_. In the App Router
  those become `self.__next_s` entries that `loadScriptsInSequence` loads inside `appBootstrap`, after the entry has
  already required instrumentation. It also needs a `<Script>` in the user's own layout, which `withConciv` cannot
  write.
- **`config.entry`** works, and only for `next dev --webpack`; Turbopack exposes no entry API.
- **Turbopack loader rules** run in a worker with no engine, and later than the entry require.
- **A `<script>` in `app/layout.tsx`** is the user's file.

So Next offers a config wrapper exactly one place to stand, and a plugin's text goes where conciv's own already
does.

## The migration that tests it

The page plugin's React bridge is the one case in the repo that genuinely must precede `react-dom` and currently
does not. Its producer returns text that installs the hook, with bippy's `instrument` inlined — read in Node from
its built output rather than imported into anything. Measured split, that code is 529 B + 5,285 B, and 5,660 B
inlined, which sits well inside the prelude's budget.

**Measured, and the spec was wrong about where that read happens.** A builtin's producer cannot resolve its
dependency at config time: the page plugin's engine half is bundled into `@conciv/backend`
(`deps.alwaysBundle: [/^@internal\/plugin-page/]`) and `@internal/plugin-page` does not exist as a package in a
user's install, so `import.meta.resolve('bippy/...')` from the producer resolves against `@conciv/backend/dist/`
where `bippy` is not a dependency. Adding it there would make every conciv user install bippy, and React with it,
to read one file.

So for a builtin the read moves one step earlier, into the plugin's own build, which writes the text into a
generated module the producer returns — the pattern that package already uses for its CSS. That is strictly better
for a builtin: no runtime resolution, no filesystem, correct under every bundling arrangement.

**A third-party plugin shipped as a real package has no such problem**, because its producer runs from its own
installed folder and `import.meta.resolve` works. The awkwardness is specific to being built in, and it is worth
knowing before more plugins follow.

Two corrections to the numbers above while they are in view: bippy 0.6.1 ships
`dist/install-hook-only.iife.js`, a 2,612-byte self-contained IIFE that is exactly the `instrument()` call, exported
as a documented `./dist/*` specifier — so no bundling, extraction or slicing is needed at all. The "529 B + 5,285 B
split, 5,660 B inlined" figures come from an older measurement of a different artifact and do not describe this
one.

## Decisions taken

1. **The field is `prelude`.** `script-is-first.md` already put that word in the served route, the READMEs and the
   error catalog, and a second vocabulary for one concept costs more than an imperfect word.
2. **The producer receives nothing.** The plugin's options and the bundler's `root`, `base` and `mode` are all
   available at the call site, and a parameter can be added when something needs it. Adding one later is additive;
   removing one is not.
3. **`setup` becomes optional.** A `fetch` decorator needs no tools, no rpc and no engine side, and the point of
   this hook is that it does not require one. A plugin that is only a producer should not have to write an empty
   `setup`.

## Out of scope

- `transform`, `resolveId` and `load`. `ctx.bundler` keeps them and keeps being inert on Turbopack, which is its own
  question.
- Rollup and esbuild, documented no-ops.
- Production builds, which ship no conciv.

## What is already measured

Classic-script ordering on six hosts, the impossibility of `import` statements against the viability of `import()`,
1.1 KB versus 113 KB, Next's `instrumentation-client` timing, the webpack/rspack entry order, and the two failures
of reading `beforeRegister` itself — all in `script-is-first.md` and in this file. The three decisions above need
judgement, not new measurement.
