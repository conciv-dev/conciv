# conciv-hub: outside agents find it and use it

Status: draft (2026-12-04), two decisions open for Omri (end of this file). Grounded in a Claude Code session on
2026-12-03 and a Codex read of the code the same day.

## Problem

Outside agents (Claude Code, Codex, Gemini, opencode) have the conciv-hub MCP installed. Even so, they drive the dev
server with `conciv tools …` in Bash or with a scripted browser. The engine's own chat agent is fine: its system prompt
tells it to use `execute_typescript`.

Seen in a Claude Code session on 2026-12-03:

1. **Our own guide tells them to use Bash.** `CONCIV_RANKING_SENTENCE` and `CONCIV_COMMAND_GUIDE`
   (`packages/harness/src/init/agent-guide.ts`) say "use the conciv CLI through Bash". `conciv init` writes that text
   into the project's `AGENTS.md` (`packages/cli/src/init/steps/harness/agents-md.ts`) and into the Claude plugin skill
   (`packages/harness/src/init/claude/plugin-files.ts`). The hub is never mentioned. This is the biggest cause.
2. **No server instructions.** The system prompt's "MCP Server Instructions" section had entries for other servers and
   none for conciv-hub. `createMCPServer({name: 'conciv-hub', version, sessions, setup})` (`packages/cli/src/hub.ts`)
   sets none, and `@tanstack/ai-mcp/server` 1.1.0 has no `instructions` option (the MCP SDK under it supports them;
   TanStack does not pass them through). The hub's only guidance arrives in the first reply from a tab, after the agent
   has already chosen the hub.
3. **Generic tool names.** Claude Code defers MCP tools and shows names only (`discover_tools`, `execute_typescript`,
   `list_tabs`, `wait_jobs`). A tool search for "page", "logs", "jobs" or "dev server" does not match them, while
   `conciv tools page …` in Bash is always within reach.
4. **Slow start.**
   - The installed command is `npx -y @conciv/cli@<version> mcp serve --agent <agent>`
     (`packages/cli/src/serve-argv.ts`), at user scope (`claude mcp add -s user`).
   - The first connect took 21.6 s against Claude Code's 30 s limit. After the session resumed, it did not connect.
   - Besides npx, the hub awaits engines before it answers: `currentRunner()` and then `rpc.code.describe` (whose
     timeout alone is `ENGINE_READ_MS`, 2 s) run before `createMCPServer`, to build the tool descriptions.

## Goal

Without being told, an outside agent that is asked about the running app reaches for the hub first. The hub connects in
under 2 s.

## Changes

### 1. The generated guide says hub first

- `agent-guide.ts`: the ranking sentence and the command guide say to use conciv-hub's tools first (`list_tabs`, then
  `discover_tools` and `execute_typescript` on the chosen tab), and the `conciv` CLI in Bash only when the hub is not
  connected.
- `conciv init` and the widget's connect flow refresh copies they wrote earlier (`AGENTS.md` block, Claude plugin
  skill), so existing projects get the new text on the next init or connect.

### 2. Server instructions

- The hub answers `initialize` with an `instructions` string. It is short, stable and generic (no engine state, since
  it is sent before any engine is reached):

  > conciv-hub drives the conciv dev servers running on this machine: their live pages, the conciv widget, and the
  > engine's logs, runs, sessions, jobs, tests, recordings and whiteboard. For anything about a running app or its conciv
  > widget, use these tools instead of the `conciv` CLI in a shell or a scripted browser. Start with `list_tabs` to pick
  > the tab the user means. Then call `discover_tools` and `execute_typescript` on that tab, where every capability is an
  > `external_*` function and `search(...)` finds the rest.

- How, until TanStack takes an `instructions` option: the hub's own `fetch` wrapper (it already wraps `server.fetch`
  for `withTaskName`) adds `instructions` to the `initialize` result.
  - Detect `initialize` from the JSON-RPC request body: legacy stdio sends no `mcp-method` header.
  - The response can be `text/event-stream` (the stateless 2025 handshake): rewrite the `initialize` result inside its
    SSE `data:` frame, not only a plain JSON body.
  - Leave protocol negotiation as the SDK did it; only the `instructions` field is added.
- Upstream: ask TanStack for an `instructions` option on `createMCPServer` that passes through to the SDK. When it
  ships, the wrapper goes.

### 3. Tool descriptions that match a search

- Each hub tool description starts with "conciv dev server:" and names the nouns an agent searches for: page, widget,
  logs, runs, jobs, tests.
- The text stays in `hub.ts`'s description constants.
- Names: `execute_typescript`, `discover_tools` and `wait_jobs` are unchanged, because the engine's `/api/mcp` and the
  chat agent share them. `list_tabs` is hub-only, so it could be renamed to something a search finds (for example
  `list_conciv_tabs`); see decision 3.

### 4. Answer `initialize` before reaching any engine

- The hub registers its tools with static descriptions and answers `initialize` and `tools/list` at once. Engine-specific
  text (the per-engine `code.describe` output) arrives through `discover_tools` and the first reply from a tab, as the
  tab instructions already do.
- `currentRunner()` and `code.describe` move out of the startup path.

### 5. Start without npx

- The pinned CLI is installed once into the conciv home: `$CONCIV_HOME/hub/<version>` gets `npm install
  @conciv/cli@<version>` in a temp folder, then an atomic rename. A `current` link is switched atomically after a
  successful install.
- Every harness registers the stable path `node $CONCIV_HOME/hub/current/node_modules/@conciv/cli/<bin> mcp serve
  --agent <agent>`. Claude and Gemini register at user scope; Codex and opencode forward the given command and
  environment.
- The install lives in the shared connect logic. Today the CLI (`packages/harness/src/init/hub.ts`) and the widget
  (`packages/backend-defaults/src/engine/api/rpc/hub.ts`) build their versioned commands separately; both call the one
  shared step.
- Upgrade: install the new version beside the old, switch `current`, remove the old folder.
- Migration: existing `npx` registrations are replaced once. opencode has no remove command in this integration and
  `installHub` treats "already exists" as success for it, so its old entry needs an explicit rewrite.
- Fallback: if the install fails, keep the `npx` command and say so in the connect outcome.

## Tests

- **`packages/cli` it:** start `conciv mcp serve` over stdio with no engine running. `initialize` answers at once with
  the `instructions` text, and `tools/list` descriptions start with "conciv dev server:". Extend the existing hub it
  test; no new case if one fits.
- **`packages/harness` it:** the connect step with a temp `CONCIV_HOME` installs into `hub/<version>`, points
  `current` at it, and the registered command is `node …/current/…/mcp serve`. It runs against a packed local CLI
  tarball, not the registry, as the packed fixtures do. The generated guide text is checked where `agent-guide.ts` is
  already tested.

## Out of scope

- A `conciv tools run <file.ts>` CLI command over `code.execute`.
- Hiding `conciv tools` from outside agents.

## Decisions for Omri

1. **Instructions:** the fetch wrapper now and the upstream TanStack option (recommended, Codex agrees), the wrapper
   only, or wait for upstream.
2. **Install location:** `$CONCIV_HOME/hub/<version>` with a `current` link (recommended: conciv controls the pin, no
   global npm prefix or `PATH` issues), or a global `npm i -g`.
3. **`list_tabs` name:** keep it, or rename the hub-only tool so a name-only tool search finds it.
