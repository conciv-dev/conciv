# unplugin/src/core

## Overview

The plugin internals: booting the engine process (`boot.ts`), the Vite hook (`vite.ts`: HTML tags, widget middleware, the widget module, dev-server telemetry), the Vite bundler bridge (`../vite-bridge.ts`, the `./vite-bridge` export), the Next.js config wrapper and register hook (`nextjs.ts`), the prelude every path runs before the host framework (`prelude.ts`, bundled on its own into `dist/core/prelude.iife.js`), the collection of the text each declared plugin produces for that first script (`plugin-prelude.ts`), the writer for the files conciv generates into a project's `.conciv/` (`generated.ts`), and the browser starter the Next.js and webpack/rspack client entries share (`widget-start.ts`).

## Invariants

- `widget-module.ts` serves two ids: `/@conciv/prelude.js` (`PRELUDE_ROUTE`, the prelude, the one thing a host page
  loads) and `/@conciv/widget-dock.js` (`WIDGET_DOCK_ROUTE`, the Vite DevTools dock renderer). The prelude is the one script a host page runs **first**, and it is first because it
  is a **classic** script: no `type="module"`, no `defer`, no `async`. A classic script blocks the parser and runs
  before every module script in the document, deferred or `async`, wherever its tag sits; position only decides
  against another classic script.
- There is one prelude, `prelude.ts:startConcivPrelude`, and every path runs that same code. It sets
  `window.__CONCIV_API_BASE__` unless the page already set it, consumes a magic-link code from the URL **at once**,
  before a host router can read the URL (`consumeMagicLinkCode` of `@conciv/client/magic-link`), and only then waits
  for `DOMContentLoaded` to call the `mount` it was handed, with that code; a failed mount goes to `reportError`. The
  widget itself is **not** first and must not be: being first and being non-blocking are two layers, and only the
  prelude is synchronous. `widget-start.ts:startConcivWidget` calls it with a mount that imports `@conciv/app`, and
  the served `/@conciv/prelude.js` calls it with a mount that skips a page carrying the dock script, read at mount
  time, when the whole document has been parsed.
- A classic script is not a module: it cannot carry an `import` statement at all, and a bare specifier in one would
  resolve against the app's folder rather than the code's origin. So the served text is **not** written by hand —
  `tsdown.config.ts`'s second config bundles `prelude.ts` into `dist/core/prelude.iife.js`, one self-contained IIFE
  under `concivPrelude` with `@conciv/*` inlined (`deps.alwaysBundle`) and 1.9 kB in all, and `preludeSource` serves
  that text followed by a block that calls `concivPrelude.startConcivPrelude`. Nothing about the magic-link read is
  restated in the generated text; the only thing the block adds is what has to be a literal in the served file. The
  bundle is read once per dev server, by the reader `vite.ts:makeViteHook` creates (`makePreludeBundleReader`) and
  hands to `loadWidgetModule`; a `dist/core/prelude.iife.js` a partial build left out is a
  `PRELUDE_BUNDLE_NOT_BUILT` naming the file, not an `ENOENT` through Vite.
