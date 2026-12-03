# @conciv/protocol

## Overview

The oRPC contract (procedures plus zod schemas) shared by the engine and its clients, the event and session schemas
(`src/schema`), the execute tool's schemas, the simulation drive contract, and the page plugin's rpc contract (`./page`).
`package.json` describes it as internal to `@conciv/it`; it is published with `publishConfig.access: public`. ESM only.

## Interface

- [src/README.md](./src/README.md): what each source file holds.
- `exports` (`package.json`): `.` (`src/protocol.ts`), one subpath per `src/schema/*` file, `./execute-schemas`,
  `./options`, `./simulation` and `./page`, built by `tsdown` (`tsdown.config.ts`, one file per module).

## Invariants

- ESM only: `"type": "module"`, ESM output, attw `--profile esm-only` (`package.json`, `tsdown.config.ts`).
- The contract holds no transport: the browser's connection and the node rpc client live in `@conciv/client`.

## Side Effects

- `build` writes `dist/` (`tsdown.config.ts`).

## Verification

- `pnpm typecheck` in the package, and `pnpm lint` at the repo root
