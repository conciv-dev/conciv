# backend-defaults/src/tools

## Overview

The engine's own agent tools, `conciv_ui`, `set_log_level` and `logs_query`. `conciv_ui`: its definition (`ui.ts`, from `@conciv/types/chat-tool-types` with `UiInputSchema` and `UiAnswerSchema` from `@conciv/types/ui-types`) and its sandbox server tool (`server.ts`), exported through the package's `./tools` entry (`../tools.ts`).

`set_log_level` (`log-level.ts`) saves the `logLevel` setting for all projects (the one level of the engine and the widget) through `ConcivToolContext.setLogLevel` and answers the effective `{level, redact, from, config}`, so the agent sees when `CONCIV_LOG_LEVEL` or a project value still wins. `logs_query` (`log-level.ts`) reads the stored logs through `ConcivToolContext.queryLogs` (code mode calls it `external_logs_query`); it takes a CEL `where` (as `logs.query`'s; a row missing a field the `where` reads does not match, so require an optional data key with `has(data.x)`), asks nothing, and reads the stored history even with the engine level `off`. Its `inputSchema` is what the agent sees; the one check of its input is `queryLogs`' parse with `@conciv/protocol`'s `LogsQueryInput` (`engine/app.ts`, a refusal is `engine.BAD_REQUEST`), since `registry.invoke` runs the tool with the raw input.

## Invariants

- `set_log_level` asks the user through the permission flow (`settings.set` on `global`, with the `conciv` namespace, the `logLevel` key and the level as metadata) before it raises the level to `info`, `debug` or `trace`, since widget logs can carry page data (`exposesPageData`); a refusal answers `{refused}` and changes nothing.

- The sandbox wrapper throws `conciv_ui: server tool has no execute` when `.server()` returns no execute, and parses input with `UiInputSchema.parse` first (`server.ts`).

## Side Effects

- `conciv_ui` execute awaits `ctx.askUi()` until the UI answers (`server.ts`).
