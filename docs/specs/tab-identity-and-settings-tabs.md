# Settings inside the session, a widget history that survives a reload, and one browser tab id per widget

Status: spec for the maintainer, 2026-12-04, revised after the Codex review the same day. Investigated by reading the
code (file:line below), TanStack Router's docs, and a browser experiment (Chromium 156, Firefox 157, WebKit 27.2 under
Playwright 1.64.1). Built in #1363; revised the same day for the shared session header and the Settings toggle.

## What the user gets

- Settings keeps the session's tab bar (Chat and each plugin's tab) at the bottom, with no tab selected.
- Opening settings keeps what switching to Chat keeps: the plugin region and the mounted session. A desktop plugin
  view's own content is not kept (it is not kept for Chat either; maintainer, 2026-12-04: not for now).
- Settings keeps the session header too (microlabel, title and session menu, Settings, close). Settings has a sub
  header under it with the `Settings` title and the `All projects` switch, and no Back button (maintainer,
  2026-12-04).
- The Settings button is a toggle: pressed while settings is open, and pressing it again (or Escape) returns to the
  view you came from.
- A widget the host names keeps its history and its browser tab id across a reload of the page. The widget conciv
  mounts itself (Vite plugin, script tag, dock) is named.

## Today

- Settings is the non-nested route `panel.$sessionId_.settings`, outside the session layout
  (`routes/panel.$sessionId.lazy.tsx`, which draws the header, the plugin region and the `StatusBar`).
- Back always navigates to `/panel/$sessionId` with `replace` and history state `restoreFocus: 'settings'`
  (`panel.$sessionId_.settings.lazy.tsx:124-130`); Escape does the same (`__root.tsx:419-428`). Inside settings a tab
  click pushes an entry (`panel.$sessionId_.settings.lazy.tsx:87`), the `All projects` switch pushes one (`:122`), the
  Reset dialog opens with a push (`settings.advanced.lazy.tsx:71`) and closes with a replace
  (`settings.advanced.reset.lazy.tsx:22`).
- The widget's history (`navigation: 'tab'`, `app/src/mount-impl.tsx:157`) is a memory history seeded with one href kept
  in sessionStorage `conciv-last-screen` (`frontend-defaults.tsx:48-50`). A reload keeps the screen and nothing else.
  Until #1136 (2238250413, 2026-11-22, "as opencode", no other reason recorded) the engine kept the whole history in one
  row shared by every tab and window.
- The browser tab id is new on every mount: `tab_${crypto.randomUUID()}` (`runtime/plugin/host-apis.tsx:550-553`). It
  is read synchronously by `UiAgentTab` (`agent/ui-agent.tsx:330`), the mounted session (`mounted-session.ts:266`), the
  engine open (`host-apis.tsx:586`) and plugins through `session.browserTab` (`plugins/page/src/attachment.ts:54`).
- A widget has no name: `ConcivInit` (`app/src/mount.ts:21`) has none, and the engine's `apiBase` is
  `http://127.0.0.1:<random port>` (`backend-defaults/src/engine/start.ts:212`, `unplugin/src/core/vite.ts:486`), so it
  changes on every engine restart. A docs page will show several playground widgets
  (`docs/superpowers/plans/2026-12-02-site-playgrounds-on-simulation.md`).

## Design

### 1. The widget id (`ConcivInit.id`, maintainer, 2026-12-04)

- `ConcivInit.id?: string`, validated with zod where it enters (`createConciv`): `^[A-Za-z0-9_-]{1,64}$`. An invalid
  id makes `mount()` reject with a new widget error `INVALID_ID` (`@conciv/errors` `widget.ts`), before anything renders.
- conciv's own mounts pass `id: 'conciv'`: `mountConciv` (`app/src/mount.ts:147`, used by the Vite plugin's page mount
  and `widget-start.ts`) and the dock renderer (`unplugin/src/core/widget-module.ts:41`). The page mount and the dock
  never run together (`widget-module.ts:30`).
- The framework wrappers (`@conciv/react`, `@conciv/preact`, `@conciv/solid`) copy `id` into the `init` they pass and
  into their config key, as they do `apiBase`.
