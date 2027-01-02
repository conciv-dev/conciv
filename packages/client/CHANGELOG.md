# @conciv/client

## 0.0.27

### Patch Changes

- [#2009](https://github.com/conciv-dev/conciv/pull/2009) [`c683588`](https://github.com/conciv-dev/conciv/commit/c683588a826649638cb24a53e3bccee3270a2b09) Thanks [@omridevk](https://github.com/omridevk)! - A stream returned before its first read now lets go of its source. Two places in the client acquired work before the
  caller had begun iterating, so a consumer that subscribed and then changed its mind left that work running.

  A restarted settings feed could be orphaned outright. `mirroredState.follow` reads the first snapshot by hand, and if
  an existing listener threw while accepting a newer one, the catch cleared the follower while the stream was already
  suspended after its first yield — before `drain` enters the loop that would close it — so nothing returned the
  iterator and the peer subscription stayed live. Each restart with a newer snapshot left another. The failed first
  notification now returns the stream before propagating the original error, and a failure to close is reported rather
  than masking the error the listener raised. Throws from later notifications already closed the iterator through the
  drain loop and are unchanged.

  The chat connection built its readable eagerly. Merging started all four pumps, and relaying attached its sink or
  handover listener, behind a generator the caller had not begun — so a `return()` before the first `next()` completed
  without entering the body, leaving those sources running with the caller believing the stream had ended. Both
  functions are now async generators that construct the readable on first read and delegate, so a return or throw
  before that point acquires nothing. A side effect worth knowing: subscribing to chat events without reading them no
  longer buffers.

- [#2013](https://github.com/conciv-dev/conciv/pull/2013) [`556a9a4`](https://github.com/conciv-dev/conciv/commit/556a9a4111ff6a3a96d4b5059730d4f8bf5ca29e) Thanks [@omridevk](https://github.com/omridevk)! - Allow callers to pass an abort signal to `minDelay` so cancelled plugin listings release their display timers immediately.

- [#2026](https://github.com/conciv-dev/conciv/pull/2026) [`fd6008e`](https://github.com/conciv-dev/conciv/commit/fd6008ed38b3e8fc0daf4b8ec65e3b2328cc6791) Thanks [@omridevk](https://github.com/omridevk)! - `@conciv/client` now ships one client in three flavours, one entry each: `.` and `./promise` carry the base
  TypeScript surface over the oRPC contract, `./solid` carries the Solid layer and the single patched TanStack
  Query copy the widget and every plugin share, and `./effect` carries the Effect-typed rpc types only. `./chat`
  is gone: its chat-session pieces are on `./solid` and its stream pieces on `.`. TanStack Query, the chat
  session and engine reachability are imported from `@conciv/client/solid`, and plugins may require that entry
  too. The engine connection is now one retry loop with one lifetime instead of a socket state machine, so a
  socket that reaches `closed` and a graceful 1001 close can no longer park a call or the connection forever; a
  named trust reducer survives as the connection's only state. The client imports no logger of its own and
  takes an optional `evlog` `Log` instead, which the widget hands in.

- [#1988](https://github.com/conciv-dev/conciv/pull/1988) [`d4e6bc4`](https://github.com/conciv-dev/conciv/commit/d4e6bc4865d24568b60f7d835b54bae2547186c7) Thanks [@omridevk](https://github.com/omridevk)! - The composer is ready again once an outside call ends: a mirrored agent or CLI call leaves the chat stream open with no run to close it, so the session stopped treating itself as answering only while such a call was still running. It now does so for the call that just ended too, which is what left the composer offering Stop — and, after a Stop, refusing Enter for good.

- [#2027](https://github.com/conciv-dev/conciv/pull/2027) [`6de6982`](https://github.com/conciv-dev/conciv/commit/6de698230028a09bdf994cf4b2f03cf843afde0f) Thanks [@omridevk](https://github.com/omridevk)! - A plugin asks the plugin API for a query key and cannot write one. `ctx.query(name, {input, queryFn})` returns
  options whose `queryKey` carries the platform prefix and the identity of the instance the host bound, as a
  branded type only that factory produces, and plugin-facing options declare `queryKey?: never`, so writing a key
  is a type error rather than a convention.

  The query surface reaches a plugin through `@conciv/frontend-plugin-api` — `useQuery`, `useMutation`,
  `useInfiniteQuery`, `queryOptions`, `useQueryClient`, `isCancelledError` — and `@conciv/client` leaves plugin
  dependencies, so the unbranded hooks are unreachable. Each plugin instance keeps its own query cache, and
  disposing it cancels and clears that cache rather than searching it for the plugin's own prefix.

- [#2011](https://github.com/conciv-dev/conciv/pull/2011) [`196bbcb`](https://github.com/conciv-dev/conciv/commit/196bbcba4a33b385ef955dd23e4dc6cb1d07a167) Thanks [@omridevk](https://github.com/omridevk)! - Disabling or reloading a plugin cancels its pending queries before removing cached results. Closing a toast or
  letting it expire now releases its cleanup while the plugin stays active.

  The widget cancels pending `ctx.desktop?.launch(path, {line: 12})` requests when the plugin stops.

  Import query hooks from `@conciv/frontend-plugin-api`. For local queries, pass `ctx.query(name, {input, queryFn})`
  to `useQuery`. The cache belongs to the plugin instance.

- [#1965](https://github.com/conciv-dev/conciv/pull/1965) [`4f62403`](https://github.com/conciv-dev/conciv/commit/4f62403cf518cbba56ee42fb281289e63a568fe9) Thanks [@omridevk](https://github.com/omridevk)! - The engine emits `conciv.message-received` on the chat stream once the user message is in the transcript.
  If the receipt goes missing, `ChatSession` checks the transcript before returning the message. Reloading
  the same tab can recover an interrupted send ahead of any new draft. A later run error leaves a delivered
  question in the conversation.

  A same-page refusal returns the original files even when the stored copy could not keep them.
  Embedders need `ChatSession` for recovery across reloads.

- Updated dependencies [[`e697dd3`](https://github.com/conciv-dev/conciv/commit/e697dd354b76febb37065d5c9fcf111ed6ee9262), [`556a9a4`](https://github.com/conciv-dev/conciv/commit/556a9a4111ff6a3a96d4b5059730d4f8bf5ca29e), [`556a9a4`](https://github.com/conciv-dev/conciv/commit/556a9a4111ff6a3a96d4b5059730d4f8bf5ca29e), [`b8a0705`](https://github.com/conciv-dev/conciv/commit/b8a0705efd9cb9b144ca916e7bb1747255ede98c), [`ea5cac7`](https://github.com/conciv-dev/conciv/commit/ea5cac7261d13ffb4d2792b2d1c9aa7ee5b5ee6b), [`e5932d6`](https://github.com/conciv-dev/conciv/commit/e5932d6eba92db018e027b24d17fee81e7f68e0d), [`5d991ff`](https://github.com/conciv-dev/conciv/commit/5d991ffa72b05ba338f99f8bbd1847cb9c0d2adc), [`2bc0f19`](https://github.com/conciv-dev/conciv/commit/2bc0f199766d7ec0720880668a934d9f50d47981), [`4f62403`](https://github.com/conciv-dev/conciv/commit/4f62403cf518cbba56ee42fb281289e63a568fe9), [`ecf3066`](https://github.com/conciv-dev/conciv/commit/ecf3066b04417aaf1d250b88a47d2cff87e1027b)]:
  - @conciv/errors@0.0.27
  - @conciv/types@0.0.27
  - @conciv/protocol@0.0.27

## 0.0.26

### Patch Changes

- [#1399](https://github.com/conciv-dev/conciv/pull/1399) [`a96fe4c`](https://github.com/conciv-dev/conciv/commit/a96fe4c305894c830a9c457f6e8392b4f1bea9d6) Thanks [@omridevk](https://github.com/omridevk)! - New package @conciv/plugin-insights: one Insights tab shows the logs, runs and sessions conciv stores. Plugins build query utils from ctx.client.

- [#1566](https://github.com/conciv-dev/conciv/pull/1566) [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33) Thanks [@omridevk](https://github.com/omridevk)! - Each outside agent runs in its own conciv session. `conciv mcp serve` sends a harness session id on every call it forwards: the one the call's `_meta` carries (Codex's `x-codex-turn-metadata.session_id`, opencode's `ai.opencode/sessionID`), else the agent's session env variable (`CLAUDE_CODE_SESSION_ID`), else one id the hub process makes at start-up, so Codex and opencode no longer share one anonymous session. A harness init's `hub` gains `sessionMeta`, the reader of a call's `_meta`; Codex declares `sessionEnv: 'CODEX_THREAD_ID'` and opencode `sessionEnv: 'OPENCODE_SESSION_ID'`. `conciv tools` run inside an agent (its shell env variable set, no `CONCIV_SESSION_ID`) calls as that agent from outside and sends its session id, so it runs in the agent's own session; a plain terminal is unchanged. `makeRpcClient` takes a `context`, the default oRPC client context of every call, and sends each call's context as headers through the same `callHeaders` the widget uses; `RpcClientContext` gains `concivOrigin`, `concivClient` and `concivHarnessSessionId`. The header that carries an agent's own session id is renamed from `x-conciv-claude-session-id` to `x-conciv-harness-session-id` (`CONCIV_HARNESS_SESSION_HEADER`), since every agent sends one.

- [#1699](https://github.com/conciv-dev/conciv/pull/1699) [`349fd29`](https://github.com/conciv-dev/conciv/commit/349fd294fbc69ecd932cf636cf131444edb88b7f) Thanks [@omridevk](https://github.com/omridevk)! - Run chat turns on TanStack AI Effect. Stopping a turn preserves completed tool results and marks unanswered calls as cancelled in the live reply and saved transcript. Stopping before admission rejects the send with `MESSAGE_WITHDRAWN` so the composer can restore the message.

- [#1467](https://github.com/conciv-dev/conciv/pull/1467) [`e800831`](https://github.com/conciv-dev/conciv/commit/e800831bc0bae9b1c5e1e9a963260267192e4521) Thanks [@omridevk](https://github.com/omridevk)! - `@conciv/client` ships a `sign-in` skill: the sign-in flow (stored token, magic link, printed code), the `EngineTrust` calls, and the rules a new host or the login dialog must keep.

- [#1372](https://github.com/conciv-dev/conciv/pull/1372) [`80eb745`](https://github.com/conciv-dev/conciv/commit/80eb7450b1cbd0c977127c85ed6ced9faa4fdf15) Thanks [@omridevk](https://github.com/omridevk)! - The widget does not reconnect to an engine that closed its socket with 1001 (going away, a graceful stop): it shows offline and opens again on Retry, when the page is shown again, or on a reload, so a page the dev server is about to reload no longer knocks on the engine port while the engine restarts.

- [#1554](https://github.com/conciv-dev/conciv/pull/1554) [`6fbf78d`](https://github.com/conciv-dev/conciv/commit/6fbf78d2fe8c542730edcf989ff50015874d8aef) Thanks [@omridevk](https://github.com/omridevk)! - The code-exchange result (`ExchangeResultSchema`, the answer of `auth.exchange` and `requestTrustWithCode`) is a union tagged on `type`: `{type: 'trusted', token}` or `{type: 'refused', reason: 'mismatch' | 'expired'}`, in place of `{token}` or `{refused}`.

- [#1649](https://github.com/conciv-dev/conciv/pull/1649) [`03e1963`](https://github.com/conciv-dev/conciv/commit/03e1963566ae3af39ef11c1078d005aeb48b1d7a) Thanks [@omridevk](https://github.com/omridevk)! - A local process that holds the engine token can now grant a reusable browser token, so a scripted browser or a CI run reaches a signed-in widget without minting a single-use login code. `auth.grantBrowser` joins the auth contract next to `issueCode`, gated the same way, and answers the token with the id of the trust row `conciv auth revoke` lists. `conciv auth grant <url> [--label …]` is its command, and it prints the exact `localStorage` key to place the token under, spelled by `engineTokenStorageKey` from `@conciv/client`, the one speller the connection itself reads and writes through. The Vite DevTools dock mints through the same shape, so a row reads the same whichever door granted it. Every mutation of the trust file, in the engine or in the CLI, runs under an exclusive sqlite lock beside it, so a grant in flight can no longer resurrect a token another process just revoked. A grant also keeps only the origin of the page URL it was given, so a path, query, fragment or userinfo in that URL never reaches the trust file.

  A granted token now dies on its own. `--ttl` is how long the grant lives, written the way a person types a duration (`90s`, `30m`, `2h`, `7d`), one hour by default and thirty days at most, and it lands on the trust row as `expiresAt`, which `conciv auth revoke` prints — `null` for a browser a person logged in with a code, which keeps its trust until it is revoked. From the moment a grant expires the engine refuses that token and closes the socket holding it, exactly as a revoke does, and the next guarded write of the trust file drops the dead row. `conciv auth grant --out <path>` writes the token to a file only its owner can read and leaves the token out of the answer, which then carries the id, the expiry, the storage key and the path, so a credential need never reach a log or another command's arguments. The CLI writes that file at mode 0600 and chmods it to 0600 after, so a path that already held a looser file is not left readable. The test kit's engine handle grants too (`engine.grantBrowser({label, origin, ttlMs})`), so a browser test receives only the granted token and never the engine token. The runbook is `docs/agents/dev-server.md`, and it now says which credential a command line still exposes: a one-time code, which `conciv auth link --open` hands to the opener as an argument, is short-lived and single use, while a granted token is reusable, which is what `--out` is for.

- [#1353](https://github.com/conciv-dev/conciv/pull/1353) [`8e83a4d`](https://github.com/conciv-dev/conciv/commit/8e83a4db884df9b7a522db926d9fbe0ef26bff01) Thanks [@omridevk](https://github.com/omridevk)! - An outside agent's call is admitted once: a hub call with a tab needs that tab open and asks the user's Allow to act in it; with no tab it runs in the agent's own session when its session id came with it, else outside any tab. A background job is delivered by its owner: one a hub agent started is returned to that agent's `wait_jobs` and never posted in the chat (`ctx.job.deliver`); the owner is the agent in its own session when it forwards a session id (two Claude Code sessions in one tab each read only their own jobs; `Tool.Context.clientSession`, `caller.clientSession`). The agent still reads its jobs with `wait_jobs` after the user closed the tab (`list_tabs` with that tab answers it with `state: 'closed'`; acts there are still refused as not open), and a finished job its agent leaves unread is dropped after 10 minutes. One tool that cannot be offered (an invalid definition, an unreadable schema, a name the sandbox cannot bind) is left out of the tool list on its own, told to the agent by `discover_tools` and by a call of its name, and logged once with its declared error; every other tool still lists and runs. The in-chat `execute_typescript` refuses a `tab` other than its own session with `ai.TAB_NOT_YOURS` instead of ignoring it. Direct tools over MCP take `{tab?, input}`. The test utilities' `Outside` takes `{waitJob: true}` to follow a handed-off job to its result. The guide `conciv init` writes and the conciv skill name the `conciv` MCP tools first and keep the CLI as the fallback.

- [#1441](https://github.com/conciv-dev/conciv/pull/1441) [`17d57f6`](https://github.com/conciv-dev/conciv/commit/17d57f6c2f1375ed36bb9798e7945a1a703789e7) Thanks [@omridevk](https://github.com/omridevk)! - `list_tabs` lists a page whose widget is not authorized yet, so an agent no longer concludes nothing is open. The row is `{tab, project?, branch?, root, href, pageTitle, state: 'unauthorized', authorize}`, where `authorize` says to ask the user to enter the 6-digit code the dev server printed, or to open its Link line. `execute_typescript`, `discover_tools` and a direct tool called with that tab fail with `ai.TAB_NOT_AUTHORIZED`, naming the page and the same fix. The widget sends its page's origin, path and title in the socket's `conciv:trust` frame (`SocketTrustFrameSchema` takes an optional, bounded `page`; `makeBrowserEngineConnection` takes a `page` option); the engine keeps it only while that socket is open and untrusted, at most 32 pages, and it grants that socket nothing.

- [#1466](https://github.com/conciv-dev/conciv/pull/1466) [`e189130`](https://github.com/conciv-dev/conciv/commit/e189130cf7634678e953a6404420c46bd8727f16) Thanks [@omridevk](https://github.com/omridevk)! - A login code that expires, or that five wrong tries used up, is replaced at once by the engine, as devframe does: on an `expired` answer the engine prints a new code itself, and the login dialog says "That code expired. A new code was printed in your terminal.", so there is no "Send a new code" to click first. The engine answers the fifth wrong code with `expired` instead of `mismatch`, because that try drops the code. The login dialog's engine calls are mutations whose state is the notice it shows; a refused code is logged without the code. While the dev server is down, a code typed in the login dialog says the login failed and "Send a new code" says no code was sent, instead of showing nothing. The widget's logs before sign-in, the login dialog's included, now reach the browser console at the page's log level instead of being dropped until the engine names a level.

- [#1464](https://github.com/conciv-dev/conciv/pull/1464) [`8b28d21`](https://github.com/conciv-dev/conciv/commit/8b28d2113aadc3c6f58d62f80001de84c038f623) Thanks [@omridevk](https://github.com/omridevk)! - A magic-link sign-in on a Next.js page no longer leaves `#conciv_otp=…` in the URL, neither when the page is still
  compiling as the link opens nor after a later server refresh. `consumeMagicLinkCode` (`@conciv/client/magic-link`) reads
  the code and removes it from the URL at once, without Next's router mark in the history state, so Next syncs to the
  stripped URL. It runs in two places: the Next, webpack and rspack starter, before Next reads the URL, which hands the code
  to the widget as `ConcivInit.loginCode`; and the widget itself as it renders, for every other mount. The code's name and
  the link builder live once in `@conciv/protocol/magic-link` (`MAGIC_LINK_PARAM`, `magicLinkUrl`), which the engine's
  login banner and `conciv auth link` use. `mountConciv` now takes one options object, `{plugins, logLevel, loginCode}`. A
  failed exchange no longer leaves the code in the URL for a reload to retry: the user enters the code their terminal
  prints.

- [#1262](https://github.com/conciv-dev/conciv/pull/1262) [`f908e55`](https://github.com/conciv-dev/conciv/commit/f908e551eff05050357e3f2be87c587a12824ca6) Thanks [@omridevk](https://github.com/omridevk)! - After a magic-link sign-in on a Next.js page, the login code no longer comes back into the URL. The widget removed `#conciv_otp=…` with Next's own history state, which Next treats as its own call and does not sync into its router, so the next router update (a refresh, a dev rebuild) wrote the code back. The widget now removes it as an outside URL change, which Next adopts; other routers keep their history state.

- [#1603](https://github.com/conciv-dev/conciv/pull/1603) [`bc3d337`](https://github.com/conciv-dev/conciv/commit/bc3d3375ec6d11c715d945ede3ce744cddefeef4) Thanks [@omridevk](https://github.com/omridevk)! - A sign-in link leaves the page's fragment as it found it, and so does the page the widget reports. A fragment is never parsed as a query string: it splits at its first `?` into a route and a parameter list, the route is passed through untouched, the parameters are `&`-separated parts matched by key, and a fragment with nothing to change comes back byte for byte. `magicLinkUrl` appends the one-time code to whatever the fragment already holds, joined the way that fragment is written: `conciv_otp=CODE` on an empty fragment, `&conciv_otp=CODE` after a query part or after a parameter list such as `#tab=cart`, and `?conciv_otp=CODE` on a route such as `#/dashboard`, and the widget removes it wherever it sits in the parameter list, so writing a code into a URL and consuming it gives the URL back exactly and a hash-routed page lands on its own route. The url a page reports and the url the page plugin redacts mask only the parameter half, so `page_route` and `browser_tabs_list` show the agent the route the page is on instead of a re-encoded one.

- [#1405](https://github.com/conciv-dev/conciv/pull/1405) [`0a7cf3b`](https://github.com/conciv-dev/conciv/commit/0a7cf3bd9290909f02ed994a4f3540a66ab09dcb) Thanks [@omridevk](https://github.com/omridevk)! - No loader flash: `minDelay(work)` in `@conciv/client` and `MIN_DELAY = {ms: 300, minMs: 500}` in `@conciv/types` (both re-exported from `@conciv/frontend-plugin-api`) settle work that finishes within 300ms at once, and anything slower no earlier than 800ms after it started. The engine query utils wrap a query's first load and every mutation in it, plugin bundle loads go through it, and the router's `defaultPendingMs`/`defaultPendingMinMs` read the same constant. The kit `Loader` (and so a busy button) stays hidden for the first 300ms through the `--chat-show-delay` token and the `anim-show-delayed` shortcut. The recorder waits for its recording and player through Suspense instead of its own loading branches. Plugins get `ctx.ui.Loading({title})`, a whole loading state (a small spinner above the title) that shows nothing for the first 300ms; the recorder, the terminal, the TanStack devtools and the shell's own loading states use it, so their titles no longer flash either.

- [#1599](https://github.com/conciv-dev/conciv/pull/1599) [`abc466f`](https://github.com/conciv-dev/conciv/commit/abc466f7e15b088af2426bb6d45b074570cbaf13) Thanks [@omridevk](https://github.com/omridevk)! - The widget no longer keeps an active session of its own. The session it acts on is the one its route names — the panel's session, the pop-out's, or the quick terminal's focused pane — and it is nothing when the route names none, so the session header on every call, the chat kept alive for a closed panel, the launcher's working state and a plugin's attached session all read that one fact instead of the last session the widget happened to be on. The launcher reads its working state from the live chat rather than a `sessions.get` poll. `chat.permissionDecision` now names the session the ask belongs to in its input, as `chat.uiReply` does, so answering a permission card never depends on which chat the widget is showing.

- [#1241](https://github.com/conciv-dev/conciv/pull/1241) [`9bba78e`](https://github.com/conciv-dev/conciv/commit/9bba78e540ece77afa552cc549e4ed5dfabe9deb) Thanks [@omridevk](https://github.com/omridevk)! - conciv needs Node 22.19 or later. Effect 4.1 and undici 8 declare `>=22.19.0`, so every published package now declares that floor in `engines.node`. The page plugin uses js-beautify 1.15, whose dependencies install on every Node 22.19+ release; js-beautify 2 pulled `nopt` and `abbrev` that refuse Node 22.19 to 22.22.1 and 24.0 to 24.14.

- [#1232](https://github.com/conciv-dev/conciv/pull/1232) [`dbd4e3d`](https://github.com/conciv-dev/conciv/commit/dbd4e3d2dcf84b280325d164909e980bab116940) Thanks [@omridevk](https://github.com/omridevk)! - A tab that is already open signs in when another tab of the same browser signs in. The engine token is kept per browser in `localStorage`, but a tab only read it when it started, so an open tab stayed on "Unauthorized" until it was reloaded. The connection now listens for the token's `storage` event and checks the stored token again.

- [#1373](https://github.com/conciv-dev/conciv/pull/1373) [`15c851a`](https://github.com/conciv-dev/conciv/commit/15c851add6071aab439073dd36c6d2a5cddc0f41) Thanks [@omridevk](https://github.com/omridevk)! - An outside agent's call no longer runs as the panel's own run. The engine sends a `conciv.outside-call` event when the call starts and ends (its agent, its run id, and how it ended), and `chat.stop` with the call's run id stops that call only. The panel shows the call in a strip above the composer (the agent, its step, a timer and its own Stop), the composer stays free, and no reply is announced for it. Plugins read it as `SessionRun.outside()`. The page plugin's agent effect now lasts the whole outside call, one steady glow and cursor, instead of fading between its actions.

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

- [#1414](https://github.com/conciv-dev/conciv/pull/1414) [`13dbd04`](https://github.com/conciv-dev/conciv/commit/13dbd04227cf8a162a816c2e6a2e5fc5bbb25175) Thanks [@omridevk](https://github.com/omridevk)! - A plugin store the engine keeps now keeps loading when the engine answers its read with an error, instead of staying not ready for good.

- [#1690](https://github.com/conciv-dev/conciv/pull/1690) [`af43ced`](https://github.com/conciv-dev/conciv/commit/af43ced6976ed06b0c3e6397e8b4ce960cd64882) Thanks [@omridevk](https://github.com/omridevk)! - Plugin RPC methods can declare a GET path. The engine mounts it under `/plugins/<encoded RPC id>`, and the typed client can call the method or format its URL locally with `.url(input)`.

- [#1624](https://github.com/conciv-dev/conciv/pull/1624) [`3e964a9`](https://github.com/conciv-dev/conciv/commit/3e964a9813785792d7bf006660c841d4c79d6fa0) Thanks [@omridevk](https://github.com/omridevk)! - A user preference is declared once, in a file for its area, and read by key. `@conciv/types` holds the declarations and derives the key union, the key guard, the layer decode and each key's type from them; `@conciv/client` reads a key out of ordered layers with `latest`; the widget decodes each layer once and asks for the field it needs.

- [#1385](https://github.com/conciv-dev/conciv/pull/1385) [`34242b8`](https://github.com/conciv-dev/conciv/commit/34242b86426325962d3612fa21fbe06039fd3325) Thanks [@omridevk](https://github.com/omridevk)! - `makeRouterUtils` builds query and mutation options over any oRPC client router (`makeQueryUtils` is it over the engine client), so a plugin builds them for the engine procedures it calls. The Figma key settings, the session picker's pages and the quick terminal's Split pane read and write through those options, and a new search index version refreshes the picker's search.

- [#1508](https://github.com/conciv-dev/conciv/pull/1508) [`9c2848c`](https://github.com/conciv-dev/conciv/commit/9c2848c027269d73cc44b2397c89ab6c64417386) Thanks [@omridevk](https://github.com/omridevk)! - After the engine socket fails or closes, the client opens a new socket only once the engine answers its `/health` route over HTTP. While the engine is unreachable it checks `/health` on the reconnect schedule instead of opening sockets, Retry included. In Firefox-based browsers, sockets to an engine that is gone made the next ones wait, so a widget stayed on "conciv couldn't reach the engine" long after the engine was back.

- [#1554](https://github.com/conciv-dev/conciv/pull/1554) [`6fbf78d`](https://github.com/conciv-dev/conciv/commit/6fbf78d2fe8c542730edcf989ff50015874d8aef) Thanks [@omridevk](https://github.com/omridevk)! - The widget's router context holds only `conciv`; its screens read the engine, login, platform and page host from hooks. The storage-full notice is a callback the widget passes to its local persistence. One login provider owns the login: the link code, the boot login at page load and the spent-link notice's reset when trust comes back; the login screen no longer opens by itself. The login's writes (the link exchange, the code request) are mutations keyed by the engine's oRPC procedures; the login state is the engine connection's own trust status.

  `@conciv/client` re-exports TanStack Query's `queryOptions` and `mutationOptions`.

- [#1459](https://github.com/conciv-dev/conciv/pull/1459) [`5f39942`](https://github.com/conciv-dev/conciv/commit/5f399427ed22800a698902da103605455f2104f7) Thanks [@omridevk](https://github.com/omridevk)! - Under a test config that sets CONCIV_TEST, MIN_DELAY keeps its 300 ms show delay and drops its 500 ms minimum hold, so minDelay and the router's pending pane read one value and nothing else checks for tests.

- [#1566](https://github.com/conciv-dev/conciv/pull/1566) [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33) Thanks [@omridevk](https://github.com/omridevk)! - Every rpc call carries its browser tab. `makeEngineRpcClient(connection, {session?, tab?})` sends the session and the browser tab as the `x-conciv-session-id` and `x-conciv-browser-tab-id` headers, and the widget sends its own tab on every call. The engine reads the tab header (a malformed one is `BAD_REQUEST`) and passes it into a plugin tool's `Tool.Context.browserTabId` through `registry.invoke`.

- [#1333](https://github.com/conciv-dev/conciv/pull/1333) [`4c0e4e0`](https://github.com/conciv-dev/conciv/commit/4c0e4e075bd6b7dcb908621d79091159aa022d60) Thanks [@omridevk](https://github.com/omridevk)! - `runs.list` on the engine contract reads every stored run, newest first a page at a time, filtered by session, status and start time, each with its harness, model, status, duration, error and token usage. Each run now records the model it ran on (`chat_runs.model`). Plugins call it as `ctx.client.runs.list`.

- [#1330](https://github.com/conciv-dev/conciv/pull/1330) [`680c33c`](https://github.com/conciv-dev/conciv/commit/680c33c7ba9561604028c77014fb1fbbe7b1d55c) Thanks [@omridevk](https://github.com/omridevk)! - `@conciv/errors` has `startLogger(level, options)`, which sets up evlog at a log level (`off` turns it off) with the rest of evlog's options. The CLI, the page mount logger, the widget's log, the dev server's host log, the Next.js widget start and `conciv-try` all use it instead of their own copy.

- [#1249](https://github.com/conciv-dev/conciv/pull/1249) [`a309177`](https://github.com/conciv-dev/conciv/commit/a3091775af2f9b58660b51ae0baaa4cfdd8f66e0) Thanks [@omridevk](https://github.com/omridevk)! - Every package declares `sideEffects`: `false`, or the narrowest list of files that run something at load (CSS, worker and CLI entries, the Next.js widget start, the mascot's GSAP plugin registration, the page plugin's hot-update listener, the engine's module digest probe), so bundlers drop the modules a host does not use. Error catalogs and pure factories carry `@__PURE__` / `@__NO_SIDE_EFFECTS__` annotations.

- [#1328](https://github.com/conciv-dev/conciv/pull/1328) [`d5aa3d6`](https://github.com/conciv-dev/conciv/commit/d5aa3d6dcf05187ab9e44b50eb77a7a73f55c940) Thanks [@omridevk](https://github.com/omridevk)! - A tab no longer locks other tabs out of the engine. The trust check starts its 3 s clock only once the socket is open,
  so a slow connect keeps the page checking instead of reporting the dev server unreachable. A hidden tab drops a connect
  attempt that has not opened and makes none until it is shown again, then reconnects at once. A connect that does not
  open is given up after 5 s instead of 30 s.

  The "couldn't reach the engine" screen now goes away by itself once the engine can be reached again, instead of waiting for Retry.

- [#1674](https://github.com/conciv-dev/conciv/pull/1674) [`ab99762`](https://github.com/conciv-dev/conciv/commit/ab99762b4b51e37cb517c51f3e65a78bb1c25068) Thanks [@omridevk](https://github.com/omridevk)! - Stop halts the reply the instant it is pressed. The chat session now marks the run stopped and cuts the local
  stream in the press's own tick, and runs the stop rpc and the history reconcile behind that, instead of keeping
  the thread streaming and the composer busy until the engine had torn the run down. A stop the engine refuses
  puts the run back as running and hands the error on, and a lifecycle still in flight can no longer put a stopped
  run back to running.

- [#1362](https://github.com/conciv-dev/conciv/pull/1362) [`f7a7b7e`](https://github.com/conciv-dev/conciv/commit/f7a7b7e545dfd83a531552031243b9c53ee85df1) Thanks [@omridevk](https://github.com/omridevk)! - TanStack AI moves to 1.11 (`@tanstack/ai` 1.11.0, `ai-sandbox` 1.7.0, `ai-client` 1.4.0, `ai-persistence` 1.2.0, `ai-code-mode` 1.2.0, `ai-solid` 1.3.0, the Claude Code, Codex, opencode and ACP adapters, `ai-mcp` 1.3.3). The `sandbox.status` activity row that TanStack now sends at the start of every turn is dropped by the engine, so it is never sent, stored or drawn. The chat makes no turn for any other activity row, such as the `sandbox.approval` row the opencode adapter sends when opencode asks, so the thread looks as it did.

- [#1382](https://github.com/conciv-dev/conciv/pull/1382) [`4d0b511`](https://github.com/conciv-dev/conciv/commit/4d0b51195e8a27d5dcbe09f12d8ea51c4f038d9d) Thanks [@omridevk](https://github.com/omridevk)! - Escape closes the panel while a tool card, trace or reasoning block is expanded; before, any expanded one kept the panel open. Hand-rolled copies of library code are replaced by the libraries already in use: media queries by `@solid-primitives/media`, resize and font-load listeners by the solid primitives, the online listener by TanStack Query's `onlineManager`, the persist batch by a `@tanstack/pacer` Debouncer, plugin dialog Escape and exit by zag's layer stack and Presence, the page agent's waits by Solid's `observable` and `AbortSignal`, and the engine's port retry, waits and races by Effect. `createLatest` leaves the plugin API (it had no caller; read async data with `useQuery`), and `useSizeHandle` leaves `@conciv/ui-kit-chat` (no caller).

- [#1487](https://github.com/conciv-dev/conciv/pull/1487) [`4580612`](https://github.com/conciv-dev/conciv/commit/458061261a87aea92621fff71b01dbfd1b0e994e) Thanks [@omridevk](https://github.com/omridevk)! - Each widget on a page sends its log lines to its own engine. Before, the last widget to mount took every widget's lines, and after it unmounted they reached no engine. A plugin's `ctx.log` and its runtime's `Log` lines go to the widget that runs it. A widget that fails to start, and a kit failure with no callback to take it, is reported to the page console with `reportError`.

  The widget's `logLevel` option is gone from `createConciv`, `mountConciv` and the React, Preact and Solid `ConcivWidget` props, and the bundler plugins no longer pass it to the page: the engine's log level decides which widget lines are kept. A line the widget logs after it unmounts, and a batch the engine never took, is printed to the page console.

  A plugin's `ctx.log` (engine and browser) and `useLog()` are evlog's `Log` and take evlog's call forms: `ctx.log.info({message: 'the sync ran', count})`, `ctx.log.error({message: 'the sync failed', error})`.

- [#1441](https://github.com/conciv-dev/conciv/pull/1441) [`17d57f6`](https://github.com/conciv-dev/conciv/commit/17d57f6c2f1375ed36bb9798e7945a1a703789e7) Thanks [@omridevk](https://github.com/omridevk)! - A widget that is not authorized yet asks its engine only for the login procedures: its log level, event and session streams and plugin calls wait until the browser is trusted and then go, so the engine no longer logs a refused call for each. `trustedAgain` takes an optional status test and is exported from `@conciv/client`.
- Updated dependencies [[`edd5800`](https://github.com/conciv-dev/conciv/commit/edd580062f540409dc483a5096961955e9399b98), [`47c3964`](https://github.com/conciv-dev/conciv/commit/47c3964949144487b7c222509a89f30fbc4ece33), [`6ae8d11`](https://github.com/conciv-dev/conciv/commit/6ae8d11a2bce507dcfbc06d8ac0571cba28461e0), [`5964065`](https://github.com/conciv-dev/conciv/commit/5964065162b0d518191040f8e7c5f33778ab3034), [`3a502e9`](https://github.com/conciv-dev/conciv/commit/3a502e9c5570f7078e1a992b528fee54ce5fdd18), [`b6b8632`](https://github.com/conciv-dev/conciv/commit/b6b86321323217f9d53aa6b24eb30f452f2f36fd), [`d61feb6`](https://github.com/conciv-dev/conciv/commit/d61feb60ab55ef7a10b155bbaecdea01ffa84d3f), [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33), [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33), [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33), [`349fd29`](https://github.com/conciv-dev/conciv/commit/349fd294fbc69ecd932cf636cf131444edb88b7f), [`c365881`](https://github.com/conciv-dev/conciv/commit/c3658815bab141b76f6928c6263793946231bdaa), [`f1aa74c`](https://github.com/conciv-dev/conciv/commit/f1aa74c697d6958481cdd0d69240faa67c54d4f2), [`8475d65`](https://github.com/conciv-dev/conciv/commit/8475d6554abbacd5571d8048214d443238ad49b5), [`36cbeef`](https://github.com/conciv-dev/conciv/commit/36cbeef1464e6893cd8ceb81555529a51c49258b), [`5dcbce8`](https://github.com/conciv-dev/conciv/commit/5dcbce875ed344a62f155c4a5fb05515607f8faa), [`88caf6a`](https://github.com/conciv-dev/conciv/commit/88caf6ac619d270501dfbfbfe1f7b466c4da2016), [`6fbf78d`](https://github.com/conciv-dev/conciv/commit/6fbf78d2fe8c542730edcf989ff50015874d8aef), [`03e1963`](https://github.com/conciv-dev/conciv/commit/03e1963566ae3af39ef11c1078d005aeb48b1d7a), [`74386f8`](https://github.com/conciv-dev/conciv/commit/74386f879bb39a2ebb2ba511314320a53500195b), [`871671a`](https://github.com/conciv-dev/conciv/commit/871671abea56d7d9599d2fcb94381cf18dd7b209), [`88c126a`](https://github.com/conciv-dev/conciv/commit/88c126afc5ad556573f4e5fa05ec37edebb3bca4), [`8e83a4d`](https://github.com/conciv-dev/conciv/commit/8e83a4db884df9b7a522db926d9fbe0ef26bff01), [`8e83a4d`](https://github.com/conciv-dev/conciv/commit/8e83a4db884df9b7a522db926d9fbe0ef26bff01), [`5964065`](https://github.com/conciv-dev/conciv/commit/5964065162b0d518191040f8e7c5f33778ab3034), [`17d57f6`](https://github.com/conciv-dev/conciv/commit/17d57f6c2f1375ed36bb9798e7945a1a703789e7), [`680c33c`](https://github.com/conciv-dev/conciv/commit/680c33c7ba9561604028c77014fb1fbbe7b1d55c), [`680c33c`](https://github.com/conciv-dev/conciv/commit/680c33c7ba9561604028c77014fb1fbbe7b1d55c), [`e189130`](https://github.com/conciv-dev/conciv/commit/e189130cf7634678e953a6404420c46bd8727f16), [`f7f722b`](https://github.com/conciv-dev/conciv/commit/f7f722b264979cadd09d739907f2d8a2c37a417d), [`17d57f6`](https://github.com/conciv-dev/conciv/commit/17d57f6c2f1375ed36bb9798e7945a1a703789e7), [`f796d92`](https://github.com/conciv-dev/conciv/commit/f796d92068c1b0c5d937b85552f2c8b9748cfbf6), [`8b28d21`](https://github.com/conciv-dev/conciv/commit/8b28d2113aadc3c6f58d62f80001de84c038f623), [`bc3d337`](https://github.com/conciv-dev/conciv/commit/bc3d3375ec6d11c715d945ede3ce744cddefeef4), [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33), [`0a7cf3b`](https://github.com/conciv-dev/conciv/commit/0a7cf3bd9290909f02ed994a4f3540a66ab09dcb), [`abc466f`](https://github.com/conciv-dev/conciv/commit/abc466f7e15b088af2426bb6d45b074570cbaf13), [`9bba78e`](https://github.com/conciv-dev/conciv/commit/9bba78e540ece77afa552cc549e4ed5dfabe9deb), [`15c851a`](https://github.com/conciv-dev/conciv/commit/15c851add6071aab439073dd36c6d2a5cddc0f41), [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33), [`5c7f9f4`](https://github.com/conciv-dev/conciv/commit/5c7f9f40fa091c499eddba5fdcef9bff4ce8d45f), [`d041978`](https://github.com/conciv-dev/conciv/commit/d041978c739497ba6920756bb7be466b6bd07589), [`055b6cf`](https://github.com/conciv-dev/conciv/commit/055b6cfab6709635a3597d2e4aaebfddca650c30), [`968dea8`](https://github.com/conciv-dev/conciv/commit/968dea89cff6c10d43cdc80be38210d404a378ba), [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33), [`b0f1e38`](https://github.com/conciv-dev/conciv/commit/b0f1e3836ed92fe8c7c840f9722f63110e09d513), [`5964065`](https://github.com/conciv-dev/conciv/commit/5964065162b0d518191040f8e7c5f33778ab3034), [`279827c`](https://github.com/conciv-dev/conciv/commit/279827c5c86113e07fb769cb8820c1e683cb2118), [`2c12a2b`](https://github.com/conciv-dev/conciv/commit/2c12a2bdd69de74e98108b0b585ef9825326437e), [`59acc19`](https://github.com/conciv-dev/conciv/commit/59acc195544192991252a8e07b5d6f07b639ee72), [`90a666f`](https://github.com/conciv-dev/conciv/commit/90a666feee0f0143ffe7fd326a49cde27ac0e576), [`1e78b33`](https://github.com/conciv-dev/conciv/commit/1e78b3371a2445c01dc75e3a0d76f132df3b3150), [`af43ced`](https://github.com/conciv-dev/conciv/commit/af43ced6976ed06b0c3e6397e8b4ce960cd64882), [`3e964a9`](https://github.com/conciv-dev/conciv/commit/3e964a9813785792d7bf006660c841d4c79d6fa0), [`d5a802b`](https://github.com/conciv-dev/conciv/commit/d5a802b6ca463e28aecd19712204def32603e8f5), [`5f39942`](https://github.com/conciv-dev/conciv/commit/5f399427ed22800a698902da103605455f2104f7), [`4c0e4e0`](https://github.com/conciv-dev/conciv/commit/4c0e4e075bd6b7dcb908621d79091159aa022d60), [`aa122fc`](https://github.com/conciv-dev/conciv/commit/aa122fc90e67daac08e0dd61844958368905db09), [`038aca6`](https://github.com/conciv-dev/conciv/commit/038aca67adec7ddeae71d0dc52c406068586d451), [`038aca6`](https://github.com/conciv-dev/conciv/commit/038aca67adec7ddeae71d0dc52c406068586d451), [`fc81af0`](https://github.com/conciv-dev/conciv/commit/fc81af0f015246fbd1c434b088f9181bfd7675d8), [`1030ed4`](https://github.com/conciv-dev/conciv/commit/1030ed45536bde229d4bb86307d526a5a7cc7a2e), [`680c33c`](https://github.com/conciv-dev/conciv/commit/680c33c7ba9561604028c77014fb1fbbe7b1d55c), [`a309177`](https://github.com/conciv-dev/conciv/commit/a3091775af2f9b58660b51ae0baaa4cfdd8f66e0), [`ffe229e`](https://github.com/conciv-dev/conciv/commit/ffe229efd8199f143d00246607a13024e1f31cac), [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33), [`279827c`](https://github.com/conciv-dev/conciv/commit/279827c5c86113e07fb769cb8820c1e683cb2118), [`f7a7b7e`](https://github.com/conciv-dev/conciv/commit/f7a7b7e545dfd83a531552031243b9c53ee85df1), [`ab99762`](https://github.com/conciv-dev/conciv/commit/ab99762b4b51e37cb517c51f3e65a78bb1c25068), [`02e03ac`](https://github.com/conciv-dev/conciv/commit/02e03ace7f819f3456403187a167733c45e718c9), [`d928775`](https://github.com/conciv-dev/conciv/commit/d92877546e3e25417422cfe94b5e8e5a3630acfd), [`e95bf9e`](https://github.com/conciv-dev/conciv/commit/e95bf9e5bd8a0a6d99c90836f0d5f702cebfb004), [`5aa3098`](https://github.com/conciv-dev/conciv/commit/5aa3098491a01099dfd5590b4af23a0b698a03bd), [`4d0b511`](https://github.com/conciv-dev/conciv/commit/4d0b51195e8a27d5dcbe09f12d8ea51c4f038d9d), [`59acc19`](https://github.com/conciv-dev/conciv/commit/59acc195544192991252a8e07b5d6f07b639ee72), [`c365881`](https://github.com/conciv-dev/conciv/commit/c3658815bab141b76f6928c6263793946231bdaa), [`573a2f2`](https://github.com/conciv-dev/conciv/commit/573a2f2361f8211c418545235e6516471a83be7d), [`f6ca354`](https://github.com/conciv-dev/conciv/commit/f6ca354dab51ae2d4e1525aebbd1e975e59eae7a), [`1ce9494`](https://github.com/conciv-dev/conciv/commit/1ce9494c225eef16865aab70bc254b404fe6c05f), [`6038be6`](https://github.com/conciv-dev/conciv/commit/6038be64d9bb35a4ce37157396f553472590d232), [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33)]:
  - @conciv/types@0.0.26
  - @conciv/errors@0.0.26
  - @conciv/protocol@0.0.26

## 0.0.25

### Patch Changes

- [#1217](https://github.com/conciv-dev/conciv/pull/1217) [`74d3b55`](https://github.com/conciv-dev/conciv/commit/74d3b550f749a7beb5fade7d735d7a41caf8ad41) Thanks [@omridevk](https://github.com/omridevk)! - Every library builds with tsdown, as devframe builds its packages; Vite builds only the app bundles (the widget, the
  shell and the plugins' `./plugin-experimental` bundles). A library's `dependencies` and `peerDependencies` stay
  external, so some kits now import packages they used to bundle. `@conciv/unplugin` depends on `@conciv/protocol`.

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

- [#1219](https://github.com/conciv-dev/conciv/pull/1219) [`9d9166b`](https://github.com/conciv-dev/conciv/commit/9d9166bd4cc8ca109b2df2bd734d04669d732b23) Thanks [@omridevk](https://github.com/omridevk)! - A plugin can declare an integration and read its secret without the secret ever reaching the browser. Inside its `effect` (or `setup` on the promise entry) a plugin registers integrations and their sign-in methods (`oauth`, `command`, `key`, `external`, `env`) with `ctx.integration.transform`, and reads the active connection's value with `ctx.integration.connection.active` and `ctx.integration.connection.resolve`; an expiring oauth token refreshes once however many callers ask, and `ctx.credential.activate` picks which stored credential an integration uses. Credentials are stored per user in the home database (`home.db`), so every project the user opens sees them and none lands in a project folder. Every secret (a key, an oauth access and refresh token) is an Effect `Redacted` in the engine and the plugin API, so logs, tool output, events and rpc answers show `<redacted>`; only the credential table holds the plain value. The engine's rpc gains `credential.*` (list, create, update, activate, remove) and `integration.*` (list, get, connect a key or an external credential, the oauth and command sign-in attempts).

- [#1212](https://github.com/conciv-dev/conciv/pull/1212) [`1237734`](https://github.com/conciv-dev/conciv/commit/1237734bce516783f7dbc4f40e6ef2c8fba4765d) Thanks [@omridevk](https://github.com/omridevk)! - Every package builds with Vite: one shared library build in `@internal/vite-config` (Vite environments, `rolldown-plugin-dts` for the declarations). tsdown and the separate `tsc` declaration step are gone. Libraries with several entries ship one file per module, so no declaration chunk sits outside `exports`. `experimental()` configures only the `client` environment.
- Updated dependencies [[`74d3b55`](https://github.com/conciv-dev/conciv/commit/74d3b550f749a7beb5fade7d735d7a41caf8ad41), [`ffb91f8`](https://github.com/conciv-dev/conciv/commit/ffb91f8e745efb2bdac7a898fba1b597a3b527ee), [`1e1c3e5`](https://github.com/conciv-dev/conciv/commit/1e1c3e51d7e1adeb709b54136f5d3e3e2f8d3243), [`1173bd1`](https://github.com/conciv-dev/conciv/commit/1173bd1df39283754eae2b9e3f420ba33777941a), [`9d9166b`](https://github.com/conciv-dev/conciv/commit/9d9166bd4cc8ca109b2df2bd734d04669d732b23), [`8b8bc6f`](https://github.com/conciv-dev/conciv/commit/8b8bc6fd56da74578a3e8316e1c922d5cbf8cc6e), [`1237734`](https://github.com/conciv-dev/conciv/commit/1237734bce516783f7dbc4f40e6ef2c8fba4765d)]:
  - @conciv/errors@0.0.25
  - @conciv/protocol@0.0.25
  - @conciv/types@0.0.25

## 0.0.24

### Patch Changes

- [#1198](https://github.com/conciv-dev/conciv/pull/1198) [`9c7cf6e`](https://github.com/conciv-dev/conciv/commit/9c7cf6ed99e51b5945d98d953df2d3d098d08172) Thanks [@omridevk](https://github.com/omridevk)! - The engine, the widget and the CLI now speak oRPC 2 (2.0.0-beta.53). The oRPC 2 wire format differs from oRPC 1, so all three must run the same release: an older widget bundle cached in a host page, or an older globally installed CLI, cannot talk to a newer engine until it is upgraded.

  The rpc procedures `registry.call` and `plugin.call` are now `registry.invoke` and `plugin.invoke`: an oRPC 2 client treats a property named `call` as `Function.prototype.call`, so a procedure of that name cannot be reached. The `conciv plugin call` command and a plugin's `ctx.client.rpc.call` keep their names.

  Every rpc error now answers with the HTTP status of its meaning (400 for a bad call, 404 for something missing, 409 for a conflict, 503 for something unavailable) and its data may carry `why` and `fix` (both optional; a slow-consumer refusal and a masked internal error carry neither). When a rejection carries `fix`, the CLI prints it as its hint. Every rpc error shares one data schema, `ErrorDetailSchema`, with optional `why` and `fix`; the plugin rpc errors extend it with the plugin's own `{type, message, data}`.

- Updated dependencies []:
  - @conciv/protocol@0.0.24
  - @conciv/types@0.0.24

## 0.0.23

### Patch Changes

- [`46e1e13`](https://github.com/conciv-dev/conciv/commit/46e1e138c743996af716154bc3d7d4b4e7856801) Thanks [@omridevk](https://github.com/omridevk)! - A chat connection takes runReconnect attempts and delays for a dropped run, defaulting to the 5 attempts from 250 ms to 5 s it used before.

- [#1136](https://github.com/conciv-dev/conciv/pull/1136) [`6664a1e`](https://github.com/conciv-dev/conciv/commit/6664a1e59b7e11930cd783b8c77e777a9f56b811) Thanks [@omridevk](https://github.com/omridevk)! - An error thrown while the panel renders shows its own message instead of "conciv couldn't reach the engine", and its Retry no longer resets the engine connection. Only a failure of the engine connection itself counts as an unreachable engine: `@conciv/protocol` marks those failures with `engineUnreachable` and tells them apart with `isEngineUnreachable`, and `isReachabilityError` checks only that mark, so a draft save is no longer retried for an error that is not a connection failure.

- [#1106](https://github.com/conciv-dev/conciv/pull/1106) [`4e7e593`](https://github.com/conciv-dev/conciv/commit/4e7e5931c68dbe82f82930e1f358ab252c484d23) Thanks [@omridevk](https://github.com/omridevk)! - A chat turn rides the browser rpc socket. `chat.send({sessionId, messages, runId})` starts the run once and streams it, and `chat.join({runId, lastEventId?})` streams a run from an event id; every event carries its offset in the run's log as its id, so a resubscribe after a drop never repeats one, and a resend of a known run id streams it instead of running it again. The `/chat-ws` socket, the `/chat-sse` stream, their path constants, the transport probe and the widget's `transport` setting are gone. `chatConnection` drops its transport options, and `@conciv/ai/client` exports `rpcStream` in place of `fetchServerSentEvents` and `webSocket`. A chat run that loses its stream retries on the rpc socket up to five times in a row with no event in between (250 ms doubling to 5 s), an event restarts that count, and once it is spent the turn fails with TanStack AI's `StreamReconnectLimitError`, as the old chat socket did; an error the engine answers is not retried.

- [#1191](https://github.com/conciv-dev/conciv/pull/1191) [`d0009c9`](https://github.com/conciv-dev/conciv/commit/d0009c9748360343de7a47802a75b4bd0264b13e) Thanks [@omridevk](https://github.com/omridevk)! - The plugin client (`Conciv`, `ConcivClient`, plugin rpc, `ServerRef`, `Servers`, `PluginInfo`) moves from `@conciv/backend-plugin-api` to `@conciv/client`, so browser code imports no backend package. `@conciv/backend-plugin-api/rpc` is gone: a plugin's shared `rpc.ts` imports `@conciv/protocol/schema/rpc`.

- [`8a2be86`](https://github.com/conciv-dev/conciv/commit/8a2be866cd08e706a587b56345db6a0b666f787c) Thanks [@omridevk](https://github.com/omridevk)! - Every holder of an engine connection takes the engine timings, so a widget with engine timings set keeps one socket per api base, and the embed init forwards timings to the app.

- [`671870f`](https://github.com/conciv-dev/conciv/commit/671870f6aa0332c4e2fde31cfe5f77c9ccfebefa) Thanks [@omridevk](https://github.com/omridevk)! - A Claude Code or Gemini command that asks now waits on its permission card through conciv's permission service instead of being refused and retried on the next turn: allow runs it, reject denies it with the reason. An ask ends with its run, and its card leaves every open widget when the run stops, the CLI gives up on the prompt, or a waiting caller leaves. Cards replay from the permission service's pending asks; the old per-session approval grants and the "Approved: ..." re-send are gone, and `chat.permissionDecision` answers `{ok: true}`.

- [#868](https://github.com/conciv-dev/conciv/pull/868) [`fad5a3c`](https://github.com/conciv-dev/conciv/commit/fad5a3cf2f02e10db265c7bf5cebdef0ef97f6af) Thanks [@omridevk](https://github.com/omridevk)! - Names ending in "Of" are gone from conciv code: every function, type and member is named with a verb first that says what it does, and the `conciv/no-of-suffix` lint rule keeps it that way. Renamed public exports: `@conciv/types/chat-event-types` `approvalAskOf` is now `readApprovalAsk` and `approvalSettledOf` is now `readApprovalSettled`; `@conciv/extension` `ConfigOf` is now `InferConfig` and `SettingsOf` is now `InferSettings`; `@conciv/db` `modelOf` is now `readModel`; `@conciv/ui-kit-chat` `parentToolCallIdOf` is now `readParentToolCallId`, and `rowMarkOf` (`@conciv/ui-kit-chat/tools`) is now `resolveRowMark`; `@conciv/ui-kit-chat-tools` `patchTextOf` is now `readPatchText`. Renamed public members: `@conciv/ai/client` `ChatSession.harnessOf` is now `readHarness`, and the `@conciv/ai/server` `drizzleChatStores` option `harnessOf` is now `readHarness`; `@conciv/mascot-react` `MascotContextValue.claimOf` is now `readClaim`; `@conciv/ui-kit-system` `VirtualListProps` `sizeOf` and `keyOf` are now `readSize` and `readKey`.

- [#818](https://github.com/conciv-dev/conciv/pull/818) [`90f01d8`](https://github.com/conciv-dev/conciv/commit/90f01d88e6e00e60eff4caf5c430414965fdd219) Thanks [@omridevk](https://github.com/omridevk)! - The widget and every extension now share one TanStack Query copy, bundled inside `@conciv/client` and patched for TanStack/query#11230, so a background refetch no longer steals focus from the model search or the composer in host apps. The terminal's model picker reads the same cached model list as the composer.

- [`6d5d306`](https://github.com/conciv-dev/conciv/commit/6d5d306e1133aecf64d2ddb4351b7468e1f2d26b) Thanks [@omridevk](https://github.com/omridevk)! - A page tool that asks, called from outside the widget, now waits on its card until the user answers it instead of being refused with a retry; a widget call runs with the click as its approval, and `Permission.Unattended` settles asks that nobody is present to answer.

  A permission answer is opencode's reply, `once`, `always` or `reject`, in place of approve or deny with a session scope. The "Allow for session" button is gone: a card offers Approve and Deny, plus "Always allow" (a saved project rule) only when the ask can be saved. A call for a missing or deleted session is refused with `session "<id>" does not exist` before the tab check.

- [#1140](https://github.com/conciv-dev/conciv/pull/1140) [`43df79d`](https://github.com/conciv-dev/conciv/commit/43df79d6adcac74792f8b989615001a7844cfe0d) Thanks [@omridevk](https://github.com/omridevk)! - An outside agent's tool call no longer goes missing from a panel that connects while the call runs or just after it, when no turn is running: the engine listens before it answers the panel's event subscription, saves each part of the call to the chat before it sends it out (as one message, the same id live and after a reload), and the panel reloads its history once its event stream is live.

- [#1078](https://github.com/conciv-dev/conciv/pull/1078) [`e5d82a7`](https://github.com/conciv-dev/conciv/commit/e5d82a71473c2f99dd98428345607ad769c5cba1) Thanks [@omridevk](https://github.com/omridevk)! - The widget's page queries and session events ride the one `/rpc-ws` socket: `page.queries({focus})` opens with a `ready` that names the browser tab, `page.focus` keeps the tab focused last as the target of page queries, and the separate `/push-ws` socket is gone.

- [`19ad474`](https://github.com/conciv-dev/conciv/commit/19ad474b8cd93a548e881ee2cebcf018bdc25d4f) Thanks [@omridevk](https://github.com/omridevk)! - The page plugin is one package, `@conciv/plugin-page`: `@conciv/page` (the DOM helpers) is merged into it as
  `@conciv/plugin-page/client`, and the window part the built-ins ran is `@conciv/plugin-page/renderer`. `@conciv/page` is no longer published.

- [#861](https://github.com/conciv-dev/conciv/pull/861) [`911a685`](https://github.com/conciv-dev/conciv/commit/911a68571dc434e793541a707a9d81bad670c93e) Thanks [@omridevk](https://github.com/omridevk)! - A plugin's permission card offers "Always allow", which saves the answer for the project; cards for built-in tools keep "Allow for session". A permission card now leaves every open chat once anyone answers it, and a card whose request is already gone leaves when clicked instead of staying on screen. A denied card shows "Denied" in red with a blocked mark, the same tone the chat uses for a failed tool call.

- [#885](https://github.com/conciv-dev/conciv/pull/885) [`bf9bac4`](https://github.com/conciv-dev/conciv/commit/bf9bac4966a6425d51a0367af435906cad9d857f) Thanks [@omridevk](https://github.com/omridevk)! - Plugin permission cards now behave reliably at the edges:

  - Stopping a run also ends any permission card a plugin tool raised inside `execute_typescript`. Approving that card afterwards runs nothing and clears the card.
  - Closing the engine clears pending permission cards from storage before the database closes, so no card is left behind for the next start.
  - Answering a card that another window already answered, or a card left over after a stopped run, now just removes the card. The widget no longer shows "That permission request is no longer waiting for an answer."
  - A card that arrives or is answered while the chat is reloading its history no longer disappears or comes back.
  - A session whose saved permission rules cannot be read keeps its built-in tools but is offered no plugin tools. It still opens and lists normally, and the engine log names the session.

- [#834](https://github.com/conciv-dev/conciv/pull/834) [`cba0682`](https://github.com/conciv-dev/conciv/commit/cba0682d62058e28428ebbfc64a3a1422ba6bf77) Thanks [@omridevk](https://github.com/omridevk)! - The widget no longer polls. `meta.hubAgents` is an event iterator the engine pushes whenever the conciv home db changes on disk, so an agent connected or disconnected from the CLI shows up at once. The engine staleness read refreshes on reconnect and refocus instead of a timer, and reachability comes only from the engine socket (`engineProbeRefetchInterval` and `voteEngineProbeSettled` are gone). The recorder panel follows a `replay` stream until the recording can be replayed and a pushed `events` stream for the live tail, replacing its 1 s polls.

- [#874](https://github.com/conciv-dev/conciv/pull/874) [`f51b933`](https://github.com/conciv-dev/conciv/commit/f51b9336acd9c9d4f45accc5c649d4e1eebc7835) Thanks [@omridevk](https://github.com/omridevk)! - A widget mounted after another one whose engine could not be reached no longer shows "conciv lost connection" against a healthy engine.

- [`6c5ba9c`](https://github.com/conciv-dev/conciv/commit/6c5ba9c509f41103c93eeeb8f9db1144c96d5c85) Thanks [@omridevk](https://github.com/omridevk)! - A query that a rebind cancels is no longer logged as a failure: the saved-draft read and the @ list skip TanStack Query's cancel.

- [#798](https://github.com/conciv-dev/conciv/pull/798) [`eaa4b2a`](https://github.com/conciv-dev/conciv/commit/eaa4b2a94f44bbfeb14b6a85b343cd16a9c2d743) Thanks [@omridevk](https://github.com/omridevk)! - Every browser oRPC call now rides one reconnecting WebSocket per engine (`/rpc-ws`) instead of HTTP. The socket reconnects on its own, open streams such as `sessions.changes` resubscribe after an engine restart or a laptop sleep, and reachability follows the socket's open and close. Trust is per connection: a socket serves only the login procedures until its first trust frame or auth call trusts it, and a revoked token closes the socket and stops it reconnecting. The HTTP `/rpc` handler stays for node clients.

- [#958](https://github.com/conciv-dev/conciv/pull/958) [`92026f6`](https://github.com/conciv-dev/conciv/commit/92026f613d22741b24b08e55a4376d795f988994) Thanks [@omridevk](https://github.com/omridevk)! - A slow dev server is no longer shown as a lost one. The widget now waits up to 30 seconds for the engine to accept its connection, instead of 2, so "conciv lost connection to the engine." only shows when the connection really fails, and an engine that is slow to connect still gets its live updates.

- [`7a0d8ab`](https://github.com/conciv-dev/conciv/commit/7a0d8abc8a8b619c90db51376b289b450381d8f6) Thanks [@omridevk](https://github.com/omridevk)! - The offline grace is an engine connection timing: `offlineGraceMs` in `EngineConnectionTimings`, default 1000, read by the app's reachability; the kit mount shortens it.

- [#1174](https://github.com/conciv-dev/conciv/pull/1174) [`6819ea1`](https://github.com/conciv-dev/conciv/commit/6819ea19a385c85aca783f6318dde282b8e3c031) Thanks [@omridevk](https://github.com/omridevk)! - `@conciv/client`: the panel fetches its history once, after its chat events stream is live, so nothing that happens while it opens is missed, and after the stream drops and comes back the panel fetches its history again and shows what happened meanwhile. A chat events stream that fails or ends reconnects with the same back-off as a run reconnect, as opencode's client does, and fails the panel's connection only when those attempts run out.

  `@conciv/ai`: when a run ends while a tool card in the panel still shows running, the panel fetches its history once and the card shows how the call ended.

  `@conciv/ai`: the server saves the reply it is streaming whenever a part starts or ends (a text, a tool call and its result, a reasoning block), as opencode does, so a panel that opens or refreshes mid-reply finds the reply so far under the same message id, and the panel now refreshes while a reply streams too.

- Updated dependencies [[`7bfb99c`](https://github.com/conciv-dev/conciv/commit/7bfb99c468f737ffae382409e22986aa6db26079), [`c24fe17`](https://github.com/conciv-dev/conciv/commit/c24fe171ca1c26648c3f4336f8656c2c800fc7a8), [`43df79d`](https://github.com/conciv-dev/conciv/commit/43df79d6adcac74792f8b989615001a7844cfe0d), [`bbdb3ca`](https://github.com/conciv-dev/conciv/commit/bbdb3cad53c14631669b7e29f367df71e95b1344), [`6664a1e`](https://github.com/conciv-dev/conciv/commit/6664a1e59b7e11930cd783b8c77e777a9f56b811), [`29ee008`](https://github.com/conciv-dev/conciv/commit/29ee0087b9048df5b6f75ae69715b0c9b56b0643), [`64c2f50`](https://github.com/conciv-dev/conciv/commit/64c2f5051d0558d7d1a7cb43a9e68f3970709c6b), [`9d9a594`](https://github.com/conciv-dev/conciv/commit/9d9a59474837ae21a337599aeebd7f9e8486a61b), [`6664a1e`](https://github.com/conciv-dev/conciv/commit/6664a1e59b7e11930cd783b8c77e777a9f56b811), [`eef6c59`](https://github.com/conciv-dev/conciv/commit/eef6c59029f654011fedfdc691021d0cc6502e20), [`4e7e593`](https://github.com/conciv-dev/conciv/commit/4e7e5931c68dbe82f82930e1f358ab252c484d23), [`1feae4a`](https://github.com/conciv-dev/conciv/commit/1feae4aefa390212f63d656a9ad718d4b23a1be9), [`f556a2d`](https://github.com/conciv-dev/conciv/commit/f556a2de74b771b144329a88d9270a1ed4a2a2ae), [`b27ba9d`](https://github.com/conciv-dev/conciv/commit/b27ba9d3e787c376d7a90ed7eb3eb8f7616f9ccd), [`fcba070`](https://github.com/conciv-dev/conciv/commit/fcba07081e1a4646cd907549728417e88523b7b5), [`26d4021`](https://github.com/conciv-dev/conciv/commit/26d402137561bad75c633c8d51993b1da4ba1a82), [`4838e56`](https://github.com/conciv-dev/conciv/commit/4838e56446c33acb7f8e9005e02be9f307bda980), [`6ce2a3b`](https://github.com/conciv-dev/conciv/commit/6ce2a3b90edaebce61a9cafc93dfd6e530b16ddf), [`15cc7ed`](https://github.com/conciv-dev/conciv/commit/15cc7ed773ab889319370b8070426756d6cf98bb), [`2fc1fef`](https://github.com/conciv-dev/conciv/commit/2fc1fefe38cc24c32910598d627745a6d2f2f48f), [`69c4117`](https://github.com/conciv-dev/conciv/commit/69c4117dff5620c1f9588902f41204a51f03fffb), [`f653740`](https://github.com/conciv-dev/conciv/commit/f653740c66d2679792e6cea44e091013e3cea813), [`a0f5c5e`](https://github.com/conciv-dev/conciv/commit/a0f5c5e24e29d085ad972de89a6cc2eda894cf00), [`6d82c57`](https://github.com/conciv-dev/conciv/commit/6d82c5741fd8096c2b554286b7045511ac62a3db), [`fea0ff2`](https://github.com/conciv-dev/conciv/commit/fea0ff2139caf552838a0ed4f4b2f8bf6fd3563d), [`95a6136`](https://github.com/conciv-dev/conciv/commit/95a61369984b6c93529156d13ec8fdb73c2bc723), [`e503d38`](https://github.com/conciv-dev/conciv/commit/e503d381e9567fa739fed2b5ff84daadeeb646b3), [`8a2be86`](https://github.com/conciv-dev/conciv/commit/8a2be866cd08e706a587b56345db6a0b666f787c), [`a3312e3`](https://github.com/conciv-dev/conciv/commit/a3312e303cb721b782442cdb952b10b5c348ec50), [`23d0787`](https://github.com/conciv-dev/conciv/commit/23d078759618f08b80223d26187abb7b2fc5843f), [`671870f`](https://github.com/conciv-dev/conciv/commit/671870f6aa0332c4e2fde31cfe5f77c9ccfebefa), [`26a5892`](https://github.com/conciv-dev/conciv/commit/26a58920ba1d6a87eae3f3220fcfa52c8ca86c93), [`6664a1e`](https://github.com/conciv-dev/conciv/commit/6664a1e59b7e11930cd783b8c77e777a9f56b811), [`26a5892`](https://github.com/conciv-dev/conciv/commit/26a58920ba1d6a87eae3f3220fcfa52c8ca86c93), [`33345d3`](https://github.com/conciv-dev/conciv/commit/33345d3bbc25419086a899a36f96991ae37a59ae), [`bbea2a1`](https://github.com/conciv-dev/conciv/commit/bbea2a1d9e492a6b2cd72d8fa97a6ed67605318b), [`bf9bac4`](https://github.com/conciv-dev/conciv/commit/bf9bac4966a6425d51a0367af435906cad9d857f), [`fad5a3c`](https://github.com/conciv-dev/conciv/commit/fad5a3cf2f02e10db265c7bf5cebdef0ef97f6af), [`8690874`](https://github.com/conciv-dev/conciv/commit/869087424d55eb15e5b623314569e7ecefbf6b5a), [`43df79d`](https://github.com/conciv-dev/conciv/commit/43df79d6adcac74792f8b989615001a7844cfe0d), [`25ec2d8`](https://github.com/conciv-dev/conciv/commit/25ec2d81d4559a6afdf531b8fbae38d561eb9656), [`6d5d306`](https://github.com/conciv-dev/conciv/commit/6d5d306e1133aecf64d2ddb4351b7468e1f2d26b), [`4a710d4`](https://github.com/conciv-dev/conciv/commit/4a710d475e8975be8162a2740884c69d1e03231d), [`e5d82a7`](https://github.com/conciv-dev/conciv/commit/e5d82a71473c2f99dd98428345607ad769c5cba1), [`93fa1ac`](https://github.com/conciv-dev/conciv/commit/93fa1acac79cf1e5610a4368d984dd81c52e0971), [`304b057`](https://github.com/conciv-dev/conciv/commit/304b0571d91cf3a814df3b735798530626ef8607), [`edc5e42`](https://github.com/conciv-dev/conciv/commit/edc5e42998d5dbd33ebe4b1aba7e4e72c4905390), [`215bcb7`](https://github.com/conciv-dev/conciv/commit/215bcb7ecefe54691fbadb1f8c547001a4266028), [`bf9bac4`](https://github.com/conciv-dev/conciv/commit/bf9bac4966a6425d51a0367af435906cad9d857f), [`4b12a07`](https://github.com/conciv-dev/conciv/commit/4b12a07ebbe330348aca0b98d5a2be928d311a50), [`71a6bb9`](https://github.com/conciv-dev/conciv/commit/71a6bb92305b9b93f3a191c078295c0d4412df80), [`144a4c5`](https://github.com/conciv-dev/conciv/commit/144a4c53163a9aa1cea68f700bf055b2fe5029b8), [`dc69f23`](https://github.com/conciv-dev/conciv/commit/dc69f2341dfdf218db07e9e81a3c9b1cb4469bfa), [`bf9bac4`](https://github.com/conciv-dev/conciv/commit/bf9bac4966a6425d51a0367af435906cad9d857f), [`9dad84c`](https://github.com/conciv-dev/conciv/commit/9dad84ca01ea9fe7dd5c4b549ad8eab45a6bd462), [`9341c70`](https://github.com/conciv-dev/conciv/commit/9341c70f3c7c0255281d24ec92ed12879fd9396d), [`6664a1e`](https://github.com/conciv-dev/conciv/commit/6664a1e59b7e11930cd783b8c77e777a9f56b811), [`42d787a`](https://github.com/conciv-dev/conciv/commit/42d787a6cfa7e2ba6354291998665637d0813580), [`f556a2d`](https://github.com/conciv-dev/conciv/commit/f556a2de74b771b144329a88d9270a1ed4a2a2ae), [`cba0682`](https://github.com/conciv-dev/conciv/commit/cba0682d62058e28428ebbfc64a3a1422ba6bf77), [`7ef3472`](https://github.com/conciv-dev/conciv/commit/7ef3472787f26155c38128c2a1b8ffcec8ff5bf3), [`47ac866`](https://github.com/conciv-dev/conciv/commit/47ac866d2795a8e9c24af42d3be7a408b880db99), [`6664a1e`](https://github.com/conciv-dev/conciv/commit/6664a1e59b7e11930cd783b8c77e777a9f56b811), [`eaa4b2a`](https://github.com/conciv-dev/conciv/commit/eaa4b2a94f44bbfeb14b6a85b343cd16a9c2d743), [`7596ab6`](https://github.com/conciv-dev/conciv/commit/7596ab6d8d314343585424f539198cd1d3ec5e5f), [`1f5b893`](https://github.com/conciv-dev/conciv/commit/1f5b8933dc4ba2970371fa4b0c88f1a1426c05c3), [`2c69bca`](https://github.com/conciv-dev/conciv/commit/2c69bca8cb40a8c71c13ee780abb9ca31900b328), [`92026f6`](https://github.com/conciv-dev/conciv/commit/92026f613d22741b24b08e55a4376d795f988994), [`7925199`](https://github.com/conciv-dev/conciv/commit/79251997f75892d7b445f3dbebb1dbb5109aac53), [`b0cd4e4`](https://github.com/conciv-dev/conciv/commit/b0cd4e40d59112f024787685f1b0f0c1c74d9524), [`6664a1e`](https://github.com/conciv-dev/conciv/commit/6664a1e59b7e11930cd783b8c77e777a9f56b811), [`f9a91b4`](https://github.com/conciv-dev/conciv/commit/f9a91b4fb3565fdf2b3ef46833c4c7d3f36b826c), [`f9a91b4`](https://github.com/conciv-dev/conciv/commit/f9a91b4fb3565fdf2b3ef46833c4c7d3f36b826c), [`43df79d`](https://github.com/conciv-dev/conciv/commit/43df79d6adcac74792f8b989615001a7844cfe0d), [`4838e56`](https://github.com/conciv-dev/conciv/commit/4838e56446c33acb7f8e9005e02be9f307bda980), [`7a0d8ab`](https://github.com/conciv-dev/conciv/commit/7a0d8abc8a8b619c90db51376b289b450381d8f6), [`dde5705`](https://github.com/conciv-dev/conciv/commit/dde5705b3b869629ad135f58b438d5c9f5c0a070), [`bb8f33c`](https://github.com/conciv-dev/conciv/commit/bb8f33cb1ddb69d8453d6eb5f8366a04f37e1378), [`b5af8c2`](https://github.com/conciv-dev/conciv/commit/b5af8c249622a66cf1dd35b0d1b121f1881bd877), [`cd708e4`](https://github.com/conciv-dev/conciv/commit/cd708e453045126e0aea89bbfa24de045643292b), [`63da39e`](https://github.com/conciv-dev/conciv/commit/63da39e4cc44b03dae8923b3f6d2a50a736662be), [`adfc6d7`](https://github.com/conciv-dev/conciv/commit/adfc6d789db2a8f2f12c50eb850e030d112b6369), [`bf9bac4`](https://github.com/conciv-dev/conciv/commit/bf9bac4966a6425d51a0367af435906cad9d857f), [`4c8bdd8`](https://github.com/conciv-dev/conciv/commit/4c8bdd83a42886282e64a379adb10e4570d1190d), [`26a5892`](https://github.com/conciv-dev/conciv/commit/26a58920ba1d6a87eae3f3220fcfa52c8ca86c93), [`e4edcfb`](https://github.com/conciv-dev/conciv/commit/e4edcfbf56dea09af0261d74e30b85d4ddbadce4)]:
  - @conciv/protocol@0.0.23
  - @conciv/types@0.0.23

## 0.0.22

### Patch Changes

- [#742](https://github.com/conciv-dev/conciv/pull/742) [`0ff249d`](https://github.com/conciv-dev/conciv/commit/0ff249d2a4fd84fb3325d150ce48b061bfdcbe0b) Thanks [@omridevk](https://github.com/omridevk)! - Long chats open with their newest 50 messages and load older pages as you scroll up, without moving the message in view. Harness labels, dividers and stopped markers are keyed by message id so they stay on their messages across pages.

  Chat transcripts are stored one row per message (`chat_messages`), so a page of history reads only that page from the database; existing chats are moved over by a migration.

- [#726](https://github.com/conciv-dev/conciv/pull/726) [`bbc5760`](https://github.com/conciv-dev/conciv/commit/bbc57606fd20f68b991cb04690fa42ce99c7cafd) Thanks [@omridevk](https://github.com/omridevk)! - The engine now refuses every request from a browser it does not trust. A browser becomes trusted by entering the 6-digit code the dev server prints (or opening the printed link); the widget shows a locked launcher until then. Inside the Vite DevTools dock the widget is trusted through DevTools' own login. `conciv auth revoke [id] [--all]` lists and removes trusted browsers.

  Revoking a browser takes effect on the running engine without a restart. The open `/health` route now answers only `{ok, harness, engine: {stale}}`; the full staleness reading stays on the gated `meta.engine` RPC. When any engine call answers 401 the widget checks its login again and shows the locked launcher if the engine no longer trusts it; Retry on the unreachable screen does the same check. A revoke also closes every socket the browser opened (close code 1008), which locks an open tab right away. A missing session header now answers 400 BAD_REQUEST, so 401 only means the login gate refused.

  The launcher now drags like the TanStack Devtools trigger: drop it anywhere, throw it, pin it into a corner, or drag it off an edge to tuck it into a tab (click the tab to bring it back). Arrows move the focused launcher and Shift with an arrow sends it to a corner. The chat panel opens toward the free side of wherever the launcher sits, and the spot is remembered per browser.

- [#731](https://github.com/conciv-dev/conciv/pull/731) [`4e903c0`](https://github.com/conciv-dev/conciv/commit/4e903c099601d586c7ecb904f5172f71dd5a3d3c) Thanks [@omridevk](https://github.com/omridevk)! - A page query loop that stops early, by returning or breaking out of its iterator, now tells the server the socket no longer serves page queries, so a chat stream that keeps the socket open does not leave page tools waiting for a reply that never comes.

- [#751](https://github.com/conciv-dev/conciv/pull/751) [`f6844cc`](https://github.com/conciv-dev/conciv/commit/f6844cc3f908926362969d9efa3ad32690d56e6c) Thanks [@omridevk](https://github.com/omridevk)! - A stopped run stays stopped. A run stopped while it is still setting up is no longer announced as started, a client no longer joins a run it already saw end (one it just stopped), and a client that joined or replays a stopped run now sees it end as aborted instead of showing it as running with a Stop button that never goes away.
- Updated dependencies [[`5af74ae`](https://github.com/conciv-dev/conciv/commit/5af74ae55b8e53b0b0e51c598d8d05a3b477b679), [`c422d30`](https://github.com/conciv-dev/conciv/commit/c422d3005048cc46f2d47668f66b4cfe599abf1e), [`68087cd`](https://github.com/conciv-dev/conciv/commit/68087cdb0a6ed0e42e454315dba7b6c99f2e7127), [`d255573`](https://github.com/conciv-dev/conciv/commit/d255573f14ff345fc58e68a9e1ffdcae48765b68), [`0ff249d`](https://github.com/conciv-dev/conciv/commit/0ff249d2a4fd84fb3325d150ce48b061bfdcbe0b), [`98cdf4c`](https://github.com/conciv-dev/conciv/commit/98cdf4c22884c1a3f3847eec655edb5deffae1ae), [`6d3deff`](https://github.com/conciv-dev/conciv/commit/6d3deff540f850ba33eb4b91f7ae7b5abb53758a), [`68087cd`](https://github.com/conciv-dev/conciv/commit/68087cdb0a6ed0e42e454315dba7b6c99f2e7127), [`4e903c0`](https://github.com/conciv-dev/conciv/commit/4e903c099601d586c7ecb904f5172f71dd5a3d3c), [`bbc5760`](https://github.com/conciv-dev/conciv/commit/bbc57606fd20f68b991cb04690fa42ce99c7cafd), [`9f0fdb3`](https://github.com/conciv-dev/conciv/commit/9f0fdb3d6d547c05e151798953e01ddc1cf49c04), [`a3cc212`](https://github.com/conciv-dev/conciv/commit/a3cc212ed205384193bdc7717c8b545a0b453ca7), [`913bf6e`](https://github.com/conciv-dev/conciv/commit/913bf6e383d82ac9b96df4e723909bde74a5a41c), [`550d871`](https://github.com/conciv-dev/conciv/commit/550d8718dc7aa496bc2c42dd7495a5dd6436abde), [`b591c13`](https://github.com/conciv-dev/conciv/commit/b591c138b32b293a14f1d3f2dc92d5c58889402c), [`1da442c`](https://github.com/conciv-dev/conciv/commit/1da442c752ed9bb8e446eb086000da89d90b473f), [`3983ead`](https://github.com/conciv-dev/conciv/commit/3983eada7d68d51872d11dc84290480dfd33006a), [`238ccf4`](https://github.com/conciv-dev/conciv/commit/238ccf4fca0ff9e135bf130f1a32f537cad416a8), [`2721b7c`](https://github.com/conciv-dev/conciv/commit/2721b7cb943e4bfdedc5ae12024d2ed0f6c60ca2), [`ef77625`](https://github.com/conciv-dev/conciv/commit/ef7762536509fb2eb2000908ae91ca98f50a9ab6), [`913bf6e`](https://github.com/conciv-dev/conciv/commit/913bf6e383d82ac9b96df4e723909bde74a5a41c), [`913bf6e`](https://github.com/conciv-dev/conciv/commit/913bf6e383d82ac9b96df4e723909bde74a5a41c), [`913bf6e`](https://github.com/conciv-dev/conciv/commit/913bf6e383d82ac9b96df4e723909bde74a5a41c), [`d1ac2b9`](https://github.com/conciv-dev/conciv/commit/d1ac2b9749d82f70effb017557605a301bc59986), [`7ddd1e8`](https://github.com/conciv-dev/conciv/commit/7ddd1e895e55f56aea0091650f1bc6565b754e14), [`ae7b802`](https://github.com/conciv-dev/conciv/commit/ae7b802125ff5546f93cce4a0117ff34b442f501), [`f6844cc`](https://github.com/conciv-dev/conciv/commit/f6844cc3f908926362969d9efa3ad32690d56e6c), [`ec21e43`](https://github.com/conciv-dev/conciv/commit/ec21e435d972e60b317b56f8831ebf5286932a37), [`6d78e3d`](https://github.com/conciv-dev/conciv/commit/6d78e3d61a2daaa2f27d27c7be5c0634a9d37b09)]:
  - @conciv/ai@0.0.22
  - @conciv/protocol@0.0.22
  - @conciv/contract@0.0.22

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

- [#662](https://github.com/conciv-dev/conciv/pull/662) [`6bf7fd7`](https://github.com/conciv-dev/conciv/commit/6bf7fd764de4d02b9af80ad10760e733b333c478) Thanks [@omridevk](https://github.com/omridevk)! - Fold the client tests into one node test file and drop the client-solid vitest project.
- Updated dependencies [[`187cbda`](https://github.com/conciv-dev/conciv/commit/187cbda9d7f171046795c0e1c4b5354c0d9571dd), [`060d32a`](https://github.com/conciv-dev/conciv/commit/060d32a66de6929c085a431a9676ac3759e6ff4c), [`0d9fe32`](https://github.com/conciv-dev/conciv/commit/0d9fe3275ada18af5e0e65c37c79b8f3662c8d3a)]:
  - @conciv/ai@0.0.21
  - @conciv/protocol@0.0.21
  - @conciv/contract@0.0.21

## 0.0.20

### Patch Changes

- [#597](https://github.com/conciv-dev/conciv/pull/597) [`d07737b`](https://github.com/conciv-dev/conciv/commit/d07737b093afd7e373ca7abd7c918cc572bd83d6) Thanks [@omridevk](https://github.com/omridevk)! - Retire the `Activity.Now` narration surface: the pin above the composer is rendered from `NowLine`
  fed by the thread grouping store, so the parallel activity-store copy is gone. `useChatSession` now
  exposes a non-suspending `sessionRunning` signal derived from run lifecycle events, so a pane that
  joins a turn another client started narrates it too.

- [#597](https://github.com/conciv-dev/conciv/pull/597) [`d07737b`](https://github.com/conciv-dev/conciv/commit/d07737b093afd7e373ca7abd7c918cc572bd83d6) Thanks [@omridevk](https://github.com/omridevk)! - Upgrade the @tanstack/ai family 0.43.1 → 0.48.0 in lockstep (ai-client 0.26.0, ai-solid 0.18.3,
  ai-code-mode 0.4.3, ai-isolate-node 0.1.51, ai-isolate-quickjs 0.3.1, ai-mcp 0.3.4, ai-sandbox 0.5.0,
  ai-sandbox-local-process 0.2.4, ai-claude-code/ai-codex 0.4.4, ai-opencode/ai-acp 0.3.4). Upstream
  moved every sibling package's peer range from an exact pin to a caret range, so the pnpm catalog
  comment explaining the old exact-pin poison is rewritten. Code Mode's dynamic binding hook was
  renamed `getSkillBindings` → `getSnippetBindings` upstream; a per-turn `RUN_FINISHED` token-usage
  chunk can now arrive as either the legacy `TokenUsage` shape or the new AG-UI spec `usage[]` array,
  so the run-log fold rebuilds it with `fromSpecTokenUsage` before turning it into a usage snapshot.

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

- [#544](https://github.com/conciv-dev/conciv/pull/544) [`84905d3`](https://github.com/conciv-dev/conciv/commit/84905d36e10b9cbc0dd54736e3f8c6e84b38e3b6) Thanks [@omridevk](https://github.com/omridevk)! - Fix [#532](https://github.com/conciv-dev/conciv/issues/532): an idle widget on the fetch transport now notices the engine refusing new connections. `engineProbeRefetchInterval` takes a `heartbeat` condition alongside `reachable`; while reachable and the heartbeat condition holds (fetch transport, panel open) the existing engine-meta query polls every 30s instead of going silent, so a refused connection surfaces the standing offline notice without requiring the user to attempt an action first.

- [#597](https://github.com/conciv-dev/conciv/pull/597) [`d07737b`](https://github.com/conciv-dev/conciv/commit/d07737b093afd7e373ca7abd7c918cc572bd83d6) Thanks [@omridevk](https://github.com/omridevk)! - Draw the permission card for an approval that has no chat turn behind it. A gated MCP, registry or
  page call asked over the push socket and nothing rendered, because the pane built approval cards only
  from a transcript tool call. Pending approvals now reach the pane as records, from
  `chat.hydrate` on open and from the push socket while it is attached, and the pane renders the same
  `Permission request` card from them. The card leaves when the ask settles: the gate publishes an
  `approval-settled` chunk when a decision, a timeout, or a session stop resolves the ask.

- [#597](https://github.com/conciv-dev/conciv/pull/597) [`d07737b`](https://github.com/conciv-dev/conciv/commit/d07737b093afd7e373ca7abd7c918cc572bd83d6) Thanks [@omridevk](https://github.com/omridevk)! - "Refresh the conversation" is now a real operation instead of a silent stream abort. `chatConnection.refresh()` returns a promise that settles only once the reopened subscription has delivered its first chunk, so callers can await a reconnect rather than fire and forget. A pane-level refresh coordinator (`makeRefreshCoordinator`) awaits that reconnect alongside explicit refetches of the session-scoped queries — the session list that feeds usage and cost, the session markers, and the tool captures — and exposes an `isRefreshing` accessor derived from a single phase signal.

  Both entry points go through the coordinator. The panel's session menu row is now a `Popover.CloseTrigger`, so the menu dismisses on click, and the menu trigger swaps its ellipsis for a spinning refresh glyph (reduced-motion honored through the existing `anim-tool-spin` shortcut) with its accessible name changing to "Refreshing the conversation". The pop-out and quick-terminal toolbar buttons spin and disable the same way. The transcript stays on screen throughout — the refresh never re-arms the loading skeleton — and start, success, and failure are announced in the live region.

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

- Updated dependencies [[`ec28181`](https://github.com/conciv-dev/conciv/commit/ec28181dc8b49c979e6bd36284eb7148bee092f3), [`d07737b`](https://github.com/conciv-dev/conciv/commit/d07737b093afd7e373ca7abd7c918cc572bd83d6), [`d07737b`](https://github.com/conciv-dev/conciv/commit/d07737b093afd7e373ca7abd7c918cc572bd83d6), [`958dde7`](https://github.com/conciv-dev/conciv/commit/958dde7a862c8cfd735c2232ca13cef659b301f3), [`d07737b`](https://github.com/conciv-dev/conciv/commit/d07737b093afd7e373ca7abd7c918cc572bd83d6), [`d07737b`](https://github.com/conciv-dev/conciv/commit/d07737b093afd7e373ca7abd7c918cc572bd83d6), [`d07737b`](https://github.com/conciv-dev/conciv/commit/d07737b093afd7e373ca7abd7c918cc572bd83d6), [`d07737b`](https://github.com/conciv-dev/conciv/commit/d07737b093afd7e373ca7abd7c918cc572bd83d6), [`09f620a`](https://github.com/conciv-dev/conciv/commit/09f620a62d8d65e5721dd16eeaf7f2651225975e), [`d23d7c8`](https://github.com/conciv-dev/conciv/commit/d23d7c820af745fd87c4048a2d089c9d995f664a), [`d07737b`](https://github.com/conciv-dev/conciv/commit/d07737b093afd7e373ca7abd7c918cc572bd83d6), [`d07737b`](https://github.com/conciv-dev/conciv/commit/d07737b093afd7e373ca7abd7c918cc572bd83d6), [`1cb8a51`](https://github.com/conciv-dev/conciv/commit/1cb8a51610a59d764ce064216a50b5209d28bde0)]:
  - @conciv/protocol@0.0.20
  - @conciv/contract@0.0.20

## 0.0.19

### Patch Changes

- Updated dependencies [[`ea23bf6`](https://github.com/conciv-dev/conciv/commit/ea23bf6fa956703ba66399513c5de4af40770323), [`ea23bf6`](https://github.com/conciv-dev/conciv/commit/ea23bf6fa956703ba66399513c5de4af40770323)]:
  - @conciv/contract@0.0.19
  - @conciv/protocol@0.0.19

## 0.0.18

### Patch Changes

- Updated dependencies [[`cf49d70`](https://github.com/conciv-dev/conciv/commit/cf49d70082aae2cad1a885d499afa4f735b6bddd)]:
  - @conciv/protocol@0.0.18
  - @conciv/contract@0.0.18

## 0.0.17

### Patch Changes

- Updated dependencies []:
  - @conciv/contract@0.0.17
  - @conciv/protocol@0.0.17

## 0.0.16

### Patch Changes

- Updated dependencies [[`85ad5da`](https://github.com/conciv-dev/conciv/commit/85ad5da09b83fa1a263578620d9ad2054b6eea1b)]:
  - @conciv/protocol@0.0.16
  - @conciv/contract@0.0.16

## 0.0.15

### Patch Changes

- Updated dependencies []:
  - @conciv/contract@0.0.15
  - @conciv/protocol@0.0.15

## 0.0.14

### Patch Changes

- [#94](https://github.com/conciv-dev/conciv/pull/94) [`757071f`](https://github.com/conciv-dev/conciv/commit/757071f4bf394cb591b4f45c5bee9fc63c9afb41) Thanks [@omridevk](https://github.com/omridevk)! - Replace the custom busy-send queue with TanStack AI's native FIFO queue, queued-message controls, and interrupt steering.

- Updated dependencies []:
  - @conciv/contract@0.0.14
  - @conciv/protocol@0.0.14

## 0.0.13

### Patch Changes

- Updated dependencies [[`73c451e`](https://github.com/conciv-dev/conciv/commit/73c451e8d4175732a0e3f421300bda19b8dcf45c)]:
  - @conciv/protocol@0.0.13
  - @conciv/contract@0.0.13

## 0.0.12

### Patch Changes

- Updated dependencies []:
  - @conciv/contract@0.0.12
  - @conciv/protocol@0.0.12

## 0.0.11

### Patch Changes

- Updated dependencies []:
  - @conciv/contract@0.0.11

## 0.0.10

### Patch Changes

- Updated dependencies []:
  - @conciv/contract@0.0.10

## 0.0.9

### Patch Changes

- Updated dependencies []:
  - @conciv/contract@0.0.9

## 0.0.8

### Patch Changes

- Updated dependencies [[`05dd101`](https://github.com/conciv-dev/conciv/commit/05dd101ff9401cbdfd5545cffa63f4bb3cfd2fbf)]:
  - @conciv/contract@0.0.8
