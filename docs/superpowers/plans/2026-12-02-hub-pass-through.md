# The hub is a real pass-through

Rebuild plan for PR #1287 (`feat/hub-pass-through`). The spec stands: `docs/specs/hub-decoupled-from-engine.md`, agreed with the maintainer 2026-11-30, packaging ruled 2026-12-01. It is on that branch, not on main. **Bring the spec file over as is** (`git show origin/feat/hub-pass-through:docs/specs/hub-decoupled-from-engine.md`); do not reuse the branch's code.

## Why #1287's code is slop: it breaks its own spec

The spec says the hub "never reads tool schemas, tab data or job shapes", and that every tool the hub forwards "is served by the engine's own MCP". The branch does neither:

- **The engine got a second MCP server.** `packages/backend-defaults/src/engine/api/hub-tools.ts` (294 new lines) plus `hubServer` in `mcp.ts` register their own `execute_typescript`, `discover_tools`, `list_tabs` and `wait_jobs`, with their own descriptions (`FALLBACK_DESCRIPTIONS`, `HAND_OFF_ADVICE`), their own `DISCOVER_TOOL_NAME` constant (a copy of the one in `mcp.ts:73`), their own job-merging (`withJobs`, `withFinished`, `jobParts`) and a `HubEngine` adapter. That is a parallel implementation of the engine's tools, so every change to code mode now has two places to land.
- **The hub still parses what it should forward.** `packages/cli/src/hub.ts` keeps:
  - its own zod input schemas for all four tools (`ExecuteInputSchema`, `DiscoverInputSchema`, `WaitJobsInputSchema`, `ListTabsInputSchema`);
  - a tab answer schema (`TabsAnswerSchema`) and a job shape (`JobsMetaSchema`, `_meta['conciv/jobs']`);
  - task request rewriting (`withTaskName` injects an `mcp-name` header);
  - text-content parsing.

  An older hub therefore still breaks when those shapes change, which is the very bug the spec exists to fix.
- **The history is noisy.** `@conciv/init` and `@internal/cli-kit` were added and then reverted on the same branch, and `fix(reference)` lists a package that no longer exists.

## The plan (the spec's order of work, done to the letter)

1. **Investigate first, report before building** (spec step 1): every call `packages/cli/src/hub.ts` on main makes to an engine outside MCP, with file:line; for each, whether the engine's MCP (`packages/backend-defaults/src/engine/api/mcp.ts`) already offers it, or what it needs. The orchestrator reviews the report before step 2.
2. **The engine's own MCP serves everything, with one implementation.**
   - The existing `execute_typescript` and `discover_tools` registrations in `mcp.ts` gain an optional `tab` input (a `SessionId`). It picks the session the same way the hub's tab routing picks one today: move that logic, don't copy it.
   - `list_tabs` and `wait_jobs` are registered in the same server, on the same code paths the engine's own agent uses (`code-mode-job.ts` for `WAIT_JOBS_TOOL_NAME`, `WAIT_JOBS_MS`, `WaitedJob`).
   - Hub-originated calls are recognized by the two spec headers (`conciv-origin: hub`, `conciv-client: <agent>`), as `mcp.ts` already traces them. There is no second server and no `hub-tools.ts`.
3. **The registry row:** `@conciv/home` `engines` gains nullable `mcpUrl` and `hubProtocol` (integer, starts at 1), by an add-only migration. The engine writes them at start (`engine/start.ts`/`app.ts`). Keep the branch's migration shape only after checking the snapshot it generates against main's latest.
4. **The hub forwards; it does not interpret.**
   - It keeps a fixed tool list of four, as the spec says. Each tool's `inputSchema` is `z.object({tab: SessionId}).loose()` for the three tab tools and an empty object for `list_tabs`, so the hub validates only what it routes on.
   - It forwards the call's `arguments` unchanged to the engine that holds the tab, through an MCP client to that row's `mcpUrl`, and returns the engine's result unchanged: content, `_meta`, `isError`.
   - Tool descriptions come from the engine's `tools/list` at connect time. Use one fixed fallback sentence per tool when no engine is running; don't parse richer shapes.
   - `list_tabs` asks every live engine and concatenates their `content` arrays, without parsing tab rows. If the merged answer must be one JSON document, the engine's `list_tabs` returns its rows as structured content and the hub concatenates arrays of `structuredContent.tabs` typed as `unknown[]`, so it only knows "it is an array".
   - Progress, cancellation (`notifications/cancelled`) and MCP tasks are relayed with the MCP SDK's own forwarding hooks (`onprogress`, request `signal`, the task methods), never by rewriting requests. Read the installed MCP SDK version's docs and source for proxying before writing a relay.
   - **Safety (spec §4):** loopback-only `mcpUrl`; an identity check via `/health` against the row `id` before the first call; a re-send only on `ECONNREFUSED`, or `401` after a restart; a higher `hubProtocol` gets an "unreachable" answer naming both numbers and `npx -y @conciv/cli@latest mcp serve --agent <agent>`.
5. **Registration:** `npx -y @conciv/cli@latest mcp serve --agent <agent>` (`packages/harness/src/init/hub.ts`, `serve-argv.ts`). Check `--prefer-offline` as the spec says, and record the result in the PR.
6. **CI contract test** (spec §6), in `packages/cli/test/it/hub.it.test.ts`: the last published `@conciv/cli` hub against this engine, through list tabs, execute into a tab and wait for a job. Plus the `hubProtocol` and non-loopback refusals at the cheapest level, in the owning package.
7. **Docs:** the site's outside-agent and CLI reference pages, and the CLI and home READMEs.

## Done

- `git grep -n "hub-tools\|createHubTools\|hubServer" packages/backend-defaults` is empty.
- `packages/cli/src/hub.ts` has no zod schema for execute, discover or job shapes beyond `tab`.
- One `DISCOVER_TOOL_NAME` in the repo, and code mode's tools registered once.
- Changesets: `@conciv/cli`, `@conciv/backend-defaults`, `@conciv/home`, `@conciv/harness`.
- Fallow audit is clean.