- With no id the widget saves nothing: a history in memory starting at `/`, and a fresh browser tab id per mount
  (today's behaviour for the id). Playgrounds pass no id.

### 2. History, per named widget

Replaced by `docs/superpowers/plans/2026-12-05-widget-history-in-sqlite.md` (2026-12-05): the history lives in the
engine's SQLite, keyed by (widget id, browser tab id); `sessionStorage` holds only the tab id.

- Every widget conciv builds runs on `createStoredHistory()` (`@internal/storage-history`): a TanStack history over an
  in-memory stack, all callbacks synchronous. It reports each change with `user: boolean`, swaps the whole stack on
  `restore(stack)` without a report, and stops reporting on `history.destroy()`. `Platform.navigation` is
  `{widget: WidgetId | undefined; persist: boolean}`; `{history}` (servers mode, hosts, tests) and `'browser'`
  (standalone) are unchanged.
- A move is the user's unless its router state carries `SYSTEM_MOVE` (`{conciv: 'system'}`), which every `beforeLoad`
  redirect of the shell passes (login, the `/login` guard, the `/panel` index, the session and view canonical redirects,
  the settings index, `/quick`). The marker is stripped before the stack is kept. An unmarked move counts as the
  user's, so a missed site only means no restore.
- The router loads its first location once the stored history settles: the first read lands (and restores) or fails,
  or the engine does not trust the browser. Per engine binding, a persistence machine
  (`history-persist-machine.ts`, run by `persistHistory` in the binding's scope) waits for the connection's trust,
  reads the tab's row (`history.read`, which makes this mount the row's only writer), restores it if no user move came
  first and the row's log is not empty, and then writes every change, one write at a time with the latest
  pending. A write the engine refuses as `taken` (a newer mount read the row) stops the writing; one it answers `gone` (the row
  was evicted) reads the row again, which recreates it with this mount as its writer, and writes the current stack over it; a failed write
  is sent again on the next change, on trust again and when the page is left; disposing sends the pending write
  without waiting.
- The engine adapter is used for a named widget whose tab id is held exclusively (`persist`); the memory adapter
  otherwise (no id, a tab id that could not be saved or locked). A rebind closes the old binding's runtime and starts
  one for the new engine: no write crosses engines, and each engine's own row is used.
- Engine: the history is a log of commands per tab, `history.read` and `history.append`; see
  `docs/specs/widget-history-log.md`. Table `widget_history` (`widget`, `tab`, `writer`, `seen_at`), primary key
  `(widget, tab)`, and its commands in `widget_history_command`. The first read of an id with no row copies the
  nearest ancestor's commands (the id minus its last segment, walking up), or none, in one transaction. Rows unseen
  for `historyRetention` (default `30d`) are deleted by a cleanup at start and then on a cron at half the retention; a
  widget keeps its 200 most recently seen rows, and a row's commands go with it. An append never inserts a row, so an
  evicted row is not resurrected.
- No import of the old `conciv-history:<widget>` values (pre-release).

### 3. The browser tab id, per named widget

- Kept in sessionStorage under `conciv-tab-id:<widget id>` as a `BrowserTabId`: `tab_<uuid>`, or a derived
  `<parent>.<uuid>` (at most 8 segments). It is the id the engine already uses (the TanStack plugin's `TabId` is the
  same schema, re-exported from `@conciv/protocol/schema/rpc`); there is no second id.
- The claim is a machine (`runtime/browser-tab/tab-claim-machine.ts`, run by `tab-claim.ts`), with a Web Lock named
  `conciv-tab:<tab id>`, always `{ifAvailable: true}` and never with `signal` (the browser rejects `signal` with
  `ifAvailable`, `NotSupportedError`):
  - granted: the id is this widget's, held until the widget unmounts;
  - refused: another live document holds it (a `window.open` popup, a duplicated tab, a second widget with the same
    id). The widget derives `<held id>.<uuid>` (a fresh root when the held id already has 8 segments), saves it and
    claims it once. A second refusal keeps the new id unclaimed.
- `claimBrowserTab(input): Effect<{tab, persist}, never, Scope>` in frontend-defaults, run by `@conciv/app`'s mount in
  the mount's own scope before `mountImpl` renders. `persist` is false for an id that may be shared or lost: storage
  that cannot be read (a fresh id, not saved), an id whose save failed, no lock manager, a failed lock request, a second
  refusal. The mount passes `Platform.browserTab` and `navigation.persist`. `connectionId` stays per mount.
- Holding the lock: the lock callback returns a promise that the scope's finalizer resolves. A grant that arrives after
  the scope closed is released at once. A rejected `request()` (or a throwing one) means no claim.
- No `navigator.locks` (it is `[SecureContext]`: absent on plain http other than localhost): the stored id is used
  unclaimed and its history is not persisted.
- A page restored from the back/forward cache keeps its app and its lock; nothing runs again.

Why it cannot get stuck: `ifAvailable` never queues (measured: answer within 1 ms, nothing pending, all three
browsers); no request waits; at most two claims per mount; a reload got the lock back first try 20 of 20 times per
browser.

What it does not guarantee:

- A remount in the same page that claims before the previous mount's lock is free (not free in the same tick or after
  `await null`, measured) is refused and gets a derived id, saved; it starts from the previous id's history. Without module state the new mount cannot wait for the
  old one. Same handle remounting goes through a dynamic import first, so in practice the lock is free.
