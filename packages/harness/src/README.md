# harness/src

## Overview

`index.ts` is the package entry (`exports["."]`). `harnessRegistry(provider, logger)` builds the five built-in adapters (claude, codex, gemini-cli, opencode, pi) from one Effect `ConfigProvider` and lists them in that order, and hands `logger` (the plain `log` signatures of `@internal/log`) to the adapters that log (codex); the entry also resolves a harness's models and re-exports the shared helpers. Each adapter except `geminiCli` is a factory of the provider that reads its home dir as Effect Config once, when it runs. Each adapter lives in its own subdirectory (its README holds its rules) and, except gemini-cli, has its own export subpath. `init/` holds the init contributions, `adapters/` the TanStack text adapters, `local-sandbox.ts` the local-process sandbox (and `NATIVE_FILE_WATCH`, whether that provider offers the `fs.watch` seam a workspace file watcher needs rather than a `find` poll: it exposes it everywhere but Linux).

## Invariants

- The registry holds no module state: each `harnessRegistry(provider, logger)` call builds its own adapters, and nothing in `src` reads the process environment (`index.ts`). The engine builds one per engine from its `configProvider`, with its own logger (`unitLog` over the engine's runtime, so a line joins the caller's open unit and keeps the engine's level and redaction); callers with no engine pass `ConfigProvider.fromEnv({preserveEmptyStrings: true})` and the host's plain `log`. Nothing in `src` imports the plain `log` itself: lint refuses it in the engine process (`conciv/one-way-to-log`).
- Resolving a harness's models answers `[]` when `models` is unset and passes the caller's `signal` to a `models` function, so the caller's signal reaches the listing (`resolveHarnessModels`, `index.ts`).

## Side Effects

- `harnessRegistry(provider, logger)` reads no file: codex reads `$CODEX_HOME` (default `~/.codex`) `config.toml` and `models_cache.json` only when its `models()` or `defaultModel()` is called.
- Importing `index.ts` touches no file; claude probes for its plugin dir (`claudePluginDir()`) only when a turn or a slash-command probe runs.

## Verification

- Run: `pnpm exec turbo run test --filter=@conciv/harness` from the repo root (turbo builds the package and its dependencies first)
