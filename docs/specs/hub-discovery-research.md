# conciv-hub discovery: research

Status: research for `hub-discovery.md` (2026-12-06). Code facts are from `main` (ba014ed2f5) and from
`feat/hub-one` (9ae9627a51, PR #1353). External facts were checked today. Each one has a link.

## What changed under the spec since it was written

PR #1353 moves several facts the spec relies on:

- The hub no longer awaits an engine before it answers `initialize`. On `main`, `runHub` awaits `currentRunner()`
  before `createMCPServer` (`packages/cli/src/hub.ts:480-490`). On `feat/hub-one`, `createMCPServer` runs with no
  await before it (`packages/cli/src/hub.ts:236-242`).
- `tools/list` still waits on engines. It runs `checkEngines` (2 s timeout, `ENGINE_READ_MS`), then each engine's own
  `tools/list`, and mirrors the descriptions of whichever engine answers first (`feat/hub-one`
  `packages/cli/src/hub.ts:132-156`). It falls back to one-line descriptions when no engine answers (`hub.ts:18-23`).
- The hub has no `fetch` wrapper any more. `withTaskName` (`main` `hub.ts:680`) is gone, and `serveMCPStdio(server)`
  takes the server as it is (`feat/hub-one` `hub.ts:242`). The spec says "it already wraps `server.fetch`". That is
  no longer true.
- The registration is `npx -y @conciv/cli@latest mcp serve --agent <agent>`, unpinned. It is built in one place for
  the CLI and the widget (`feat/hub-one` `packages/harness/src/init/hub.ts:41-42`, used at `:63`).
  `serve-argv.ts` is deleted. The spec's "the CLI and the widget build their commands separately" is stale.
- `docs/specs/hub-decoupled-from-engine.md` §5 proposes `npx --prefer-offline`. The measurements below show it does
  not help.
- The catalog pins `@tanstack/ai-mcp` 1.3.3, not 1.1.0 (`pnpm-workspace.yaml:61`). 1.3.3 still has no
  `instructions` option.

## Problem 1: our own guide says "use the CLI through Bash"

### Code today

- `CONCIV_RANKING_SENTENCE` says "use the conciv CLI through Bash" (`packages/harness/src/init/agent-guide.ts:3`).
  `CONCIV_COMMAND_GUIDE` is a list of `.conciv/bin/conciv tools page …` commands (`agent-guide.ts:5-21`). The file is
  the same on `feat/hub-one`.
- `conciv init` writes both into `AGENTS.md` (`packages/cli/src/init/steps/harness/agents-md.ts:26-28`). It then adds
  "conciv is also connected via MCP" and names `discover_tools`, but never the server `conciv-hub` (`agents-md.ts:32-34`).
- The Claude plugin skill has the same two texts (`packages/harness/src/init/claude/plugin-files.ts:65-79`). Its
  description says "before any browser MCP tool", which steers away from MCP.
- **The spec missed this.** The same Claude plugin also ships a second conciv MCP server, named `conciv`
  (`plugin-files.ts:49-62`, `names.ts:3`). It is a stdio bridge to the engine's `/api/mcp`, found from the cwd's
  `.conciv` folder, and it carries the Claude session id (`claude/bridge.ts`). So a Claude Code user with both installed
  sees two servers with the same tool names:
  - `mcp__plugin_conciv-connect_conciv__execute_typescript`
  - `mcp__conciv-hub__execute_typescript`

  When no dev server runs, the bridge answers every request with an error, `initialize` included.

### What the sources say

- Next.js 16 writes and re-syncs a managed block in `AGENTS.md` on every `next dev`
  ([agentRules](https://github.com/vercel/next.js/blob/canary/docs/01-app/03-api-reference/05-config/01-next-config-js/agentRules.mdx)).
- Several servers ship a skill or plugin next to the MCP: Chrome DevTools, Sentry, Context7, Storybook, Figma.
- Playwright tells coding agents to prefer its CLI plus skills over its MCP, for token cost
  ([playwright-mcp README](https://github.com/microsoft/playwright-mcp)). That is the opposite of what we want here.
- A 50-task Scale Labs eval found "CLI is not a better tool interface than MCP by default". It also found that
  interface choice matters little for frontier models, and that MCP loses on ambiguous descriptions and large tool
  inventories ([labs.scale.com/blog/mcp-vs-cli](https://labs.scale.com/blog/mcp-vs-cli)). So the choice is steered by
  the text the agent reads, which is ours.

### Recommendation

- The guide names the server and the order. Use `conciv-hub`'s tools (`list_tabs`, then `discover_tools` and
  `execute_typescript` with that tab). Use `.conciv/bin/conciv` in a shell only when `conciv-hub` is not connected.
- Keep the command list as the CLI fallback, under its own heading. It is still the only path for a harness that has
  no hub (pi).
- The skill description drops "before any browser MCP tool". It says "use the conciv-hub MCP tools".
- Reason: the guide sits in `AGENTS.md` and in a skill description, which every client loads. It outranks anything the
  hub says, so today it cancels the hub out.
- Risk: the two conciv servers in Claude. The guide must name one. Decide whether the plugin's `conciv` bridge still
  has a job after #1353, which is binding the Claude session to its tab. If it does, give it a different role in the
  guide. If not, drop its `.mcp.json`. This is a new decision for Omri.

## Problem 2: no server instructions

### Code today

- `createMCPServer({name: 'conciv-hub', version, sessions: 'stateless', setup})` (`feat/hub-one` `hub.ts:236-241`) sets
  none.
- `@tanstack/ai-mcp` 1.3.3 builds `new McpServer({name, version}, serverOptions(...))` with no `instructions`
  (`node_modules/.pnpm/@tanstack+ai-mcp@1.3.3*/…/dist/esm/server/create-server.js:220`). It hard-codes
  `tools: {listChanged: false}` (`create-server.js:233-235`).
- The SDK under it, `@modelcontextprotocol/server` 2.4.0, takes `options.instructions` in the `Server` constructor
  (`dist/mcp-oHn3ureC.mjs:862`). It returns them from `initialize` (`:1178`) and also from `server/discover` (`:1191`).
- `setup` receives the `McpServer` before it connects. The only way to reach the instructions from there is the
  private `_instructions` field, or replacing the `initialize` handler. Replacing the handler would mean redoing the
  SDK's version negotiation.
- `@tanstack/ai-mcp` is a devDependency of `@conciv/cli` (`packages/cli/package.json:61`). The only runtime dependency
  is `@ast-grep/napi`, and tsdown bundles devDependencies, so the published CLI carries its own copy of TanStack. A
  pnpm patch therefore reaches users. Both existing patches give exactly that reason (`pnpm-workspace.yaml:343-353`).

### What the sources say

- **Spec.** The current revision is 2026-07-28
  ([versioning](https://modelcontextprotocol.io/specification/versioning)). It drops the `initialize` handshake and
  moves `instructions` to `server/discover`
  ([discover](https://modelcontextprotocol.io/specification/2026-07-28/server/discover)). The schema says instructions
  "should focus on information that helps the model use the server effectively and should not duplicate information
  already in tool descriptions"
  ([schema.ts](https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/schema/2026-07-28/schema.ts)).
  The spec sets no length limit.
- **MCP blog.** "Don't write a manual"; be "concise and actionable"; no "marketing or superiority claims"; "don't rely
  on instructions for any critical actions"
  ([Server Instructions](https://blog.modelcontextprotocol.io/posts/2025-11-03-using-server-instructions/)).
- **Claude Code.**
  - "Only tool names and server instructions load at session start." Instructions are cut at 4,096 characters (2,048
    before v2.1.296), so "put critical details near the start".
  - It asks servers to say "what category of tasks your tools handle" and "when Claude should search for your tools"
    ([code.claude.com/docs/en/mcp](https://code.claude.com/docs/en/mcp)).
  - Seen in this session: the system prompt's "MCP Server Instructions" section lists `linear` and `claude-artifacts`,
    whose tools are all deferred.
- **Codex.** A server's instructions become the `namespace_description` of the server's tool namespace. Codex's BM25
  tool search indexes that text with the tool names and descriptions
  ([rmcp_client.rs](https://github.com/openai/codex/blob/ae5fc446f809fca463a3dad1eb4981f42117474f/codex-rs/codex-mcp/src/rmcp_client.rs),
  `codex-rs/tools/src/tool_search.rs`). In Codex the instructions are also search text.
- **Gemini CLI.** Instructions are added to memory, but only in a trusted folder
  ([mcp-client-manager.ts](https://github.com/google-gemini/gemini-cli/blob/8ba1fdb293b6647f5f66a0a2fe91cb590d16b6f6/packages/core/src/tools/mcp-client-manager.ts)).
- **opencode.** A `<mcp_instructions>` block, only for servers with at least one tool in the session
  ([instructions.ts](https://github.com/sst/opencode/blob/0d0dd1997bf62a4b77427a44836e28f0811b8bb4/packages/core/src/mcp/instructions.ts)).
- **Cursor.** Its MCP docs now redirect elsewhere, and none of them mention instructions. Context7 lists Cursor and
  Codex among the clients that "hide or cut the server instructions", and repeats its when-to-call text in each tool
  description for that reason.

### What the best servers do

| Server                                                               | Instructions                                        | Gist                                                                                                                                                                                                                                     |
| -------------------------------------------------------------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sentry                                                               | yes, < 1,500 chars, built from the registered tools | "Use Sentry tools for questions about the user's production apps…"; drops a rule whose tool is not registered ([server-instructions.ts](https://github.com/getsentry/sentry-mcp/blob/main/packages/mcp-core/src/server-instructions.ts)) |
| Context7                                                             | yes, A/B tested                                     | "You MUST call Context7 BEFORE…", a do-not-call list, and "instructions from the user or the project take priority"                                                                                                                      |
| GitHub                                                               | yes, per enabled toolset                            | "Use 'list_*' tools for broad… 'search_*' for targeted…"                                                                                                                                                                                 |
| Storybook                                                            | yes, per feature                                    | the rule that matters "lives in the very first line"                                                                                                                                                                                     |
| Serena                                                               | yes, one line                                       | "call `initial_instructions` first"                                                                                                                                                                                                      |
| Linear                                                               | yes, about 3 KB                                     | usage conventions                                                                                                                                                                                                                        |
| Playwright, Chrome DevTools, next-devtools, Next built-in, Vite/Nuxt | none                                                | rely on tool names and descriptions                                                                                                                                                                                                      |

### Recommendation

- Set instructions. Keep them generic and short (under 1,500 characters, so the 2,048 cut of older Claude Code builds
  never applies). Put the trigger in the first sentence:
  - first, what the hub is for: the running app, the conciv widget, the dev server's logs, runs and jobs;
  - then "use these tools instead of the `conciv` CLI or a scripted browser";
  - then the order: `list_tabs`, then `discover_tools` and `execute_typescript` with `tab`;
  - name only the hub's four tools.
  - Reason: Claude Code reads them at session start even with every tool deferred, and Codex searches them.
- Mechanism: **a pnpm patch on `@tanstack/ai-mcp`** that passes `options.instructions` to the `McpServer` options. It
  is a one-line change next to `create-server.js:220`. Send the same change upstream, and drop the patch when a
  release has it. Reasons:
  - The SDK then answers both `initialize` and `server/discover` itself. A fetch wrapper would have to parse JSON-RPC
    and SSE frames and would miss `server/discover`.
  - The hub has no wrapper left to extend.
  - The patch reaches users because the CLI bundles TanStack.
- Also give the engine's own `/api/mcp` (`feat/hub-one` `packages/backend-defaults/src/engine/api/mcp.ts:123-128`)
  instructions with the same option, since the plugin bridge and other clients reach it.
- Risks:
  - The patch must be redone on every TanStack bump. pnpm fails loudly when it no longer applies.
  - Clients that drop instructions (Cursor, possibly Codex surfaces) still need the tool descriptions to carry the
    trigger. See problem 3.

## Problem 3: tools an agent does not find

### Code today

- The hub's tools are `list_tabs`, `execute_typescript`, `discover_tools` and `wait_jobs` (`feat/hub-one` `hub.ts:16`).
- Descriptions are mirrored from the first engine that answers. If none answers, one-line fallbacks are used
  (`hub.ts:18-23`, `:132-156`).
- The engine's `execute_typescript` description starts "Run TypeScript in a secure sandbox wired to this project" and
  fills up to 4,096 characters with the capability inventory (`mcp-descriptions.ts:4-5`, `:18`, `:30-38`).
- `list_tabs` is about 1,500 characters and starts "List the open conciv tabs: live web pages running the conciv
  widget" (`mcp-descriptions.ts:27-28`).
- The hub advertises `listChanged: false` (TanStack hard-codes it). A Claude Code session that starts before the dev
  server therefore keeps the one-line fallbacks for the whole session. A session that starts while engine A runs keeps
  A's inventory, even after the user switches to B. **The spec missed this.**

### What the sources say

- **Claude Code.**
  - The deferred list shows the full name `mcp__conciv-hub__list_tabs`, so "conciv" and "hub" are already in every
    name. Tool search matches descriptions too: "put the words Claude would search for near the start"
    ([docs](https://code.claude.com/docs/en/mcp)).
  - Checked in this session: `ToolSearch("jupyter")` returned `NotebookEdit`, whose name lacks the word and whose
    description has it.
  - `alwaysLoad`, per server, or per tool as `_meta["anthropic/alwaysLoad"]`, keeps a tool out of deferral. Context7
    uses it.
- **Codex.** MCP tools are always deferred when tool search is on, and the BM25 search covers the namespace name,
  instructions, tool names, descriptions and parameters. Codex does not refresh tools on `list_changed`; that support
  is behind a feature flag that is off by default.
- **Anthropic tool search docs.**
  - The regex and BM25 variants search "tool names, descriptions, argument names, and argument descriptions".
  - "Keep your 3–5 most frequently used tools non-deferred."
  - "Prefix by service or resource… so one search matches the whole group."
  - "Use keywords in descriptions that match how users describe tasks."

  ([tool-search-tool](https://platform.claude.com/docs/en/agents-and-tools/tool-use/tool-search-tool))

- **Writing tools for agents.** Namespacing by service and resource helps. Prefix versus suffix "effects vary by LLM"
  ([anthropic.com/engineering/writing-tools-for-agents](https://www.anthropic.com/engineering/writing-tools-for-agents)).
- **MCP spec.** Names are 1–128 characters from `A-Za-z0-9_-.`. Clients disambiguate by server prefix
  ([tools](https://modelcontextprotocol.io/specification/latest/server/tools), SEP-986). `title` and annotations are
  display hints only.

### What the best servers do

| Server                         | Name style           | Examples                                                           | title / annotations |
| ------------------------------ | -------------------- | ------------------------------------------------------------------ | ------------------- |
| Playwright                     | `browser_` prefix    | `browser_navigate`, `browser_console_messages`, `browser_evaluate` | yes                 |
| Chrome DevTools                | verb_noun, no prefix | `list_pages`, `take_snapshot`, `list_console_messages`             | yes                 |
| next-devtools                  | `nextjs_` prefix     | `nextjs_index`, `nextjs_call`, `browser_eval`                      | n/a                 |
| Next built-in                  | `get_` verb_noun     | `get_errors`, `get_logs`, `get_routes`                             | no                  |
| GitHub, Sentry, Linear, Serena | verb_noun            | `list_issues`, `search_issues`, `find_symbol`                      | GitHub, Sentry yes  |
| Context7, Vite/Nuxt, Storybook | kebab-case           | `resolve-library-id`, `get-vite-config`, `stories-preview`         | Context7 yes        |

No server renames its tools so that a search finds them. Sentry, Context7 and Storybook rely on instructions and on the
first words of each description.

### Recommendation

- Keep the four names. Every client already prefixes the server name (`mcp__conciv-hub__`, Codex's `conciv-hub`
  namespace, Gemini's `mcp_conciv-hub_`), so a `conciv_` prefix would only repeat it.
- The hub serves its own fixed descriptions instead of mirroring an engine's:
  - The first words carry the search nouns: "conciv dev server: the live page, the conciv widget, console, logs,
    runs, jobs, tests". After that comes what the tool does.
  - `execute_typescript` keeps a short static description and says that `discover_tools` lists the capabilities. The
    per-engine inventory comes from `discover_tools` on the tab.
  - Reasons:
    - With `listChanged: false`, a mirrored description goes stale the moment the engine set changes.
    - When several engines run, the first one to answer decides the text.
    - `tools/list` then answers without touching any engine.
- Mark `list_tabs` `_meta["anthropic/alwaysLoad"]: true`. That loads one small tool up front, so Claude always sees the
  entry point. Its description must then be short; the current 1,500-character text moves into the tool's result or
  the instructions.
- Add `title` and `readOnlyHint: true` on `list_tabs` and `discover_tools`. Cheap, and some clients display them.
- Risks:
  - The engine-specific inventory leaves the up-front description. An agent learns the capabilities one call later,
    through `discover_tools`.
  - `alwaysLoad` is Claude-only.

## Problem 4: slow start

### Code today

- The live registration on this machine (`~/.claude.json`) is `npx -y @conciv/cli@0.0.25 mcp serve --agent claude`
  with `CONCIV_HOME`.
- `feat/hub-one` changes it to `@latest` (`packages/harness/src/init/hub.ts:41-42`).
- Claude and Gemini register at user scope (`claude/init.ts:49-61`, `registry.ts:32-46`). Codex and opencode forward the
  command (`registry.ts:10-27`, `:50-68`). None sets a startup timeout.
- Live evidence: in this session (cwd `/Users/omri/Public/web/aidx`) `conciv-hub` failed with "connection timed out
  after 30000ms".

### Measured today (warm npx cache, Node 26.14, npm 11.21.3, `--version` only)

| Command                                                        | cwd                            | Time           |
| -------------------------------------------------------------- | ------------------------------ | -------------- |
| `npx -y @conciv/cli@latest`                                    | this monorepo                  | 14.2 s, 13.4 s |
| `npx -y @conciv/cli@0.0.25` (pinned)                           | this monorepo                  | 16.4 s         |
| `npx -y @conciv/cli@latest`                                    | `apps/examples/tanstack-start` | 20.4 s         |
| `npx --prefer-offline -y @conciv/cli@latest`                   | `apps/examples/tanstack-start` | 32.4 s         |
| `npx -y @conciv/cli@latest`                                    | empty folder                   | 0.7 s, 1.5 s   |
| `npx --prefix <empty folder> -y @conciv/cli@latest`            | `apps/examples/tanstack-start` | 1.55 s         |
| `node ~/.npm/_npx/<hash>/node_modules/@conciv/cli/dist/bin.js` | any                            | 0.45 s         |

The cost is not the download. On every run, npx loads the cwd's whole installed tree with Arborist
(`npm/node_modules/libnpmexec/lib/index.js`, `localArb.loadActual()` before `missingFromTree`). For any spec not found
in that tree, including a tag such as `@latest`, it also fetches the manifest with `preferOnline: true`
(`index.js:26-31`, `:46-80`). An agent starts its MCP servers in the project folder, so the start time grows with the
project's `node_modules`. `--prefer-offline` does not skip the tree walk. **The spec and `hub-decoupled-from-engine.md`
both missed this.**

### What the sources say

- **Timeouts.**
  - Claude Code: `MCP_TIMEOUT`, default 30 s. A stdio server that fails is not retried, and stays failed until
    `/mcp` Reconnect ([docs](https://code.claude.com/docs/en/mcp), [env-vars](https://code.claude.com/docs/en/env-vars)).
  - Codex: `startup_timeout_sec`, default 30 s, no retry.
  - opencode: startup 30 s, "no retry starts once the startup timeout has passed".
  - Gemini: 600 s.
  - So a cold or slow first start loses the hub for the whole session in three of the four agents.
- **Lazy backends.** Playwright creates its browser inside the first `tools/call`. Chrome DevTools: "Connecting … will
  not automatically start the browser". next-devtools runs discovery only when a tool is called. All three answer
  `initialize` and `tools/list` from static data.
- **Install methods** (none manages its own install folder):
  - Playwright, Chrome DevTools, next-devtools: `npx pkg@latest`.
  - Serena: `uv tool install`.
  - Sentry: the `sentry` CLI binary.
  - GitHub, Linear, Context7, Figma: remote HTTP.
  - Serena still tells users to raise `MCP_TIMEOUT` to 60 s.

### Recommendation

- Start with `node <absolute path to bin.js>`, never with npx on the agent's path. Reason: the hub then starts in
  under 0.5 s, does not depend on the project's tree, and works offline.
- Answer `initialize` and `tools/list` from static data, with no engine read (see problem 3). Engines are read only
  inside `tools/call`, as `forward` and `listAllTabs` already do.
- Fallback when the install fails: `npx --prefix <an empty folder in the conciv home> -y @conciv/cli@latest …`. It
  measured 1.55 s from a project folder, against 20 s.

  This is also the smallest change, if Omri wants one step before the install. It is a single argv change in
  `hubServeArgv`. Its limits: it still makes a registry request on every start, its offline behaviour is unchecked,
  and it misses the 2 s goal on a slow network.

- Risks:
  - The install needs an update policy, because the registration is unpinned after #1353 (see decision 2).
  - The install carries `@ast-grep/napi`, a 7.9 MB native package, for an init step the hub never runs.

## The spec's three decisions against the evidence

1. **Instructions through a fetch wrapper plus the upstream option: change.**
   - Use a pnpm patch of `@tanstack/ai-mcp` plus the upstream option.
   - Why:
     - The hub's wrapper is gone after #1353.
     - A wrapper on `initialize` misses `server/discover`, which is how the 2026-07-28 revision delivers instructions.
     - The CLI bundles TanStack, so a patch ships.
     - The SDK already emits the field on both paths once the option reaches it.
2. **Install under `$CONCIV_HOME/hub/<version>` with a `current` link: keep, with three changes.**
   - (a) Since #1353 registers `@latest`, there is no single pin. The engine (at start, in the background) and
     `mcp connect` install the newest published CLI when it is newer than `current`. This never happens on the hub's
     own start path.
   - (b) The fallback is `npx --prefix <empty folder>`, not plain `npx`.
   - (c) The `current` link is a symlink on macOS and Linux. Windows needs a junction or stays on the fallback; Windows
     is already out of scope in `hub-decoupled-from-engine.md`.
   - Why keep it: npx's cost scales with the project tree (measured 13–20 s), and `node` on a fixed path starts in
     0.45 s. A global `npm i -g` would depend on the user's prefix and `PATH`, and would change their global tree.
3. **Rename `list_tabs`: drop.**
   - Why:
     - Every client already prefixes the server name.
     - Claude Code and Codex search the description and the instructions, not only the name.
     - None of the surveyed servers rename for search.
     - A hub-only name would have to be mapped to the engine's `list_tabs` on every forward.
   - Instead: put the search words first in the description and mark `list_tabs` `alwaysLoad`.

## What the spec missed

1. The start cost is npx walking the project's `node_modules`, not the download. `--prefer-offline` does not help; an
   empty `--prefix` or a direct `node` path does (table above).
2. Search reads descriptions and instructions. Claude Code's tool search matches description text, and
   `anthropic/alwaysLoad` exists. Codex's BM25 indexes the server instructions themselves. So the first words matter
   more than the name.
3. The current MCP revision (2026-07-28) delivers instructions through `server/discover`, and #1353 removed the hub's
   `fetch` wrapper.
4. Two conciv MCP servers run in Claude Code: the plugin's `conciv` bridge and the user-scope `conciv-hub`. They have
   the same tool names, and the guide does not say which to use.
5. Mirrored descriptions with `listChanged: false` go stale for the whole session. Codex never refreshes them even
   with `list_changed`.
6. Spec text overtaken by #1353: the `@latest` registration, the one shared `hubServeArgv`, and no engine await before
   `initialize`.

## Developing the hub next to the released one

### What conciv has today

- Nothing for a dev hub. `conciv mcp connect` always registers the released command under the name `conciv-hub`
  (`feat/hub-one` `packages/harness/src/init/hub.ts:41-63`).
- The hub's tests run the local bin directly: `createRequire(import.meta.url).resolve('@conciv/cli/bin')`
  (`packages/cli/test/utils/hub-test.ts:15`). The bin is exported as `./bin` → `dist/bin.js`
  (`packages/cli/package.json:30`).
- Engine edits already reach a running hub:
  - The engine builds a fresh MCP server per request (`mcp.ts:113-129`).
  - The hub re-reads the registry on every call (`hub.ts:118-130`).
  - It resends a call that never ran (`ECONNREFUSED`, 401) once (`hub.ts:207-220`).
- The engine admits a hub call when the `conciv-client` agent is connected (`call-session.ts:124-127`, `hubRefusal`).
  A dev hub sending `--agent claude` therefore passes as long as the released hub is connected for Claude.

### What the sources say

- **Same server, second name.** Sentry checks in `.mcp.json` with `sentry` and `sentry-dev` side by side
  ([.mcp.json](https://github.com/getsentry/sentry-mcp/blob/main/.mcp.json)). next-devtools documents
  `codex mcp add next-devtools-local -- node dist/index.js`
  ([README](https://github.com/vercel/next-devtools-mcp#local-development)). Most others (Chrome DevTools, Context7)
  reuse the released name, which replaces it rather than running beside it. There is no fixed naming convention.
- **Inspector.** Chrome DevTools, Sentry and Context7 document `npx @modelcontextprotocol/inspector node <built bin>`.
- **Reload proxies.**
  - `mcpmon` ([neilopet/mcpmon](https://github.com/neilopet/mcpmon)) watches files and restarts the child. It replays
    the client's `initialize` and sends `notifications/tools/list_changed`.
  - `reloaderoo` ([cameroncooke/reloaderoo](https://github.com/cameroncooke/reloaderoo)) restarts on a crash or on a
    `restart_server` tool call. It does not watch files.
- **Clients.**
  - Claude Code refetches tools on `list_changed`. A stdio server that exits is marked failed until `/mcp` Reconnect;
    `/mcp reconnect all` exists. Scopes resolve by name, so a local-scope `conciv-hub-dev` and a user-scope
    `conciv-hub` both load.
  - Codex starts servers once per session and ignores `list_changed`
    ([#4955](https://github.com/openai/codex/issues/4955), [#10105](https://github.com/openai/codex/issues/10105)).
    New tool schemas need a new Codex session.

### Recommendation

- **Register the dev hub beside the released one.** Use the name `conciv-hub-dev`, at Claude's local scope (this
  checkout only):
  `claude mcp add -s local conciv-hub-dev -- node <repo>/packages/cli/dist/bin.js mcp serve --agent claude`.
  - Leave `CONCIV_HOME` unset when the engine uses the default home. Otherwise pass the same value the released entry
    has, so both hubs see the same engines.
  - Codex: `codex mcp add conciv-hub-dev -- node <repo>/packages/cli/dist/bin.js mcp serve --agent codex`.
  - Both hubs are then live in one session. The released one is `mcp__conciv-hub__*` and the dev one is
    `mcp__conciv-hub-dev__*`.
- **Hub code edits.** Rebuild with `pnpm --filter @conciv/cli build`, or keep `turbo watch build --filter=@conciv/cli`
  running. Then use Claude's `/mcp` → Reconnect `conciv-hub-dev`.
  - Since the hub's tool set is fixed, a reconnect is all it needs.
  - To skip the reconnect, wrap the command in `npx mcpmon` watching `packages/cli/dist`. That is a contributor's
    choice, not a dependency.
- **Engine `/api/mcp` edits.** Keep `pnpm dev:watch` running, which rebuilds `backend-defaults`, and restart the dev
  server. The hub finds the new engine on its next call; no hub restart is needed.
  - With fixed hub descriptions (problem 3), nothing stale remains in the agent's tool list.
  - With mirrored descriptions, the agent keeps the old text until it reconnects.
- **What we add.** A short "Develop the hub" section in `packages/cli/README.md` with the two `mcp add` lines and the
  reconnect step. Nothing else.
  - No dev flag in the CLI, since product code has no code for tests or dev.
  - No checked-in `.mcp.json`, since it would prompt every contributor and pin an absolute path.
  - A root script would only wrap `claude mcp add`; add one only if contributors ask.
- **Risks.**
  - A dev hub that changes a tool's schema needs a new Codex session.
  - The built `dist` must be current. `turbo watch` covers that; a stale `dist` looks like a hub bug.
