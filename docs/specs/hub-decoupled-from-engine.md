# The hub works with any engine version, and starts at once

Status: agreed with the maintainer 2026-11-30. To build.

## The problem

- `conciv init` registers one hub per agent for the whole machine (`claude mcp add -s user conciv-hub`,
  `packages/harness/src/init/claude/init.ts:47`), as `npx -y @conciv/cli@<the version that ran init>`
  (`packages/cli/src/serve-argv.ts:5`).
- The hub calls the engine's internal oRPC: `code.execute`, `code.discover`, `code.describe`, `jobs.list`,
  `jobs.wait` (`packages/cli/src/hub.ts:293-526`), the tab list, and `/health`.
- So a hub and an engine of different versions break. Seen 2026-11-30: a 0.0.22 hub called `/api/tabs`, which today's
  engines no longer serve, and every call answered a bare HTTP 404.
- One hub serves every project on the machine, and projects can be on different conciv versions, so no single pin can
  be right.
- The first start downloads the whole CLI (11 MB; 7.9 MB of it is `@ast-grep/napi`, used only by one init step,
  `packages/cli/src/init/steps/framework/engine.ts`). Seen 2026-11-30: the agent's 30 s MCP start timeout passed before
  it answered.

## The design

### 1. The hub is a pass-through

- The hub reads the running engines from the home registry, picks one, and forwards the agent's MCP request to that
  engine's own MCP endpoint. It never reads tool schemas, tab data or job shapes.
- Every tool the agent uses through the hub is served by the engine's own MCP: the tab list, `execute_typescript` and
  `discover_tools` with a `tab`, and the job wait. When they change, only the engine changes.
- The hub's own tool list stays fixed: `list_tabs` (it asks each live engine and merges the answers), and
  `execute_typescript`, `discover_tools`, `wait_jobs` taking a `tab`, each forwarded to the engine that holds the tab.
  A tool the engine adds later is reached through code mode (`discover_tools` inside the engine), so the hub never
  needs a release for it. A new top-level hub tool is the one change that needs a hub release.

### 2. The whole hub-to-engine contract

1. The home registry row each engine writes at start.
2. MCP itself. The hub negotiates its own `initialize` with each engine and, separately, with the agent; it never
   passes the agent's handshake through.
3. Two headers on forwarded calls: `conciv-origin: hub` and `conciv-client: <agent>`, so the engine asks the user for
   Allow as today.

Nothing else. In particular the hub never builds a URL: the engine records its full MCP address, so the route, port or
prefix can change freely.

### 3. The registry row

- Stays in the home db (`@conciv/home`, SQLite, migrations behind `home.lock`). It already handles concurrent engines,
  file modes and identity checks; nothing is rebuilt.
- The `engines` row gains `mcpUrl` (the engine's full MCP address) and `hubProtocol` (an integer, starts at 1).
- Rules:
  - Home db migrations only add: new tables, or new nullable columns. Never rename, drop or retype a column the hub
    reads (`id`, `pid`, `root`, `apiBase`, `deletedAt`, `mcpUrl`, `hubProtocol`).
  - The hub ignores columns and fields it does not know.
  - `hubProtocol` moves only on a change an older hub cannot follow. A hub that meets an engine with a higher
    `hubProtocol` lists that engine as unreachable, naming both numbers and the command that updates the hub. Never a
    bare 404.

### 4. Safety

- The hub forwards only to a loopback `mcpUrl` (127.0.0.1, ::1, localhost). Any other address is refused and reported,
  so a planted row cannot send the token off the machine.
- Before the first forwarded call to a row, the hub checks the engine's identity as `checkEngines` does today
  (`/health` answers the row's `id`), so a stale row whose port now belongs to another program or engine is retired,
  not trusted.
- The rule that a call is re-sent only when nothing ran (`ECONNREFUSED`, `UNAUTHORIZED` after a restart) stays in the
  hub; any other failure is never re-sent, since a block may already have acted on a page.
- Long calls stream: progress, cancellation (`notifications/cancelled`) and MCP tasks pass through both ways. The hub
  never buffers a whole answer.

### 5. Packaging: init leaves the CLI

- New published package `@conciv/init`: the one-time project setup now in `packages/cli/src/init` (and its
  `@ast-grep/napi` dependency). Users run `npx @conciv/init@latest`. It registers the hub.
- `@conciv/init` is built exactly as our CLIs are, nothing hand-rolled:
  - created with `turbo gen package --args published init "<description>" node install`, so it gets the published
    manifest, `homepage`/`repository`, the five test folders and release registration;
  - one `tsdown.config.ts` as every library (AGENTS.md Toolchain), its bin as `@conciv/cli` declares its own;
  - routed with `@bomb.sh/router` and run through the same `main.ts`/`run.ts` shape as `packages/cli/src`;
  - every failure is the CLI's one JSON error envelope with a suggested fix, from `@conciv/errors`;
  - the wizard, pipeline, ledger and steps move from `packages/cli/src/init` as they are (a move, not a rewrite), with
    their tests moved to the new package's `test/` folders.
- `@conciv/cli` keeps the commands that stay in use: the hub (`mcp serve`), `tools`, `auth`, `plugin`. It has no
  native dependency.
- The hub registration becomes `npx -y @conciv/cli@latest mcp serve --agent <agent>`. With the pass-through, any
  version works with any engine, so `@latest` is safe, and no version is pinned anywhere.
- To check in the build, not assumed: whether `npx --prefer-offline -y @conciv/cli@latest` starts from the npm cache
  (no network on every start, works offline) and still picks up new versions. If it does, the registration uses it.
- Engines from before this change write no `mcpUrl`. We are pre-release: this breaks them once, with no fallback.

### 6. CI proves it

- A contract test runs the last published `@conciv/cli` hub against main's engine, through list tabs, execute into a
  tab, and wait for a job. A change that breaks an older hub fails the PR.
- A test that a hub meeting a higher `hubProtocol` reports the engine unreachable with both numbers.
- A test that a non-loopback `mcpUrl` is refused.
- Each at the cheapest level, in the package that owns the code (`@conciv/cli` for the hub, `@conciv/home` for the
  registry, `backend-defaults` for the engine's MCP tools).

## Out of scope, named

- An engine in a container, WSL or a remote machine: it shares neither the home folder nor 127.0.0.1 with the hub.
- Windows file modes.

## Order of work

1. Investigate and report, before building: every call the hub makes on an engine besides MCP, with file:line, and for
   each, whether the engine's MCP already offers it or what it needs. Anything that truly needs a separate hub-to-engine
   contract is named with why.
2. Engine side: the tab list, `execute_typescript`/`discover_tools` with a tab, and the job wait served on the engine's
   own MCP; the registry row writes `mcpUrl` and `hubProtocol`.
3. Hub side: the pass-through, safety checks, unreachable reporting.
4. `@conciv/init` split, `@latest` registration, the `--prefer-offline` check.
5. The contract test in CI.
6. Docs: the site's agents pages and the CLI and home READMEs.