- Two widgets with the same id in one page: the second takes a derived id and saves it over the first's. A host mistake;
  documented on `ConcivInit.id`.
- Without locks (plain http), a duplicated tab keeps the same id as its original; the engine keeps the newer
  connection (`replaced`, `backend-defaults/src/core/tab/tab.ts`).

### 4. Settings inside the session

TanStack Router: the `_` suffix un-nests a route that shares nothing with its parent (docs, Routing Concepts);
settings now shares the whole session layout, so it drops the suffix and nests.

```
panel.$sessionId.tsx / .lazy.tsx   PaneContext, mounted session, SessionHeader, NoticeSurface, PluginRegion, <Outlet/>, StatusBar, PluginWindowBottom
├─ panel.$sessionId._chat.*        unchanged
├─ panel.$sessionId.$view.*        unchanged
└─ panel.$sessionId.settings.*     was panel.$sessionId_.settings.*
```

- A first build put the header in a pathless `_rail` layout around Chat and the views, so settings had none. The
  maintainer then asked for the same header on settings; with every child sharing it, `_rail` had no job and was
  removed.
- Paths do not change, so every `to:` stays. Route ids change only for settings (its layout, its children,
  `runtime/plugin/settings-page-view.tsx`, `settings/preferences-form.tsx`) and two relative imports of moved files.
- The session header is `shell/session-header.tsx` `SessionHeader` (microlabel from the pane `status`, title, session
  menu, Settings toggle, close), drawn by the session layout. It reads from `PaneContext`: `chat`, `refresh`,
  `isRefreshing`, `newSession` and the new `status`. `PaneProvider` (`app/pane-provider.tsx`, used by Quick and the
  pop-out) fills `status` too.
- The Settings toggle is one button named `Settings` with `aria-pressed` (true while a settings route matches): not
  pressed it pushes `/panel/$sessionId/settings`, pressed it calls `leaveSettings`. The session menu opened from
  settings opens over Chat (`/panel/$sessionId/options`); closing it goes back one entry, to settings.
- The selected view comes from route matches: `'chat'` when `/panel/$sessionId/_chat` matches, the `$view` param
  when `/panel/$sessionId/$view` matches, otherwise `null`. `createPluginTabs` and the slide index take
  `string | null`; `null` is checked before `isPluginView`.
