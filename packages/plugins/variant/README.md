# @conciv/plugin-variant

## Overview

Variant mode: overlay preview, page query and the variant doctrine.

## Invariants

- `src/variant.ts` is the engine part (`Plugin.define` from `@conciv/backend-plugin-api/effect`), exported as `.` and
  `./server`; `tsdown` (`tsdown.config.ts`) emits its JavaScript and declarations.
- `src/plugin-experimental.tsx` is the browser part (`Plugin.define` from `@conciv/frontend-plugin-api`), exported as
  `./plugin-experimental`: `tsdown` emits its declarations and `vite build` (`vite.config.ts`, `experimental()`) the
  CommonJS bundle the app loads.
- Its UnoCSS sheet: `build:css` (`scripts/build-css.ts`, run first by `build`) writes `src/.generated/css.ts` from
  `pluginSheetConfig` over `src`, and the browser part adds it with `ctx.add(Style, css)`.
- `src/contracts/tools.ts` holds the I-10 `overlay_preview` and `page_query` schemas and the `variant.keep` schemas
  (a plugin RPC, never an agent tool), exported as `./contracts/tools`; its fixtures are in `test/fixtures/i-10`.
- The package is private (`@internal/plugin-variant`); the generator's published-package registrations are not used.

## Side Effects

- `build` script (`package.json`): writes dist/ and `src/.generated/css.ts`

## Verification

- Typecheck and lint: `pnpm turbo run typecheck --filter=@conciv/plugin-variant` at the repo root (turbo runs the builds it
  needs first, `build:css` included, which writes `src/.generated/css.ts`), then `pnpm lint`.
- Tests: `pnpm turbo run test --filter=@internal/plugin-variant` runs the contract tests in `test/unit`.
