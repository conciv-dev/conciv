# @internal/storage-history

## Overview

The conciv widget's navigation history, kept in the engine as a log of commands, so a named widget survives a page
reload: a pure reducer over the history stack, the log of commands (`history-log.ts`), a TanStack `RouterHistory`
adapter and the machine that keeps the log in the engine. Private and source-only:
`exports` point at `src`, its users' builds inline it (`@internal/frontend-defaults`, and through it the `@conciv/app`
widget bundle). Source: [src](./src/README.md).

## Invariants

- No build: the package has no `dist`; `typecheck` and `test` run on `src`.

## Verification

- `turbo run test typecheck --filter=@internal/storage-history`, then `pnpm lint` at the repo root
