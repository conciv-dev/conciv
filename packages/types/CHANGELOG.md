# @conciv/protocol

## 0.0.27

### Patch Changes

- [#2013](https://github.com/conciv-dev/conciv/pull/2013) [`556a9a4`](https://github.com/conciv-dev/conciv/commit/556a9a4111ff6a3a96d4b5059730d4f8bf5ca29e) Thanks [@omridevk](https://github.com/omridevk)! - Allow callers to pass an abort signal to `minDelay` so cancelled plugin listings release their display timers immediately.

- [#1979](https://github.com/conciv-dev/conciv/pull/1979) [`2bc0f19`](https://github.com/conciv-dev/conciv/commit/2bc0f199766d7ec0720880668a934d9f50d47981) Thanks [@omridevk](https://github.com/omridevk)! - parseRetention returns a plain `{ok, value}` or `{ok, error}` result instead of an Effect Result.

- [#1965](https://github.com/conciv-dev/conciv/pull/1965) [`4f62403`](https://github.com/conciv-dev/conciv/commit/4f62403cf518cbba56ee42fb281289e63a568fe9) Thanks [@omridevk](https://github.com/omridevk)! - The engine emits `conciv.message-received` on the chat stream once the user message is in the transcript.
  If the receipt goes missing, `ChatSession` checks the transcript before returning the message. Reloading
  the same tab can recover an interrupted send ahead of any new draft. A later run error leaves a delivered
  question in the conversation.

  A same-page refusal returns the original files even when the stored copy could not keep them.
  Embedders need `ChatSession` for recovery across reloads.

- Updated dependencies [[`e697dd3`](https://github.com/conciv-dev/conciv/commit/e697dd354b76febb37065d5c9fcf111ed6ee9262), [`556a9a4`](https://github.com/conciv-dev/conciv/commit/556a9a4111ff6a3a96d4b5059730d4f8bf5ca29e), [`b8a0705`](https://github.com/conciv-dev/conciv/commit/b8a0705efd9cb9b144ca916e7bb1747255ede98c), [`ea5cac7`](https://github.com/conciv-dev/conciv/commit/ea5cac7261d13ffb4d2792b2d1c9aa7ee5b5ee6b), [`5d991ff`](https://github.com/conciv-dev/conciv/commit/5d991ffa72b05ba338f99f8bbd1847cb9c0d2adc)]:
  - @conciv/errors@0.0.27

## 0.0.26

### Patch Changes

- [#1695](https://github.com/conciv-dev/conciv/pull/1695) [`edd5800`](https://github.com/conciv-dev/conciv/commit/edd580062f540409dc483a5096961955e9399b98) Thanks [@omridevk](https://github.com/omridevk)! - A code run tells you what it is doing while it runs. The render-time fold that already re-attaches a program's calls as child rows now also hands the run's console lines and status to the call that ran it, and the code-run card reads them back as a transcript: one chronological stream of console lines and external calls, each stamped, each call carrying its status and duration, a call placed at its start so no settled row ever moves. The header counts lines and calls on its right edge and names failures, so a collapsed card cannot hide a broken run, and a run the user stopped says `cancelled` where a finished one says `ok`. The script folds below the feed. Rows append into a bounded viewport that follows the newest line while the run is live and releases the moment the reader scrolls away. The chat kit grows the `Transcript` parts the card composes, reusing the kit's own follow-the-newest-line behaviour.

- [#1718](https://github.com/conciv-dev/conciv/pull/1718) [`6ae8d11`](https://github.com/conciv-dev/conciv/commit/6ae8d11a2bce507dcfbc06d8ac0571cba28461e0) Thanks [@omridevk](https://github.com/omridevk)! - A plugin says which MCP servers its agents need. `ctx.mcp` is opencode's MCP domain, ported: `transform` over an
  `McpEditor` (`list`, `get`, `set`, `update`, `remove`), plus `reload` and `list`, with `Mcp.ServerConfig` the tagged
  union of a local and a remote server in `@conciv/protocol/schema/mcp`. conciv holds no MCP connection of its own, so a
  declared server is passed through to the agent CLI's own `--mcp-config` beside `conciv`, which keeps
  `--strict-mcp-config`: an agent gets conciv's server plus what plugins declare, never a person's whole MCP
  configuration. `set` writes only when the name is free, so the first declaration of a name wins and an entry someone
  declared themselves — a `disabled` one included — stands, and `conciv` is reserved. A name is checked before it is
  used anywhere, `get` and `list` hand out copies so only `update` can change an entry, and an edit is checked the same
  way a declaration is. No configuration reaches a command line: both paths write a `0600` file per launch in the system temp
  directory and pass `--mcp-config <path>`, released when the run ends or when the terminal exits
  (`TtyCommand.files`), which also takes conciv's own session-id header out of argv. Claude Code is the only harness
  that carries declared servers today; a turn on another harness logs a warning naming the servers it dropped. Because a
  CLI keys a saved MCP authorization by a server's name and headers together, a server it cannot authorize yields no
  tool and no error, so the engine now reads the agent's own tool list at the start of each run and fails the run with
  `ai.MCP_SERVER_MISSING` when a declared server contributed none.

- [#1566](https://github.com/conciv-dev/conciv/pull/1566) [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33) Thanks [@omridevk](https://github.com/omridevk)! - Each outside agent runs in its own conciv session. `conciv mcp serve` sends a harness session id on every call it forwards: the one the call's `_meta` carries (Codex's `x-codex-turn-metadata.session_id`, opencode's `ai.opencode/sessionID`), else the agent's session env variable (`CLAUDE_CODE_SESSION_ID`), else one id the hub process makes at start-up, so Codex and opencode no longer share one anonymous session. A harness init's `hub` gains `sessionMeta`, the reader of a call's `_meta`; Codex declares `sessionEnv: 'CODEX_THREAD_ID'` and opencode `sessionEnv: 'OPENCODE_SESSION_ID'`. `conciv tools` run inside an agent (its shell env variable set, no `CONCIV_SESSION_ID`) calls as that agent from outside and sends its session id, so it runs in the agent's own session; a plain terminal is unchanged. `makeRpcClient` takes a `context`, the default oRPC client context of every call, and sends each call's context as headers through the same `callHeaders` the widget uses; `RpcClientContext` gains `concivOrigin`, `concivClient` and `concivHarnessSessionId`. The header that carries an agent's own session id is renamed from `x-conciv-claude-session-id` to `x-conciv-harness-session-id` (`CONCIV_HARNESS_SESSION_HEADER`), since every agent sends one.

- [#1566](https://github.com/conciv-dev/conciv/pull/1566) [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33) Thanks [@omridevk](https://github.com/omridevk)! - `BrowserTabId` moves to `@conciv/types/chat-types` as a branded id, with `createBrowserTabId()` and the `x-conciv-browser-tab-id` header name `CONCIV_BROWSER_TAB_HEADER`. `@conciv/protocol/schema/browser-tab` and `@conciv/protocol/schema/rpc` no longer export it.

- [#1566](https://github.com/conciv-dev/conciv/pull/1566) [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33) Thanks [@omridevk](https://github.com/omridevk)! - A tool call carries the browser tab it was sent from: `Tool.Caller`, `Tool.Context`, `ToolRequest` and `Tool.Snapshot.execute`'s input gain `browserTabId: BrowserTabId | null`, copied wherever the caller's `origin`, `client` and `clientSession` are, and kept on a job's recovery caller (a saved row without it reads `null`).

- [#1397](https://github.com/conciv-dev/conciv/pull/1397) [`f1aa74c`](https://github.com/conciv-dev/conciv/commit/f1aa74c697d6958481cdd0d69240faa67c54d4f2) Thanks [@omridevk](https://github.com/omridevk)! - A Code Mode program's calls are now one activity row the job owns (`code-mode.calls`, id `codemode-<job>`), folded from the program's events by one pure machine and kept in the chat's activity store, so a handed-off program shows the same calls live, after `wait_jobs` and after a reload. Every `execute_typescript` result names its job; the row is linked to its card by Claude Code's call id or by the job its result names, never by stream order. The card looks as before.

- [#1353](https://github.com/conciv-dev/conciv/pull/1353) [`8e83a4d`](https://github.com/conciv-dev/conciv/commit/8e83a4db884df9b7a522db926d9fbe0ef26bff01) Thanks [@omridevk](https://github.com/omridevk)! - An outside agent's call is admitted once: a hub call with a tab needs that tab open and asks the user's Allow to act in it; with no tab it runs in the agent's own session when its session id came with it, else outside any tab. A background job is delivered by its owner: one a hub agent started is returned to that agent's `wait_jobs` and never posted in the chat (`ctx.job.deliver`); the owner is the agent in its own session when it forwards a session id (two Claude Code sessions in one tab each read only their own jobs; `Tool.Context.clientSession`, `caller.clientSession`). The agent still reads its jobs with `wait_jobs` after the user closed the tab (`list_tabs` with that tab answers it with `state: 'closed'`; acts there are still refused as not open), and a finished job its agent leaves unread is dropped after 10 minutes. One tool that cannot be offered (an invalid definition, an unreadable schema, a name the sandbox cannot bind) is left out of the tool list on its own, told to the agent by `discover_tools` and by a call of its name, and logged once with its declared error; every other tool still lists and runs. The in-chat `execute_typescript` refuses a `tab` other than its own session with `ai.TAB_NOT_YOURS` instead of ignoring it. Direct tools over MCP take `{tab?, input}`. The test utilities' `Outside` takes `{waitJob: true}` to follow a handed-off job to its result. The guide `conciv init` writes and the conciv skill name the `conciv` MCP tools first and keep the CLI as the fallback.

- [#1330](https://github.com/conciv-dev/conciv/pull/1330) [`680c33c`](https://github.com/conciv-dev/conciv/commit/680c33c7ba9561604028c77014fb1fbbe7b1d55c) Thanks [@omridevk](https://github.com/omridevk)! - The engine and widget log levels are `error` by default instead of `off`, and a level set with `conciv logs level` (`logs.setLevel`) is saved in the engine's database, so it outlives a restart. At start the level is, first found: `CONCIV_LOG_LEVEL`, the saved level, the config's `logLevel`, then `error`. The engine and widget levels are saved separately.

- [#1330](https://github.com/conciv-dev/conciv/pull/1330) [`680c33c`](https://github.com/conciv-dev/conciv/commit/680c33c7ba9561604028c77014fb1fbbe7b1d55c) Thanks [@omridevk](https://github.com/omridevk)! - Every conciv logger defaults to `error`: the engine, the widget, the CLI's own diagnostics, the dev server's host log, the Next.js widget and the page-side mount logger. `readLogLevel` in `@conciv/types/config-types` holds the one fallback; `createConciv`, `mountConciv`, `startConcivWidget` and the Vite hook take their level from it instead of their own `off`.

- [#1405](https://github.com/conciv-dev/conciv/pull/1405) [`0a7cf3b`](https://github.com/conciv-dev/conciv/commit/0a7cf3bd9290909f02ed994a4f3540a66ab09dcb) Thanks [@omridevk](https://github.com/omridevk)! - No loader flash: `minDelay(work)` in `@conciv/client` and `MIN_DELAY = {ms: 300, minMs: 500}` in `@conciv/types` (both re-exported from `@conciv/frontend-plugin-api`) settle work that finishes within 300ms at once, and anything slower no earlier than 800ms after it started. The engine query utils wrap a query's first load and every mutation in it, plugin bundle loads go through it, and the router's `defaultPendingMs`/`defaultPendingMinMs` read the same constant. The kit `Loader` (and so a busy button) stays hidden for the first 300ms through the `--chat-show-delay` token and the `anim-show-delayed` shortcut. The recorder waits for its recording and player through Suspense instead of its own loading branches. Plugins get `ctx.ui.Loading({title})`, a whole loading state (a small spinner above the title) that shows nothing for the first 300ms; the recorder, the terminal, the TanStack devtools and the shell's own loading states use it, so their titles no longer flash either.

- [#1241](https://github.com/conciv-dev/conciv/pull/1241) [`9bba78e`](https://github.com/conciv-dev/conciv/commit/9bba78e540ece77afa552cc549e4ed5dfabe9deb) Thanks [@omridevk](https://github.com/omridevk)! - conciv needs Node 22.19 or later. Effect 4.1 and undici 8 declare `>=22.19.0`, so every published package now declares that floor in `engines.node`. The page plugin uses js-beautify 1.15, whose dependencies install on every Node 22.19+ release; js-beautify 2 pulled `nopt` and `abbrev` that refuse Node 22.19 to 22.22.1 and 24.0 to 24.14.

- [#1373](https://github.com/conciv-dev/conciv/pull/1373) [`15c851a`](https://github.com/conciv-dev/conciv/commit/15c851add6071aab439073dd36c6d2a5cddc0f41) Thanks [@omridevk](https://github.com/omridevk)! - An outside agent's call no longer runs as the panel's own run. The engine sends a `conciv.outside-call` event when the call starts and ends (its agent, its run id, and how it ended), and `chat.stop` with the call's run id stops that call only. The panel shows the call in a strip above the composer (the agent, its step, a timer and its own Stop), the composer stays free, and no reply is announced for it. Plugins read it as `SessionRun.outside()`. The page plugin's agent effect now lasts the whole outside call, one steady glow and cursor, instead of fading between its actions.

- [#1566](https://github.com/conciv-dev/conciv/pull/1566) [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33) Thanks [@omridevk](https://github.com/omridevk)! - The in-page agent's tools (`agent_snapshot`, `agent_act`, `agent_query`, `agent_history`) act on the page the call names, else the call's own page, else the visible page focused last, whatever chat that page shows, and raise the page's acting notice like every other page tool. Page tools are allowed whenever the page they will act on can exist, so a chat turn sent from no page can still run a page tool that names its page. An outside agent's Always covers that one agent on that one page. A browser tab id is `tab_` and a real UUID (plus `.`-joined child UUIDs); an id of only hyphens is refused.

- [#1587](https://github.com/conciv-dev/conciv/pull/1587) [`968dea8`](https://github.com/conciv-dev/conciv/commit/968dea89cff6c10d43cdc80be38210d404a378ba) Thanks [@omridevk](https://github.com/omridevk)! - A page registers itself with the engine when its socket connects. A connection is made with its page and keeps it for
  its whole life: `EngineConnection.present` is gone, and `makeBrowserEngineConnection` / `browserClient` take a `page`
  source instead. The socket's trust frame carries the whole page (`id, url, title, focused, visible`) and its `token` is optional, so a
  connection that holds none sends no `token` key instead of an empty string, the engine shows
  it while that socket is trusted and closes it when the socket goes, and a reconnect's new socket rebinds the page to
  itself, closing no socket and ending no page. `tabs.open`, the request the engine never
  answered, and the widget's reopen loop for it are gone, so a reload no longer logs a failed request. A call's page is
  the page its socket shows: the `x-conciv-browser-tab-id` header and the client's `tab` option are gone, and an
  outside caller still names the page it acts on in the call's input. `tabs.state` takes `{tab}` and is accepted only
  from the socket that holds that page, and `tab.NOT_REPORTED` is the error the widget reports when that write is refused. `connectionId` leaves the page, its events and its row.

- [#1447](https://github.com/conciv-dev/conciv/pull/1447) [`2c12a2b`](https://github.com/conciv-dev/conciv/commit/2c12a2bdd69de74e98108b0b585ef9825326437e) Thanks [@omridevk](https://github.com/omridevk)! - Every permission ask is saved in the thread as TanStack's `sandbox.approval` row, and the chat reads asks and answers from those rows: a reload shows what is still waiting and how each call was answered, and an allowed call reads `allowed` or `allowed always`. A plugin tool asks through its own call (`tool.permission.assert`), and a CLI's ask names the tool call it is for, so the answer lands on that call. An ask that ends unanswered (its run stopped, or the engine restarted) reads cancelled. Claude Code now waits past 5 minutes for an answer. The `approval-requested` and `approval-settled` chat events and hydrate's `pendingApprovals` are gone.

- [#1624](https://github.com/conciv-dev/conciv/pull/1624) [`3e964a9`](https://github.com/conciv-dev/conciv/commit/3e964a9813785792d7bf006660c841d4c79d6fa0) Thanks [@omridevk](https://github.com/omridevk)! - A user preference is declared once, in a file for its area, and read by key. `@conciv/types` holds the declarations and derives the key union, the key guard, the layer decode and each key's type from them; `@conciv/client` reads a key out of ordered layers with `latest`; the widget decodes each layer once and asks for the field it needs.

- [#1459](https://github.com/conciv-dev/conciv/pull/1459) [`5f39942`](https://github.com/conciv-dev/conciv/commit/5f399427ed22800a698902da103605455f2104f7) Thanks [@omridevk](https://github.com/omridevk)! - Under a test config that sets CONCIV_TEST, MIN_DELAY keeps its 300 ms show delay and drops its 500 ms minimum hold, so minDelay and the router's pending pane read one value and nothing else checks for tests.

- [#1249](https://github.com/conciv-dev/conciv/pull/1249) [`a309177`](https://github.com/conciv-dev/conciv/commit/a3091775af2f9b58660b51ae0baaa4cfdd8f66e0) Thanks [@omridevk](https://github.com/omridevk)! - Every package declares `sideEffects`: `false`, or the narrowest list of files that run something at load (CSS, worker and CLI entries, the Next.js widget start, the mascot's GSAP plugin registration, the page plugin's hot-update listener, the engine's module digest probe), so bundlers drop the modules a host does not use. Error catalogs and pure factories carry `@__PURE__` / `@__NO_SIDE_EFFECTS__` annotations.

- [#1437](https://github.com/conciv-dev/conciv/pull/1437) [`ffe229e`](https://github.com/conciv-dev/conciv/commit/ffe229efd8199f143d00246607a13024e1f31cac) Thanks [@omridevk](https://github.com/omridevk)! - `@conciv/types/state-types` holds only `CONCIV_STATE_DIR`, with no Node import, so a browser bundle can name the state dir. The Node helpers that create it, `concivStateDir` and `createConcivStateDir`, move to `@conciv/home/state-dir`, and `engine-trust` and `migration-lock` move from `@conciv/types` to `@conciv/home` too: `@conciv/types` holds wire types only.

- [#1362](https://github.com/conciv-dev/conciv/pull/1362) [`f7a7b7e`](https://github.com/conciv-dev/conciv/commit/f7a7b7e545dfd83a531552031243b9c53ee85df1) Thanks [@omridevk](https://github.com/omridevk)! - TanStack AI moves to 1.11 (`@tanstack/ai` 1.11.0, `ai-sandbox` 1.7.0, `ai-client` 1.4.0, `ai-persistence` 1.2.0, `ai-code-mode` 1.2.0, `ai-solid` 1.3.0, the Claude Code, Codex, opencode and ACP adapters, `ai-mcp` 1.3.3). The `sandbox.status` activity row that TanStack now sends at the start of every turn is dropped by the engine, so it is never sent, stored or drawn. The chat makes no turn for any other activity row, such as the `sandbox.approval` row the opencode adapter sends when opencode asks, so the thread looks as it did.

- [#1674](https://github.com/conciv-dev/conciv/pull/1674) [`ab99762`](https://github.com/conciv-dev/conciv/commit/ab99762b4b51e37cb517c51f3e65a78bb1c25068) Thanks [@omridevk](https://github.com/omridevk)! - The `^C` beside the Stop button used to be a hardcoded string that no key answered: pressing Ctrl+C did nothing, and Escape was the only key that stopped a run. Stopping the run is now a real shortcut, `Stop the run`, bound to `Control+C` by default and rebindable in Settings › Shortcuts like every other one. It fires while focus is in the composer, only while a run is in flight, and goes through the same cancel path as the Stop button and Escape. With text selected it copies and does not stop. The key beside Stop is now rendered from the current binding, so it can never name a key that does not work, and shows nothing once the binding is cleared; the kit's own styled composer, which has no preferences to read, shows no hint instead of a key it cannot know. The composer context now publishes the `form` element `Composer.Root` renders (`useComposerContext().element()`), so anything inside a composer can scope a key to that one composer rather than to the whole document.

- [#1317](https://github.com/conciv-dev/conciv/pull/1317) [`c365881`](https://github.com/conciv-dev/conciv/commit/c3658815bab141b76f6928c6263793946231bdaa) Thanks [@omridevk](https://github.com/omridevk)! - The widget's own components join an agent layer ported from ui-sdk: every kit component registers itself, and agents
  read and change the widget through the engine's `agent_snapshot`, `agent_act`, `agent_query` and `agent_history`
  tools. Steps marked `data-agent-confirm` ask the person on the approval card, and a person's changes reach the chat
  agent's next turn.

  The agent sees ui-sdk's component and action names, with `PasswordInput`, `CheckboxGroup` and `TextArea` as ui-sdk's
  components. Change details carry `canceled` and `event`, and commit callbacks get `{reason, source, event?}`. A throw
  from an app's change callback fails the agent's step. A message the agent submits through the composer shows "Sent by
  the agent" on its prompt row, and Stop marks the calls it ended as cancelled in the trace.

- [#1346](https://github.com/conciv-dev/conciv/pull/1346) [`573a2f2`](https://github.com/conciv-dev/conciv/commit/573a2f2361f8211c418545235e6516471a83be7d) Thanks [@omridevk](https://github.com/omridevk)! - The widget handle reaches its own widget. `createConciv()` now returns `{mount, unmount, rpc}`: `rpc(Panel)` gives
  `open()`, `close()` and `toggle()`, and `rpc(Engine)` gives `rebind({apiBase})` (`Panel` and `Engine` are exported
  from `@conciv/app`, their interfaces from `@conciv/protocol/widget`). Each call returns a promise that waits while the
  widget mounts, rejects `widget.NOT_MOUNTED` before `mount()`, and rejects `widget.UNMOUNTED` when `unmount()` comes
  first; a rebind of a widget bound to no engine rejects `widget.NO_ENGINE_TO_REBIND`. Two widgets on one page no longer
  act on each other's commands. The window command bus (`createEventBus`, `createEventBusClient`, `PANEL_PLUGIN_ID`,
  `PanelCommandEventMap` in `@conciv/types/event-bus`) and the `conciv:rebind` event are gone; the events the widget
  reports to its host stay. `@conciv/plugin-ios`'s `builtins` takes the handle's `rpc`, and a native pick closes the
  panel before it starts.

- [#1406](https://github.com/conciv-dev/conciv/pull/1406) [`1ce9494`](https://github.com/conciv-dev/conciv/commit/1ce9494c225eef16865aab70bc254b404fe6c05f) Thanks [@omridevk](https://github.com/omridevk)! - A named widget's navigation history lives in the engine's database, keyed by the widget id and the browser tab id; the tab keeps only its id in `sessionStorage`. After a reload the widget shows nothing until the engine has answered, then opens on the screen and the back stack it left; when the engine does not trust the browser or the read fails, it opens where it starts and a later read does not move it. A tab opened from another (a duplicate or a popup) gets a derived id, `<original id>.<new segment>`, and starts from the original's history. Only the last page to read a tab's history writes it, so a late write from the page before a reload never overwrites the reloaded page. The engine forgets a tab's history after it goes unseen for `historyRetention` (new config option, default `30d`) and keeps at most 200 tabs per widget. New rpc procedures `history.read` and `history.append`; the TanStack plugin's tab ids accept derived ids.

- [#1566](https://github.com/conciv-dev/conciv/pull/1566) [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33) Thanks [@omridevk](https://github.com/omridevk)! - Conciv's request headers now take the `x-` prefix: `x-conciv-session-id`, `x-conciv-harness-session-id`, `x-conciv-origin` and `x-conciv-client`.
- Updated dependencies [[`47c3964`](https://github.com/conciv-dev/conciv/commit/47c3964949144487b7c222509a89f30fbc4ece33), [`6ae8d11`](https://github.com/conciv-dev/conciv/commit/6ae8d11a2bce507dcfbc06d8ac0571cba28461e0), [`5964065`](https://github.com/conciv-dev/conciv/commit/5964065162b0d518191040f8e7c5f33778ab3034), [`b6b8632`](https://github.com/conciv-dev/conciv/commit/b6b86321323217f9d53aa6b24eb30f452f2f36fd), [`d61feb6`](https://github.com/conciv-dev/conciv/commit/d61feb60ab55ef7a10b155bbaecdea01ffa84d3f), [`8475d65`](https://github.com/conciv-dev/conciv/commit/8475d6554abbacd5571d8048214d443238ad49b5), [`5dcbce8`](https://github.com/conciv-dev/conciv/commit/5dcbce875ed344a62f155c4a5fb05515607f8faa), [`871671a`](https://github.com/conciv-dev/conciv/commit/871671abea56d7d9599d2fcb94381cf18dd7b209), [`88c126a`](https://github.com/conciv-dev/conciv/commit/88c126afc5ad556573f4e5fa05ec37edebb3bca4), [`8e83a4d`](https://github.com/conciv-dev/conciv/commit/8e83a4db884df9b7a522db926d9fbe0ef26bff01), [`17d57f6`](https://github.com/conciv-dev/conciv/commit/17d57f6c2f1375ed36bb9798e7945a1a703789e7), [`e189130`](https://github.com/conciv-dev/conciv/commit/e189130cf7634678e953a6404420c46bd8727f16), [`f7f722b`](https://github.com/conciv-dev/conciv/commit/f7f722b264979cadd09d739907f2d8a2c37a417d), [`17d57f6`](https://github.com/conciv-dev/conciv/commit/17d57f6c2f1375ed36bb9798e7945a1a703789e7), [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33), [`9bba78e`](https://github.com/conciv-dev/conciv/commit/9bba78e540ece77afa552cc549e4ed5dfabe9deb), [`d041978`](https://github.com/conciv-dev/conciv/commit/d041978c739497ba6920756bb7be466b6bd07589), [`968dea8`](https://github.com/conciv-dev/conciv/commit/968dea89cff6c10d43cdc80be38210d404a378ba), [`59acc19`](https://github.com/conciv-dev/conciv/commit/59acc195544192991252a8e07b5d6f07b639ee72), [`90a666f`](https://github.com/conciv-dev/conciv/commit/90a666feee0f0143ffe7fd326a49cde27ac0e576), [`1e78b33`](https://github.com/conciv-dev/conciv/commit/1e78b3371a2445c01dc75e3a0d76f132df3b3150), [`d5a802b`](https://github.com/conciv-dev/conciv/commit/d5a802b6ca463e28aecd19712204def32603e8f5), [`038aca6`](https://github.com/conciv-dev/conciv/commit/038aca67adec7ddeae71d0dc52c406068586d451), [`fc81af0`](https://github.com/conciv-dev/conciv/commit/fc81af0f015246fbd1c434b088f9181bfd7675d8), [`1030ed4`](https://github.com/conciv-dev/conciv/commit/1030ed45536bde229d4bb86307d526a5a7cc7a2e), [`680c33c`](https://github.com/conciv-dev/conciv/commit/680c33c7ba9561604028c77014fb1fbbe7b1d55c), [`a309177`](https://github.com/conciv-dev/conciv/commit/a3091775af2f9b58660b51ae0baaa4cfdd8f66e0), [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33), [`279827c`](https://github.com/conciv-dev/conciv/commit/279827c5c86113e07fb769cb8820c1e683cb2118), [`02e03ac`](https://github.com/conciv-dev/conciv/commit/02e03ace7f819f3456403187a167733c45e718c9), [`5aa3098`](https://github.com/conciv-dev/conciv/commit/5aa3098491a01099dfd5590b4af23a0b698a03bd), [`4d0b511`](https://github.com/conciv-dev/conciv/commit/4d0b51195e8a27d5dcbe09f12d8ea51c4f038d9d), [`c365881`](https://github.com/conciv-dev/conciv/commit/c3658815bab141b76f6928c6263793946231bdaa), [`573a2f2`](https://github.com/conciv-dev/conciv/commit/573a2f2361f8211c418545235e6516471a83be7d), [`f6ca354`](https://github.com/conciv-dev/conciv/commit/f6ca354dab51ae2d4e1525aebbd1e975e59eae7a), [`1ce9494`](https://github.com/conciv-dev/conciv/commit/1ce9494c225eef16865aab70bc254b404fe6c05f)]:
  - @conciv/errors@0.0.26

## 0.0.25

### Patch Changes

- [#1217](https://github.com/conciv-dev/conciv/pull/1217) [`74d3b55`](https://github.com/conciv-dev/conciv/commit/74d3b550f749a7beb5fade7d735d7a41caf8ad41) Thanks [@omridevk](https://github.com/omridevk)! - Every library builds with tsdown, as devframe builds its packages; Vite builds only the app bundles (the widget, the
  shell and the plugins' `./plugin-experimental` bundles). A library's `dependencies` and `peerDependencies` stay
  external, so some kits now import packages they used to bundle. `@conciv/unplugin` depends on `@conciv/protocol`.

- [#1203](https://github.com/conciv-dev/conciv/pull/1203) [`ffb91f8`](https://github.com/conciv-dev/conciv/commit/ffb91f8e745efb2bdac7a898fba1b597a3b527ee) Thanks [@omridevk](https://github.com/omridevk)! - Every conciv config option carries a description in its schema, so the docs list the options from the code.

- [#1210](https://github.com/conciv-dev/conciv/pull/1210) [`1e1c3e5`](https://github.com/conciv-dev/conciv/commit/1e1c3e51d7e1adeb709b54136f5d3e3e2f8d3243) Thanks [@omridevk](https://github.com/omridevk)! - Every error conciv makes now comes from an evlog error catalog, with a stable code, a plain message and, where
  someone can act on it, a why and a fix. The core catalogs live in one new package, @conciv/errors, so packages
  compare codes without importing each other; each plugin keeps its own catalog, and the app provides @conciv/errors
  to plugins. Plugin.define accepts any Error, so a plugin fails its entry with its own catalog error; a plugin that
  fails to load reports its code, message and fix. Error screens, the run error row, toasts and plugin load errors show
  the fix when the error carries one, and the conciv-try CLI prints a failure as its code and message, then its why and
  fix only when they are set.

  Codes that reach agents and the widget change with it: an outside run without a tab answers `ai.NO_TAB` (was
  `NO_TAB`), a send to a deleted session fails with `session.DELETED` (was `session_deleted`), a code-mode tool error
  reaches the agent as `<code>: message` with its full catalog code, and the widget shows the engine's fix for an rpc
  error. The protocol's `ValueTooLargeError` is gone: an oversized instruction entry fails with
  `instructions.VALUE_TOO_LARGE`.

- [#1214](https://github.com/conciv-dev/conciv/pull/1214) [`1173bd1`](https://github.com/conciv-dev/conciv/commit/1173bd1df39283754eae2b9e3f420ba33777941a) Thanks [@omridevk](https://github.com/omridevk)! - Works on Node 22 and later (22.16 or newer, the first 22.x with the `node:sqlite` APIs the engine uses). Node code builds for node22, and `Promise.try` and `URL.parse`, which Node 22 lacks or added late, are not used.

- [#1212](https://github.com/conciv-dev/conciv/pull/1212) [`1237734`](https://github.com/conciv-dev/conciv/commit/1237734bce516783f7dbc4f40e6ef2c8fba4765d) Thanks [@omridevk](https://github.com/omridevk)! - Every package builds with Vite: one shared library build in `@internal/vite-config` (Vite environments, `rolldown-plugin-dts` for the declarations). tsdown and the separate `tsc` declaration step are gone. Libraries with several entries ship one file per module, so no declaration chunk sits outside `exports`. `experimental()` configures only the `client` environment.
- Updated dependencies [[`74d3b55`](https://github.com/conciv-dev/conciv/commit/74d3b550f749a7beb5fade7d735d7a41caf8ad41), [`1e1c3e5`](https://github.com/conciv-dev/conciv/commit/1e1c3e51d7e1adeb709b54136f5d3e3e2f8d3243), [`1173bd1`](https://github.com/conciv-dev/conciv/commit/1173bd1df39283754eae2b9e3f420ba33777941a), [`9d9166b`](https://github.com/conciv-dev/conciv/commit/9d9166bd4cc8ca109b2df2bd734d04669d732b23), [`1237734`](https://github.com/conciv-dev/conciv/commit/1237734bce516783f7dbc4f40e6ef2c8fba4765d)]:
  - @conciv/errors@0.0.25

## 0.0.24

No changes in this release.

## 0.0.23

### Patch Changes

- [#1168](https://github.com/conciv-dev/conciv/pull/1168) [`c24fe17`](https://github.com/conciv-dev/conciv/commit/c24fe171ca1c26648c3f4336f8656c2c800fc7a8) Thanks [@omridevk](https://github.com/omridevk)! - A finished queued page list reaches its session through `session.synthetic`, as opencode's background jobs report: the result arrives as a "Queued page actions <status>" notice that wakes an idle session, or waits for a live run to end. The engine's own page-queue follow-up turn, its `'page-queue'` turn kind and the `conciv.page-queue` chat event are gone, and the agent's in-chat code replies no longer repeat finished queue results (hub replies still carry them).

- [#1140](https://github.com/conciv-dev/conciv/pull/1140) [`43df79d`](https://github.com/conciv-dev/conciv/commit/43df79d6adcac74792f8b989615001a7844cfe0d) Thanks [@omridevk](https://github.com/omridevk)! - A harness can now say whether its CLI is logged in, through a `login` check its capabilities declare. Claude reads it from the Agent SDK's account info, the way opencode does, and Codex from `codex login status`. A turn sent to a CLI that is not logged in is refused before the CLI starts, with a chat error that says how to log in, and the model lists carry the same login state.

- [#1145](https://github.com/conciv-dev/conciv/pull/1145) [`bbdb3ca`](https://github.com/conciv-dev/conciv/commit/bbdb3cad53c14631669b7e29f367df71e95b1344) Thanks [@omridevk](https://github.com/omridevk)! - A plugin can add a notice to a session with `session.synthetic({sessionID, text, ...})`, as opencode's: the notice waits in the session's inbox, wakes an idle session into a turn (unless `resume: false`), goes in with the next run when a run is live or stopped, and the same `id` twice stores one notice. The model gets the notice text as a user message, a resumed CLI session included; the chat shows the notice as its own row labelled with its description, and hides one whose description is missing or only spaces, unless the notice failed (metadata `state: 'error'`, or a shell notice that completed with a non-zero exit or a timeout), which shows under its text. A notice is never a session's title: a session takes its first typed message as its title.

- [#980](https://github.com/conciv-dev/conciv/pull/980) [`29ee008`](https://github.com/conciv-dev/conciv/commit/29ee0087b9048df5b6f75ae69715b0c9b56b0643) Thanks [@omridevk](https://github.com/omridevk)! - A message sent to a deleted session is refused before anything of it is kept: the send ends with the error `session "<id>" does not exist`, with no run, no stored message and nothing published on the session's stream. A page queue follow-up or a compaction of a deleted session is refused with that same error and starts no run; a refused compaction writes no compaction marker. A call from outside a run that is admitted per session (an MCP client's `code.execute` while hub access is not `open`) is refused for a deleted session as for one that does not exist. Opening a deleted session no longer moves its last-active time. A message sent to an id no session ever had still starts that session.

  If you implement `TurnHooks` yourself, add `admit: async (turn) => {}`. It runs before anything of the turn is stored, and a rejection refuses the turn with that error. If you build a `SessionPort` yourself, its `row` now returns `deletedAt` too: `null` for a live session, the time it was deleted otherwise.

  A turn or compaction refused because its session is deleted carries the code `SESSION_DELETED_CODE` (`'session_deleted'`, exported from `@conciv/types/chat-event-types` beside `CONTEXT_OVERFLOW_CODE`): on the `RUN_ERROR` frame and on the client's `Error.code`, so a client can tell a deleted session from any other failure.

  The RPC `sessions.compact` now declares the contract's `NOT_FOUND` error and answers it for a session that does not exist or is deleted, where it answered an internal server error before.

  With hub access `open`, an outside call (an MCP client's `code.execute` or a hub `registry.call`) on a deleted session is refused with `session "<id>" does not exist` too: it no longer runs, and nothing of it is recorded in the deleted session's chat.

  Opening a deleted session no longer imports its harness transcript into its thread: the history of a deleted session stays as the delete left it.

  In the widget, a deleted session shows a panel in place of the chat and composer: 'This session was deleted.' and one 'New session' button, also when the delete arrives while the pane is open. A delete that lands while the widget's event stream is not connected is picked up when the stream connects. A message refused because its session was deleted reads 'This session was deleted, so your message was not sent.' in the thread and in a notice, with no Retry, and the pane then turns into that panel. When the deleted session had saved text the panel adds 'Your text moves to the new session.', and 'New session' moves that text (not its attachments) into the new session. In the quick terminal the new session takes the deleted pane's place. Compacting a session that is deleted or does not exist says 'This session no longer exists.'. When a new session cannot be started, from any new-session action, a notice says 'Could not start a new session. Check that the engine is running, then try again.'

- [#1136](https://github.com/conciv-dev/conciv/pull/1136) [`6664a1e`](https://github.com/conciv-dev/conciv/commit/6664a1e59b7e11930cd783b8c77e777a9f56b811) Thanks [@omridevk](https://github.com/omridevk)! - A tool's time rides its result's metadata onto its one tool-call part, so a finished tool no longer replaces the whole message list and a long tool run stays smooth. The `conciv.tool-time` event is gone.

- [#1106](https://github.com/conciv-dev/conciv/pull/1106) [`4e7e593`](https://github.com/conciv-dev/conciv/commit/4e7e5931c68dbe82f82930e1f358ab252c484d23) Thanks [@omridevk](https://github.com/omridevk)! - A chat turn rides the browser rpc socket. `chat.send({sessionId, messages, runId})` starts the run once and streams it, and `chat.join({runId, lastEventId?})` streams a run from an event id; every event carries its offset in the run's log as its id, so a resubscribe after a drop never repeats one, and a resend of a known run id streams it instead of running it again. The `/chat-ws` socket, the `/chat-sse` stream, their path constants, the transport probe and the widget's `transport` setting are gone. `chatConnection` drops its transport options, and `@conciv/ai/client` exports `rpcStream` in place of `fetchServerSentEvents` and `webSocket`. A chat run that loses its stream retries on the rpc socket up to five times in a row with no event in between (250 ms doubling to 5 s), an event restarts that count, and once it is spent the turn fails with TanStack AI's `StreamReconnectLimitError`, as the old chat socket did; an error the engine answers is not retried.

- [#837](https://github.com/conciv-dev/conciv/pull/837) [`1feae4a`](https://github.com/conciv-dev/conciv/commit/1feae4aefa390212f63d656a9ad718d4b23a1be9) Thanks [@omridevk](https://github.com/omridevk)! - The Claude harness reads a session's model, token usage and cost from its transcript (`history.transcriptUsage({cwd, nativeId})`), looked up by the harness session id in the project folder first, then in every project folder.

- [#989](https://github.com/conciv-dev/conciv/pull/989) [`f556a2d`](https://github.com/conciv-dev/conciv/commit/f556a2de74b771b144329a88d9270a1ed4a2a2ae) Thanks [@omridevk](https://github.com/omridevk)! - A composer draft can hold structured items beside its text, attachments and quote: each item is a key and a JSON value. The chat kit's composer keeps them by key (`addItem` keeps the existing item when its key is already there, `updateItem` and `removeItem` change or drop one), and they come back after a failed send and after a reload. The engine's draft row stores them in a new nullable `items` column (an additive migration); a draft saved before this reads back with no items. The item's one shape is `DraftItemSchema` (type `DraftItem`) in `@conciv/types/chat-types`, which the draft row, the engine table and the kit's composer all read.

- [#992](https://github.com/conciv-dev/conciv/pull/992) [`b27ba9d`](https://github.com/conciv-dev/conciv/commit/b27ba9d3e787c376d7a90ed7eb3eb8f7616f9ccd) Thanks [@omridevk](https://github.com/omridevk)! - conciv writes .conciv/.gitignore so its machine state stays out of git; settings/ and harnesses.json stay shareable.

- [#981](https://github.com/conciv-dev/conciv/pull/981) [`fcba070`](https://github.com/conciv-dev/conciv/commit/fcba07081e1a4646cd907549728417e88523b7b5) Thanks [@omridevk](https://github.com/omridevk)! - `CONCIV_UI_SELECTOR` and `EFFECTS_SURFACE_ATTR` move to `@conciv/types/page-types` (new exports there). `@conciv/extension` re-exports both from protocol, so old extensions keep their import; `@conciv/page` imports them from protocol.

  The RPC transport moves to the new `@conciv/serve/rpc` subpath: `RPC_PREFIX`, `RpcSocketGate`, `UpgradeWebSocket`, `rpcFetchMiddleware` and `rpcWebsocketRoute`. `@conciv/serve` now depends on `@conciv/protocol`, `@orpc/server`, `semver` and `zod`. `@conciv/extension/rpc-mount` no longer exports `RPC_PREFIX`, `RpcSocketGate`, `UpgradeWebSocket`, `rpcFetchMiddleware`, `rpcWebsocketRoute`, `rpcConnectionContext` or `rpcHandlerOptions`; it keeps `makeCompositeRpcRouter`, `CompositeRpcRouter` and `MountedExtensionRouter`. `@conciv/backend`, `@conciv/backend-defaults` and `@conciv/extension` take the transport and its `UpgradeWebSocket` type from `@conciv/serve/rpc`, and the engine staleness probe now tracks both `@conciv/serve` entries.

- [#1124](https://github.com/conciv-dev/conciv/pull/1124) [`26d4021`](https://github.com/conciv-dev/conciv/commit/26d402137561bad75c633c8d51993b1da4ba1a82) Thanks [@omridevk](https://github.com/omridevk)! - The conciv config has no `extensions` field: nothing loads extension packages any more, and plugins, from `plugins` or `conciv/plugins`, replace them. `@conciv/extension-compiler` and the private `@conciv/extension-testkit` are deleted; `@conciv/extension-compiler` is no longer published. Plugin tests use `@conciv/plugin-testkit`.

- [#1192](https://github.com/conciv-dev/conciv/pull/1192) [`4838e56`](https://github.com/conciv-dev/conciv/commit/4838e56446c33acb7f8e9005e02be9f307bda980) Thanks [@omridevk](https://github.com/omridevk)! - Names of removed packages leave the product: `@conciv/types` drops the unused `ExtensionRegistry` and `ExtensionPackage` types, `conciv plugin call` gives a real rpc id and method as its examples, and package descriptions name the engine and the widget instead of the old core, embed and `@conciv/ai`.

- [#819](https://github.com/conciv-dev/conciv/pull/819) [`15cc7ed`](https://github.com/conciv-dev/conciv/commit/15cc7ed773ab889319370b8070426756d6cf98bb) Thanks [@omridevk](https://github.com/omridevk)! - Drop the last local patches on the TanStack AI packages. conciv now keeps tool-call metadata, failed results and a stable message id in its own middleware, carries its own call ids on code-mode child calls, validates code-mode tool input and output itself, reads the Claude Code context window from `modelUsage`, and lets the local sandbox forget finished runs. The session's effort now reaches the harness as `HarnessChatDeps.effort`: the Claude harness runs the CLI with `CLAUDE_CODE_EFFORT_LEVEL`, so Claude 5 models get the picked effort too, and codex reads it for `model_reasoning_effort`.

- [#1150](https://github.com/conciv-dev/conciv/pull/1150) [`2fc1fef`](https://github.com/conciv-dev/conciv/commit/2fc1fefe38cc24c32910598d627745a6d2f2f48f) Thanks [@omridevk](https://github.com/omridevk)! - The engine no longer serves `editor.openFromFrames`, and the SDK client no longer has an `editor` group: nothing called it, and opening a grabbed element's source goes through the page plugin.

- [#1119](https://github.com/conciv-dev/conciv/pull/1119) [`6d82c57`](https://github.com/conciv-dev/conciv/commit/6d82c5741fd8096c2b554286b7045511ac62a3db) Thanks [@omridevk](https://github.com/omridevk)! - The engine, the chat plane and the widget no longer load extensions; plugins replace them. Every plugin tool is a CLI command, and plugins hear how a run ended through `session.execution.succeeded` and the new `session.execution.failed` event.

- [#933](https://github.com/conciv-dev/conciv/pull/933) [`fea0ff2`](https://github.com/conciv-dev/conciv/commit/fea0ff2139caf552838a0ed4f4b2f8bf6fd3563d) Thanks [@omridevk](https://github.com/omridevk)! - Closing the dev server ends a harness's model listing that is still running and waits for it, up to a grace of 5 seconds. For OpenCode the listing (`opencode models --verbose`) runs in its own process group, which gets SIGTERM when the engine stops: a CLI that exits on SIGTERM is gone before the close resolves; a CLI that ignores SIGTERM gets SIGKILL when the grace runs out, so the close (which waits the same grace) can resolve just before it is gone, and the engine prints that the OpenCode listing did not end. Codex lists its models without a child process. Claude's model probe is ended by the Agent SDK on the SDK's own timers (its stdin is closed, SIGTERM follows about 2 s later and SIGKILL about 5 s after that), so that probe can outlive the close by up to those delays. A listing that does not settle within the grace (for example a `models` function that ignores the signal) no longer holds the close: the engine prints which harness's listing did not end and closes without it.

  For harness authors: a `models` function now receives `{signal}`, an `AbortSignal` the engine aborts when it stops. Pass it to whatever lists the models (a child process, a `fetch`, an SDK's abort controller) and settle once that child has exited. A `models` function that takes no parameter still type-checks, since a function with fewer parameters is assignable; if it never settles, it costs the close the full grace. `resolveHarnessModels(adapter, {signal})` now takes the signal and hands it on.

- [#1149](https://github.com/conciv-dev/conciv/pull/1149) [`95a6136`](https://github.com/conciv-dev/conciv/commit/95a61369984b6c93529156d13ec8fdb73c2bc723) Thanks [@omridevk](https://github.com/omridevk)! - The engine token now travels one way only: as `?conciv_auth_token=<token>` on the connect URL, checked once at connect like Devframe's static tokens. Every plain HTTP request carries it on its own URL; the rpc socket reads it from its upgrade URL when it opens, and the engine token then trusts that socket for its life. The `/t/<token>` path prefix and the `Authorization: Bearer` header are gone. The MCP url the engine hands its harnesses is `<origin>/api/mcp?conciv_auth_token=<token>`; the conciv home db keeps each engine's bare origin and its token in separate columns, and `makeRpcClient(apiBase, {token})` and `makeBrowserRpcClient(apiBase, {token})` put the token on the URL.

  A plugin server entry's `http.password` is now the server's credential: the widget connects to `http.url` with it as the engine token. The try-it plugin hands its pairing token that way, and its probe keeps only the engine that token opens.

- [#1126](https://github.com/conciv-dev/conciv/pull/1126) [`a3312e3`](https://github.com/conciv-dev/conciv/commit/a3312e303cb721b782442cdb952b10b5c348ec50) Thanks [@omridevk](https://github.com/omridevk)! - `@conciv/extension` is deleted and no longer published: plugins replace extensions. `@conciv/cli`, `@conciv/tools` and the widget no longer depend on it. `@conciv/types/page-types` drops `EFFECTS_SURFACE_ATTR`, and `CONCIV_UI_SELECTOR` no longer matches `[data-conciv-effects]`: nothing renders that surface any more, and plugin overlays carry `PLUGIN_OVERLAY_ATTR`.

- [#828](https://github.com/conciv-dev/conciv/pull/828) [`23d0787`](https://github.com/conciv-dev/conciv/commit/23d078759618f08b80223d26187abb7b2fc5843f) Thanks [@omridevk](https://github.com/omridevk)! - Extensions are opt-in. `@conciv/it` no longer installs any extension: add the ones you want by importing them and
  passing them to the plugin, for example `conciv({extensions: [whiteboard(), design({comparator: 'pixelmatch'})]})`,
  or `withConciv(nextConfig, {extensions: [terminal()]})` on Next.js. Each extension package's default export is now a
  function that takes that extension's options, and the name-keyed `extensions: {design: {...}}` option is gone. The
  server extension object moved to each package's `/server` subpath. `register()` on Next.js now validates `CONCIV_OPTIONS` and fails with a clear error when it is not a valid conciv config.

- [`671870f`](https://github.com/conciv-dev/conciv/commit/671870f6aa0332c4e2fde31cfe5f77c9ccfebefa) Thanks [@omridevk](https://github.com/omridevk)! - A Claude Code or Gemini command that asks now waits on its permission card through conciv's permission service instead of being refused and retried on the next turn: allow runs it, reject denies it with the reason. An ask ends with its run, and its card leaves every open widget when the run stops, the CLI gives up on the prompt, or a waiting caller leaves. Cards replay from the permission service's pending asks; the old per-session approval grants and the "Approved: ..." re-send are gone, and `chat.permissionDecision` answers `{ok: true}`.

- [#1147](https://github.com/conciv-dev/conciv/pull/1147) [`26a5892`](https://github.com/conciv-dev/conciv/commit/26a58920ba1d6a87eae3f3220fcfa52c8ca86c93) Thanks [@omridevk](https://github.com/omridevk)! - Finding the installed agent CLIs, checking the Claude plugin install and the Claude MCP bridge's endpoint lookup no longer block.

- [#1136](https://github.com/conciv-dev/conciv/pull/1136) [`6664a1e`](https://github.com/conciv-dev/conciv/commit/6664a1e59b7e11930cd783b8c77e777a9f56b811) Thanks [@omridevk](https://github.com/omridevk)! - `HarnessHistory.observe` is removed, with the transcript handle types it returned (`TranscriptHandle`, `TranscriptChunk`, `TranscriptRevision`, `TranscriptFailure`, `TranscriptFailureReason`, `TRANSCRIPT_FAILURES`) and the shared `makeJsonlHandle` reader the adapters built it on. No product code read it; a session's history is read through `messages` and `tail`.

- [#1147](https://github.com/conciv-dev/conciv/pull/1147) [`26a5892`](https://github.com/conciv-dev/conciv/commit/26a58920ba1d6a87eae3f3220fcfa52c8ca86c93) Thanks [@omridevk](https://github.com/omridevk)! - Harness transcripts, session folders, model caches and the Claude plugin folder are read without blocking, and the context token count streams the transcript instead of reading it whole.

- [#835](https://github.com/conciv-dev/conciv/pull/835) [`33345d3`](https://github.com/conciv-dev/conciv/commit/33345d3bbc25419086a899a36f96991ae37a59ae) Thanks [@omridevk](https://github.com/omridevk)! - The hub talks to engines over the typed oRPC contract. `conciv mcp serve` now calls `code.execute`, `code.discover`, `code.describe`, `tabs.get` and `page.queue.wait` instead of reading MCP text from `/api/mcp`, so a queue call becomes an MCP task whenever the script started a queue, whatever it returns, and a script that only returns a queue-shaped object no longer does. `GET /api/tabs` is replaced by `tabs.list` / `tabs.get`; an engine without them is reported as too old. `/api/mcp` and `code.execute` run one shared engine function. The image helpers (`imagesIn`, `withoutImages`, `imageBlocks`) move from `@conciv/ai/server` to `@conciv/types/chat-message-types`.

  `page_queue` now plays the list and returns every outcome in the same call (if the list outlasts 120 s it returns the progress so far plus a queueId and the rest arrives on its own); `page_queue_async` answers with a queueId at once and pushes the outcomes back when the list ends. `page_queue_wait` is gone as an agent tool; only queues still playing when a call returns become an MCP task.

- [#1185](https://github.com/conciv-dev/conciv/pull/1185) [`bbea2a1`](https://github.com/conciv-dev/conciv/commit/bbea2a1d9e492a6b2cd72d8fa97a6ed67605318b) Thanks [@omridevk](https://github.com/omridevk)! - Ids conciv makes have one format from one maker, opencode's: sessions are `ses_` plus a descending id (runs `run_`, markers `mrk_`, calls `call_`, hub tasks `tsk_`, engines `eng_`, ptys `pty_`, settings generations `gen_`, and every assistant message conciv streams `msg_`, whatever id the CLI gave it); an existing local database holds `conciv_` session ids that no longer validate, so reset it.

- [#868](https://github.com/conciv-dev/conciv/pull/868) [`fad5a3c`](https://github.com/conciv-dev/conciv/commit/fad5a3cf2f02e10db265c7bf5cebdef0ef97f6af) Thanks [@omridevk](https://github.com/omridevk)! - Names ending in "Of" are gone from conciv code: every function, type and member is named with a verb first that says what it does, and the `conciv/no-of-suffix` lint rule keeps it that way. Renamed public exports: `@conciv/types/chat-event-types` `approvalAskOf` is now `readApprovalAsk` and `approvalSettledOf` is now `readApprovalSettled`; `@conciv/extension` `ConfigOf` is now `InferConfig` and `SettingsOf` is now `InferSettings`; `@conciv/db` `modelOf` is now `readModel`; `@conciv/ui-kit-chat` `parentToolCallIdOf` is now `readParentToolCallId`, and `rowMarkOf` (`@conciv/ui-kit-chat/tools`) is now `resolveRowMark`; `@conciv/ui-kit-chat-tools` `patchTextOf` is now `readPatchText`. Renamed public members: `@conciv/ai/client` `ChatSession.harnessOf` is now `readHarness`, and the `@conciv/ai/server` `drizzleChatStores` option `harnessOf` is now `readHarness`; `@conciv/mascot-react` `MascotContextValue.claimOf` is now `readClaim`; `@conciv/ui-kit-system` `VirtualListProps` `sizeOf` and `keyOf` are now `readSize` and `readKey`.

- [`8690874`](https://github.com/conciv-dev/conciv/commit/869087424d55eb15e5b623314569e7ecefbf6b5a) Thanks [@omridevk](https://github.com/omridevk)! - The last pieces of the old extension system are gone. The plugin host no longer keeps a list of mounted extension names (it was always empty), so a plugin can register any rpc id. The tool list no longer carries an `extension` field nothing set, and a crashed plugin is logged as a plugin. The ui-kit-system token contract for third-party UI is now the plugin author contract (`docs/plugin-tokens.md`), and the READMEs describe plugins instead of extensions.

- [#1140](https://github.com/conciv-dev/conciv/pull/1140) [`43df79d`](https://github.com/conciv-dev/conciv/commit/43df79d6adcac74792f8b989615001a7844cfe0d) Thanks [@omridevk](https://github.com/omridevk)! - A session whose harness fails to list its models no longer fails the whole model menu or the terminal. The session models answer still carries the harness, with `modelsFailed` set, so the menu keeps the other harnesses and shows a retry row for the one that failed, and the terminal tab still shows for a harness with a terminal.

- [#1197](https://github.com/conciv-dev/conciv/pull/1197) [`25ec2d8`](https://github.com/conciv-dev/conciv/commit/25ec2d81d4559a6afdf531b8fbae38d561eb9656) Thanks [@omridevk](https://github.com/omridevk)! - Engine logs are off by default and go through one logger. The engine's two Effect logger stacks (file, stderr and OTLP; the host's `log.emit` sink) are one layer whose level lives in a service the engine creates, so it can change while the engine runs. `CONCIV_LOG_LEVEL` takes `off` (the default), `error`, `warn`, `info`, `debug` or `trace`; `CONCIV_PRINT_LOGS` is gone: at any level other than `off` the lines go to the host's sink, or to stderr when the host gave none. The login code a browser asks for is not a log and always reaches the host. Every hand-made log callback in the engine is gone: promise code logs with `Effect.log*` on the engine runtime.

  Logs are turned on by `conciv({logLevel})`, `CONCIV_LOG_LEVEL` (which wins over the config) and, for the CLI's own diagnostics on stderr, `--verbose` (debug) or `--log-level <level>`, which win over both. One function, `readLogLevel` in `@conciv/types/config-types`, computes the level everywhere.

  An agent can switch logs while the engine runs: `logs.level` (a live stream of `{engine, widget}`) and `logs.setLevel` on the rpc contract, `conciv logs level [<level>] [--scope engine|widget|all]` in the CLI, and the `set_log_level` tool inside, which asks the user before raising the widget above `warn`.

  The widget logs through evlog: off by default, its level follows `logs.level`, and its events reach the engine in batches over the engine socket (`logs.write`), so they land in the engine's one sink. Plugins get `ctx.log`. The engine stores every log in its database (`log_events`, kept `logRetention`, 7 days by default) and agents read it: `logs.query`, `logs.tail` and `logs.cleanup` on the contract, `conciv logs` and `conciv logs cleanup` in the CLI, and the `logs_query` tool (`external_logs_query` in code mode). The log file in the conciv home is gone.

- [`6d5d306`](https://github.com/conciv-dev/conciv/commit/6d5d306e1133aecf64d2ddb4351b7468e1f2d26b) Thanks [@omridevk](https://github.com/omridevk)! - A page tool that asks, called from outside the widget, now waits on its card until the user answers it instead of being refused with a retry; a widget call runs with the click as its approval, and `Permission.Unattended` settles asks that nobody is present to answer.

  A permission answer is opencode's reply, `once`, `always` or `reject`, in place of approve or deny with a session scope. The "Allow for session" button is gone: a card offers Approve and Deny, plus "Always allow" (a saved project rule) only when the ask can be saved. A call for a missing or deleted session is refused with `session "<id>" does not exist` before the tab check.

- [#829](https://github.com/conciv-dev/conciv/pull/829) [`4a710d4`](https://github.com/conciv-dev/conciv/commit/4a710d475e8975be8162a2740884c69d1e03231d) Thanks [@omridevk](https://github.com/omridevk)! - Agents can queue a list of page actions in one call; the page plays them in order with the pointer and the results come back when the list is done.

- [#1078](https://github.com/conciv-dev/conciv/pull/1078) [`e5d82a7`](https://github.com/conciv-dev/conciv/commit/e5d82a71473c2f99dd98428345607ad769c5cba1) Thanks [@omridevk](https://github.com/omridevk)! - The widget's page queries and session events ride the one `/rpc-ws` socket: `page.queries({focus})` opens with a `ready` that names the browser tab, `page.focus` keeps the tab focused last as the target of page queries, and the separate `/push-ws` socket is gone.

- [#1166](https://github.com/conciv-dev/conciv/pull/1166) [`93fa1ac`](https://github.com/conciv-dev/conciv/commit/93fa1acac79cf1e5610a4368d984dd81c52e0971) Thanks [@omridevk](https://github.com/omridevk)! - The live-edit journal is a page tool: `page.changes` (with `clear: true` to empty it after returning it) lists the page edits made in the session, for the agent, for code mode and as `conciv tools page changes [--clear]`. The engine's `page.changes` and `page.clearChanges` routes, the CLI's hand-written `page changes` command and the protocol's `PageChangeEntry` are gone; the entry type lives in the page plugin, which records each edit under a `PageConnection.change` span.

- [#1026](https://github.com/conciv-dev/conciv/pull/1026) [`304b057`](https://github.com/conciv-dev/conciv/commit/304b0571d91cf3a814df3b735798530626ef8607) Thanks [@omridevk](https://github.com/omridevk)! - The page plugin reads its results through the shared page schemas instead of private copies, and @conciv/types exports PageRaisedErrorSchema.

- [#927](https://github.com/conciv-dev/conciv/pull/927) [`edc5e42`](https://github.com/conciv-dev/conciv/commit/edc5e42998d5dbd33ebe4b1aba7e4e72c4905390) Thanks [@omridevk](https://github.com/omridevk)! - A finished page action queue no longer gets lost when a `page.queue.wait` caller goes away just as it finishes. A wait over `/rpc` or the rpc websocket now counts the result as delivered only once its reply has gone out (over `/rpc` the response finished writing; over the websocket the socket was still open when the call settled and the send was not skipped); otherwise the result stays owed and leads the next reply. The finished card shows in the chat once per queue, when it finishes, unless the result was already delivered or held for the next reply by then, and never again when a result goes back to owed.

  Shape changes: `RpcContext` (`@conciv/types/rpc-types`) gains an optional `replied: Promise<boolean>`, and `rpcFetchMiddleware` and `rpcWebsocketRoute` (`@conciv/extension/rpc-mount`) now fill it for every call.

- [#859](https://github.com/conciv-dev/conciv/pull/859) [`215bcb7`](https://github.com/conciv-dev/conciv/commit/215bcb7ecefe54691fbadb1f8c547001a4266028) Thanks [@omridevk](https://github.com/omridevk)! - The `approval-requested` chat event may carry `permission: {always: boolean}`, which marks the card as a plugin permission request, and `readApprovalAsk` passes it through. A new `approval-settled` chat event (`approvalSettledEvent`, read with `readApprovalSettled`) names an approval whose card should go away on every client.

  A stored pending approval keeps `permission`, whether a turn or a plugin asked for it, so `chat.hydrate`, the replay a new subscriber receives, and a chat session loading saved state show the same card as a live ask. The chat plane gains `permissionAsked` and `permissionSettled`, which store and drop a permission card without writing an approval grant. Updates to a thread's pending approvals run one at a time, so overlapping asks and settles never lose a card or bring a settled one back.

- [#864](https://github.com/conciv-dev/conciv/pull/864) [`71a6bb9`](https://github.com/conciv-dev/conciv/commit/71a6bb92305b9b93f3a191c078295c0d4412df80) Thanks [@omridevk](https://github.com/omridevk)! - The engine-side plugin host can find plugins: the new `plugins` key in the conciv config (a name, or a `[name, options]` pair) and the `conciv/plugin` and `conciv/plugins` folders, read in opencode's order. It watches those plugins for changes on disk. It also carries opencode's database client and event bus, with the bus's durable event log; the host owns its event tables and their migrations. `resolveConfig` keeps the `plugins` list. Nothing loads a plugin yet.

- [#915](https://github.com/conciv-dev/conciv/pull/915) [`9341c70`](https://github.com/conciv-dev/conciv/commit/9341c70f3c7c0255281d24ec92ed12879fd9396d) Thanks [@omridevk](https://github.com/omridevk)! - A tool a plugin adds or removes while a chat turn runs now shows up, or goes away, at the next step of that same turn. Before every model step the turn waits for a plugin reload in progress, then offers the tools as they are after it.

  If you build a `TurnPlan` yourself (the value `TurnHooks.plan` returns), the four tool fields `codeMode`, `search`, `asking` and `direct` move behind one async `tools()` function that returns them, for example `tools: async () => ({codeMode, search, asking, direct})`. It is called before every model step. `TurnHooks.plan` itself stays synchronous. The chat plane's `capabilities(sessionId)` now returns a promise.

  `HarnessChatDeps.hasTools` is removed, because the tools can change between steps of one turn. A harness that needs to know whether tools ride a model step reads that step's `options.tools` in its adapter's `chatStream`. Codex now does this: it auto-approves its tanstack MCP server for each step that offers tools.

- [#985](https://github.com/conciv-dev/conciv/pull/985) [`42d787a`](https://github.com/conciv-dev/conciv/commit/42d787a6cfa7e2ba6354291998665637d0813580) Thanks [@omridevk](https://github.com/omridevk)! - The project config takes `permission` and `permissions`: allow, deny or ask for a tool ahead of time, for every agent, so a headless run or CI needs nobody at the tab. `permission` is a short form (one effect for everything, per tool, or per tool and resource); `permissions` lists full `{action, resource, effect}` rules. A config rule never opens the page tools before the tab connects. A rule in these options now decides a terminal page eval too: `conciv tools page eval` runs with `permission: {page_eval: 'allow'}` and is refused with `page_eval: 'deny'`, with nobody at the tab.

  A page eval card no longer offers "Always allow": an answer approves that one eval and saves no rule, so every later eval asks again unless a config rule decides it.

  A terminal eval naming its tab (`--tab`) is asked the same way: only a config rule lets it run with nobody to approve, and a config deny refuses it.

- [#989](https://github.com/conciv-dev/conciv/pull/989) [`f556a2d`](https://github.com/conciv-dev/conciv/commit/f556a2de74b771b144329a88d9270a1ed4a2a2ae) Thanks [@omridevk](https://github.com/omridevk)! - A sent message's notes are read in one way everywhere. `@conciv/types/chat-message-types` exports `NoteCommentSchema` (type `NoteComment`) and `PromptPresentationSchema` (type `PromptPresentation`): the user-message metadata `{displayText, comments, attachments}`, where `comments` must be a list (as opencode reads it), a comment or attachment that does not decode is dropped, and a missing `attachments` list reads as empty. The thread's "You: N notes" label now counts only the notes it can show, and the session title reads the first note that decodes.

- [#960](https://github.com/conciv-dev/conciv/pull/960) [`7ef3472`](https://github.com/conciv-dev/conciv/commit/7ef3472787f26155c38128c2a1b8ffcec8ff5bf3) Thanks [@omridevk](https://github.com/omridevk)! - Answering a question card while the page is logged out or its login was revoked shows the same notice Send shows, and while the engine cannot be reached it says "conciv lost connection to the engine. Your answer was not sent." In each case the card takes your answer again instead of staying on "Sending your answer…". An answer the engine itself refuses still says "That question is no longer waiting for an answer." and the card stays as it was.

  For card authors: `addResult` on a tool card (and on the tool view context) now returns a promise, which rejects when the page could not send the answer.

- [#798](https://github.com/conciv-dev/conciv/pull/798) [`eaa4b2a`](https://github.com/conciv-dev/conciv/commit/eaa4b2a94f44bbfeb14b6a85b343cd16a9c2d743) Thanks [@omridevk](https://github.com/omridevk)! - Every browser oRPC call now rides one reconnecting WebSocket per engine (`/rpc-ws`) instead of HTTP. The socket reconnects on its own, open streams such as `sessions.changes` resubscribe after an engine restart or a laptop sleep, and reachability follows the socket's open and close. Trust is per connection: a socket serves only the login procedures until its first trust frame or auth call trusts it, and a revoked token closes the socket and stops it reconnecting. The HTTP `/rpc` handler stays for node clients.

- [#993](https://github.com/conciv-dev/conciv/pull/993) [`7596ab6`](https://github.com/conciv-dev/conciv/commit/7596ab6d8d314343585424f539198cd1d3ec5e5f) Thanks [@omridevk](https://github.com/omridevk)! - The agent's `server_reload` tool is removed, and with it the `conciv tools server reload <file>` command (the whole `conciv tools server` group is gone; the dev-server methods answer through `conciv plugin call server <method>`). Instead, save the file: the dev server's own watcher pushes the hot update, and the page plugin's hot update wait (`page_hmr`, `conciv tools page hmr`) reports when it landed.

  Removed published exports: `@conciv/protocol` loses `contract.server` (the `server.reload` procedure and its `NO_BUNDLER` error), so `RpcClient` and the `@conciv/backend-plugin-api` client no longer have a `server` group; `@conciv/tools/builtins` loses `BUILTIN_SERVER_TOOL`, `BUILTIN_SERVER_TOOLS`, `ServerToolContext`, `SERVER_TOOL_PREFIX` and `serverOperationOfTool`, and `builtinToolNames()` now answers only `tabs`. The agent guide no longer teaches `conciv tools server ...`. `BundlerBridge` (`@conciv/types/bundler-types`) loses `reload(file)`, and the Vite bridge from `@conciv/extension/vite` no longer implements it; a bridge keeps `restart`, and the hot update itself is the dev server's.

- [#1136](https://github.com/conciv-dev/conciv/pull/1136) [`6664a1e`](https://github.com/conciv-dev/conciv/commit/6664a1e59b7e11930cd783b8c77e777a9f56b811) Thanks [@omridevk](https://github.com/omridevk)! - The @tanstack/ai family moves to ai 1.7.0, ai-client 1.2.0, ai-solid 1.1.0, ai-event-client 1.1.0 and ai-persistence 1.1.0, so the metadata a tool result carries lands on its tool-call part.

- [#1112](https://github.com/conciv-dev/conciv/pull/1112) [`f9a91b4`](https://github.com/conciv-dev/conciv/commit/f9a91b4fb3565fdf2b3ef46833c4c7d3f36b826c) Thanks [@omridevk](https://github.com/omridevk)! - Typing `@` in the composer lists the engine's skills, then its agents that are neither primary nor hidden, then the session's tools from `meta.tools`, in one list named `Context` for screen readers. The engine answers skills and agents through the new `skill.list` and `agent.list` calls. Each row draws a lucide icon named for its kind (`Skill`, `Agent`) through the new optional `icon` field on a trigger item. The list keeps inside its pane: `AnchoredListbox.Root` takes an optional `boundary` element for its placement, and `RichTextField` passes its `menuBoundary` through, so a list opened near a pane's edge no longer covers the pane beside it.

- [#1140](https://github.com/conciv-dev/conciv/pull/1140) [`43df79d`](https://github.com/conciv-dev/conciv/commit/43df79d6adcac74792f8b989615001a7844cfe0d) Thanks [@omridevk](https://github.com/omridevk)! - Opening the model menu or switching a model or harness re-checks the Claude login in the background, whether the held answer says logged in or not, so a `claude auth logout` shows in the menu and refuses the next send without an engine restart. A send that runs still reads the held answer and starts nothing.

- [#1192](https://github.com/conciv-dev/conciv/pull/1192) [`4838e56`](https://github.com/conciv-dev/conciv/commit/4838e56446c33acb7f8e9005e02be9f307bda980) Thanks [@omridevk](https://github.com/omridevk)! - The `conciv-named-tab` header is gone: its only reader went with the refuse-and-retry path, so the CLI no longer sends it, the engine no longer parses it, and `@conciv/types` drops `CONCIV_NAMED_TAB_HEADER`.

- [#1094](https://github.com/conciv-dev/conciv/pull/1094) [`dde5705`](https://github.com/conciv-dev/conciv/commit/dde5705b3b869629ad135f58b438d5c9f5c0a070) Thanks [@omridevk](https://github.com/omridevk)! - The old engine-to-page bus is gone. Page tools run only through the page plugin. The `page.queries`, `page.reply` and `captures.list` procedures, the `.client()` tool binding, the page plane in the widget, and the `tool_captures`, `css_bundles` and `page_changes` tables are removed. A migration drops the tables.

- [#1172](https://github.com/conciv-dev/conciv/pull/1172) [`bb8f33c`](https://github.com/conciv-dev/conciv/commit/bb8f33cb1ddb69d8453d6eb5f8366a04f37e1378) Thanks [@omridevk](https://github.com/omridevk)! - The page plugin refreshes its own element captures: its engine half announces each saved capture and its tool cards reload them, so the app no longer reaches into the plugin's query. The element capture and page introspection types and the capture sanitizer move from `@conciv/types` into the page plugin, and `PLUGIN_OVERLAY_ATTR` moves to `@conciv/types/ui-types`.

- [#990](https://github.com/conciv-dev/conciv/pull/990) [`63da39e`](https://github.com/conciv-dev/conciv/commit/63da39e4cc44b03dae8923b3f6d2a50a736662be) Thanks [@omridevk](https://github.com/omridevk)! - The Terminal panel is built in. A session whose harness has a terminal command lists a Terminal tab in the status bar; opening it starts the harness CLI in a terminal that survives a reload, and while it is shown the status bar carries a model picker (the pick is remembered) and a New terminal button. `session.panel.end` is ported: a plugin slot drawn at the end of the status bar's view tabs. `HarnessMeta.persistentPty` is new: `meta.models` and `meta.harnesses` say whether the harness has a terminal. The model picker's list keeps its own width and stays on screen when its trigger sits near the edge of the window. The model picker's button and list use the chat sans face and type scale, matching the status bar tabs beside them. The terminal uses the widget's mono font.

- [#1038](https://github.com/conciv-dev/conciv/pull/1038) [`adfc6d7`](https://github.com/conciv-dev/conciv/commit/adfc6d789db2a8f2f12c50eb850e030d112b6369) Thanks [@omridevk](https://github.com/omridevk)! - The tool request, tool error, tool name rule, registry call gate and server session and harness types move from @conciv/extension to @conciv/types.

- [#885](https://github.com/conciv-dev/conciv/pull/885) [`bf9bac4`](https://github.com/conciv-dev/conciv/commit/bf9bac4966a6425d51a0367af435906cad9d857f) Thanks [@omridevk](https://github.com/omridevk)! - `ToolCardProps` takes an optional `body`. The catalog tool card (`MetaToolCard`) and the default fallback card (`ToolFallback`) draw it in place of their own body, under their normal header: the headline with the positional value, the badge, the input chips, the duration and the status stay the card's own. Without a `body` both cards draw as before; every other card ignores the prop.

- [#1171](https://github.com/conciv-dev/conciv/pull/1171) [`4c8bdd8`](https://github.com/conciv-dev/conciv/commit/4c8bdd83a42886282e64a379adb10e4570d1190d) Thanks [@omridevk](https://github.com/omridevk)! - A plugin tool's look is only its own tool render: the registry catalog carries no `icon` or `label`, the generic tool card and the live status line show the tool name, and the generic card shows no mutating badge and no asks-approval hint, as opencode does, and `TOOL_ICON_KEYS`, `toolIconRender`, `cardTitle`, `pageToolMeta`, the page catalog special case and `@conciv/plugin-tanstack/client` are gone. The page and TanStack cards keep their words and icons inside their own renders. The app no longer depends on `@conciv/plugin-tanstack`.

- [#1147](https://github.com/conciv-dev/conciv/pull/1147) [`26a5892`](https://github.com/conciv-dev/conciv/commit/26a58920ba1d6a87eae3f3220fcfa52c8ca86c93) Thanks [@omridevk](https://github.com/omridevk)! - The trusted browsers file and the `.conciv` folder are read and written without blocking the engine.

- [#847](https://github.com/conciv-dev/conciv/pull/847) [`e4edcfb`](https://github.com/conciv-dev/conciv/commit/e4edcfbf56dea09af0261d74e30b85d4ddbadce4) Thanks [@omridevk](https://github.com/omridevk)! - `SessionRecord` now carries the session row's `transcriptCwd`, `attachedPid` and `attachedAt`, so the type matches what the
  sessions table stores.

## 0.0.22

### Patch Changes

- [#741](https://github.com/conciv-dev/conciv/pull/741) [`5af74ae`](https://github.com/conciv-dev/conciv/commit/5af74ae55b8e53b0b0e51c598d8d05a3b477b679) Thanks [@omridevk](https://github.com/omridevk)! - The server retries a model call when the provider asks to wait before any output. A context overflow now says the conversation is too long for the model and offers to compact it, and a denied or cancelled tool reads as denied or cancelled instead of failed.

- [#759](https://github.com/conciv-dev/conciv/pull/759) [`68087cd`](https://github.com/conciv-dev/conciv/commit/68087cdb0a6ed0e42e454315dba7b6c99f2e7127) Thanks [@omridevk](https://github.com/omridevk)! - A streamed chunk wakes only the turn and part it changed: turns and each turn's parts are keyed lists, result lookups wake only the row whose result arrives, pane-level readers (dividers, stopped line, harness label, narration, permission asks, older-messages, load failure) stop scanning every message, and tool durations live in one pane-level record that folds only the live turn per chunk, so a row reads its call's duration (`ToolViewCtx.durationFor(toolCallId)`) and wakes only when that entry changes.

- [#742](https://github.com/conciv-dev/conciv/pull/742) [`0ff249d`](https://github.com/conciv-dev/conciv/commit/0ff249d2a4fd84fb3325d150ce48b061bfdcbe0b) Thanks [@omridevk](https://github.com/omridevk)! - Long chats open with their newest 50 messages and load older pages as you scroll up, without moving the message in view. Harness labels, dividers and stopped markers are keyed by message id so they stay on their messages across pages.

  Chat transcripts are stored one row per message (`chat_messages`), so a page of history reads only that page from the database; existing chats are moved over by a migration.

- [#759](https://github.com/conciv-dev/conciv/pull/759) [`68087cd`](https://github.com/conciv-dev/conciv/commit/68087cdb0a6ed0e42e454315dba7b6c99f2e7127) Thanks [@omridevk](https://github.com/omridevk)! - The "Context compacted" line stays under the reply it follows once the compaction output arrives, live and after reopening: the server marks compaction output in the message metadata and the chat starts a new turn there.

- [#726](https://github.com/conciv-dev/conciv/pull/726) [`bbc5760`](https://github.com/conciv-dev/conciv/commit/bbc57606fd20f68b991cb04690fa42ce99c7cafd) Thanks [@omridevk](https://github.com/omridevk)! - The engine now refuses every request from a browser it does not trust. A browser becomes trusted by entering the 6-digit code the dev server prints (or opening the printed link); the widget shows a locked launcher until then. Inside the Vite DevTools dock the widget is trusted through DevTools' own login. `conciv auth revoke [id] [--all]` lists and removes trusted browsers.

  Revoking a browser takes effect on the running engine without a restart. The open `/health` route now answers only `{ok, harness, engine: {stale}}`; the full staleness reading stays on the gated `meta.engine` RPC. When any engine call answers 401 the widget checks its login again and shows the locked launcher if the engine no longer trusts it; Retry on the unreachable screen does the same check. A revoke also closes every socket the browser opened (close code 1008), which locks an open tab right away. A missing session header now answers 400 BAD_REQUEST, so 401 only means the login gate refused.

  The launcher now drags like the TanStack Devtools trigger: drop it anywhere, throw it, pin it into a corner, or drag it off an edge to tuck it into a tab (click the tab to bring it back). Arrows move the focused launcher and Shift with an arrow sends it to a corner. The chat panel opens toward the free side of wherever the launcher sits, and the spot is remembered per browser.

- [#776](https://github.com/conciv-dev/conciv/pull/776) [`913bf6e`](https://github.com/conciv-dev/conciv/commit/913bf6e383d82ac9b96df4e723909bde74a5a41c) Thanks [@omridevk](https://github.com/omridevk)! - Harness history can list sessions across every project: `HarnessHistory.list` takes a scope (`{cwd}` or `{everywhere: true}`) and every `HarnessSessionMeta` carries the cwd the harness recorded for it.

- [#781](https://github.com/conciv-dev/conciv/pull/781) [`550d871`](https://github.com/conciv-dev/conciv/commit/550d8718dc7aa496bc2c42dd7495a5dd6436abde) Thanks [@omridevk](https://github.com/omridevk)! - Every harness with transcript history now carries a resume command, so "Copy resume command" on a search hit from another project works for Codex, OpenCode and Pi sessions, not only Claude.

- [#747](https://github.com/conciv-dev/conciv/pull/747) [`238ccf4`](https://github.com/conciv-dev/conciv/commit/238ccf4fca0ff9e135bf130f1a32f537cad416a8) Thanks [@omridevk](https://github.com/omridevk)! - Packages now report their real release version, for future migrations; a version difference never breaks anything. `conciv` carries it as its `meta.version`, the Claude Code connect plugin is stamped with it instead of `0.0.0`, and every engine response carries an `x-conciv-version` header. Node rpc clients send their own version in the same header; browser requests send no new header, so a newer widget still reaches an older engine. When the engine is older than the widget (or predates versions), the panel shows a notice asking to update the @conciv packages. `conciv init` now also runs `claude plugin update`, so an install recorded at an earlier release moves onto the current one.

- [#746](https://github.com/conciv-dev/conciv/pull/746) [`2721b7c`](https://github.com/conciv-dev/conciv/commit/2721b7cb943e4bfdedc5ae12024d2ed0f6c60ca2) Thanks [@omridevk](https://github.com/omridevk)! - The session list is paged with a cursor and searchable on the server.

  - `sessions.list` takes `{cursor, limit}` and returns `{sessions, next}`. Each harness reads only the transcripts on the requested page instead of its newest 50. `sessions.get` returns one session.
  - `sessions.search` searches session titles and message text across every harness that has transcript history. The index is an in-memory Orama index held in a worker thread, built in the background after the first list. Nothing is written to disk. `sessions.changes` streams the index version: the current one on subscribe, then each new one; the picker keys its list and search queries on it, so they refetch when indexing lands.
  - Claude sessions are listed through the Claude Agent SDK and follow `CLAUDE_CONFIG_DIR`. Empty and continued sessions are hidden, as in `/resume`. Codex, OpenCode and Pi answer `meta` for a single session. Transcripts are read as streams.
  - Sessions show their transcript size instead of a message count.
  - The session picker is a virtual list that loads more as you scroll and searches as you type. The search input takes pointer clicks and keeps focus while results arrive, and Today and Yesterday split at local midnight.
  - A session whose native transcript is gone no longer appears in the list.

- [#795](https://github.com/conciv-dev/conciv/pull/795) [`ef77625`](https://github.com/conciv-dev/conciv/commit/ef7762536509fb2eb2000908ae91ca98f50a9ab6) Thanks [@omridevk](https://github.com/omridevk)! - Arrowing through the session picker no longer piles up previews. A preview waits for the highlight to settle even while one is already open, and an abandoned preview stops reading its transcript instead of folding the whole file before the one you landed on.

- [#796](https://github.com/conciv-dev/conciv/pull/796) [`6d78e3d`](https://github.com/conciv-dev/conciv/commit/6d78e3d61a2daaa2f27d27c7be5c0634a9d37b09) Thanks [@omridevk](https://github.com/omridevk)! - Session previews read a native transcript from its end: `HarnessHistory.tail(cwd, id, {limit, before, signal})` returns one page and an opaque cursor for the page above, so a preview of a 124 MB Claude transcript reads a few hundred KB instead of the whole file. Claude and Codex message ids without a native id are now the byte offset of their opening line (`o<offset>`), so full reads and tails agree; a Codex session imported under the old positional ids re-imports once.

  `HarnessHistory.summary` and `HarnessSessionSummary` are removed (nothing called them), and Codex's `withinProject` reads only the first 64 KiB of a rollout for its `session_meta` cwd instead of the whole file.

## 0.0.21

### Patch Changes

- [#625](https://github.com/conciv-dev/conciv/pull/625) [`060d32a`](https://github.com/conciv-dev/conciv/commit/060d32a66de6929c085a431a9676ac3759e6ff4c) Thanks [@omridevk](https://github.com/omridevk)! - New `@conciv/ai` package: the chat primitives conciv is built from, on top of TanStack AI. Three
  entries, with the message, part and event types living in `@conciv/protocol`:

  - `@conciv/ai/server`: `createChatServer`, which runs every turn through `chat()` with the library's
    persistence (`withPersistence`, streaming snapshots), locks, the local-process sandbox and its
    command policy, code mode with `discover_tools`, WebSocket and SSE delivery with resume, stop and
    hydrate; plus the CLI text adapters (`claudeCode`, `codex`, `opencode`, `acp`, `makeTextAdapter`).
    The patched `@tanstack/ai-sandbox` and `@tanstack/ai-code-mode` ship inside its dist.
  - `@conciv/ai/client`: `createChat` and `createChatSession`, the Solid chat session on the library's
    `useChat` (connection, hydration, stop, approvals). The widget's chat runs on it.
  - `@conciv/ai/testkit`: the story connection and chunk builders for stories and tests.

  `bippy` stays held at its current version.

  New `@conciv/chat` package: the conciv chat plane on top of `@conciv/ai/server` (`createChatPlane`):
  the Drizzle chat stores over `@conciv/db`'s tables, transcript import, compaction with a divider that
  keeps the history, boot recovery, approvals as the library's deny-and-retry flow with once and
  session grants, `conciv_ui` questions, and the code-mode capabilities with the result cap. Tools that
  need approval stay ordinary tool calls outside code mode. Core wires the plane and keeps sessions,
  slash commands and the session bus; `@conciv/core`, `@conciv/db`, `@conciv/harness` and
  `@conciv/protocol` no longer depend on `@tanstack/ai*`.

  The widget posts "Approved: <title>" after an approval and refreshes hydration on stop and on a run
  error. Approval tools called over RPC from outside the widget (the `conciv` CLI, curl) are refused
  with the same ask, and a retry after approving runs.

  The agent prompts and the `react-introspection` skill name `discover_tools`; `external_catalog` is
  gone. `@conciv/harness-testkit` builds on the `@conciv/ai` event types and chunk builders and reaches
  tools through `/api/mcp` with `discover_tools`. `discover_tools` carries each tool's
  output shape and declared error codes.

## 0.0.20

### Patch Changes

- [#566](https://github.com/conciv-dev/conciv/pull/566) [`ec28181`](https://github.com/conciv-dev/conciv/commit/ec28181dc8b49c979e6bd36284eb7148bee092f3) Thanks [@omridevk](https://github.com/omridevk)! - The claude harness now disables the native `AskUserQuestion` tool. It resolves through a host-rendered dialog the CLI only offers over the Agent SDK control channel, which our adapter (a plain `claude -p` spawn) does not have, so the CLI failed closed and answered itself with "The user did not answer the questions" in about 400ms: the widget never showed anything and the agent carried on with an answer nobody gave. Asking now goes through the `conciv_ui` tool's existing `choices` kind, which gains `multiSelect` (the user picks several options, and the answer comes back as a list) and `allowOther` (a free-text row for an answer that is not on the list).

- [#597](https://github.com/conciv-dev/conciv/pull/597) [`d07737b`](https://github.com/conciv-dev/conciv/commit/d07737b093afd7e373ca7abd7c918cc572bd83d6) Thanks [@omridevk](https://github.com/omridevk)! - Upgrade the @tanstack/ai family 0.43.1 → 0.48.0 in lockstep (ai-client 0.26.0, ai-solid 0.18.3,
  ai-code-mode 0.4.3, ai-isolate-node 0.1.51, ai-isolate-quickjs 0.3.1, ai-mcp 0.3.4, ai-sandbox 0.5.0,
  ai-sandbox-local-process 0.2.4, ai-claude-code/ai-codex 0.4.4, ai-opencode/ai-acp 0.3.4). Upstream
  moved every sibling package's peer range from an exact pin to a caret range, so the pnpm catalog
  comment explaining the old exact-pin poison is rewritten. Code Mode's dynamic binding hook was
  renamed `getSkillBindings` → `getSnippetBindings` upstream; a per-turn `RUN_FINISHED` token-usage
  chunk can now arrive as either the legacy `TokenUsage` shape or the new AG-UI spec `usage[]` array,
  so the run-log fold rebuilds it with `fromSpecTokenUsage` before turning it into a usage snapshot.

- [#597](https://github.com/conciv-dev/conciv/pull/597) [`d07737b`](https://github.com/conciv-dev/conciv/commit/d07737b093afd7e373ca7abd7c918cc572bd83d6) Thanks [@omridevk](https://github.com/omridevk)! - Every tool card entry now declares `hasEmbeddedBody`, and a trace row asks the card instead of guessing
  from raw arguments and result text.

- [#597](https://github.com/conciv-dev/conciv/pull/597) [`d07737b`](https://github.com/conciv-dev/conciv/commit/d07737b093afd7e373ca7abd7c918cc572bd83d6) Thanks [@omridevk](https://github.com/omridevk)! - Removed the unused Claude `attach` slot (`claudeAttach`, `parseLiveSessions`, `meetsReloadFloor`) and
  its `HarnessAttach`/`HarnessLiveSession`/`HarnessAttachInstall`/`HarnessAttachResult`/`HarnessAttachRemoval`
  protocol types. Nothing in the codebase called `harness.attach`, `candidates()`, `install()`, or
  `uninstall()` outside the deleted `claude/attach.ts` and its own test.

  Consolidated the duplicate `chatBusy`/`busyOf` check (identical bodies in `@conciv/ui-kit-chat` and
  `@conciv/client`) into a single `chatBusy` export from `@conciv/protocol/chat-busy`, which both
  packages already depend on.

  `@conciv/client`'s `stopping` state is now derived from the server-published run lifecycle phase
  (`runSource().lifecycle.phase === 'stopping'`) instead of a local 10s-timeout approximation; deleted
  the now-redundant `createStopState`/`isStopping` local timer and its `@solid-primitives/timer`
  dependency.

- [#597](https://github.com/conciv-dev/conciv/pull/597) [`d07737b`](https://github.com/conciv-dev/conciv/commit/d07737b093afd7e373ca7abd7c918cc572bd83d6) Thanks [@omridevk](https://github.com/omridevk)! - Delete parallel structures in the chat plane: the `toChatTool` and `makeConcivSandbox`-adjacent wrappers, the hand-rolled per-session promise chain (now `InMemoryLockStore` from `@tanstack/ai`), the duplicated code-mode event mapping on the MCP path, the abort-safe sandbox process wrappers, and the JSON-schema dereferencer (tool schemas must now serialize to one inline schema, enforced at registration).

  **Breaking for extension authors: tool names are now plain snake_case identifiers.** conciv adopts TanStack AI's tool-naming convention instead of its own dotted one. `registerTool` validates every name against `^[a-z][a-z0-9_]*$` and rejects anything else with a message naming the tool and the rule, because the code-mode isolate binds each tool as a JavaScript function (`external_<name>`). Every first-party tool was renamed accordingly: `page.<verb>` to `page_<verb>`, `server.<op>` to `server_<op>`, `canvas.*`/`comment.*`/`ios.*` to `canvas_*`/`comment_*`/`ios_*`, `pin.setState` to `pin_set_state`, `anchor.resolve` to `anchor_resolve`, `element.reference` to `element_reference`, and the `tanstack.*` family to `tanstack_*` with camelCase verbs lowered to snake (`tanstack.dataEntries` becomes `tanstack_data_entries`). Rename your own dotted tools; the CLI command shape (`conciv tools page fill`) is unchanged. Code-mode bindings are now `external_<name>` straight from `toolsToBindings`, so `sanitizeIdentifier`/`uniqueIdentifier` are gone from `@conciv/extension`, and the tool-name normalizer only strips CLI and bridge prefixes (`mcp__*__`, `tanstack_`) — it no longer folds punctuation. Tool names stored in old transcripts are left exactly as written and will render as unknown tools.

  **The TanStack extension now registers one tool per verb.** The `tanstack_page_*` namespace is gone: each page verb is registered once, under its agent-facing name, as the client tool that implements it — `tanstack_page_router_state` is now simply `tanstack_router_state`, and the server-side re-wraps that used to shadow those verbs (`routerStateServer`, `routeTreeServer`, `loaderDataServer`, `queryCacheServer`, `navigateServer`, `routerInvalidateServer`, `backServer`, `queryInvalidateServer`, `queryRefetchServer`) are deleted along with `src/shared/verb-defs.ts` and `src/client/verbs.ts`. Removed tool names: `tanstack_page_detect`, `tanstack_page_router_state`, `tanstack_page_route_tree`, `tanstack_page_data_entries`, `tanstack_page_data_get`, `tanstack_page_data_invalidate`, `tanstack_page_data_refetch`, `tanstack_page_errors_snapshot`, `tanstack_page_query_cache`, `tanstack_page_query_invalidate`, `tanstack_page_query_refetch`, `tanstack_page_navigate`, `tanstack_page_router_invalidate`, `tanstack_page_back`, and `tanstack_invalidate` (renamed to `tanstack_router_invalidate`). New names for verbs that had no curated tool: `tanstack_detect`, `tanstack_data_entries`, `tanstack_data_invalidate`, `tanstack_errors_snapshot`. Results lose the `{result: …}` envelope — `tanstack_router_state` answers `{location, matches}` directly. The page plane only transports plain records, so the three verbs whose natural answer is not one name their payload: `tanstack_data_entries` answers `{entries}`, `tanstack_errors_snapshot` answers `{errors}`, and `tanstack_loader_data` answers `{routeId, data}` (the routeId tells you which match answered when you omit it).

  **The run record is the only source of run liveness.** `packages/core/src/chat/live-runs.ts` is deleted. The four seams that used to ask a process-local map whether a session was busy now ask the `RunStore`: the extension server's `sessions.chatBusy`, the session scope's `run.live()`, the sessions RPC listing, and `subscribeSession`. All four are async as a result — `chatBusy` and `run.live()` return promises, and `listSessionMetas` takes a `running` set resolved once per list call from the new `runningThreadIds` query instead of a per-row predicate. What stays in memory is only what a database cannot hold: each in-flight run's `AbortController` and its driver promise, keyed by run id in `run-drivers.ts` and dropped when the run settles, plus the per-session lock in `session-locks.ts`.

  **One tool invalidates a route's loader data, not two.** `FrameworkClientCore['data']` loses its `refetch(key)` member: refetching a route was byte-identical to invalidating it — both call the router's `invalidate` — so the surface now carries only `invalidate(key)`, exposed to the agent as `tanstack_data_invalidate`. `QueryCacheSurface.refetch` and `tanstack_query_refetch` are untouched, because refetching a query really is not invalidating a route.

- [#597](https://github.com/conciv-dev/conciv/pull/597) [`d07737b`](https://github.com/conciv-dev/conciv/commit/d07737b093afd7e373ca7abd7c918cc572bd83d6) Thanks [@omridevk](https://github.com/omridevk)! - Delete dead chat-plane code found in a source audit of the calm-chat-plane branch:
  `snapshotToTokenUsage` (only consumer was its own test), the self-referential
  `ChatMessageSchema`/`ChatRequestSchema` (no import site anywhere), and the `replies`
  table plus `writeReply`/`replyFor` (truncated on every boot, no non-test consumer).
  A drizzle migration drops the `replies` table.

  Delete our bespoke `APPROVAL_REQUESTED_EVENT`/`ApprovalRequest`/`aguiApprovalRequestedFor`
  helpers in `@conciv/protocol`; the single emitter in `@conciv/core`'s permission gate now
  builds `@tanstack/ai`'s `ApprovalRequestedEvent` directly and stamps it with tanstack
  run/thread metadata via `withTanstackMetadata`, keeping the event name string sourced from
  `@tanstack/ai-sandbox`'s `APPROVAL_REQUESTED_EVENT` constant.

- [#597](https://github.com/conciv-dev/conciv/pull/597) [`d07737b`](https://github.com/conciv-dev/conciv/commit/d07737b093afd7e373ca7abd7c918cc572bd83d6) Thanks [@omridevk](https://github.com/omridevk)! - Draw the permission card for an approval that has no chat turn behind it. A gated MCP, registry or
  page call asked over the push socket and nothing rendered, because the pane built approval cards only
  from a transcript tool call. Pending approvals now reach the pane as records, from
  `chat.hydrate` on open and from the push socket while it is attached, and the pane renders the same
  `Permission request` card from them. The card leaves when the ask settles: the gate publishes an
  `approval-settled` chunk when a decision, a timeout, or a session stop resolves the ask.

- [#521](https://github.com/conciv-dev/conciv/pull/521) [`d23d7c8`](https://github.com/conciv-dev/conciv/commit/d23d7c820af745fd87c4048a2d089c9d995f664a) Thanks [@omridevk](https://github.com/omridevk)! - `mount(el)` now resolves only once the widget can actually honor `open()` — previously the returned promise settled as soon as the app's boot sequence finished computing, which raced ahead of the root route's `onMount` (where the open-panel listener registers). Any embedder that opens the panel immediately after `mount()` resolves — including a landing page's "Try it live" button that dispatches an early click before the widget bundle finishes loading — no longer has that open silently dropped.

  `mountConciv(extensions)` now returns the underlying `mount()` promise instead of `void`, so a caller can `await` it (or observe a rejection) instead of the widget's readiness being unobservable outside `createConciv`. Existing fire-and-forget call sites keep working unchanged; they just ignore the returned promise.

  New `@conciv/protocol/event-bus` export: `createEventBus`/`createEventBusClient`, a faithful port of the TanStack Devtools in-page event-bus protocol. It eliminates the whole "sender fires before receiver is listening" class of races, not just the one above. Every emit is wrapped as an envelope (`{type: '<pluginId>:<suffix>', payload, pluginId}`) and dispatched on one fixed bus event (`conciv-dispatch-event`); the running bus re-dispatches it as both a specific `<pluginId>:<suffix>` event and a global `conciv-global` event, and answers the fixed `conciv-connect` handshake with `conciv-connect-success`. Clients queue emits until connected, retry on a bounded loop, and flush in order on ack.

  Panel commands moved onto that protocol under the `panel` plugin id, so the wire events are now `panel:open`, `panel:close` and `panel:toggle` instead of `conciv:open-panel`, `conciv:close-panel` and `conciv:toggle-panel`, and they are spoken through a bus client rather than a bare `window.dispatchEvent`. `createConciv().open()`/`close()`/`toggle()`, the landing page's "Try it live" button, and the iOS bridge's panel open/close all emit through a client; the widget's root route subscribes with `client.on()` and starts the bus once its listeners are registered. Status events (`conciv:connection-changed`, `conciv:panel-toggled`) are unchanged raw window events.

- [#597](https://github.com/conciv-dev/conciv/pull/597) [`d07737b`](https://github.com/conciv-dev/conciv/commit/d07737b093afd7e373ca7abd7c918cc572bd83d6) Thanks [@omridevk](https://github.com/omridevk)! - Bump the `@tanstack/ai` family from the 0.48 lockstep to 0.51 (catalog-only, see `pnpm-workspace.yaml`).
  Picks up upstream fix [#1248](https://github.com/TanStack/ai/pull/1248): the client `StreamProcessor`
  dropped the first `TEXT_MESSAGE_CONTENT` delta of an assistant turn that called a tool before
  replying, so every answer that followed a tool call lost its opening text (an opening code fence,
  most visibly).

- [#597](https://github.com/conciv-dev/conciv/pull/597) [`d07737b`](https://github.com/conciv-dev/conciv/commit/d07737b093afd7e373ca7abd7c918cc572bd83d6) Thanks [@omridevk](https://github.com/omridevk)! - Run lifecycle: stop now acknowledges immediately and the session badge and timer read the run record.

  The server publishes a run-lifecycle event on the session stream when a run starts, when a stop is
  requested, and when the run driver settles it, and replays the last one to every new subscriber. Stop
  marks the run cancel-requested and acknowledges before waiting for settlement, and the transcript read
  that computes context occupancy moved off the settlement path into a later usage update.

  The widget shows a disabled "Stopping…" control from the click until the run settles, with a timeout
  fallback. FAILED now derives only from a run that ended with a terminal error, carrying that error as
  the chip's title; a denied or nonzero-exit tool call stays in the per-turn rollup and no longer flags
  the session. The elapsed timer keys on the persisted run id, so it survives a reload or a snapshot
  that re-keys every message.

## 0.0.19

## 0.0.18

### Patch Changes

- [#212](https://github.com/conciv-dev/conciv/pull/212) [`cf49d70`](https://github.com/conciv-dev/conciv/commit/cf49d70082aae2cad1a885d499afa4f735b6bddd) Thanks [@omridevk](https://github.com/omridevk)! - Sessions store a per-session transcript cwd plus attached process id/time, and harness session ids are now unique.

## 0.0.17

## 0.0.16

### Patch Changes

- [#126](https://github.com/conciv-dev/conciv/pull/126) [`85ad5da`](https://github.com/conciv-dev/conciv/commit/85ad5da09b83fa1a263578620d9ad2054b6eea1b) Thanks [@omridevk](https://github.com/omridevk)! - Add the shared `FrameworkAdapter` contract (`@conciv/protocol/framework-types`): a capability-typed
  interface for framework inspection adapters (Next.js, TanStack Start, and future Vue/Solid/Astro),
  mirroring the `HarnessAdapter` pattern so capability flags (`queryCache`, `serverFunctions`,
  `rscPayload`, `isr`, `middleware`) force their gated surfaces to be present at compile time. Ships the
  client (routes, navigation, data, errors) and server (manifest, events, logs) core surfaces plus the
  serializable data shapes agents read (`RouteMatch`, `RouteNode`, `CacheEntry`, `HydrationSnapshot`,
  `AppError`, `FrameworkEvent`, `ServerFnInfo`, …) and the `defineFrameworkAdapter` factory. The client
  core surface is fully asyncified (every `routes`/`navigation`/`data`/`errors` method returns a
  `Promise`) so an adapter can satisfy it by round-tripping through browser page verbs, and the server
  core adds `server.errors.snapshot()` alongside the manifest/events/logs surfaces. Types only; no
  adapter implementations yet.

## 0.0.15

## 0.0.14

## 0.0.13

### Patch Changes

- [#80](https://github.com/conciv-dev/conciv/pull/80) [`73c451e`](https://github.com/conciv-dev/conciv/commit/73c451e8d4175732a0e3f421300bda19b8dcf45c) Thanks [@omridevk](https://github.com/omridevk)! - Fix the context meter reading cumulative turn usage as context occupancy (issue [#78](https://github.com/conciv-dev/conciv/issues/78), e.g. 386% / 773K of 200K). `@tanstack/ai`'s `RUN_FINISHED` usage is a billing aggregate, not the live context size; each adapter feeds it differently (Claude sums every tool-loop request). Context occupancy is now a distinct `UsageSnapshot.contextTokens` field populated per-harness through a new optional `HarnessHistory.contextTokens(raw)` seam. The Claude harness derives it from the last non-sidechain assistant message's usage in the transcript (`input + cache_read + cache_creation`). The meter's ring/percent/bar render only when a harness reports real occupancy; otherwise the tracker shows honest turn billing totals with no percent-of-window framing.

## 0.0.12

## 0.0.11

## 0.0.10

## 0.0.9

## 0.0.8

## 0.0.7

## 0.0.6

## 0.0.5

### Patch Changes

- [`8cb9336`](https://github.com/conciv-dev/conciv/commit/8cb9336039f829d66166a2bb0635d97b84454139) Thanks [@omridevk](https://github.com/omridevk)! - new version with fixed deps

## 0.0.4

## 0.0.3

## 0.0.2

## 0.0.1
