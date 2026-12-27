# Tools without a page

CONCIV-275. An agent called `design_query({from: 'assets', ...})` — a tool that reads stored rows and touches no
browser page — through `execute_typescript` with neither `tab` nor `session`, and was refused with
`ai.NO_TAB: pass tab to execute_typescript; list_tabs lists the open tabs`. One dev server was running and
healthy; `list_tabs` answered `{"tabs":[],"unreachable":[]}`. The fix the error prescribed could not be followed:
with no page open there is no tab to pass, and the hub has no tool that lists sessions, so there is no `ses_...`
to pass either.

## Why

An agent working on a project is told to use conciv's tools instead of a scripted browser. The moment no page
happens to be open, every one of those tools refuses, including the ones that read the store, the logs or the
project's own files — and the refusal points at a page the agent cannot conjure. The agent's only way out is to
leave the product and read the filesystem, which is what happened. This change makes the tools reachable when they
can work, and makes the refusal, when a page is genuinely needed, say which dev server is running, where to open a
page, and what can be done without one.

## What is actually true today

- `list_tabs` did not lie. `listAllTabs` (`packages/cli/src/hub.ts:211`) fails with `NO_ENGINE_RUNNING` when no
  engine is reachable, so an empty `tabs` with an empty `unreachable` already means _an engine answered and no page
  is open_. It never says so: `readTabRows` (`packages/backend-defaults/src/engine/api/tab-rows.ts:78`) returns `[]`
  for a server with no page, and the server vanishes from the answer.
- Two running servers was not the cause. Two usable engines answer `TAB_NEEDED` (`hub.ts:262`), not `NO_TAB`.
- The refusal is not keyed on "no tab". It is keyed on **unnamed**: `outside: !named`, with
  `named = session !== undefined || browserTabId !== null` (`engine/api/call-session.ts:167-173`). An unnamed run
  gets `outsideRunCapabilities` (`engine/runtime/tool-catalog.ts:25`), which replaces `execute` with a throwing
  `noTab` on every capability that is not `direct: true` — page-driving, store-reading and log-reading alike.
- That blanket is deliberate: `docs/specs/conciv-mcp-hub.md:294-305` says an unnamed run "only lists tabs" because
  "it reads no page and changes nothing", and consent is asked on the first call that names a tab.
- Nothing pairs a tab with the dev server holding it. The hub's rows carry `root`, `project` and `branch`
  (`tab-rows.ts:92-99`), but the sandbox's own `browser_tabs.list` answers `{id, url, title, focused, visible}`
  (`protocol/src/schema/browser-tab.ts:49`) and names no server. A tab id is not scoped to its engine, which is why
  two dev servers on one root make every `--tab` call fail with "open in 2 running conciv dev servers".
- The engine can name the address of the app before any browser has ever connected: the vite bridge hands it
  `urls: () => viteUrls(server)` from `server.resolvedUrls` (`packages/unplugin/src/vite-bridge.ts:15`), and
  `core/vite.ts:217` already derives the allowed origins from it. The login banner's `Link:` line cannot help here —
  it exists only once a browser has asked, being built from `requester.origin` (`engine-login.ts:95`).

## Goals

- A run that names no tab reaches every tool that can work without a page.
- A tool that needs a page says so by asking for one, at the point it needs it.
- Every refusal names what is running, what is missing and what to do about it, with an address where one exists.
- An agent can tell, from one answer, which server holds which page and where to open a page if none is open.

## Non-goals

- A hub tool that lists sessions. Nothing needs to name a session to reach a pageless tool.
- A "read-only" tool property. Consent, not a new declaration, is what guards a pageless write.
- Opening a page on the agent's behalf.

## Anti-goals

- A second marker that a plugin author has to remember to keep truthful. The first one was `inTab`, and five of
  eight plugins had it wrong.
- A refusal that prescribes an action the caller cannot take. That is the defect in the report, and it must not
  reappear one layer down as "this tool requires a tab id" thrown where no tab exists.

## Approaches

Three were considered, in this order, and the first two were dropped in conversation.

1. **Refuse by the existing `inTab` option.** Smallest diff: `CodeCapability` carries `inTab`, the unnamed run
   refuses those capabilities and allows the rest. Dropped because `inTab` is not a description of the tool — the
   platform acts on it by _injecting_ a `tabId` into the tool's input schema, stripping it back off, resolving the
   tab behind the tool's back and passing it as `context.tab` (`runtime.ts:167-181`, `tool.ts:85-94`). The tool is
   served a field it never asked for, and the flag is a second thing to keep truthful. Two tools prove it cannot be
   right: `whiteboard_canvas_export` needs the canvas for `format: 'png'` and not for `'json'`, and the canvas tools
   wait on a session-keyed room, never a tab.
2. **The tool declares `tabId` in its own input, optional, and the platform still resolves a default.** Keeps the
   advance signal in `discover_tools` and changes no agent's habits. Dropped because an optional field that works
   when omitted does not state "this needs a page", and the resolution still happens behind the tool.
