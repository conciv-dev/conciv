# @conciv/plugin-insights

## Overview

Insights: the logs, runs, sessions and jobs conciv stores, in one tab. It is not a default plugin; enable it with
`plugins: ['@conciv/plugin-insights']`. The tab reads every core procedure through `makeQueryUtils(ctx.client)` and
solid-query, and keeps its section and filters in the plugin's own store. Jobs are the current session's.

## Invariants

- `src/insights.ts` is the engine part (`Plugin.define` from `@conciv/backend-plugin-api/effect`), exported as `.` and
  `./server`; `tsdown` (`tsdown.config.ts`) emits its JavaScript and declarations.
- `src/plugin-experimental.tsx` is the browser part (`Plugin.define` from `@conciv/frontend-plugin-api`), exported as
  `./plugin-experimental`: `tsdown` emits its declarations and `vite build` (`vite.config.ts`, `experimental()`) the
  CommonJS bundle the app loads.
- Its UnoCSS sheet: `build:css` (`scripts/build-css.ts`, run first by `build`) writes `src/.generated/css.ts` from
  `pluginSheetConfig` over `src`, and the browser part adds it with `ctx.add(Style, css)`.

## Side Effects

- `build` script (`package.json`): writes dist/ and `src/.generated/css.ts`

## Verification

- Typecheck and lint: `pnpm turbo run typecheck --filter=@conciv/plugin-insights` at the repo root (turbo runs the builds it
  needs first, `build:css` included, which writes `src/.generated/css.ts`), then `pnpm lint`.
- Tests: `pnpm turbo run test --filter=@conciv/plugin-insights`; `test/e2e/insights.e2e.test.tsx` walks the tab in
  browser mode against the fake engine.
