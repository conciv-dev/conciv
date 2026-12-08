# Logging cleanup inventory

Status: done. The list that this file held at the start (`481eab30e8`: about 290 `Effect.log*` calls, 67 evlog logger imports, 13 logging-subpath imports, about 110 bare runners in engine code, 21 `console.*` calls) is empty, and `conciv/one-way-to-log` plus the import bans keep it empty. `git show 481eab30e8:docs/specs/logging-one-way.inventory.md` has the original list.

What is left, on purpose, each with its reason in `.oxlintrc.json`:

- Bare runners in six functions that run before any engine runtime exists or that are the log store's own drain (`conciv/one-way-to-log` `outsideUnits`):
  - `backend-defaults/src/engine/config.ts#resolveConfig`
  - `backend-defaults/src/engine/lib/engine-env.ts#runWithProvider`
  - `backend-app-api/src/core/integration.ts#readEnv`
  - `harness/src/_shared/optional-config.ts#readOptionalConfig`
  - `harness/src/init/claude/init.ts#readClaudeConfigDir`
  - `backend-defaults/src/util/observability/log-store.ts#layer`
- `console.*` only where a CLI prints its own output (`consoleFiles`: `cli/src/run.ts`, `skills/src/cli.ts`, `ui-kit-system/src/scripts/**`).
- `@internal/publish` keeps its own logger: CI runs it from source before anything is built.