3. **Chosen: the tool asks, and the accessor is the gate.** A page tool declares `tabId` in its own input and
   resolves it through `tool.tab.get(input.tabId)`. No flag, no injection, no fallback to the tab the user last
   looked at. The field stays **optional**, which is not a weakening: required-ness is enforced by `get`, the only
   place holding the facts a refusal needs. A required field would make zod answer `tabId: Required` before `get`
   could name the server — the issue's own defect one layer down. What makes naming a tab payable is that the answer
   an agent reads first, the tab list, tells it which tab is its own and which server holds each one.

## Decisions

### D1. A page tool asks for its tab, and the accessor is the gate

- `Tool.Options.inTab` goes, with `inTabInputJsonSchema`, the strip in `placement`, and
  `toolErrors.IN_TAB_INPUT_NOT_OBJECT`, which exists only to police the injection.
- A tool that reaches a page declares `tabId` in its own input schema, optional, of the `BrowserTabId` type. It is
  optional so zod cannot answer before `get` does; `get` is where required-ness is enforced and the refusal raised.
- It resolves it with `tool.tab.get(input.tabId)`, on the call context beside `permission.assert`. There is one
  accessor, not two: a lenient variant's only honest caller was an in-page agent that could not name itself, and the
  call's own tab already serves it. `tabs.latest()`, the guess at the tab the user last looked at, is deleted.
- `tool.tab.get` also marks the tab as acted on, which `placed` does today (`tool.ts:92`) and which drives the
  widget's "an agent is acting here" state. A tool that only reads a tab says so by asking for it without acting;
  the two are separate calls, not one call with a flag.
- Deleting `tabs.latest()` changes behaviour for every caller that is not the page itself, which is the point and is
  worth stating. A turn the inbox wake starts (`index.ts:246`) and one the abandoned-run sweep ends
  (`chat-server.ts:407`) both carry `browserTabId: null`, as does a hub call that names a session but no tab. On the
  old path those reached whichever page the user was last looking at. They are now refused, with the refusal naming
  the open pages or the server, and the agent names a tab. Measured consequence: three `page.e2e` journeys were
  passing on that guess and had to name their tab — they drive the agent through the test kit's own rpc client,
  which is not a registered page, so `callerPage` answers null for them where a real panel's socket answers its tab.
