# unplugin/src

## Overview

The unplugin factory and its per-bundler entries. Vite gets the full hook; webpack and rspack add the widget entry and boot the engine in a development build; rollup and esbuild are no-ops. Next.js has its own config wrapper and a client widget entry.

## Interface

- `index.ts` is the factory (`createConcivUnplugin`, an `UnpluginInstance` named `conciv`); each bundler file is
  one entry; `nextjs/widget.ts` is the Next.js client entry and `nextjs-edge.ts` an empty edge-runtime `register`.
- Subdirectories: [core](./core/README.md).

## Invariants

- Ordering is a property of the script's form, not of its position. conciv's page code is the prelude, a **classic**
  script (no `type="module"`, no `defer`, no `async`) served from `/@conciv/prelude.js`: a classic script blocks the
  parser and runs before every module script in the document, deferred or `async`, wherever the tag sits, so a host
  entry that is `async` or that the host puts above us still runs after it. Position only decides against another
  classic script. The widget itself is **not** first and must not be: it waits for `DOMContentLoaded` and reaches
  `@conciv/app` through a dynamic `import()`, so the one synchronous script on the page stays under two kilobytes.
  One `prelude.ts` holds that code for every path, the served classic script and the bundler clients alike.
- A plugin declares the code that has to precede the host framework as `prelude` on its **engine** definition, a
  function that runs in Node, in the bundler, and returns text (`@conciv/backend-plugin-api`). `core/plugin-prelude.ts`
  collects what every declared plugin returns, orders it `pre`, unset, `post`, and the three injection points
  concatenate it: the served `/@conciv/prelude.js`, the webpack and rspack `.conciv/widget-client.<port>.gen.js`, and
  Next through the `@conciv/widget-prelude` alias that `nextjs/widget.ts` calls above `startConcivWidget`. Only the
  served route is a classic script; the other three are modules. Returned text is held to the classic script's rule
  everywhere anyway — no `import` statement, no bare `import()` specifier — because the point is that one producer's
  text runs on every bundler, and the build refuses it by name when it does not.
- `unplugin.ts:createConcivUnplugin` - webpack and rspack do nothing when `options.enabled === false` or the compiler `mode` is `production` (an unset `mode` counts as `production`, the bundlers' default). Otherwise they write `.conciv/widget-client.<port>.gen.js` under `compiler.context` (the plugin texts go in on the first `watchRun`, where the collection can be awaited), alias `@conciv/widget-start` (`WIDGET_START_SPECIFIER`) to `dist/core/widget-start.js`, and add the client as a global entry (`EntryPlugin` with no name, as webpack-dev-server adds its client), so every chunk entry starts the widget against the engine; `<port>` in the file name is the asked port, `options.port` or `CONCIV_DEFAULT_PORT` (24170). On the compiler's first `watchRun` they pick the engine port with `chooseEnginePort` (the same rule as Next.js: `options.port`, else the recorded `server.json` port, else the per-project port, when free, else a free one), rewrite the client with it before the compile, and boot the engine on exactly that port (the hook both bundlers call only from their `Watching`, so a dev server or `--watch` run): a one-off production build starts no engine and exits. `watchClose` stops the engine and the compiler's awaited `shutdown` hook (run by `compiler.close()`) waits for that same stop, so a closed compiler leaves no engine behind; the stop runs once. When `writeWidgetClient` cannot write the client (a `.conciv` that is a file, a folder that cannot be written, or a `port` outside 1..65535) it logs one `unplugin` error (shown unless logs are `off` through `logLevel` or `CONCIV_LOG_LEVEL`; `error` by default) and they set no alias and add no entry, the build goes on and the engine still starts. With `options.widget === false` they boot and stop the engine the same way but write no `.conciv/widget-client.<port>.gen.js`, set no alias and add no entry, so the page carries no widget. A failed start rejects the `watchRun` hook with `conciv: the engine failed to start` (the cause attached), so the bundler reports the build as failed instead of serving a page with no engine.
- `nextjs/widget.ts` - starts only in a browser, when `NEXT_PUBLIC_CONCIV_PORT` is set and `NODE_ENV` is not `production`, and runs `runConcivPluginPreludes()` from `@conciv/widget-prelude` before it starts the widget; `withConciv` always writes `.conciv/widget-prelude.gen.js` in the project and always maps that specifier to it, in both bundlers, with an empty function body when no plugin produced text.

## Side Effects

- `core/prelude.ts:startConcivPrelude(start)` - sets `window.__CONCIV_API_BASE__` unless the page set it, consumes a magic-link code from the URL at once, and calls `start.mount(loginCode)` once the DOM is ready; a failed mount goes to `reportError`.
- `core/widget-start.ts:startConcivWidget(port)` - in a browser, outside `production` and for an integer `port` in 1..65535 (any other value mounts nothing), sets `window.__CONCIV_API_BASE__` to `http://127.0.0.1:<port>` unless the page already set it, consumes a magic-link code (`#conciv_otp=`) from the URL at once, before a host router reads the URL (`consumeMagicLinkCode` of `@conciv/client/magic-link`), waits for `DOMContentLoaded`, dynamically imports `@conciv/app` and calls its `mountConciv(document.body, {id: 'conciv', logRedact, loginCode})` with that code; a failed import goes to `reportError`, and `@conciv/app` reports a failed mount the same way.
- `index.ts` - the webpack and rspack hooks write `.conciv/widget-client.<port>.gen.js` and change `compiler.options.resolve.alias`.
- `index.ts` - booting reads `process.cwd()` as the project root.

## Verification

- Run: `pnpm exec turbo run test --filter=@conciv/unplugin` from the repo root (turbo builds the package and its dependencies first)
