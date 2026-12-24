# Tools without a page

CONCIV-275. An agent called `design_query({from: 'assets', ...})` — a tool that reads stored rows and needs no
browser page — through `execute_typescript` with neither `tab` nor `session`, and was refused with
`ai.NO_TAB: pass tab to execute_typescript; list_tabs lists the open tabs`. One dev server was running and
healthy; `list_tabs` answered `{"tabs":[],"unreachable":[]}`. Following the fix the error prescribed was
impossible: with no page open there is no tab to pass, and the hub has no tool that lists sessions, so there is
no `ses_...` to pass either.

## What is actually true today

- `list_tabs` did not lie. `listAllTabs` (`packages/cli/src/hub.ts:211`) fails with `NO_ENGINE_RUNNING` when no
  engine is reachable, so an empty `tabs` with an empty `unreachable` already means _an engine answered and no
  page is open_. It just never says so: `readTabRows` (`packages/backend-defaults/src/engine/api/tab-rows.ts:78`)
  returns `[]` for a server with no page, and the server vanishes from the answer.
- Two running servers was not the cause. Two usable engines answer `TAB_NEEDED` (`hub.ts:262`), not `NO_TAB`.
  Exactly one engine was picked and that engine refused.
- The refusal is not keyed on "no tab". It is keyed on **unnamed**: `outside: !named`, with
  `named = session !== undefined || browserTabId !== null` (`engine/api/call-session.ts:167-173`). An unnamed run
  gets `outsideRunCapabilities` (`engine/runtime/tool-catalog.ts:25`), which replaces `execute` with a throwing
  `noTab` on every capability that is not `direct: true` — page-driving, store-reading and log-reading alike.
- That blanket is deliberate: `docs/specs/conciv-mcp-hub.md:294-305` says an unnamed run "only lists tabs"
  because "it reads no page and changes nothing", and consent is asked on the first call that names a tab.

So the product has no way to reach a pageless tool while no page is open, and the refusal describes a condition
("you did not pass a tab") that is not the one it checked ("this run names neither tab nor session").

## Decisions

### D1. `inTab` is the declaration, and it is the only thing refused

`Tool.Options.inTab` (`packages/protocol/src/schema/tool.ts:52-62`) already means "this tool runs in a browser
tab": the platform resolves the tab, puts it on `context.tab`, and fails the call when there is none. That is
exactly the property an unnamed run must refuse, so nothing new is invented to carry it.

- `CodeCapability` grows `inTab?: true` beside `direct` and `pinned`; `codeModeCapabilities`
  (`packages/backend-defaults/src/code-mode.ts:193`) sets it from `tool.options?.inTab`, which it already holds.
- `outsideRunCapabilities` refuses a capability when, and only when, it is declared `inTab`. Every other
  capability runs, with the session scope the unnamed run already resolves (`deps.sessionFor(null, nativeId)`),
  through the same `withPluginTools(sessionId, …, null)` path a session-named run uses.
- The built-in sandbox context stops lying too: `OUTSIDE_TOOL_CONTEXT` keeps `askUi` refusing, because asking
  the user happens in the panel of a page, and lets `queryLogs` and `setLogLevel` through, because neither
  touches a page.

### D2. An unnamed run is consented like a named one

`admitHub` gates consent with `named && kind === 'act'`. The `named` term goes: `allow: kind === 'act' ? allow :
allowed`. Consent follows the call, not the tab — the reason the unnamed run needed no card was that it could do
nothing, and that stops being true here. `admitOutside` already runs with `browserTabId: null` for a
session-named call, so the null-tab path is not new.

### D3. The refusal says what is running, what is missing, and what to do

`aiErrors.NO_TAB` becomes parametrised and is thrown by the engine, which knows its own facts: its root, the
pages open on it, and the pages waiting to be authorized. It states, in one sentence each:

- that this dev server is running, and its root;
- that no page of it is open — or that its only pages are unauthorized, carrying the `TAB_NOT_AUTHORIZED` fix
  line verbatim;
- what to do: open the app in a browser (the dev server's terminal prints the `Link:` line), then call
  `list_tabs` and pass the tab;
- that tools which need no page already run in this run, so a pageless call needs none of the above.

It no longer says "pass tab to execute_typescript" as though the caller forgot an argument.

### D4. `list_tabs` names the servers it reached

`TabsListing` grows `servers`, filled from the hub's own `engines.usable` (`hub.ts:166`), each with root,
project and branch and the count of pages and unauthorized pages it holds. With a server up and no page open the
answer reads `{"tabs":[],"servers":[{"root":"…","pages":0}],"unreachable":[]}`, and carries the same guidance as
D3 when `tabs` is empty and `servers` is not. "No page is open" and "nothing is running" stop looking alike.

### D5. Every tool's declaration is made truthful

The split is only as honest as the declarations, and today they are not. `page`, `tanstack` and `viewport`
declare `inTab`; `design`, `recorder`, `whiteboard`, `test-runner` and `ios` declare none, though `design_get`
and `design_check` read a live page through their reader and `recorder` records one. Every plugin tool and every
built-in sandbox tool is read for whether it reaches a page, and the ones that do declare `inTab: true`. A tool
that reaches a page without declaring it would be offered to a pageless run and fail inside itself, which is the
defect this change would otherwise introduce.

## Not in scope

- No hub tool that lists sessions. D1 removes the need to name one.
- No "read-only" declaration. Consent (D2) is what guards a pageless write, not a new tool property.