- `StatusBar` with `activeView: string | null` (zag tabs take `value: string | null`):
  - the indicator stays mounted and is hidden while `null` (zag's `syncIndicatorRect` returns early when no trigger
    matches, and also when the indicator element is absent, so unmounting it risks a stale rect on return);
  - the first trigger gets `tabIndex={0}` while `null` (zag gives every trigger `-1` without a selection,
    `tabs.connect.mjs:142`; Ark gives the caller's `tabIndex` precedence).
- The pressed Settings toggle and Escape (`leaveSettings`): `router.history.canGoBack()` → `router.history.back()` (TanStack's documented back pattern), else
  navigate to the session's Chat with `replace`. Every navigation inside settings uses `replace: true, state: true`:
  section tabs, plugin pages, the `All projects` switch, Reset open and close. The plugin host's `settings()`
  (`host-apis.tsx:697`) replaces when settings is already open and pushes when it is not. Settings' own redirects
  (index, unknown plugin page) already replace.
- In the standalone shell (real browser history) leaving settings goes to whatever was before it. That is ordinary Back
  (maintainer, 2026-12-04).
- No focus return: `restoreFocus` is deleted (`router.tsx:254`, `panel.$sessionId.lazy.tsx:177`,
  `shell/panel-focus-trap.tsx:32`, `__root.tsx:426`, `routes/README.md:36`). After Back the panel's default focus
  applies.
- The panel inset is one token, `chat-inset` (`px-`/`ps-`/`pe-chat-inset`, `@internal/uno-preset`, the CSS `px-5`
  gives). Every row on the panel's edge carries it, as Chat's rows do: the session header, thread, composer and chat
  strips, and settings' sub header, rail, body and footer. The settings wrapper has no padding, so its lines run to the
  panel edges (maintainer, 2026-12-04: rows carry the inset, no negative margins). `SettingsHeader` drops its own
  `px-2` and takes an optional `class`.

## Verified

Browser experiment (scripts in the session scratchpad `locks-experiment/`), all three engines unless noted:

| Case                                                            | Result                                                         |
| --------------------------------------------------------------- | -------------------------------------------------------------- |
| Reload, claim after load or at document start                   | granted first try, 20/20                                       |
| Two documents with the same id claim at once                    | exactly one winner, 10/10                                      |
| `window.open` without `noopener`                                | copies sessionStorage (same id), claim refused                 |
| `window.open` with `noopener`                                   | no copy; WebKit copies with `noreferrer` alone                 |
| Release then claim again in the same tick or after `await null` | refused                                                        |
| Release, await the request's promise, claim again               | granted                                                        |
| Other origin, other browser profile                             | separate locks                                                 |
| Plain http on a LAN IP                                          | `navigator.locks` undefined, sessionStorage present            |
| `ifAvailable` while held elsewhere, 50 calls                    | always null, at most 1 ms, nothing queued                      |
| Chromium back/forward cache, next page claims the id            | cached page evicted (`weblocks-contention`), next page granted |
| Chromium back/forward cache, no claim                           | page restored still holding its lock                           |
| Chromium frozen holder (CDP)                                    | keeps the lock                                                 |

Node 26 (the repo's runtime) has `navigator.locks` with the same `ifAvailable` answer (checked), so the claim's logic is
tested in node against the real lock manager.

Engine: a returning tab id is already handled. `Tab.open` keys live tabs by id, a new connection replaces the old one,
the old connection's release only closes the tab if it is still current, and the row is upserted
(`backend-defaults/src/core/tab/tab.ts`, `projector.ts`). Page calls: on `tab.opened` the page plugin ends the calls in
flight for that tab; a read is resent to the same tab id if it comes back within the call's deadline and at most
5 s (`plugins/page/src/connection.ts:316-331`); a write is not resent.

The pop-out window is not a second claim: `shell/pip.ts:33` opens a blank popup that the opener's app renders into.

## Not verified

- The browser's Duplicate tab command (Playwright cannot drive browser menus); informal sources disagree on whether it
  copies sessionStorage. If it does and the original is alive, the claim catches it.
- Firefox and WebKit back/forward cache (Playwright's builds turn it off).
- Discarded or crashed tabs.

## Tests

- frontend-defaults e2e (fake engine): the settings journeys check the Session views tablist with no tab selected and
  the first tab reachable with Tab, the session header still shown with the Settings toggle pressed, the pressed toggle
  and Escape returning to the view they came from, Escape on the Reset dialog closing only the dialog, and settings
  opened as the first entry leaving to Chat. `mountShell` takes `browserTab`
  and `navigation: {tab}`; a remount with the same widget id restores the history and the engine sees the given tab id.
- frontend-defaults unit (node, real `navigator.locks`): `claimBrowserTab` keeps a stored id, replaces a foreign value,
  takes a new saved id when the lock is held, claims the same id again after release, uses the id unclaimed with no
  lock manager, and makes a fresh unsaved id when storage throws.
- storage-history unit: trimming renumbers, so the oldest kept entry cannot go back, before and after a restore; a bad
  stored value starts at `/`.
- frontend-defaults e2e: the named-widget journey rebinds, opens Settings and leaves it onto the new engine's chat.
- Tests never write the widget's stored history to reach a state; they get there through the app.
- app e2e (`mount.e2e.test.ts`): an invalid id rejects the mount with `INVALID_ID`; the remount journey passes an id.
- New cases are folded into existing journeys where one fits; every new case is listed against the package's test
  budget in the commit body, with the existing test checked.

## Size

- frontend-defaults: settings nested in the session layout, `shell/session-header.tsx`, the Settings toggle, `StatusBar`, `PaneContext`/`PaneProvider`,
  `__root.tsx`, `restoreFocus` deleted, `tab-claim.ts`, `host-apis.tsx`, `frontend-defaults.tsx`, `platform.ts`.
- `@conciv/app`: `ConcivInit.id`, the claim in the mount, `mountImpl` navigation. `@conciv/errors`: `INVALID_ID`.
  unplugin: `id: 'conciv'` in the dock renderer. The three wrappers: `id`.
- `@conciv/storage-history`: `trim` renumbers, `read` validates and reports through `onError`.
- No engine change. One changeset naming the changed `@conciv/*` packages.
