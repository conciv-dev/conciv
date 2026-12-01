# @conciv/plugin-napl

## Overview

NAPL bridge: spec tools and the napl driver for a variant workspace.

## Invariants

- `src/napl.ts` is the engine part (`Plugin.define` from `@conciv/backend-plugin-api/effect`), exported as `.` and
  `./server`; `tsdown` (`tsdown.config.ts`) emits its JavaScript and declarations.
- `src/contracts/tools.ts` holds the I-10 `spec_context` and `spec_record` schemas and `AttributionClaimSchema`;
  `src/contracts/prompt-event.ts` holds the I-09 `PromptEventCaptureSchema`. Both are exported as
  `./contracts/tools` and `./contracts/prompt-event`, and their fixtures are in `test/fixtures/i-10` and
  `test/fixtures/i-09`.
- `./driver` and `./workspace` are declared subpaths whose sources start empty (`src/driver.ts`, `src/workspace.ts`).
- The package is private (`@internal/plugin-napl`); the generator's published-package registrations are not used.

## Side Effects

- `build` script (`package.json`): writes dist/

## Verification

- Typecheck and lint: `pnpm turbo run typecheck --filter=@conciv/plugin-napl` at the repo root (turbo runs the builds it
  needs first), then `pnpm lint`.
- Tests: `pnpm turbo run test --filter=@internal/plugin-napl` runs the contract tests in `test/unit`.
