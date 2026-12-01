# @internal/overlay-runtime

## Overview

Applies an overlay to a live document and reports per-op health.

## Invariants

- Private to conciv and never published: its module export points at `src` and the packages that use it inline it into
  their own builds.
- `src/overlay-runtime.ts` is the module entry and `src/global.ts` the entry of the browser global. `build` (`tsdown`,
  `tsdown.config.ts`) writes `dist/overlay-runtime.global.js` as one IIFE, exported as `./global`.
- It has no runtime dependencies; `@internal/overlay` is a type-only devDependency.

## Side Effects

- `build` script (`package.json`): writes `dist/overlay-runtime.global.js`.

## Verification

- Typecheck and lint: `pnpm turbo run typecheck --filter=@internal/overlay-runtime` at the repo root (turbo runs the builds it
  needs first), then `pnpm lint`.
- Tests: `pnpm turbo run test --filter=@internal/overlay-runtime`. The script passes with no test files until the first
  test lands.
