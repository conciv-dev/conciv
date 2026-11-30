# @internal/cli-kit

## Overview

The run plumbing both conciv CLIs share: routing helpers, the one JSON error envelope, logging flags.

## Invariants

- Private to conciv and never published: its exports point at `src`, nothing builds it, and the packages that use it
  inline it into their own builds.

## Side Effects

- None: the package root holds configs and the manifest only.

## Verification

- Typecheck and lint: `pnpm turbo run typecheck --filter=@internal/cli-kit` at the repo root (turbo runs the builds it
  needs first), then `pnpm lint`.
- Tests: the package has no `test` script yet, because `vitest run` with no test file fails. Add
  `"test": "vitest run"` to `package.json` with the first test. `vitest.config.ts` runs `test/unit/**/*.unit.test.ts`
  and `test/it/**/*.it.test.ts`.
