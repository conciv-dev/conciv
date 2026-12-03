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

## Ruling (maintainer, 2026-12-02): one way to get a long script's result

A script still running after 10 s is answered with its job id, and the agent reads the result with `wait_jobs`. That is the only way, as opencode does it. The hub on main has three ways, and two of them are deleted:

- **Deleted: piggybacking.** The hub watched handed-off jobs itself (`TabEntry.jobs`, `withFinished`, `hub.ts:302-303,429`) and pasted finished results into the reply of the agent's next, unrelated call. Gone from the hub, and not moved to the engine.
- **Deleted: MCP tasks.** The hub faked the MCP tasks extension over `jobs.wait` (`TasksCapableSchema`, `jobTask`, the 1 s poll, the process-local task `Map`, `withTaskName`). The engine has none, the MCP SDK 2.4.0 has no runtime for them, and the 2026-07-28 wire has no tasks. Gone; no relay for `tasks/*`.
- **Kept: job id + `wait_jobs`.** A hub-origin call that hands off gets the same structured answer a chat-origin call gets (`{job, status: 'running', wait}` from `code-mode-job.ts`), not the text-only `Script <id> is still running` with `calls: [callId]`. So the hub needs no `jobs.list` lookup from call id to job id. The engine's `wait_jobs` serves both origins on one code path.

## The plan (the spec's order of work, done to the letter)

1. **Investigate first, report before building** (spec step 1): every call `packages/cli/src/hub.ts` on main makes to an engine outside MCP, with file:line; for each, whether the engine's MCP (`packages/backend-defaults/src/engine/api/mcp.ts`) already offers it, or what it needs. The orchestrator reviews the report before step 2.
2. **The engine's own MCP serves everything, with one implementation.**
   - The existing `execute_typescript` and `discover_tools` registrations in `mcp.ts` gain an optional `tab` input (a `SessionId`). It picks the session the same way the hub's tab routing picks one today: move that logic, don't copy it.
   - `list_tabs` and `wait_jobs` are registered in the same server, on the same code paths the engine's own agent uses (`code-mode-job.ts` for `WAIT_JOBS_TOOL_NAME`, `WAIT_JOBS_MS`, `WaitedJob`).
   - Hub-originated calls are recognized by the two spec headers (`conciv-origin: hub`, `conciv-client: <agent>`), as `mcp.ts` already traces them. There is no second server and no `hub-tools.ts`.
3. **The registry row:** `@conciv/home` `engines` gains nullable `mcpUrl` and `hubProtocol` (integer, starts at 1), by an add-only migration. The engine writes them at start (`engine/start.ts`/`app.ts`). Keep the branch's migration shape only after checking the snapshot it generates against main's latest.
4. **The hub forwards; it does not interpret.**
   - It keeps a fixed tool list of four, as the spec says. It advertises each tool's `inputSchema` and description exactly as the engine's `tools/list` returned them, without reading them. When no engine is running, it falls back to `{tab}` (loose) plus one fixed sentence per tool.
   - `tab` is optional (ruled 2026-12-02: some tools need no tab). A call with a `tab` goes to the engine that holds that tab. A call with no `tab` goes unchanged to the first usable engine, which decides, as today (`cli/src/hub.ts:280`). The hub validates only `tab`, when present.
   - It forwards the call's `arguments` unchanged to the engine that holds the tab, through an MCP client to that row's `mcpUrl`, and returns the engine's result unchanged: content, `_meta`, `isError`.
   - Tool descriptions come from the engine's `tools/list` at connect time. Use one fixed fallback sentence per tool when no engine is running; don't parse richer shapes.
   - `list_tabs` asks every live engine and concatenates their `content` arrays, without parsing tab rows. If the merged answer must be one JSON document, the engine's `list_tabs` returns its rows as structured content and the hub concatenates arrays of `structuredContent.tabs` typed as `unknown[]`, so it only knows "it is an array".
   - Progress and cancellation (`notifications/cancelled`) are relayed with the MCP SDK's own forwarding hooks (`onprogress`, request `signal`), never by rewriting requests. Read the installed MCP SDK version's docs and source for proxying before writing a relay.
   - **Safety (spec §4):** loopback-only `mcpUrl`; an identity check via `/health` against the row `id` before the first call; a re-send only on `ECONNREFUSED`, or `401` after a restart; a higher `hubProtocol` gets an "unreachable" answer naming both numbers and `npx -y @conciv/cli@latest mcp serve --agent <agent>`.
