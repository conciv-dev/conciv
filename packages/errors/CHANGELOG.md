# @conciv/errors

## 0.0.27

### Patch Changes

- [#1961](https://github.com/conciv-dev/conciv/pull/1961) [`e697dd3`](https://github.com/conciv-dev/conciv/commit/e697dd354b76febb37065d5c9fcf111ed6ee9262) Thanks [@omridevk](https://github.com/omridevk)! - A tab-liveness pre-flight that cannot be answered no longer costs the call behind it. Before handing a
  call to a dev server, the hub asks every engine whether it holds the named tab or session, with a fixed
  2 s budget, while the call it guards carries no timeout at all. One engine busy with a heavy call would
  miss that 2 s window, the hub would find no owner, and the call was refused before it reached any
  socket, so a caller that had just sent tens of kilobytes of payload had no way to know whether any of
  it had arrived.

  An engine whose lookup could not be answered is now asked once more, and only when no engine answered
  that it holds the tab, so the fast path is untouched and a momentarily busy engine costs the call
  nothing. The lookup carries its three answers apart in its own type: it holds the tab, it does not, or
  it could not be asked. When the second ask fails too, `TAB_LOOKUP_FAILED` now states what became of the
  call — that it was sent to no engine, so nothing it carried was received and nothing acted on it — which
  is the fact the caller needed to send it again without first probing for its own payload.

- [#2013](https://github.com/conciv-dev/conciv/pull/2013) [`556a9a4`](https://github.com/conciv-dev/conciv/commit/556a9a4111ff6a3a96d4b5059730d4f8bf5ca29e) Thanks [@omridevk](https://github.com/omridevk)! - Export `sameFailure` and use it to suppress repeated plugin errors when retries produce fresh cause objects.

- [#1902](https://github.com/conciv-dev/conciv/pull/1902) [`b8a0705`](https://github.com/conciv-dev/conciv/commit/b8a0705efd9cb9b144ca916e7bb1747255ede98c) Thanks [@omridevk](https://github.com/omridevk)! - The composer no longer swallows a message. The box empties the moment you press send, so anything typed during a
  slow upload is a new draft and is kept whole, even when it starts with the text that just went out; if the upload
  or the send fails, the unsent message comes back once, in front of it. An attachment you remove while it is still
  uploading stays out of that message and out of the box, whether the upload then fails or succeeds: the removal is
  your edit and it wins over the send it arrived during.

  A message still on its way is also kept where a closed page cannot take it with it. The saved draft now carries the
  message in flight beside the box's own text, so a reload after the tab dies mid-upload finds that message waiting in
  front of whatever was typed after it, with its attachment, exactly as a failed send leaves it. A delivery that
  succeeds takes the saved copy with it, so nothing comes back twice.

  A removal survives the reload too. The saved copy of a message in flight no longer carries an attachment you took
  off it, so a tab that dies between your removal and the end of the upload comes back with the message and without
  that attachment, the same message the send itself would have carried; and a send lost after the upload finished
  puts that message back in the box without it as well.

  The saved copy is let go the moment the message leaves the box, not when the answer is finished. Reloading in the
  middle of a long answer no longer puts the question back in the box as an unsent draft while the agent is already
  answering it; only a message the box is still holding is kept, and a send that fails after it left still comes back
  once, from the box's own text.

  Nothing the composer refuses goes quiet. A pasted, picked or dropped file no adapter accepts now says why, in the
  place the composer already reports a failed send, and the accepted files in the same paste still land; a paste of
  five refused images says so once, with the count, instead of five times or not at all. This was worst where it was
  most likely: with an agent that takes no images, the paperclip is still there and every screenshot you pasted
  vanished into nothing.

  The saved draft also says what it could not keep. Its attachment budget exists because a browser's local storage is
  about 5 MB, so it belongs there and nowhere else: conciv's own pane keeps your images in a store with no such limit
  and no longer drops a 5 MB screenshot from the copy it sends on, which until now left that screenshot off your
  other devices without a word. Where the budget does apply, the image that does not fit is named once, not again at
  every keystroke, and an image that fits still comes back with the draft after a reload.

  An attachment waiting on its upload is charged to that budget once, not twice. The box and the message in flight
  hold the same image while it uploads, and the saved copy used to encode it for each of them, so a picture well
  inside the budget could be reported as one the draft could not keep even though it was saved and came back. Each
  image is now stored once and named only when it is really dropped.

  Two large images in one draft no longer take the engine connection down with them. Each image is small enough on
  its own to cross the socket, and the copy sent to the engine held every one of them, so two 7 MiB screenshots in
  one draft made a frame the engine refuses and the whole widget's connection closed with it, before any send. The
  engine copy now takes the images that fit one frame, the bytes of the one it leaves out stay in this browser's
  draft store, and that file is named in the same notice as an image the saved draft could not keep.

  Files handed to a composer that has not opened yet, and an image that comes back when Stop cancels a queued
  message, now report a refusal like any other attachment instead of disappearing.

  What you typed survives the pane closing under a running upload. A composer taken off screen while its message is
  on its way used to leave that message's text nowhere once the upload failed; the chat it was typed in now keeps it
  and shows it again when the composer comes back.

- [#1772](https://github.com/conciv-dev/conciv/pull/1772) [`ea5cac7`](https://github.com/conciv-dev/conciv/commit/ea5cac7261d13ffb4d2792b2d1c9aa7ee5b5ee6b) Thanks [@omridevk](https://github.com/omridevk)! - Typing driven into the widget stays inside the field it names, and refuses anything that is not one

- [#1939](https://github.com/conciv-dev/conciv/pull/1939) [`5d991ff`](https://github.com/conciv-dev/conciv/commit/5d991ffa72b05ba338f99f8bbd1847cb9c0d2adc) Thanks [@omridevk](https://github.com/omridevk)! - Codex and OpenCode say they take an image. Each writes an attached image into the images folder of its session and names its path in the last user message, the way Claude Code already does, so the composer offers the attach affordance for them.

## 0.0.26

### Patch Changes

- [#1678](https://github.com/conciv-dev/conciv/pull/1678) [`47c3964`](https://github.com/conciv-dev/conciv/commit/47c3964949144487b7c222509a89f30fbc4ece33) Thanks [@omridevk](https://github.com/omridevk)! - A draft typed in the tick the widget goes away is persisted whole: the draft store keeps its database connection for the page's life instead of closing it at unmount and racing the last write. An image attached to a draft store that is already gone fails with a named error instead of handing back a dead blob URL.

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

- [#1655](https://github.com/conciv-dev/conciv/pull/1655) [`5964065`](https://github.com/conciv-dev/conciv/commit/5964065162b0d518191040f8e7c5f33778ab3034) Thanks [@omridevk](https://github.com/omridevk)! - A tool asks for the browser page it acts in, and nothing is refused in advance for want of one. `Tool.Options.inTab` is gone, with the `tabId` the platform injected into the input, the strip that took it back off, `Tool.TabContext`, `Tab.latest()` and `tool.IN_TAB_INPUT_NOT_OBJECT`. A tool that acts on a page declares an optional `tabId` in its own input and resolves it with `context.tab.get(input.tabId)`, which answers the page that id names, else the page the call came from, marks the page as acted on, and never falls back to the page the user last looked at.

  `context.tab.get` is also where a missing page is reported, with the facts a caller needs: `ai.NO_PAGE_OPEN` names the dev server's root and the address to open the app at (or says no bundler is attached, so it can name none) and states that a tool needing no page already runs in this call; `ai.TAB_NOT_NAMED` lists the pages open on this dev server; `ai.TAB_NOT_AUTHORIZED` carries the authorize line for a page whose widget has not paired; a named page that is not open still fails `tab.UNKNOWN`. `ai.NO_TAB` is gone, and `NO_PAGE_OPEN_GUIDANCE` is exported from `@conciv/errors` so the engine's refusal and the tab listing cannot drift.

  A run that names neither tab nor session now reaches every tool that works off the dev server, instead of every capability being swept into a refusal, and it is consented like a named run: an act waits for the permission card. `list_tabs` answers `server` beside `tabs`, so an agent learns the root and the address even when no page is open. A plugin reads those addresses itself with `ctx.bundler.urls()`.

- [#1408](https://github.com/conciv-dev/conciv/pull/1408) [`b6b8632`](https://github.com/conciv-dev/conciv/commit/b6b86321323217f9d53aa6b24eb30f452f2f36fd) Thanks [@omridevk](https://github.com/omridevk)! - Every error the widget agent's steps can end in now comes from its own `agent` error catalog (`agentErrors`, codes `agent.<NAME>`, like `agent.NOT_FOUND`), with a code, a status, a why and a fix, and the same message the agent read before. The four agent errors the `tool` catalog held (`MALFORMED`, `CALLBACK_THREW`, `OUTSIDE_CALL`, `ENGINE_SILENT`) moved there too. The agent tells a wrong guess, a missing component and an unanswered step apart by the error's code.

- [#1374](https://github.com/conciv-dev/conciv/pull/1374) [`d61feb6`](https://github.com/conciv-dev/conciv/commit/d61feb60ab55ef7a10b155bbaecdea01ffa84d3f) Thanks [@omridevk](https://github.com/omridevk)! - Settings › Advanced has "Let the agent inspect conciv", off by default, per project or for all projects, and cleared by Reset all. Plugins read it as `ctx.app.inspectable()` in both parts. While it is on, the panel says so, and the page tools read conciv's own UI and requests (snapshot, screenshot, captures, the network log) but never act on it: a click, type or any other action on an element inside conciv is refused with `page.CONCIV_UI_READ_ONLY`, so the agent can see a permission card and never answer it.

- [#1662](https://github.com/conciv-dev/conciv/pull/1662) [`8475d65`](https://github.com/conciv-dev/conciv/commit/8475d6554abbacd5571d8048214d443238ad49b5) Thanks [@omridevk](https://github.com/omridevk)! - `conciv auth link` and `conciv auth revoke` now read `CONCIV_PORT` and `CONCIV_TOKEN` before `.conciv/server.json`, the precedence every other command already had and the one the `No conciv dev server on <host>` hint promises. Engine ports are ephemeral, so a `server.json` left by an earlier run names a port nothing answers on; until now `auth link` printed that stale port back at the caller and the documented override could not get past it. `auth link` needs only an origin and a token, so `CONCIV_PORT` with `CONCIV_TOKEN` is enough on its own and it works with no readable `server.json` at all. `auth revoke` edits the engine's trusted-browsers file rather than calling the engine, and only `server.json` says where that file lives, so it still requires the file and `CONCIV_PORT` does not stand in for it.

  `CONCIV_PORT` is validated where it is read, against the same shape `server.json`'s port must have: a whole number from 1 to 65535. A value outside that fails every command with the new user error `CONCIV_PORT_INVALID` instead of reaching a URL.

- [#1432](https://github.com/conciv-dev/conciv/pull/1432) [`5dcbce8`](https://github.com/conciv-dev/conciv/commit/5dcbce875ed344a62f155c4a5fb05515607f8faa) Thanks [@omridevk](https://github.com/omridevk)! - The plugin host loads in a browser: it runs on Effect's `FileSystem` and `Path` services, and Node appears only in the engine's assembly. API changes in `@conciv/backend-app-api`: `FSUtil.scan` is removed (use `FileSystem.glob`); `FSUtil.contains(path, parent, child)` takes the `Path` service; `FSUtil.layer` needs `FileSystem` and `Path`, and `Global.layerWith` needs `FileSystem`; `EffectFlock.layer(owner)` takes the process's `{pid, hostname}` and needs `Path`; `Skill.prepare(fs, path, skill, files)` and `Skill.toModelOutput(skill, directory, files)`; `PluginHost.make` needs `Path`; `Hash.fast` and the unused Promise `Flock` are removed. `@conciv/errors` drops `filesystem.LOCK_GLOBAL_MISSING` and `filesystem.LOCK_ABORTED`, which only the Promise `Flock` threw.

- [#1429](https://github.com/conciv-dev/conciv/pull/1429) [`871671a`](https://github.com/conciv-dev/conciv/commit/871671abea56d7d9599d2fcb94381cf18dd7b209) Thanks [@omridevk](https://github.com/omridevk)! - The hub starts in under a second and offline. `conciv mcp connect` installs the latest `@conciv/cli` with `npm install -g --prefix <conciv home>/hub` and registers the hub as `node <npm root>/@conciv/cli/dist/bin.js mcp serve --agent <agent>`, where `<npm root>` is the folder npm reports for that install (`npm root -g --prefix <conciv home>/hub`), so an agent never waits on npx when it starts. An engine that starts while an agent is connected updates an installed hub in the background, so the hub follows the `latest` release, a rollback included; it never installs a hub that is not there, never moves an agent's entry, and stops when the engine stops. Only one conciv process installs into `<conciv home>/hub` at a time: a connect or engine that finds another install running leaves npm to it. When the install fails (offline, no npm), the registration stays on `npx --prefix <conciv home>/npx -y @conciv/cli@latest`, and connect says why. An agent left on npx moves to the installed hub when you run `conciv mcp connect <agent>` again. A dev server newer than the hub now says to run `npx @conciv/cli mcp connect <agent>`, which installs the latest hub, then restart the agent.

- [#1598](https://github.com/conciv-dev/conciv/pull/1598) [`88c126a`](https://github.com/conciv-dev/conciv/commit/88c126afc5ad556573f4e5fa05ec37edebb3bca4) Thanks [@omridevk](https://github.com/omridevk)! - When an outside agent names a tab or a session no running dev server has, the hub now answers with the ids that are open, so the next call can use one.

- [#1353](https://github.com/conciv-dev/conciv/pull/1353) [`8e83a4d`](https://github.com/conciv-dev/conciv/commit/8e83a4db884df9b7a522db926d9fbe0ef26bff01) Thanks [@omridevk](https://github.com/omridevk)! - The hub is a pass-through: `conciv mcp serve` offers four fixed tools (`list_tabs`, `execute_typescript`, `discover_tools`, `wait_jobs`) and forwards each call to the engine that holds the tab, through that engine's own MCP, so any hub version works with any engine. A call with no tab runs outside any tab when one dev server runs and is refused with `TAB_NEEDED` when several do. The hub has no request timeout (an Allow may take any time), and an agent's cancel stops the call on the engine and takes its Allow card away. The engine's `/api/mcp` lists one engine-wide tool set without opening a session, adds `list_tabs`, and answers a script still running after 10 s with the same `{job, status, wait}` for every caller. Engines record `mcpUrl` and `hubProtocol` in the home registry; the hub refuses an off-machine address and lists a newer protocol as unreachable with the update command. The `code.*` RPC procedures are removed.

  There is one conciv MCP server in every agent, named `conciv` (was `conciv-hub`), registered as `npx --prefix <conciv home>/npx -y @conciv/cli@latest mcp serve --agent <agent>`. The Claude Code plugin no longer ships an MCP bridge and the engine no longer writes `.conciv/mcp-endpoint.json`; the hub sends Claude Code's session id itself. Remove an old entry once by hand: `claude mcp remove -s user conciv-hub` (the same per agent).

- [#1441](https://github.com/conciv-dev/conciv/pull/1441) [`17d57f6`](https://github.com/conciv-dev/conciv/commit/17d57f6c2f1375ed36bb9798e7945a1a703789e7) Thanks [@omridevk](https://github.com/omridevk)! - `list_tabs` lists a page whose widget is not authorized yet, so an agent no longer concludes nothing is open. The row is `{tab, project?, branch?, root, href, pageTitle, state: 'unauthorized', authorize}`, where `authorize` says to ask the user to enter the 6-digit code the dev server printed, or to open its Link line. `execute_typescript`, `discover_tools` and a direct tool called with that tab fail with `ai.TAB_NOT_AUTHORIZED`, naming the page and the same fix. The widget sends its page's origin, path and title in the socket's `conciv:trust` frame (`SocketTrustFrameSchema` takes an optional, bounded `page`; `makeBrowserEngineConnection` takes a `page` option); the engine keeps it only while that socket is open and untrusted, at most 32 pages, and it grants that socket nothing.

- [#1466](https://github.com/conciv-dev/conciv/pull/1466) [`e189130`](https://github.com/conciv-dev/conciv/commit/e189130cf7634678e953a6404420c46bd8727f16) Thanks [@omridevk](https://github.com/omridevk)! - A login code that expires, or that five wrong tries used up, is replaced at once by the engine, as devframe does: on an `expired` answer the engine prints a new code itself, and the login dialog says "That code expired. A new code was printed in your terminal.", so there is no "Send a new code" to click first. The engine answers the fifth wrong code with `expired` instead of `mismatch`, because that try drops the code. The login dialog's engine calls are mutations whose state is the notice it shows; a refused code is logged without the code. While the dev server is down, a code typed in the login dialog says the login failed and "Send a new code" says no code was sent, instead of showing nothing. The widget's logs before sign-in, the login dialog's included, now reach the browser console at the page's log level instead of being dropped until the engine names a level.

- [#1366](https://github.com/conciv-dev/conciv/pull/1366) [`f7f722b`](https://github.com/conciv-dev/conciv/commit/f7f722b264979cadd09d739907f2d8a2c37a417d) Thanks [@omridevk](https://github.com/omridevk)! - The login dialog opens on a route: `/login` with the panel closed, and `/panel/$sessionId/login` over the chat from the locked notice's Log in. The session routes and `/quick` sit behind one guard that waits for the boot login (a query per engine) and sends a locked browser to `/login`; the login routes send the page back once it is trusted. The dialog looks as before, its error texts now come from the widget error catalog, and the kit `PinInput` keeps only digits from a paste.

  The kit `PinInput` shakes its digits while it is invalid, so a wrong code gets a short shake (none with reduced motion).

- [#1441](https://github.com/conciv-dev/conciv/pull/1441) [`17d57f6`](https://github.com/conciv-dev/conciv/commit/17d57f6c2f1375ed36bb9798e7945a1a703789e7) Thanks [@omridevk](https://github.com/omridevk)! - conciv logs are no longer redacted: conciv is a devtool, so the widget, CLI, bundler plugin and `conciv try` logs keep file paths, email addresses and every other value as written.

- [#1566](https://github.com/conciv-dev/conciv/pull/1566) [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33) Thanks [@omridevk](https://github.com/omridevk)! - A call names its page and its session apart. The MCP tools (`execute_typescript`, `discover_tools`, `wait_jobs`, direct tools, `list_tabs`) and the stdio hub take `tab`, a browser tab id (`tab_...`), and `session`, a session id (`ses_...`): what used to pass a session id as `tab` passes it as `session`. A call with a `tab` acts on that open page whatever chat it shows, in the caller's own session unless it names one. `list_tabs` page rows carry `tab`, session rows carry `session`, and a page whose panel never opened is listed with its tab id; an unauthorized page is listed with no id. The CLI takes `--tab <tab id>` and `--session <session id>` and sends them as headers, and `tabs.list` takes an optional `tabId`. `ai.TAB_NOT_YOURS` is renamed `ai.SESSION_NOT_YOURS`.

- [#1241](https://github.com/conciv-dev/conciv/pull/1241) [`9bba78e`](https://github.com/conciv-dev/conciv/commit/9bba78e540ece77afa552cc549e4ed5dfabe9deb) Thanks [@omridevk](https://github.com/omridevk)! - conciv needs Node 22.19 or later. Effect 4.1 and undici 8 declare `>=22.19.0`, so every published package now declares that floor in `engines.node`. The page plugin uses js-beautify 1.15, whose dependencies install on every Node 22.19+ release; js-beautify 2 pulled `nopt` and `abbrev` that refuse Node 22.19 to 22.22.1 and 24.0 to 24.14.

- [#1586](https://github.com/conciv-dev/conciv/pull/1586) [`d041978`](https://github.com/conciv-dev/conciv/commit/d041978c739497ba6920756bb7be466b6bd07589) Thanks [@omridevk](https://github.com/omridevk)! - A browser tab is a page and carries no chat. `tabs.open` names no session and `tabs.list` lists every open page;
  `tabs.sessions` is gone, and so is the `session_id` column of the `tabs` table. Page tools are offered to every chat
  and to an outside agent while any page is open, with no ask, and a deny the user set on a chat still wins. Deleting a
  chat leaves the page open, and switching chats in the widget no longer re-registers the page.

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

- [#1422](https://github.com/conciv-dev/conciv/pull/1422) [`59acc19`](https://github.com/conciv-dev/conciv/commit/59acc195544192991252a8e07b5d6f07b639ee72) Thanks [@omridevk](https://github.com/omridevk)! - The platform owns browser tabs. A tool that acts in a tab declares `options.inTab: true`: the engine adds an optional `tabId` to the input the agent sees, picks the tab (the one named, else the first `browser_tabs.list` lists), fails the call with `tab.NONE_OPEN` or `tab.UNKNOWN` from `@conciv/errors`, and calls `execute` with the input without `tabId` and the tab on `context.tab` (`Tool.TabContext`). The engine registers the one `browser_tabs.list` tool; `page.tabs.list` and `tanstack.tabs.list` are gone, and the page and TanStack plugins no longer pick a tab or describe the rule. `ctx.browserTabs.resolve(sessionId, tabId?)` gives the same tab to code that runs outside a tool call, and `page.operate` and `page.hmr.wait` take that resolved `tabId`. The `tool.WIDGET_MISSING` error is replaced by `tab.NONE_OPEN`.

  A direct tool call over MCP that fails with a catalog error now reads its message without an `EvlogError:` prefix, and a tab refusal reads `CODE: message fix` (for example `tab.NONE_OPEN: No browser tab of this session is open. Ask the user ...`). A `tabId` that is not a browser tab id fails as invalid input naming `tabId`.

- [#1358](https://github.com/conciv-dev/conciv/pull/1358) [`90a666f`](https://github.com/conciv-dev/conciv/commit/90a666feee0f0143ffe7fd326a49cde27ac0e576) Thanks [@omridevk](https://github.com/omridevk)! - `logs.query` filters the stored logs with a CEL `where` over the log fields (`id`, `timestamp`, `level`, `service`, `environment`, `source`, `message`, `method`, `path`, `status`, `durationMs`, `requestId`, `sessionId`, `error`, and `data` as a map). CEL decides every answer: the engine narrows in SQL with the plain `level`, `service`, `source`, `sessionId` and `status` equalities it can run exactly, then evaluates the whole `where` on each row it reads. A row missing a field the `where` reads does not match; require an optional data key with `has(data.x)`. An unknown field or a `where` that does not give true or false is refused with `LOGS_WHERE`, its position and the fields there are; a `where` SQL cannot narrow below 200,000 rows is refused with `LOGS_TOO_BROAD`, for rows as for counts.

  `groupBy` (up to 3 fields or `data.` paths) and `bucket` (`1m`, `5m`, `1h`, `1d`) return `{keys, bucket, count}` groups, a row missing a group key or holding an object or array there counting in none (and never a top value of `logs.attributes`), ordered by bucket, then count, then keys, or by `order` on `count`, `bucket` or a group key. Rows sort by `timestamp`, `level`, `service`, `status`, `durationMs`, `path` or `message` and page with the last row's id as `cursor`. `since` and `until` take ISO-8601 times with an offset. `text` matches the message and the text values in `data`, ignoring ASCII case. An event's `data` is a JSON object (or `null`), so `data.url` reads without a second parse. The stored history is readable with both levels off.

  `logs.attributes` lists what the stored logs can be filtered on: with no `key`, the fields and `data.` keys present in the rows a `where` keeps, with their counts; with a `key`, its top values and their counts, ties sorted by value.

  `logs.write` stores each widget event the widget level keeps as one row: its own `timestamp` (one more than a minute ahead becomes the write time), `level` and `service` win over the same keys in its fields, and a field fills its column only when it has the column's type, otherwise it stays in `data`.

  A plugin's engine part reads the stored logs through `ctx.logs`, read-only: `query` and `attributes` run the same reads as the rpc with its `@conciv/protocol` types, `tail` gives each newly stored event and `level` the engine and widget levels. It lists runs through `ctx.session.runs.list`, the same read-only select as the `runs.list` rpc. `@conciv/protocol` exports the logs and runs schemas and types (`LogEvent`, `LogsQueryInput`, `LogsQueryOutput`, `LogsAttributesInput`, `LogsAttributesOutput`, `RunsListInput`, `RunsListOutput` and the rest) from its root.

  `conciv logs query '<predicate>'` reads the stored logs (`--since`, `--until`, `--grep`, `--sort field[:asc|desc]`, `--limit`, `--cursor`, `--group-by`, `--bucket`), `conciv logs fields ['<predicate>'] [--key field]` lists the fields or one field's top values, and `conciv logs --follow` prints new events as JSON lines, filtered by `--level` and `--source`. In a terminal, `conciv logs`, `logs query` and `logs fields` print a table (time, level by colour, service, message and data as `key=value`, cut to the terminal width; groups as keys, bucket and count; fields with their counts; the next page's `--cursor` below), and a refused predicate is printed with a caret under the part the engine points at; with `--json`, or when stdout is not a terminal, they print the JSON envelope, whose `LOGS_WHERE` error carries `position` and `end`. A `where` that ends early or holds a token out of place is refused as such instead of with the parser's token name. The agent's `logs_query` tool takes the same `where`.

- [#1416](https://github.com/conciv-dev/conciv/pull/1416) [`1e78b33`](https://github.com/conciv-dev/conciv/commit/1e78b3371a2445c01dc75e3a0d76f132df3b3150) Thanks [@omridevk](https://github.com/omridevk)! - A plugin keeps a store on the engine with `scope: 'server'` and never looks up which server it runs on; the tanstack plugin opens its saved devtools buttons once, that way.

- [#1661](https://github.com/conciv-dev/conciv/pull/1661) [`d5a802b`](https://github.com/conciv-dev/conciv/commit/d5a802b6ca463e28aecd19712204def32603e8f5) Thanks [@omridevk](https://github.com/omridevk)! - `sessions.resolve` no longer answers a harness session id with the engine's boot harness. A harness session id is unique only inside its harness, so the call is resolved against a kind: the optional `harnessKind` on the input, else the kind the caller's own `x-conciv-client` names. With a kind it answers the session that holds that thread under it, or claims one. With no kind it answers the one session that holds the thread under any kind, whatever that kind is, and when two kinds hold it the call fails with `HARNESS_SESSION_AMBIGUOUS` naming both kinds instead of guessing one.

- [#1579](https://github.com/conciv-dev/conciv/pull/1579) [`038aca6`](https://github.com/conciv-dev/conciv/commit/038aca67adec7ddeae71d0dc52c406068586d451) Thanks [@omridevk](https://github.com/omridevk)! - Picking a model on a deleted session, or compacting one, is refused with `DELETED` (status 410, "the session was deleted"), the same answer a send to that session already gave, instead of `NOT_FOUND` (404), which said no such session exists. An id that never existed still answers `NOT_FOUND`. In the widget, both refusals read `This session no longer exists.` as before.

- [#1625](https://github.com/conciv-dev/conciv/pull/1625) [`fc81af0`](https://github.com/conciv-dev/conciv/commit/fc81af0f015246fbd1c434b088f9181bfd7675d8) Thanks [@omridevk](https://github.com/omridevk)! - The engine's settings are a scoped Effect service that sees the file change: reads and writes are Effects with typed failures, each file's layer is decoded where it loads, and a settings file edited or created outside conciv reaches the engine and the widget without a restart.

- [#1363](https://github.com/conciv-dev/conciv/pull/1363) [`1030ed4`](https://github.com/conciv-dev/conciv/commit/1030ed45536bde229d4bb86307d526a5a7cc7a2e) Thanks [@omridevk](https://github.com/omridevk)! - Settings keep the session header and the session tabs at the bottom, with the view you opened them from selected, so Tab reaches it and pressing it returns to that view; the Settings link is marked as the current page there, and following it again (or Escape) returns to the view you came from. `ConcivInit.id` names a widget: a named widget keeps its history and its browser tab id across a reload of the page (conciv's own mounts are named `conciv`).

  `@conciv/ui-kit-system` exports `buttonClass`, the kit button's look for any element (a router link), and `ConfirmDialog` takes a `cancel` render prop that renders its Cancel as another element.

- [#1330](https://github.com/conciv-dev/conciv/pull/1330) [`680c33c`](https://github.com/conciv-dev/conciv/commit/680c33c7ba9561604028c77014fb1fbbe7b1d55c) Thanks [@omridevk](https://github.com/omridevk)! - `@conciv/errors` has `startLogger(level, options)`, which sets up evlog at a log level (`off` turns it off) with the rest of evlog's options. The CLI, the page mount logger, the widget's log, the dev server's host log, the Next.js widget start and `conciv-try` all use it instead of their own copy.

- [#1249](https://github.com/conciv-dev/conciv/pull/1249) [`a309177`](https://github.com/conciv-dev/conciv/commit/a3091775af2f9b58660b51ae0baaa4cfdd8f66e0) Thanks [@omridevk](https://github.com/omridevk)! - Every package declares `sideEffects`: `false`, or the narrowest list of files that run something at load (CSS, worker and CLI entries, the Next.js widget start, the mascot's GSAP plugin registration, the page plugin's hot-update listener, the engine's module digest probe), so bundlers drop the modules a host does not use. Error catalogs and pure factories carry `@__PURE__` / `@__NO_SIDE_EFFECTS__` annotations.

- [#1566](https://github.com/conciv-dev/conciv/pull/1566) [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33) Thanks [@omridevk](https://github.com/omridevk)! - A tool that runs in a browser tab finds its page by tab id: the tab its input names, else the tab the call came from (`context.browserTabId`), whatever session that page shows; with neither, the open tab the user focused last. `Tab.Interface` gains `byId(tabId)` (fails `tab.UNKNOWN`, which names the tab id) and `latest()` (fails `tab.NONE_OPEN`), and the plugin API's `ctx.browserTabs` gains `byId`. `tab.UNKNOWN` reads `The browser tab <id> is not open.`

- [#1640](https://github.com/conciv-dev/conciv/pull/1640) [`279827c`](https://github.com/conciv-dev/conciv/commit/279827c5c86113e07fb769cb8820c1e683cb2118) Thanks [@omridevk](https://github.com/omridevk)! - Every error that asks an agent to list the browser tabs now names both listings, `browser_tabs.list` in the chat and `list_tabs` over MCP, because an outside agent has only the second. The tanstack and viewport plugins and the core tab errors said `browser_tabs.list` alone; the fragment they share now lives once, as `TABS_LIST_TOOLS` in `@conciv/errors` beside the tab catalog.

- [#1235](https://github.com/conciv-dev/conciv/pull/1235) [`02e03ac`](https://github.com/conciv-dev/conciv/commit/02e03ace7f819f3456403187a167733c45e718c9) Thanks [@omridevk](https://github.com/omridevk)! - A code-mode tool call stopped before it finished (the user pressed Stop, or an outside agent's request timed out while the call waited for approval) now says it was stopped, instead of "All fibers interrupted without error".

- [#1666](https://github.com/conciv-dev/conciv/pull/1666) [`5aa3098`](https://github.com/conciv-dev/conciv/commit/5aa3098491a01099dfd5590b4af23a0b698a03bd) Thanks [@omridevk](https://github.com/omridevk)! - Run serveHono in an Effect scope that closes the server on exit. Return Effects from the npm package helpers. Report rejected engine operations through the Effect error channel with their original cause and the failed step.

  Use typed failures for plugin setup, session hooks, jobs and event subscription cleanup. Serialize browser grants and revocations, and return Effects from harness model and login lookups.

  Compose Drizzle queries, chat turns, plugin resolution and native harness histories in Effect. Engine shutdown releases workers, sockets and watchers, including resources acquired during a failed start. WebSocket routes now take the engine runtime that owns their streams.

  Update the debugging guide to show when chat event subscriptions start and how they release their listeners.

  The `sessions.delete` RPC declares `SESSION_DELETE_FAILED` when the engine cannot mark the session as deleted and `SESSION_CLEANUP_FAILED` when deletion succeeded but cleanup was incomplete. The latter names the failed cleanup steps.

  Record the bundled Effect platform dependencies in the CLI and backend test utilities, and the bundled evlog version in the backend test utilities.

- [#1382](https://github.com/conciv-dev/conciv/pull/1382) [`4d0b511`](https://github.com/conciv-dev/conciv/commit/4d0b51195e8a27d5dcbe09f12d8ea51c4f038d9d) Thanks [@omridevk](https://github.com/omridevk)! - Escape closes the panel while a tool card, trace or reasoning block is expanded; before, any expanded one kept the panel open. Hand-rolled copies of library code are replaced by the libraries already in use: media queries by `@solid-primitives/media`, resize and font-load listeners by the solid primitives, the online listener by TanStack Query's `onlineManager`, the persist batch by a `@tanstack/pacer` Debouncer, plugin dialog Escape and exit by zag's layer stack and Presence, the page agent's waits by Solid's `observable` and `AbortSignal`, and the engine's port retry, waits and races by Effect. `createLatest` leaves the plugin API (it had no caller; read async data with `useQuery`), and `useSizeHandle` leaves `@conciv/ui-kit-chat` (no caller).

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

- [#1523](https://github.com/conciv-dev/conciv/pull/1523) [`f6ca354`](https://github.com/conciv-dev/conciv/commit/f6ca354dab51ae2d4e1525aebbd1e975e59eae7a) Thanks [@omridevk](https://github.com/omridevk)! - A named widget's history is one router history kept in the engine, instead of a memory history with a separate process that copied it there; it still reopens where the user left it after a reload. The widget handle no longer offers `rpc(EngineDefinition).rebind`: a widget keeps the engine it was mounted with, and to use another one you unmount it and mount a new one. The iOS bridge no longer asks the page to rebind: the Swift SDK already reloads the page from the engine's new address.

- [#1406](https://github.com/conciv-dev/conciv/pull/1406) [`1ce9494`](https://github.com/conciv-dev/conciv/commit/1ce9494c225eef16865aab70bc254b404fe6c05f) Thanks [@omridevk](https://github.com/omridevk)! - A named widget's navigation history lives in the engine's database, keyed by the widget id and the browser tab id; the tab keeps only its id in `sessionStorage`. After a reload the widget shows nothing until the engine has answered, then opens on the screen and the back stack it left; when the engine does not trust the browser or the read fails, it opens where it starts and a later read does not move it. A tab opened from another (a duplicate or a popup) gets a derived id, `<original id>.<new segment>`, and starts from the original's history. Only the last page to read a tab's history writes it, so a late write from the page before a reload never overwrites the reloaded page. The engine forgets a tab's history after it goes unseen for `historyRetention` (new config option, default `30d`) and keeps at most 200 tabs per widget. New rpc procedures `history.read` and `history.append`; the TanStack plugin's tab ids accept derived ids.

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