- A plugin may produce text for that first script. `plugin-prelude.ts:pluginPreludes(options, root)` reads
  `options.plugins` — the same package names, paths and `[name, options]` pairs the engine reads, `-name` removals
  honoured — resolves each entry's **engine** entry in Node (`Host.resolve`/`Host.load` of
  `@conciv/backend-plugin-api/host`, a path to a file taken as the entry itself), reads `prelude` and `enforce` off
  its default export through zod, and calls the producer. conciv's own built-in plugins come first, from
  `@conciv/backend/preludes` (`builtinPreludes`, today the page plugin's React devtools hook); then the configured
  entries, in `pre`, unset, `post` order with ties in the order the config lists them. The order is three filtered
  passes, never a sort.
- A failure and a miss are different. A plugin that declares no `prelude`, or whose module has no default export of
  that shape, contributes nothing and says nothing. A plugin whose engine entry cannot be imported, or whose producer
  throws, is `PRELUDE_NOT_PRODUCED` and fails the build — a prelude that threw is the silent failure this whole line
  of work exists to prevent. An entry that does not resolve at all is a third case: at config time a configured
  package the engine has not installed yet is normal, so it is one `unplugin` warning naming the plugin, not a
  failure, and the page simply has no text from it.
- The text each producer returns is refused on **every** path when it carries an `import` statement
  (`PRELUDE_IMPORT_STATEMENT`), an `import()` of a quoted specifier that is neither relative, nor absolute, nor a url
  (`PRELUDE_BARE_SPECIFIER`), or anything that does not parse (`PRELUDE_NOT_PARSEABLE`). That is one `oxc-parser`
  parse per text, read off its module record, so a specifier inside a string or a comment is never mistaken for one.
  The reason is portability, and the paths are not alike about it: only the served `/@conciv/prelude.js` is a classic
  script, where an `import` statement really is a parse error; the webpack, rspack and Next clients are modules and
  would resolve more. Holding all four to the strict rule is what keeps one producer's text working on every bundler,
  and the error's `why` says so rather than claiming the classic script everywhere.
- The three places the text lands. The served `/@conciv/prelude.js` takes it between the prelude bundle and the block
  that calls `startConcivPrelude`, so it runs after the api base is set and the login code consumed and before the
  widget is imported (`widget-module.ts:preludeSource`, `pluginPreludes` in `WidgetModuleOptions`). The webpack and
  rspack client takes it between the `@conciv/widget-start` import and the `startConcivWidget` call, in the first
  module of the entry chunk; it is collected on the compiler's `watchRun`, since collection is async and the first
  write happens while the compiler is still being configured. Next takes it through `@conciv/widget-prelude`
  (`WIDGET_PRELUDE_SPECIFIER`), which `nextjs/widget.ts` imports and calls as `runConcivPluginPreludes()` above its
  `startConcivWidget` call.
- Next is the only path needing that alias, because it is the only one where the file the page loads is published
  rather than generated: the user hand-writes `import '@conciv/it/plugin/nextjs/widget'` and conciv injects nothing.
  `withConciv` writes `.conciv/widget-prelude.gen.js`, a module exporting `runConcivPluginPreludes` with the texts as
  its body, and maps `@conciv/widget-prelude` to it in both bundlers. The alias is set, and the file written, in
  **every** branch, `enabled: false` and `widget: false` included with an empty body: a static import is the only
  thing that lands in the same chunk ahead of `react-dom`, a static import has to resolve, and the import is in the
  user's own file, which conciv never rewrites. The texts run inside that function rather than at the module's top
  level, which changes nothing a producer may rely on — a top-level `var` was already module-scoped, not global, on
  the webpack and rspack clients.
- **The two bundlers want different values for the same file.** webpack's `config.resolve.alias` takes the absolute
  path. Turbopack's `turbopack.resolveAlias` takes a _request_, resolved against the project: given an absolute path
  it reports `aliased to server relative '/abs/path' inside of [project]`, joins the two and finds nothing, which in
  Next 16 fails the whole client graph — the static import is in `nextjs/widget.ts`, so a refused alias takes
  conciv's own widget down with it and the page serves a 500. So Turbopack gets `./.conciv/widget-prelude.gen.js`
  (`projectRequest`). That is also why the module is written under `process.cwd()`, the Next project, rather than
  under `stateRoot`: it is build output in the app's own graph, not state, and Turbopack cannot reach outside the
  project. The webpack and rspack client makes the same choice with `compiler.context`.
- `import()` is the one specifier the prelude's text carries, and it has to stay the plain argument of `import(...)`:
  `embedEntry` is an absolute filesystem path (`fileURLToPath(import.meta.resolve('@conciv/app'))` in
  `@conciv/it:plugin-instance.ts`), which no browser can fetch, and Vite's import analysis is what rewrites it to a
  `/@fs/` URL when it serves the module. Wrap it, or put it anywhere a bundler does not read as an import, and the
  page gets a prelude it cannot load — or, if the path does not exist, Vite fails the whole module with
  `Failed to resolve import`.
- The prelude's tag is injected by both Vite paths and by neither of the others.
  `vite.ts:transformIndexHtml` returns it at `injectTo: 'head-prepend'` from a hook at `order: 'post'`: Vite's
  prepend replaces the opening `<head …>` with `match + tags`, so the last injector to prepend is closest to
  `<head>`, and `devHtmlHook`, which prepends `/@vite/client`, runs between the normal and the post hooks. The dock
  surface keeps `type="module"` at `injectTo: 'head'`, because Vite DevTools imports that renderer as a module.
  `widget-middleware.ts:injectAfterAnchor` and `injectBeforeEnd` do the same by hand for html a host renders itself:
  the two metas go before `</head>`, then `</body>`, and the prelude immediately after the first anchor the document
  has — the opening `<head …>` tag, attributes and all, then `<html …>`, then `<!doctype html>`, mirroring Vite's own
  `prependInjectFallback`, because content before the doctype puts the browser in quirks mode. Only a document with
  none of the three gets the tag prepended to the whole text, and anything that lands outside the head is warned on
  the first and then every hundredth, with the anchor it landed on and the count. `<head` is matched with a lookahead
  for a space, `/` or `>`, so a `<header>` in a headless body is not read as the head. A document that already
  carries the prelude or the dock module gets no second tag.
- Both Vite paths join `config.base` onto the route themselves (`widget-middleware.ts:withBase`), because at
  `order: 'post'` Vite's `devHtmlHook`, which joins the base onto a root-relative `src` through `processNodeUrl`, has
  already run, and the middleware path never reaches it at all. Without that join an app with a non-default base
  serves a tag at `/@conciv/prelude.js`, which the base middleware answers with 404, and nothing on the page says so.
- The prelude and the webpack/rspack/Next client reach **no schema**. `readLogRedact` of `@conciv/types/config-types`
  pulls `effect` and `zod` into the host's dev bundle, and at these call sites it cannot use them: `widget-start.ts`
  is handed a boolean (`redact ?? false`) and `nextjs/widget.ts` reads `NEXT_PUBLIC_CONCIV_LOG_REDACT`, which
  `nextjs.ts:withConciv` writes as `String(logs.redact)` and Next inlines, so an `includes` over the same five truthy
  strings `LogRedactSchema` accepts (`true`, `yes`, `on`, `1`, `y`) is the whole read: a developer who sets the
  variable by hand to `1` gets redaction on, as the schema promises, and the five strings are duplicated rather than
  imported because importing them is what pulls `effect` and `zod` into the page.
  `LogRedactSchema` stays where it is, for the config paths that validate untrusted input.
- The browser starter is `startConcivWidget(port)`: it mounts only in a browser, outside `production`, for an integer `port` in 1..65535 (`isEnginePort`); it sets `window.__CONCIV_API_BASE__` to `http://127.0.0.1:<port>` only when the page has not set it, consumes a magic-link code from the URL at once (`consumeMagicLinkCode` of `@conciv/client/magic-link`), before a host router can read the URL (Next creates its router from the URL after `instrumentation-client` runs, and would write the code back), then imports `@conciv/app` and calls `mountConciv(document.body, {id: 'conciv', logRedact, loginCode})` with that code once the DOM is ready (`widget-start.ts`, through `startConcivPrelude`). It is a build entry of its own (`dist/core/widget-start.js`).
- The webpack/rspack client `../unplugin.ts:writeWidgetClient(root, {askedPort, port, preludes})` writes `.conciv/widget-client.<askedPort>.gen.js` through `generated.ts:writeGeneratedFile` (named for the asked port, so compilers that share a context with different ports each keep their own), whose text is constant except the chosen engine port, the page's first log redaction and the plugin texts: `import {startConcivWidget} from '@conciv/widget-start'` (`WIDGET_START_SPECIFIER`, aliased by the webpack and rspack hooks to `dist/core/widget-start.js`) and `startConcivWidget(<port>, <redact>)` with the port as an integer literal and the effective redaction read when it is written (`host-log.ts:readHostLogs`). A port outside 1..65535, or a `.conciv/` it cannot write, logs one `conciv:` line and writes nothing. It stays synchronous, because the entry it feeds is set while the compiler is configured.
- `nextjs.ts:withConciv` picks the engine port: the port already in `CONCIV_OPTIONS` from an earlier config load, else `options.port`, else the port in the state folder's `server.json`, else `CONCIV_DEFAULT_PORT` (24170) plus a sha256 hash of the state root modulo 1000, each when free, else a free one (`chooseEnginePort`). It sets `NEXT_PUBLIC_CONCIV_PORT`, `NEXT_PUBLIC_CONCIV_DRIVE` (when driving) and `CONCIV_OPTIONS`, and adds the engine packages to `serverExternalPackages`.
- `nextjs.ts:register` loads `boot` from its own dist file with `import(/* webpackIgnore: true */ url)`, so Turbopack and webpack keep the engine out of the instrumentation bundle even when `@conciv/it` is workspace-linked.
- `vite-bridge.ts:makeViteBridge` throws a `NOT_FOUND` oRPC error naming the file when no module in the graph matches.
- `boot.ts:makeEngineBooter` - the engine boots once; later calls return the same promise.
- No bundler path reads `CONCIV_SIMULATE` or `CONCIV_DRIVE`: the engine reads both from its own config (the process env), so a dev server started with them simulates on Vite, webpack, Rspack and Next.js alike.
- `nextjs.ts:register` - returns early in production or unless `NEXT_RUNTIME === 'nodejs'`.
- `nextjs.ts:register` - known limit: conciv never stops the engine that `register()` boots, since neither Next.js instrumentation nor the `withConciv` config wrapper offers a close hook; the engine ends with the process.
- `nextjs.ts:withConciv` - with `enabled: false` returns the config with only `env` and `serverExternalPackages`; existing `process.env` keys are not overwritten. With `widget: false` it sets no `NEXT_PUBLIC_CONCIV_PORT`, so `nextjs-widget.ts` mounts nothing; `CONCIV_OPTIONS` still reaches `register()` and the engine boots.
- `open-editor.ts:makeOpenInEditor` - a relative path is opened only when it resolves inside `root`.
- `vite.ts:makeViteHook` - in vitest (`mode === 'test'`) the plugin adds no config, starts no engine and stamps no JSX source. It knows no test kit: a package's test projects come from the plugin it adds for them (`concivTest()` from `@internal/vitest-config/conciv-test`).
- `vite.ts:makeViteHook` - when the resolved config is not `enabled`, `configureServer` boots nothing, `transformIndexHtml` adds no tags and `transform` returns null.
- `widget-module.ts` - the dock renderer keeps one `mounted` widget and, on each `dom:panel:mounted`, unmounts it and mounts `mountConciv(panel, {id: 'conciv', ...})`, the same widget id the prelude's mount uses (the two never run together), so the docked widget keeps its history across a reload too.
- `vite.ts:makeViteHook` - returns the `conciv` plugin and `conciv:server-gate`. Once the engine boots, the packages the project's own `package.json` lists that a plugin's bundler part resolves (`engine.bundler.resolveId`) are claimed: added to every server environment's `resolve.noExternal` (unless it is `true`), so a server render runs the plugin's redirect instead of the real package, and to the client's `optimizeDeps.include` (unless its `exclude` names them), so the first optimizer run bundles them and a cold start does not re-optimize and reload. The boot runs in `buildStart`, which Vite awaits before an environment's `listen` starts its optimizer. The gate holds every server-environment transform until that boot settles (a failed boot releases it). A bundler change that claims a package not yet applied restarts the server; any other change invalidates every module graph and reloads the client.
- `vite.ts:mountWidget` - the injector is built per api base, so an engine that moved to another port is advertised
  at the port it answers on rather than the one the first request saw; the headless-template counter is created by
  `mountWidget` and passed in, so it survives those rebuilds and the count stays one count.
- `vite.ts:makeViteHook` - dock settings (`launcher: false`, `surface: 'dock'`) and the dock module go only through `transformIndexHtml`, the one pipeline Vite DevTools injects its dock into; html that reaches the page through the widget middleware alone (server-rendered hosts) gets the prelude and the plain widget settings, so the launcher shows.

## Side Effects

- `boot.ts:makeEngineBooter` - starts the engine with a child env of `process.env` plus the shimmed `PATH` and `CONCIV_PORT`.
- `bin-shim.ts:installConcivBinShim` - creates `<stateDir>/bin` and symlinks `conciv` to the resolved file of `@conciv/cli/bin`, only when that file exists; a link it cannot make is logged once as `conciv: could not link the conciv command into <dir>` and the engine boots without it.
- `generated.ts:writeGeneratedFile` - creates `.conciv/` and its `.gitignore` (only when absent) and writes the named file, all with blocking calls; a write it cannot make is one `conciv:` line and `undefined`, never a throw. `../unplugin.ts:writeWidgetClient` writes `widget-client.<port>.gen.js` through it, `nextjs.ts:withConciv` writes `widget-prelude.<port>.gen.js`.
- `plugin-prelude.ts:pluginPreludes` - imports each configured plugin's engine entry in the bundler's Node process, at config time, and calls its producer; a producer may read files. Node's module cache means the import happens once per process and the producer once per collection.
- `vite.ts` - the engine is one Effect resource (`Effect.acquireRelease`, cached so it boots once) in a `Scope` the plugin instance owns. `configureServer` prepares it and mounts the widget middleware; `buildStart` boots it, so on an in-process restart (a config change, `r`, `server.restart()`) the new engine starts after Vite's `_closeServer` has stopped the old one, and takes the same port. The widget middleware, the widget module `load`, `transformIndexHtml`, `api.engine` and the DevTools token action wait on the same boot and get its engine or its failure; a failed boot rejects `buildStart` with `unpluginErrors.ENGINE_START_FAILED` (the boot's error as its cause), so Vite reports it. The scope closes when Vite's http server emits `close` and in the `closeServer` hook, which awaits that one close (the engine's `stop` runs once) and gives the instance a fresh scope for a server that reuses it. A failed stop is logged as `unpluginErrors.ENGINE_STOP_FAILED`, never thrown into Vite. In middleware mode Vite runs `buildStart` before it closes the old server, so the engine port can still move there.
- `nextjs.ts:withConciv` - writes missing keys into `process.env`.
- `host-log.ts:startHostLog(options, root)` - starts the dev server's own logger (`conciv-unplugin`, with `startLogger` of `@internal/log/server`, printed by evlog's own output) at the level and redaction `readHostLogs` gives (`projectLogs` of `@conciv/home/log-settings`: `CONCIV_LOG_LEVEL`/`CONCIV_LOG_REDACT` in exact case, the project's then the home's saved `conciv` settings, then `logLevel`/`logRedact`), so a saved Redact logs masks from its first line. Its logger is evlog's global config, which the engine never touches. Once the engine has started, `drainHostLogToEngine` (called by `boot.ts:makeEngineBooter` and `vite.ts:bootEngine`) starts it again with the engine's drain, `engine.logs.drain`, and again with the engine's effective values on each `engine.logs.changes` call, so the host's level and redaction follow a live change. The host's logger drains through a function that forwards to that engine only until the engine it returns is stopped, so a restart never hands the host's lines to a stopped engine, and stopping one engine never resets evlog's global logger, so it never clears the drain another engine in the same process installed since. The host's own lines are plain evlog `log.warn`/`log.error` calls, which evlog stamps with the logger's `env.service`, `conciv-unplugin`, so after the engine starts they reach the engine's drains (the store and OTLP) under their own service. evlog prints the host's lines and the engine's in the format the host's config sets; the engine keeps its own level and redaction, and the login code reaches it through the engine's `announce`. The widget's first redaction comes from the same read (webpack/rspack client, Next.js `NEXT_PUBLIC_CONCIV_LOG_REDACT` env) or the running engine's `engine.logs.current()` (the Vite widget module).
- `vite.ts:invalidateWidgetModules` - on every `engine.logs.changes` call it invalidates `/@conciv/prelude.js` and `/@conciv/widget-dock.js` in the client module graph, since Vite keeps a loaded module's result (a `?t=` query included), so the next page load gets the effective redaction.
- `open-editor.ts` - launches the editor process.

## Verification

- Run: `pnpm exec turbo run test --filter=@conciv/unplugin` from the repo root (turbo builds the package and its dependencies first)
