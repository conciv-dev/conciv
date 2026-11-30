# @conciv/init

## Overview

Sets a project up for conciv in one run: `npx @conciv/init@latest` in the app's folder checks the project, detects the
framework, package manager and agent harnesses, asks the user to approve a plan, installs `@conciv/it`, wires the
bundler config, writes the AGENTS.md guide and connects the found agents to the conciv hub. The pipeline and its steps
live in [src/init](./src/init/README.md).

## Invariants

- The bin is `conciv-init` (`src/bin.ts`), routed with `@bomb.sh/router` (`src/main.ts`, `src/run.ts`) through the same
  run plumbing as `@conciv/cli` (`@internal/cli-kit`): with no subcommand it runs init; it takes `--yes`, `--dry-run`,
  `--force`, `--json`, `--verbose`, `--log-level`, `--help` and `--version`.
- Every failure is one JSON error envelope with a suggested fix; `--json` prints one JSON envelope instead of prompting.
- It refuses before writing anything on a non-interactive terminal without `--yes` or `--dry-run`, in a folder with no
  package.json, and on a dirty git tree without `--force`.
- `@ast-grep/napi` (the config edits) is its one runtime dependency; everything else is bundled by `tsdown`.

## Side Effects

- Writes package.json, the bundler config, instrumentation files and AGENTS.md, backing each up and restoring it on
  interrupt (SIGINT, SIGTERM, SIGHUP).
- Spawns the package manager's install and each agent CLI's own hub registration, and records the connections in the
  conciv home db.
- `bin.ts` sets `NO_COLOR=1` when stdout is not a TTY and `FORCE_COLOR` is unset, and sets `process.exitCode`.

## Verification

- Run: `pnpm exec turbo run test --filter=@conciv/init` from the repo root (turbo builds the package and its
  dependencies first).
