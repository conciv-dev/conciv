# @internal/overlay

## Overview

Overlay schema, the declarative restyle format a variant is stored as.

## Invariants

- Private to conciv and never published: its exports point at `src`, nothing builds it, and the packages that use it
  inline it into their own builds.
- `src/schema.ts` is the I-01 overlay schema (`OverlaySchema`, `OpSchema`, `overlayJsonSchema`) and re-exports `AnchorSchema`
  from `@conciv/grab/capture`. It is syntactic: whether an op may touch its target is decided at compile and apply time.
- `src/overlay.ts` is the package root, `export * from './schema.js'`; the compile API is added to it later.
- Its schema fixtures are `test/fixtures/i-01/{valid,invalid}`; the contract test parses every one and requires every
  op kind to appear among the valid ones.
- `oxc-parser` and `parse5` are declared for the compile step and are not used by the schema.

## Side Effects

- None: the package root holds configs and the manifest only.

## Verification

- Typecheck and lint: `pnpm turbo run typecheck --filter=@internal/overlay` at the repo root (turbo runs the builds it
  needs first), then `pnpm lint`.
- Tests: `pnpm turbo run test --filter=@internal/overlay` runs `test/unit/schema.unit.test.ts`.
