# @internal/extension

## Overview

Browser extension shell that applies stored overlays to pages.

## Invariants

- Private to conciv and never published: its exports point at `src`, nothing builds it, and the packages that use it
  inline it into their own builds.
- `@types/chrome` is the only extension-specific dependency; the entry `src/extension.ts` starts empty.

## Side Effects

- None: the package root holds configs and the manifest only.

## Verification

- Typecheck and lint: `pnpm turbo run typecheck --filter=@internal/extension` at the repo root (turbo runs the builds it
  needs first), then `pnpm lint`.
- Tests: `pnpm turbo run test --filter=@internal/extension`. The script passes with no test files until the first test
  lands.
