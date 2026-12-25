# @conciv/home

## Overview

The per-user conciv home registry, internal to `@conciv/it`: `home.db` on `node:sqlite` holds the running engines and the hub connections every engine and the CLI share. Built with `tsdown` to `dist/` as ESM.

## Interface

- `.` (`src/index.ts`) is the home db and its queries. The migration lock `home.db` opens under is `@conciv/home/migration-lock`, shared with the engine's `conciv.db` (`@conciv/backend-defaults`).
- `./state-dir` (`src/state-dir.ts`): `concivStateDir(root)` and `createConcivStateDir(stateDir)`, which creates `.conciv` with its `.gitignore`.
- `./engine-trust` (`src/engine-trust.ts`): the trusted browsers file in the state dir (`grantBrowser`, `browserTrustLives`, `isTrustedBrowser`, `readTrustedBrowsers`, `revokeBrowsers`). Every mutation runs under `BEGIN EXCLUSIVE` on a sibling `trusted-browsers.lock`, through the same `./migration-lock`, because the engine and the CLI both write the file. A row may carry an `expiresAt`: `grantBrowser` sets it from the grant's `ttlMs`, a row a login code wrote has none (`null`), and a reader never answers an expired row.
- `./private-file` (`src/private-file.ts`): `writePrivateFile(path, contents)`, the one writer of a file only its owner may read — mode 0600, temp file plus rename, temp file removed on failure. The trusted browsers file, the dev-endpoint file, the engine's model cache and `conciv auth grant --out` all go through it.
- `./migration-lock` (`src/migration-lock.ts`): `openDatabase` and `takeMigrationLock` on `node:sqlite`.
- `drizzle.config.ts` - schema `src/registry/home-schema.ts`, migrations out to `./drizzle` (`pnpm --filter @conciv/home exec drizzle-kit generate`).
- Subdirectories: [src](./src/README.md).

## Invariants

- `package.json:engines.node` is `>=22.19.0`.
- `turbo.json` makes `build` and `typecheck` depend on `gen-migrations`, so `src/registry/home-migrations.gen.ts` (from `drizzle/`) is regenerated before compiling.
- The home schema only ever adds tables or nullable columns; a breaking change gets a new table name. Nothing in the home db is ever deleted: rows that stop being true get `deletedAt`.

## Side Effects

- `prepareHome` creates the home folder (`0700`), `home.db` and `home.lock` (`0600`); see [src](./src/README.md).
- `src/scripts/gen-migrations.ts` overwrites `src/registry/home-migrations.gen.ts`.