- Measured caveat, found by running it: this holds for every tool the session is offered, and the `page_*` and
  `viewport_*` families are not offered at all when no page is open. `sessionToolDomain`
  (`engine/runtime/permission-cards.ts:103-114`) builds the tab ruleset from the open tabs, so with none open the
  ruleset is empty and every tool that asks for a tab falls to the base `deny *` and never enters the snapshot. An
  agent calling one reads `ReferenceError: 'external_page_route' is not defined`, not the refusal below. The
  structure predates this change — it was keyed on `options.inTab` and is now keyed on `asksForTab` — and the
  built-in `agent_*` tools, which the rules do offer, do reach the refusal. **Decided: a tool that asks for a tab is
  offered whether or not a page is open, and `get` does the gatekeeping.** An unreachable tool that answers
  `ReferenceError` is the same dead end this spec exists to remove. It widens nothing: every such tool asks for its
  tab before it does any work (`page`'s `invoke`, `tanstack`'s `execute`, `viewport`'s `set`), so a call with no page
  reaches `get` and is refused, and no page action becomes possible that was not before. With a page open those tools
  stay allowed without a card, which is the "act in the page the person is looking at" rule and does not change.
- What offering them costs, measured rather than feared: the page family now appears in the code-mode inventory the
  system prompt carries even with no page open. That inventory is capped — `summarize` runs on a 2,000-character
  budget (`core/codemode/catalog.ts:49`), inside which a tool gets a full listing with its summary and past which a
  namespace keeps only its line. The prompt does not grow by 43 descriptions. **But it is not free either, and the
  first claim written here — "the cost is ordering, not tokens" — was wrong.** Measured on the page plugin's own it
  test, with no page open, the prompt now reads `- page (44 tools, 10 shown)`, `- agent (4 tools, 1 shown)`,
  `- open (1 tool, none shown)`, `- server (6 tools, none shown)`, `- set (1 tool, none shown)`: the page family
  takes ten listings and three namespaces lose every one of theirs, so `server`'s six tools reach the agent as bare
  names. A pre-existing assertion guarded exactly this (`toContain('- open (1 tool)')`, green on main) and it is what
  caught it. The family stays offered — an agent that cannot see `page_click` cannot be told where to open a page,
  which is how `ReferenceError` reached a user.
- **Measured live, and this change is not what crowds them.** Against a running dev server, `tools/list`'s
  `execute_typescript` description is byte-identical with a page open and with none: `- page (44 tools, 10 shown)`
  and all thirteen other namespaces at `none shown`, `server`'s six and `whiteboard`'s twenty-two among them. The ten
  entries in `PINNED` (`plugins/page/src/tools.ts:26`) are subtracted from the budget before any competition
  (`catalog.ts:71-72`), so they crowd the rest out in every state, on this branch and on main. What this change moves
  is only the **session's** tool domain, which is what the chat agent's prompt is built from and where the page
  family used to vanish with no page open. Retuning `PINNED` is a separate question with no bearing on this one, and
  wants evidence about what agents reach for rather than taste.
- Where an agent is told a family needs a page, before it calls one: the inventory renders one line per namespace,
  `- <name> (N tools) // <description>` (`namespaceLine`, `core/codemode/catalog.ts:167`), and a tool's own summary
  is only the first line of its description. So the namespace line is the only carrier of the trait, and it is the
  right one — repeating it across 43 summaries would spend the budget on one sentence. `page` states it ("Each acts
  in one browser tab of the session; browser_tabs.list lists them") and `viewport` states it ("in their tab").
  A namespace that mixes both kinds cannot state it in one breath, which is a thing to write deliberately rather
  than discover: `tanstack` described only its three pageless tools and was silent about the thirteen that drive a
  page.
- Nothing is refused up front for want of a page. The unnamed run offers every capability; a tool that needs a page
  refuses from inside, through its own `get`. `whiteboard_canvas_export` asks inside its `png` branch and not its
  `json` branch, and the canvas tools keep asserting a room, which is the fact they actually wait on.

### D2. An unnamed run is consented like a named one

`admitHub` gates consent with `named && kind === 'act'` (`call-session.ts:173-174`). The `named` term goes:
`allow: kind === 'act' ? allow : allowed`. Consent follows the call, not the tab. The reason an unnamed run needed
no card was that it could do nothing, and D1 ends that — a pageless tool can write. `admitOutside` already runs
with `browserTabId: null` for a session-named call, so the null-tab path is not new.

### D3. The tab list says which tab is yours and which server holds it

- `BrowserTab` grows the server that holds it: its root and the address to open it at. The list already carries
  `focusedTabId`; it gains the caller's own tab the same way, so an in-page agent can name itself rather than
  guessing from `focused`, which is about where the user is looking.
- The hub's `list_tabs` grows `servers`: every dev server it reached, with root, project and branch where known,
  the address from the vite bridge, and the count of pages and unauthorized pages. A server with no page open is
  listed, so "no page is open" stops looking like "nothing is running". A server the hub could not reach stays in
  `unreachable` with its reason.
- With a tab naming its server and a server naming its address, two dev servers on one root stop being fatal: the
  caller can pair them itself.

### D4. Every refusal says what is running and what to do

`tool.tab.get` fails differently for the two cases that want opposite things from the agent, and the error says
which:

- **A tab was named and is not open** — `TAB_NOT_OPEN`, as today.
- **No id was given** — name one of these tabs, listing them.
- **No page is open at all** — this dev server is running, at this root; open the app at this address; then call
  the tab list and name the tab. And: a tool that needs no page already runs in this run.
- **A page is open but unauthorized** — the `TAB_NOT_AUTHORIZED` fix line verbatim.

`aiErrors.NO_TAB`'s current text — "pass tab to execute_typescript; list_tabs lists the open tabs" — is replaced by
these. The same sentences serve the hub's answer, from one exported constant, so the two cannot drift.

### D5. Which tools ask for a page

From a read of all 99 tools across 8 plugins (lane `intab`, evidence in each row of its survey):

- **`page`**: 43 of 44 operations pass `tabId: tool.tab.id` into `connection.run` (`page/src/tools.ts:86-94`).
  `page_changes` reads the session journal (`tools.ts:159`) and asks for nothing.
- **`tanstack`**: the 13 page operations go through `page.operate` (`tools.ts:115-122`). `build_errors`,
  `route_manifest` and `server_fn_trace` read the dev server, a generated file and an engine buffer.
- **`viewport`**: `viewport_set` resizes the user's own tab (`viewport/src/tools.ts:62`).
- **`design`**: only `design_check`. `design_get` probes the route and already warns and measures `/` without one
  (`design-get.ts:113-120`); `design_status`, `design_query` and `design_components` read the store.
- **`recorder`**: `recording_start` fails `NO_PAGE_CLIENT` when no page attaches within 5s (`tools.ts:47-50`);
  `stop`, `pull` and `get` read the engine-side ring and the saved recording.
- **`whiteboard`**: the canvas tools need the open canvas panel, which they wait for as a session-keyed room, never
  a tab (`canvas-tools.ts:103`, `:146-162`). They ask for a room, not a tab. `whiteboard_canvas_export` asks for one
  only in its `png` branch (`canvas-tools.ts:305-308`).
- **`test-runner`** and **`ios`**: none. A simulator is not a browser page.

One defect the survey found, fixed here because the input change lands on it: **`design_check` resolves a page that
is never the call's.** `design/src/check/page.ts:47-51` takes the _first_ tab `ctx.browserTabs.list()` returns, so
with two pages open it measures whichever the engine lists first, wherever the call came from. It takes `tabId` in
its input like every other page tool.

## Left to the builder

- Where `ctx.tab` lives in the plugin API beside `ctx.browserTabs`, and whether `browserTabs.byId` survives as its
  primitive or is replaced by it.
- The shape of the server a tab names: whether a tab carries the server inline or an id into `servers`.
- Whether `tabId` is spelled the same in all ~60 inputs through a shared schema piece, or written out
  per tool.