5. **Registration:** `npx -y @conciv/cli@latest mcp serve --agent <agent>` (`packages/harness/src/init/hub.ts`, `serve-argv.ts`). Check `--prefer-offline` as the spec says, and record the result in the PR.
6. **CI contract test** (spec §6). Ruled 2026-12-02: nobody uses the hub yet, so the one-time break from the pinned 0.0.x hubs needs no message. The last published hub (0.0.25) is the old oRPC hub, which this PR replaces, so the test cannot run against it yet. It lands in the first PR after a pass-through hub is published. From then on it is the guard: any change that breaks the last published hub fails CI. The rule is that a change never needs a hub upgrade. The hub forwards opaquely, so engine changes cannot reach it. Only a change to what the hub itself routes on (the four tool names, `tab`, the registry row's `mcpUrl`/`hubProtocol`) can break it, and that needs a `hubProtocol` bump, which an old hub reports with the update command. Original step:, in `packages/cli/test/it/hub.it.test.ts`: the last published `@conciv/cli` hub against this engine, through list tabs, execute into a tab and wait for a job. Plus the `hubProtocol` and non-loopback refusals at the cheapest level, in the owning package.
7. **Docs:** the site's outside-agent and CLI reference pages, and the CLI and home READMEs.

## Done

- `git grep -n "hub-tools\|createHubTools\|hubServer" packages/backend-defaults` is empty.
- `packages/cli/src/hub.ts` has no zod schema for execute, discover or job shapes beyond `tab`.
- `git grep -n "withFinished\|jobTask\|TasksCapableSchema\|withTaskName\|tasks/get" packages/cli packages/backend-defaults` is empty, and the hand-off answer has one shape for every origin.
- One `DISCOVER_TOOL_NAME` in the repo, and code mode's tools registered once.
- Changesets: `@conciv/cli`, `@conciv/backend-defaults`, `@conciv/home`, `@conciv/harness`.
- Fallow audit is clean.

## Ruling (maintainer, 2026-12-03): four PRs, not one

#1327 (60 files, 12 commits) was too hard to review. It ships as four stacked PRs, merged in order, each built and gated on its own:

1. **Engine MCP serves the hub's tools.** `execute_typescript`, `discover_tools` and `wait_jobs` take an optional `tab` in one input schema for every caller; `list_tabs` is registered; the `code.*` RPC procedures are deleted.
2. **Registry row.** `@conciv/home` `engines` gains `mcpUrl` and `hubProtocol` by an add-only migration, written at engine start.
3. **The hub forwards.** The CLI hub forwards to the engine's MCP (needs 1 and 2).
4. **Registration and docs.** `@latest` registration, the site and README docs, and the spec.

Also ruled the same day: no hub/chat split of jobs (`wait_jobs` has one path for every caller, no `origin` on job recovery), and no direct `@modelcontextprotocol/client` dependency where TanStack's MCP client and server cover it.

## Ruling (maintainer, 2026-12-03, later): one PR, built to this design

#1340–#1343 are closed. Their engine `mcp.ts` picked a session twice (once per request, again per `tab` argument, building a second code session) and grew an admission maze (`into`, `admitInto`, `refuseDisconnected`, `admittedInJob`, a lazy `claim`). The hub ships as ONE PR from main, built to the design below. Nothing outside it.

### Design

**Ruled (maintainer, 2026-12-03): one engine-wide tool list, and `tab` is an optional argument.** The agent sees every tool the user has, not one session's. To use one, it picks a tab with `list_tabs` and checks the tab has it with `discover_tools`.

**Checked in the code (main, `504cb0dd51`):** the tool set is engine-wide. `currentToolDomain(sessionId)` (`engine/runtime/permission-cards.ts:93`) is `Tool.Service.snapshot(rules)`; the session only supplies `rules` (the session's agent and permissions, `sessionRules`, `:71`). No tool exists only while a tab is connected: a page tool reaches its tab at call time and fails `tab_gone` when the tab is gone. Main already lists every capability for an outside caller with no tab and makes each fail `NO_TAB` (`outsideRunCapabilities`, `engine/app.ts:133`). It only needs a session row to compute that list, and that row is the "started externally" stray session.

**The engine (`/api/mcp`):**

1. **The catalog, with no session.** One function in a new engine `tools` module returns every capability: the built-in sandbox capabilities' names and schemas, plus `Tool.Service.snapshot(rules)` with the default agent's rules. It opens no session and writes no row. `execute_typescript`'s description is built from it with main's `executeDescription`. `discover_tools`, `wait_jobs` and the direct tools use the same catalog.
2. **The tools are defined once, without a session.** `execute_typescript`, `discover_tools` and `wait_jobs` get an optional `tab` (`SessionId`) in their one input schema. `list_tabs` is added; its rows come from a tabs module next to the tab code, not from `mcp.ts`. Building the list opens nothing.
3. **One session per call.** `callSession(tab, request)` resolves the session once: `tab` if given (it must be open on this engine, or the call fails `TAB_NOT_OPEN`), else main's header and native id, else the project's external row (created here only, when a call actually runs). There is no second session and no override.
4. **One run path.** `runInSession(session, caller, run)` does main's admission, unchanged, then opens that session's code runner with that session's rules and runs the call. Every tool goes through it. A capability the session does not have, or its rules forbid, fails with a catalog error that names the tab and points to `discover_tools` with that tab.
5. **Jobs.** A hand-off answers the same structured reply for every caller (`{job, status: 'running', wait: {tool: 'wait_jobs', input: {jobs: [id], tab}}}`), and `wait_jobs` keeps main's one path in the call's session. `handedOffText` goes.
6. **The registry row:** `mcpUrl` and `hubProtocol` (add-only migration), written at engine start.
7. **Deleted:** the `code.*` RPC procedures the old hub used.

`mcp.ts` stays MCP wiring: the catalog, `callSession`, `runInSession`, the tab rows and the description strings live in their own modules.

**The hub:** the four tools, with descriptions and input schemas as the engine's `tools/list` gives them; with several engines it merges their tool lists by name (deduped), the one place it reads tool data. It routes on `tab` (one tab-owner lookup: `list_tabs` with `{tab}` on each usable engine) and forwards the call's arguments unchanged, `tab` included. The engine's result comes back unchanged. Safety as above: loopback `mcpUrl`, `/health` identity, a re-send only when the call never ran (connection refused, or 401 after a restart), and `hubProtocol`. TanStack's MCP client and server only; MCP clients in an Effect `RcMap`.

**Freshness:** the engine's MCP is a new server per request, so it cannot push `tools/list_changed`. The list is engine-wide, so it changes only when the engine's plugins change, not when tabs open or close.

**Tests, one per flow:**

- Engine (`mcp.it`): a hub caller lists the tools and opens no session; a call with `tab` runs in that tab; a hand-off returns the structured reply and `wait_jobs` reads it.
- CLI (`hub.it`): the agent lists tabs, runs on a tab, gets a job id and reads it with `wait_jobs`; an unreachable, newer or off-machine engine is listed as unreachable.

The budget is raised only with the per-case account.

## Ruling (maintainer, 2026-12-03, late): one call runs on Effect, not in one big function

On #1353, `packages/backend-defaults/src/engine/api/call-session.ts` puts a whole call in `openCodeSession`: about 90 lines of closures, a `childStarts` `Map`, hand-threaded `publish`/`settle` callbacks, a 17-field `CallDeps` and refusals as reply strings. Rebuilt, before #1353 merges, in this order:

1. **First, code mode's child calls** (`2026-12-03-code-mode-children.md`, approved): children ride on their `execute_typescript` result. That deletes `timed()`, `childStarts` and `children()` here, with the fake child chunks.
2. **Then the call on Effect**, as the engine core does it (`Job.Service`, `Context.Service<Interface>('@conciv/Job')`, `backend-app-api/src/core/job.ts:114`):
   - One core service for a call (`Context.Service`), its steps `Effect.fn` with typed errors from the catalog in place of `failedReply` strings and promise chains: `resolve(tab, request)` (the session or `ai.TAB_NOT_OPEN`), `admit` (disconnected or `APPROVAL_DENIED` as Effect failures, main's rules unchanged), and `execute`, `discover`, `direct`, `wait`, each one short `Effect.fn`.
   - The mirror into the session's chat is a scoped resource: `Effect.acquireRelease(publish the start, (exit) => publish the result read from the exit, then settle)`. No hand-written `publishResult` calls; a failure or an interrupt always closes the card.
   - Each step requires the services it uses; the `CallDeps` grab-bag goes. `mcp.ts` stays MCP wiring and turns the Effect's typed failure into the MCP error reply in one place.
   - The 10 s hand-off stays in `runCodeModeJob` (already Effect).
   - No state machine: the call runs in a straight line (resolve, admit, run; the only branch, the hand-off, already lives in the job). A pure machine plus driver, as `client/src/connection/engine-connection-machine.ts`, only if a later state branches.
3. Behaviour and tests unchanged: every `mcp.it`, `router.it` and `hub.it` journey stays green with no edits beyond imports.
4. **`engine/api/tab-rows.ts` in the same rebuild:** `readTabRows` and `tabOpen` become `Effect.fn` requiring `Tab.Service` and the session service directly (no `pluginHost.runPromise` + `Promise.all`, no `TabRowDeps`); the row is a zod `TabRowSchema` in `@conciv/protocol` with `TabRow = z.infer<...>`, declared as `list_tabs`' output. The row loses the top-level `href`, `pageTitle` and `state` (maintainer, 2026-12-03: they only repeat `browserTabs[0]`, copied from the old hub's row); `list_tabs`' description says to match on `browserTabs`.
