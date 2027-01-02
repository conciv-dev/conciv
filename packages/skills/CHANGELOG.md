# @conciv/skills

## 0.0.27

No changes in this release.

## 0.0.26

### Patch Changes

- [#1353](https://github.com/conciv-dev/conciv/pull/1353) [`8e83a4d`](https://github.com/conciv-dev/conciv/commit/8e83a4db884df9b7a522db926d9fbe0ef26bff01) Thanks [@omridevk](https://github.com/omridevk)! - An outside agent's call is admitted once: a hub call with a tab needs that tab open and asks the user's Allow to act in it; with no tab it runs in the agent's own session when its session id came with it, else outside any tab. A background job is delivered by its owner: one a hub agent started is returned to that agent's `wait_jobs` and never posted in the chat (`ctx.job.deliver`); the owner is the agent in its own session when it forwards a session id (two Claude Code sessions in one tab each read only their own jobs; `Tool.Context.clientSession`, `caller.clientSession`). The agent still reads its jobs with `wait_jobs` after the user closed the tab (`list_tabs` with that tab answers it with `state: 'closed'`; acts there are still refused as not open), and a finished job its agent leaves unread is dropped after 10 minutes. One tool that cannot be offered (an invalid definition, an unreadable schema, a name the sandbox cannot bind) is left out of the tool list on its own, told to the agent by `discover_tools` and by a call of its name, and logged once with its declared error; every other tool still lists and runs. The in-chat `execute_typescript` refuses a `tab` other than its own session with `ai.TAB_NOT_YOURS` instead of ignoring it. Direct tools over MCP take `{tab?, input}`. The test utilities' `Outside` takes `{waitJob: true}` to follow a handed-off job to its result. The guide `conciv init` writes and the conciv skill name the `conciv` MCP tools first and keep the CLI as the fallback.

- [#1473](https://github.com/conciv-dev/conciv/pull/1473) [`81f9f52`](https://github.com/conciv-dev/conciv/commit/81f9f52386317beb6eddc6a9c2172c3ccfc06a4a) Thanks [@omridevk](https://github.com/omridevk)! - A line the engine logs from a callback no longer turns into an unhandled rejection once the engine has stopped: it is printed by the host's logger instead, with the work it belonged to. A streamed rpc call is judged at the engine's log level when its stream ends, so a warning its body logs after it answered is kept at `warn`. `harnessRegistry(provider, logger)` takes the logger its harnesses log with; the engine hands in its own, so the codex harness's warning about an unparsable `config.toml` keeps the engine's level and redaction and lands on the work that read it. A promise plugin's integration `authorize` and `refresh` run in the unit of the call that asked for them, so a line their `ctx.log` writes is an entry of it. An outside agent's tool call runs in an `outside.call` unit, not `codemode.run`.

- [#1586](https://github.com/conciv-dev/conciv/pull/1586) [`d041978`](https://github.com/conciv-dev/conciv/commit/d041978c739497ba6920756bb7be466b6bd07589) Thanks [@omridevk](https://github.com/omridevk)! - A browser tab is a page and carries no chat. `tabs.open` names no session and `tabs.list` lists every open page;
  `tabs.sessions` is gone, and so is the `session_id` column of the `tabs` table. Page tools are offered to every chat
  and to an outside agent while any page is open, with no ask, and a deny the user set on a chat still wins. Deleting a
  chat leaves the page open, and switching chats in the widget no longer re-registers the page.

- [#1447](https://github.com/conciv-dev/conciv/pull/1447) [`2c12a2b`](https://github.com/conciv-dev/conciv/commit/2c12a2bdd69de74e98108b0b585ef9825326437e) Thanks [@omridevk](https://github.com/omridevk)! - Every permission ask is saved in the thread as TanStack's `sandbox.approval` row, and the chat reads asks and answers from those rows: a reload shows what is still waiting and how each call was answered, and an allowed call reads `allowed` or `allowed always`. A plugin tool asks through its own call (`tool.permission.assert`), and a CLI's ask names the tool call it is for, so the answer lands on that call. An ask that ends unanswered (its run stopped, or the engine restarted) reads cancelled. Claude Code now waits past 5 minutes for an answer. The `approval-requested` and `approval-settled` chat events and hydrate's `pendingApprovals` are gone.

- [#1249](https://github.com/conciv-dev/conciv/pull/1249) [`a309177`](https://github.com/conciv-dev/conciv/commit/a3091775af2f9b58660b51ae0baaa4cfdd8f66e0) Thanks [@omridevk](https://github.com/omridevk)! - Every package declares `sideEffects`: `false`, or the narrowest list of files that run something at load (CSS, worker and CLI entries, the Next.js widget start, the mascot's GSAP plugin registration, the page plugin's hot-update listener, the engine's module digest probe), so bundlers drop the modules a host does not use. Error catalogs and pure factories carry `@__PURE__` / `@__NO_SIDE_EFFECTS__` annotations.

- [#1566](https://github.com/conciv-dev/conciv/pull/1566) [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33) Thanks [@omridevk](https://github.com/omridevk)! - A tool that runs in a browser tab finds its page by tab id: the tab its input names, else the tab the call came from (`context.browserTabId`), whatever session that page shows; with neither, the open tab the user focused last. `Tab.Interface` gains `byId(tabId)` (fails `tab.UNKNOWN`, which names the tab id) and `latest()` (fails `tab.NONE_OPEN`), and the plugin API's `ctx.browserTabs` gains `byId`. `tab.UNKNOWN` reads `The browser tab <id> is not open.`

- [#1666](https://github.com/conciv-dev/conciv/pull/1666) [`5aa3098`](https://github.com/conciv-dev/conciv/commit/5aa3098491a01099dfd5590b4af23a0b698a03bd) Thanks [@omridevk](https://github.com/omridevk)! - Run serveHono in an Effect scope that closes the server on exit. Return Effects from the npm package helpers. Report rejected engine operations through the Effect error channel with their original cause and the failed step.

  Use typed failures for plugin setup, session hooks, jobs and event subscription cleanup. Serialize browser grants and revocations, and return Effects from harness model and login lookups.

  Compose Drizzle queries, chat turns, plugin resolution and native harness histories in Effect. Engine shutdown releases workers, sockets and watchers, including resources acquired during a failed start. WebSocket routes now take the engine runtime that owns their streams.

  Update the debugging guide to show when chat event subscriptions start and how they release their listeners.

  The `sessions.delete` RPC declares `SESSION_DELETE_FAILED` when the engine cannot mark the session as deleted and `SESSION_CLEANUP_FAILED` when deletion succeeded but cleanup was incomplete. The latter names the failed cleanup steps.

  Record the bundled Effect platform dependencies in the CLI and backend test utilities, and the bundled evlog version in the backend test utilities.

## 0.0.25

### Patch Changes

- [#1203](https://github.com/conciv-dev/conciv/pull/1203) [`ffb91f8`](https://github.com/conciv-dev/conciv/commit/ffb91f8e745efb2bdac7a898fba1b597a3b527ee) Thanks [@omridevk](https://github.com/omridevk)! - The docs links conciv prints and ships (init hints, the conciv skill, the setup and debug skills) point at the new docs structure: bundlers, getting started, reference.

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

- [#1203](https://github.com/conciv-dev/conciv/pull/1203) [`ffb91f8`](https://github.com/conciv-dev/conciv/commit/ffb91f8e745efb2bdac7a898fba1b597a3b527ee) Thanks [@omridevk](https://github.com/omridevk)! - The conciv and conciv-develop skills link the new plugin pages: the first-plugin tutorial and the guides.

- [#1212](https://github.com/conciv-dev/conciv/pull/1212) [`1237734`](https://github.com/conciv-dev/conciv/commit/1237734bce516783f7dbc4f40e6ef2c8fba4765d) Thanks [@omridevk](https://github.com/omridevk)! - Every package builds with Vite: one shared library build in `@internal/vite-config` (Vite environments, `rolldown-plugin-dts` for the declarations). tsdown and the separate `tsc` declaration step are gone. Libraries with several entries ship one file per module, so no declaration chunk sits outside `exports`. `experimental()` configures only the `client` environment.

## 0.0.24

No changes in this release.

## 0.0.23

### Patch Changes

- [#1061](https://github.com/conciv-dev/conciv/pull/1061) [`aa03dba`](https://github.com/conciv-dev/conciv/commit/aa03dba9033d935292509f863ae20775d4fc6cb4) Thanks [@omridevk](https://github.com/omridevk)! - The old terminal extension package is deleted: the terminal is built into core. The skills drop it from their package map, and conciv-develop drops the extension-API examples that quoted it.

- [#816](https://github.com/conciv-dev/conciv/pull/816) [`564dd14`](https://github.com/conciv-dev/conciv/commit/564dd148e0dd2f8b7b7b252211f00b5349bab101) Thanks [@omridevk](https://github.com/omridevk)! - The widget bundles are now small classic-script loaders over shared, code-split ES chunks in `dist/widget/`, so mermaid, katex, shiki grammars, xterm and the chat highlight worker load only when used, and the IIFE source maps are gone (the embed `dist` drops from 152 MB to about 30 MB). Serve `dist/widget/` next to `conciv-widget.global.js`; the native page serves it automatically.

- [`671870f`](https://github.com/conciv-dev/conciv/commit/671870f6aa0332c4e2fde31cfe5f77c9ccfebefa) Thanks [@omridevk](https://github.com/omridevk)! - A Claude Code or Gemini command that asks now waits on its permission card through conciv's permission service instead of being refused and retried on the next turn: allow runs it, reject denies it with the reason. An ask ends with its run, and its card leaves every open widget when the run stops, the CLI gives up on the prompt, or a waiting caller leaves. Cards replay from the permission service's pending asks; the old per-session approval grants and the "Approved: ..." re-send are gone, and `chat.permissionDecision` answers `{ok: true}`.

- [#849](https://github.com/conciv-dev/conciv/pull/849) [`46b08a3`](https://github.com/conciv-dev/conciv/commit/46b08a3c40ca19bfd6bbc0cd81ec0c5a5335a7b9) Thanks [@omridevk](https://github.com/omridevk)! - An agent CLI that takes more than 10 seconds to print its first line (a cold start, a loaded machine) now finishes its turn instead of failing with "cannot attach to run ... delivered no bytes within 10000ms". The chat server no longer writes a run journal: the agent's output is read straight from its process, so the 30 second first-output limit ("the agent produced no output within 30s") is the only one. When that limit fails a turn, or the server is killed mid-run, the agent no longer keeps running in the background.

  `createChatServer` takes `sandbox: {dir}` (no `journalDir`), and `createChatPlane` no longer takes `stateRoot`.

- [`6d5d306`](https://github.com/conciv-dev/conciv/commit/6d5d306e1133aecf64d2ddb4351b7468e1f2d26b) Thanks [@omridevk](https://github.com/omridevk)! - A page tool that asks, called from outside the widget, now waits on its card until the user answers it instead of being refused with a retry; a widget call runs with the click as its approval, and `Permission.Unattended` settles asks that nobody is present to answer.

  A permission answer is opencode's reply, `once`, `always` or `reject`, in place of approve or deny with a session scope. The "Allow for session" button is gone: a card offers Approve and Deny, plus "Always allow" (a saved project rule) only when the ask can be saved. A call for a missing or deleted session is refused with `session "<id>" does not exist` before the tab check.

- [#915](https://github.com/conciv-dev/conciv/pull/915) [`9341c70`](https://github.com/conciv-dev/conciv/commit/9341c70f3c7c0255281d24ec92ed12879fd9396d) Thanks [@omridevk](https://github.com/omridevk)! - A tool a plugin adds or removes while a chat turn runs now shows up, or goes away, at the next step of that same turn. Before every model step the turn waits for a plugin reload in progress, then offers the tools as they are after it.

  If you build a `TurnPlan` yourself (the value `TurnHooks.plan` returns), the four tool fields `codeMode`, `search`, `asking` and `direct` move behind one async `tools()` function that returns them, for example `tools: async () => ({codeMode, search, asking, direct})`. It is called before every model step. `TurnHooks.plan` itself stays synchronous. The chat plane's `capabilities(sessionId)` now returns a promise.

  `HarnessChatDeps.hasTools` is removed, because the tools can change between steps of one turn. A harness that needs to know whether tools ride a model step reads that step's `options.tools` in its adapter's `chatStream`. Codex now does this: it auto-approves its tanstack MCP server for each step that offers tools.

- [`a8887eb`](https://github.com/conciv-dev/conciv/commit/a8887eb3b2775ceb567a8506fec66ba441590f0b) Thanks [@omridevk](https://github.com/omridevk)! - The develop skill's RPC reference cites the test runner's current follow module, and the debug, harness and setup skills cite the files that hold the code they describe now.

- [#1136](https://github.com/conciv-dev/conciv/pull/1136) [`6664a1e`](https://github.com/conciv-dev/conciv/commit/6664a1e59b7e11930cd783b8c77e777a9f56b811) Thanks [@omridevk](https://github.com/omridevk)! - The conciv-develop skill describes the test kits as they are now: `createEngine` from `@conciv/plugin-testkit/node`, `mount` from `@conciv/plugin-testkit/browser`, and the `conciv()` test projects run by `conciv-test`, in place of the removed core-kit and widget-suite entries.

- [#924](https://github.com/conciv-dev/conciv/pull/924) [`15948fb`](https://github.com/conciv-dev/conciv/commit/15948fb9085c220eac6f914dc1de28c916b35ef4) Thanks [@omridevk](https://github.com/omridevk)! - The conciv-develop skill no longer points at an example file that was removed.

- [`85f9ba1`](https://github.com/conciv-dev/conciv/commit/85f9ba173a0d02d0b2baaff8218b1fffaa179daa) Thanks [@omridevk](https://github.com/omridevk)! - The conciv-debug and conciv-harness skills describe the current permission flow: every ask waits on the user's card through `permission.assert`, ends with its run, and replays from the permission service's pending list. The deleted approval store, `gatedTools` and the refuse-and-retry path are no longer taught, and stale source paths and line references are corrected.

- [#1116](https://github.com/conciv-dev/conciv/pull/1116) [`59bf4aa`](https://github.com/conciv-dev/conciv/commit/59bf4aab5d42c6efc10d8fa9ac024029b60f4288) Thanks [@omridevk](https://github.com/omridevk)! - The conciv-develop skill teaches plugins (Plugin.define, Rpc.define, the browser part, @conciv/plugin-testkit) in place of the removed extension API, and conciv-setup and conciv-debug no longer mention extensions.

## 0.0.22

No changes in this release.

## 0.0.21

### Patch Changes

- [#632](https://github.com/conciv-dev/conciv/pull/632) [`28155f7`](https://github.com/conciv-dev/conciv/commit/28155f74825e2c2ef01b22180c0f7aaff1a3854b) Thanks [@omridevk](https://github.com/omridevk)! - Point the conciv-develop tool contract reference at the consolidated extension test file.

- [#643](https://github.com/conciv-dev/conciv/pull/643) [`897350a`](https://github.com/conciv-dev/conciv/commit/897350a87c01d7159ba7ff5f1274c6478435ad84) Thanks [@omridevk](https://github.com/omridevk)! - Skills reference moved to the merged tanstack test helpers file.

## 0.0.20

No changes in this release.

## 0.0.19

### Patch Changes

- [#419](https://github.com/conciv-dev/conciv/pull/419) [`47732b4`](https://github.com/conciv-dev/conciv/commit/47732b46e486526e5faacef18523cd1ea61b964c) Thanks [@omridevk](https://github.com/omridevk)! - New `@conciv/skills` package ships first-party agent skills for conciv (setup, extension
  development, harness adapters, debugging) discoverable via `@tanstack/intent`, plus a CI-checked
  drift script that keeps skill citations in sync with the source they describe.
