# conciv-e2e-rspack-react

## Overview

A React host served by rspack, the one bundler conciv ships an entry for that no other suite exercises.
It carries the two readouts the plugin-hooks assertions need: a module-scope `matchMedia` the viewport
plugin's half must beat, and `React devtools hook at load: installed, N renderers`, which is non-zero only
when the built-in half installed the devtools hook before react-dom.

## Invariants

- `rspack.config.ts` adds `conciv(...)` from `@conciv/it/plugin/rspack` (the `./rspack` entry of
  `@conciv/unplugin`, with the engine builtins bundled), and loads `@conciv/plugin-viewport` plus the
  `live-line` and `hook-boom` copies the Playwright config stages.
- `mode: 'development'`: the webpack/rspack hook writes `.conciv/widget-client.<port>.gen.js`, aliases
  `@conciv/widget-start` and adds the client as a global entry only outside `production`.
- `devServer.hot` and `devServer.liveReload` are off, so a recompile never reloads the page under a test.
- No react-refresh: nothing in the suite edits a source file while the page is open.

## Verification

- Run: `pnpm --filter conciv-e2e-rspack-react run test:e2e`, and `pnpm exec turbo run typecheck
  --filter=conciv-e2e-rspack-react` from the repo root.
