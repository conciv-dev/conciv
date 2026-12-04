# Settings tabs, widget history and tab identity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Settings keeps the session tab bar with no tab selected, Back returns to the view the user came from, and a
widget the host names keeps its history and its browser tab id across a reload.

**Architecture:** Settings moves into the session layout; the header moves to a pathless layout `_rail` around Chat and
plugin views. Every widget history conciv builds is `createWebStorageHistory`, over sessionStorage for a named widget
and over an in-memory storage otherwise; rebind resets it. A named widget's browser tab id is kept in sessionStorage,
claimed with a Web Lock in `@conciv/app`'s mount scope, and handed to the app as `Platform.browserTab`.

**Tech Stack:** Solid, TanStack Router file routes, `@tanstack/history`, `@conciv/storage-history`, Effect 4, zod 4,
Ark/zag tabs, vitest (node and browser mode).

**Spec:** `docs/specs/tab-identity-and-settings-tabs.md` (read it first; this plan does not repeat its reasons).

## Revisions after the build (2026-12-04)

- The rebind history reset (Task 1 `reset`, Task 4 rebind step) was built, found unreachable from the UI, and removed on
  the maintainer's decision (commit 066864490f). Review Focus 3 is covered only as a rebind journey, not as a reset.
- `mountShell` does not write the widget's stored history; the named-widget test opens the panel with the launcher
  (commit 688352b27b).

## Global Constraints

- Before router work: `pnpm dlx @tanstack/intent@latest load @tanstack/router-core#router-core` (AGENTS.md, TanStack
  Router section).
- Rename route files with `git mv`; the router plugin regenerates `routeTree.gen.ts` and the `createFileRoute` strings
  on build. Never hand-edit a route path string. Files under `src/routes/` use route-scoped APIs only.
- No module-level state, functions not classes, no comments, no IIFEs, no `as`/`any`/non-null `!`, oxfmt style.
- Solid: no new raw `createSignal`/`createEffect`; `createMemo`, `createResource`, route hooks.
- zod validates every value read from storage or given by the host, where it enters.
- Names and values, exactly: `ConcivInit.id` matches `^[A-Za-z0-9_-]{1,64}$`; conciv's own mounts use `id: 'conciv'`;
  history key `conciv-history:<id>`; tab id key `conciv-tab-id:<id>`; lock name `conciv-tab:<tab id>`; tab id format
  `tab_${crypto.randomUUID()}` (`BrowserTabId`); history cap 100 entries (`MAX_ENTRIES`, unchanged); widget error
  `INVALID_ID`.
- Web Lock requests always `{ifAvailable: true}` and never `signal`.
- Effect, errors, spans and logs follow the code next to them (`runtime/browser-tab/open-browser-tab.ts`,
  `data/forget-deleted-sessions.ts`, `app/src/mount.ts`):
  - every new Effect function is `Effect.fn('<Area>.<verb>')` (that is its span); facts worth reading in a trace go on
    it with `Effect.annotateCurrentSpan` (here: `widget`, `claimed`, `fresh`);
  - a failure is a catalog error from `@conciv/errors` (evlog `defineErrorCatalog`), never a bare `Error` or string:
    new entries are `widgetErrors.INVALID_ID`, `tabErrors.NOT_CLAIMED`, `persistenceErrors.NOT_READ`; the existing
    `persistenceErrors.NOT_STORED` covers a refused write;
  - throwing browser APIs are wrapped with `Effect.try`/`Effect.tryPromise` into those errors; a failure the widget
    recovers from (storage, lock) is recovered with `Effect.catch` and logged once with evlog
    `log.warn({action: 'browser tab' | 'persistence', message, error})`; an interrupt is never logged
    (`Cause.hasInterruptsOnly`);
  - only the host-facing failure (`INVALID_ID`) reaches the caller, as the rejection of `mount()`.
- No test for what types or an existing test already prove. A new case exists only for a behaviour no test reaches
  today; prefer adding asserts to a journey that already walks there.
- Tests: user-level queries, no mocks, no sleeps, no fake modules. Fold into existing journeys; every new case is listed
  in the commit body (file, name, the existing test checked and why it does not cover it) and the package's
  `"conciv": {"testBudget"}` is raised by exactly that count. `it.each` counts as one case.
- Before every commit: `fallow audit --format json --quiet --explain --gate-marker agent` (verdict not `fail`).
- Commit locally on branch `feat/settings-tabs-tab-identity`. Do NOT push. Do NOT open a PR.

## Review Focus

1. Settings as the first history entry (nothing behind it): Back and Escape land on Chat. Test in Task 3.
2. Escape while the Reset dialog is open closes only the dialog. Test in Task 3.
3. A rebind: nothing of the old engine is reachable with Back. Test in Task 4.
4. Storage that throws or holds foreign values (history, tab id): the widget still mounts, with a fresh history or id.
   Tests in Tasks 1 and 5.
5. Keyboard: with nothing selected, Tab reaches the status bar's first tab. Test in Task 2.

---

### Task 1: `@conciv/storage-history`: `reset`, renumbering trim, validated read

**Files:**

- Modify: `packages/storage-history/src/storage-history.ts`, `packages/storage-history/package.json` (zod from the
  catalog, `test` script `vitest run`, `"conciv": {"testBudget": 2}`), `packages/storage-history/src/README.md`
- Create: `packages/storage-history/vitest.config.ts` (`concivTest()` from `@internal/vitest-config`, which it adds to
  `devDependencies`), `packages/storage-history/test/unit/storage-history.unit.test.ts`

**Interfaces:**

- Produces: `createWebStorageHistory(opts: {storage: WebStorage; key?: string; onError?: (error: unknown) => void}):
  WebStorageHistory`, `WebStorageHistory = RouterHistory & {restore: () => void; reset: (href: string) => void}`.
  `onError` receives a read that is not valid JSON or fails the schema, and a `setItem` that throws (today both are
  swallowed silently, `storage-history.ts:41-50,69-76`).

- [ ] **Step 1: Write the failing tests** (a `WebStorage` over a `Map`, written in the test file):

```ts
test('trimming renumbers the kept entries, so the oldest one cannot go back, also after a restore', () => {
  const storage = mapStorage()
  const history = createWebStorageHistory({storage})
  for (const step of Array.from({length: 105}, (_, index) => index)) history.push(`/screen/${step}`)
  history.go(-99)
  expect(history.location.pathname).toBe('/screen/5')
  expect(history.canGoBack()).toBe(false)
  const restored = createWebStorageHistory({storage})
  expect(restored.location.pathname).toBe('/screen/5')
  expect(restored.canGoBack()).toBe(false)
})

test.each([
  ['not json'],
  [JSON.stringify({entries: [{href: 5}], index: 0})],
  [JSON.stringify({entries: [], index: 0})],
])('a stored value %s starts at /, and reset leaves one entry that cannot go back', (stored) => {
  const storage = mapStorage({'conciv-history': stored})
  const errors: unknown[] = []
  const history = createWebStorageHistory({storage, onError: (error) => errors.push(error)})
  expect(history.location.pathname).toBe('/')
  expect(errors).toHaveLength(1)
  history.push('/a')
  history.reset('/b')
  expect(history.location.pathname).toBe('/b')
  expect(history.canGoBack()).toBe(false)
  expect(createWebStorageHistory({storage}).canGoBack()).toBe(false)
})
```

- [ ] **Step 2: Run** `pnpm --filter @conciv/storage-history test` — both FAIL (`canGoBack` true; `reset` missing).
- [ ] **Step 3: Implement.** `trim` rewrites every kept state's `__TSR_index` to its new position. `read` parses with
      a zod schema (`entries: z.array(z.object({href: z.string(), state: z.object({__TSR_index: z.number().int(), key:
  z.string().optional()}).loose().optional()})).min(1)`, `index: z.number().int()`), keeps the last `MAX_ENTRIES`
      entries (shifting `index`), and falls back to `[{href: '/'}]` on any failure, as today. `reset(href)`: entries
      `[href]`, a fresh state at index 0, persist, notify subscribers with a `REPLACE` (as `restore` does). Remove the
      hand-written guards `isPersisted`/`isPersistedEntry`/`isEntryState`.
- [ ] **Step 4: Run** the tests — PASS. `turbo run typecheck --filter=@conciv/storage-history` — PASS.
- [ ] **Step 5: Commit** `fix(storage-history): trimming renumbers the kept entries, a stored value is validated, and
  reset starts over`. Body: 2 new cases (the package had no tests), `testBudget` 0 → 2.

### Task 2: Settings inside the session layout, with no tab selected

**Files:**

- Create: `packages/frontend-defaults/src/routes/panel.$sessionId._rail.tsx`, `panel.$sessionId._rail.lazy.tsx`
- Rename (`git mv`): `panel.$sessionId._chat.*` → `panel.$sessionId._rail._chat.*`; `panel.$sessionId.$view.*` →
  `panel.$sessionId._rail.$view.*`; `panel.$sessionId_.settings.*` → `panel.$sessionId.settings.*`
- Modify: `routes/panel.$sessionId.lazy.tsx`, `app/pane-context.ts`, `app/pane-provider.tsx`, `pane/status-bar.tsx`,
  `shell/plugin-surfaces.tsx` (createPluginTabs, `getRouteApi`, `routeId` check), `runtime/plugin/host-apis.tsx:733`,
  `runtime/plugin/settings-page-view.tsx`, `settings/preferences-form.tsx`, the relative imports in the moved
  `panel.$sessionId.settings.lazy.tsx` and `panel.$sessionId.settings.advanced.lazy.tsx`, `routes/README.md`
- Test: `packages/frontend-defaults/test/e2e/shell.e2e.test.tsx`

**Interfaces:**

- Produces: route ids `/panel/$sessionId/_rail`, `/panel/$sessionId/_rail/_chat`, `/panel/$sessionId/_rail/$view`,
  `/panel/$sessionId/settings…` (paths unchanged). `PaneContextValue.status: Accessor<SessionStatus>` (filled by the
  session layout and by `PaneProvider`). `StatusBarProps.activeView: string | null`.
  `createPluginTabs({view: Accessor<string | null>, chat, show})`.

- [ ] **Step 1: Write the failing test.** Replace `shell.e2e.test.tsx:100` ("Escape on settings goes back to the chat
      with focus on Settings") with, at the default 1280×800 viewport:

```tsx
test('settings keep the session tabs with none selected, and Tab reaches them', async () => {
  const user = userEvent.setup()
  await mountShell({engine: boardEngine()})
  await user.click(await screen.findByRole('tab', {name: 'Board'}))
  await user.click(await screen.findByRole('link', {name: 'Settings'}))
  const general = await screen.findByRole('tab', {name: 'General', selected: true})
  const views = screen.getByRole('tablist', {name: 'Session views'})
  expect(views).toBeVisible()
  expect(within(views).queryByRole('tab', {selected: true})).not.toBeInTheDocument()
  expect(screen.queryByRole('button', {name: 'Session options'})).not.toBeInTheDocument()
  await user.click(screen.getByRole('switch', {name: 'All projects'}))
  await user.click(screen.getByRole('switch', {name: 'All projects'}))
  await user.click(general)
  await user.keyboard('{Tab}')
  expect(within(views).getByRole('tab', {name: 'Chat'})).toHaveFocus()
})
```

The Tab count from `General` to `Chat` is fixed by the settings page's focus order; replace the single `{Tab}` with
the exact count the General section's focus order needs (`{Tab>N/}`: every focusable control of the section body,
in order, then the status bar), and keep `toHaveFocus()` on `Chat`.

- [ ] **Step 2: Run** `pnpm vitest run test/e2e/shell.e2e.test.tsx -t "none selected"` in
      `packages/frontend-defaults` — FAIL (no `Session views` tablist on settings).
- [ ] **Step 3: Move the routes** per Files, build once (`pnpm --filter @internal/frontend-defaults build`) to
      regenerate, then update every id read by id (Files list; the settings layout's `SECTION_ROUTE_IDS`, `MAIN_TABS`,
      `ADVANCED_TAB`, `useMatch` froms) and the two relative imports.
- [ ] **Step 4: Split the session layout.**
  - `panel.$sessionId.lazy.tsx` keeps: `PaneContext.Provider` (now with `status`), chat, status, clock, diff,
    `createMountedSession`, `createPluginTabs`, `PluginRegion`, `<Outlet/>`, `StatusBar`, `PluginWindowBottom`,
    `switchView`, and `newSession` navigating to the new session itself (`router.navigate({to: '/panel/$sessionId',
    params: {sessionId}})`).
  - `panel.$sessionId._rail.lazy.tsx`: the `<header>` (task microlabel from `status`, `SessionTitle` with the session
    row read with `useQuery` as today, `PaneAlert`, the session menu popover with `ContextSummary`, refresh and
    pop out, `SettingsLink`, `CloseChatButton`), `NoticeSurface`, `<Outlet/>`, `useSessionMenu`, `showPopOutLost`.
  - `panel.$sessionId._rail.tsx`: `createFileRoute('/panel/$sessionId/_rail')()`.
  - The selected view: `useMatch({from: '/panel/$sessionId/_rail/_chat', shouldThrow: false, select: () => 'chat'})`,
    else the `$view` match's `params.view`, else `null`. `null` is checked before `isPluginView` and before the slide
    index; with `null` no slide direction is set.
- [ ] **Step 5: `StatusBar`.** `value={props.activeView}`. `Tabs.Indicator` stays mounted and gets the `hidden`
      attribute while `activeView === null`. While `null`, the first trigger gets `tabIndex={0}`.
- [ ] **Step 6: Run** the test, then `pnpm vitest run test/e2e` in the package — PASS. `turbo run typecheck
  --filter=@internal/frontend-defaults` — PASS.
- [ ] **Step 7:** Update `routes/README.md` (route list, `_rail`) and commit `feat(frontend-defaults): settings keep the
  session tabs with none selected`. Body: test budget unchanged (one test replaced).

### Task 3: Back and Escape return to the view the user came from

**Files:**

- Create: `packages/frontend-defaults/src/settings/leave-settings.ts`
- Modify: `routes/panel.$sessionId.settings.lazy.tsx` (`close`, tab `open`, `changeScope`, the `Back` button),
  `routes/panel.$sessionId.settings.advanced.lazy.tsx` (Reset `Link`), `routes/panel.$sessionId.settings.advanced.reset.lazy.tsx`,
  plugin page tabs' navigation, `runtime/plugin/host-apis.tsx:697` (`settings()`), `routes/__root.tsx:419-428`,
  `router.tsx:252-255`, `routes/panel.$sessionId._rail.lazy.tsx` (`SettingsLink`), `shell/panel-focus-trap.tsx:32`,
  `routes/README.md`, `settings/README.md`
- Test: `test/e2e/shell.e2e.test.tsx`, `test/e2e/settings.e2e.test.tsx`

**Interfaces:**

- Produces: `leaveSettings(router: RegisteredRouter, sessionId: string): void` — `router.history.canGoBack()` →
  `router.history.back()`, else `void router.navigate({to: '/panel/$sessionId', params: {sessionId}, replace: true})`.

- [ ] **Step 1: Extend the Task 2 test** (rename it `settings keep the session tabs with none selected, Tab reaches
  them, and Back or Escape return to the board`). After the focus check: click `Shortcuts`, press Escape →
      `expect(await screen.findByRole('tab', {name: 'Board', selected: true})).toBeVisible()`; open Settings, click
      `Plugins`, click `Back` → `Board` selected again.
- [ ] **Step 2: Review Focus 1 and 2** in `settings.e2e.test.tsx` "the user resets the shortcuts, then every setting
      of this project": create the engine first, `const sessionId = await addSession(engine, 'Reset')`
      (`test/utils/engine-client.ts`), mount with `initialEntries: [`/panel/${sessionId}/settings/general?open=true`]`
      instead of clicking Settings. After the first `Reset all` link click:
      `const dialog = await screen.findByRole('alertdialog', {name: 'Reset all settings?'})`,
      `await user.keyboard('{Escape}')`, `await expect.element(dialog).not.toBeInTheDocument()`,
      `expect(screen.getByRole('tab', {name: 'Advanced', selected: true})).toBeVisible()`; click `Reset all` again and
      continue as today. At the end click `Back` →
      `expect(await screen.findByRole('textbox', {name: 'Message the conciv agent'})).toBeVisible()`.
- [ ] **Step 3: Rename every `Back to chat` query** in the package's tests to `Back`.
- [ ] **Step 4: Run** both files — the new asserts FAIL.
- [ ] **Step 5: Implement.**
  - `leaveSettings` from the `Back` button (accessible name `Back`) and from `__root.tsx`'s Escape branch.
  - Inside settings every navigation passes `replace: true, state: true`: section tabs, plugin page tabs, `changeScope`,
    the Reset `Link` (props), the Reset close (`navigate({to: '..', replace: true, state: true})`).
  - `host-apis.tsx:697` `settings()`: `replace: true, state: true` when a settings route already matches
    (`router.matchRoute({to: '/panel/$sessionId/settings', fuzzy: true})`), a push otherwise.
  - Delete `restoreFocus`: the `HistoryState` field, `SettingsLink`'s `onMount` focus, the focus trap's
    `restoringFocus` term, the `state` in `__root.tsx`, its README line.
- [ ] **Step 6: Run** `pnpm vitest run test/e2e` in the package — PASS.
- [ ] **Step 7: Commit** `feat(frontend-defaults): Back and Escape in settings return to the view the user came from`.
      Body: test budget unchanged (asserts folded into two journeys).

### Task 4: `ConcivInit.id`, the widget history and the rebind reset

**Files:**

- Modify: `packages/app/src/mount.ts` (`ConcivInit.id`, zod check in `createConciv`'s mount, `mountConciv` passes
  `id: 'conciv'`), `packages/app/src/mount-impl.tsx:157` (navigation), `packages/errors/src/widget.ts` (`INVALID_ID`),
  `packages/unplugin/src/core/widget-module.ts:41` (`id: 'conciv'`), `packages/react/src/react.ts`,
  `packages/preact/src/preact.ts`, `packages/solid/src/solid.ts` (`id` in `init` and the config key),
  `packages/frontend-defaults/src/app/platform.ts`, `packages/frontend-defaults/src/frontend-defaults.tsx`
  (`navigationHistory`, `rebind`), `packages/frontend-defaults/test/utils/mount-shell.tsx`, READMEs of app,
  frontend-defaults, storage-history, unplugin and the wrappers that describe `init`
- Delete: `packages/frontend-defaults/src/runtime/persistence/last-screen.ts` and its re-export
- Test: `packages/frontend-defaults/test/e2e/shell.e2e.test.tsx`, `packages/app/test/e2e/mount.e2e.test.ts`

**Interfaces:**

- Consumes: Task 1 `WebStorageHistory.reset`.
- Produces: `ConcivInit.id?: string`. `Platform.navigation: 'browser' | {widget: string | undefined} | {history:
  RouterHistory}`. `widgetErrors.INVALID_ID` (`message: 'the widget id is not valid'`, `why: 'An id is 1 to 64
  letters, digits, - or _.'`, `fix: 'Pass an id such as "docs-demo", or none.'`). `mountShell` options
  `navigation?: {widget: string | undefined}` (its return value is unchanged; a test unmounts with `cleanup()` from
  `@solidjs/testing-library`).

- [ ] **Step 1: Write the failing tests.**
  - `shell.e2e.test.tsx`, new describe `a named widget across a remount`, one test `a named widget comes back where it
    was with the way back, and an unnamed one starts over`: mount with `navigation: {widget: 'docs'}`, open `Board`,
    open Settings, click `Shortcuts`, `cleanup()`, mount again with the same navigation →
    `expect(await screen.findByRole('tab', {name: 'Shortcuts', selected: true})).toBeVisible()`, click `Back` →
    `Board` selected. Then `cleanup()`, mount with `navigation: {widget: undefined}` →
    `expect(screen.queryByRole('tablist', {name: 'Settings sections'})).not.toBeInTheDocument()`.
    `mountShell` removes `conciv-history:docs` in `onTestFinished`.
  - The rebind journey (`shell.e2e.test.tsx:315`) mounts with `navigation: {widget: 'rebind'}`; after the rebind it
    opens Settings and clicks `Back` → the composer of the new engine's session is visible (nothing of the old engine
    behind it) — Review Focus 3.
  - `mount.e2e.test.ts`: the existing journey passes `id: 'host'` to `createConciv` (its remount keeps reopening the
    last screen), and before its first mount
    `await expect(createConciv({id: 'not valid!'}).mount(element)).rejects.toMatchObject({code: 'widget.INVALID_ID'})`.
- [ ] **Step 2: Run** them — FAIL.
- [ ] **Step 3: Implement.**
  - `navigationHistory`: `{widget: id}` → `createWebStorageHistory({storage, key: 'conciv-history:' + id})` with
    `storage = readSessionStorage()` when `id` is a string, else (or when that is `undefined`) an in-memory
    `WebStorage` over a `Map` made in the app root. `{history}` and `'browser'` as today.
  - `BoundApp` keeps the history it made; `rebind` calls `reset('/')` on it (only when it made it) before its
    `navigate`.
  - `mountImpl`: servers mode unchanged; bound → `{widget: init.id}`.
  - `createConciv`'s mount (`Effect.fn('conciv.mount')`) checks `init.id` with
    `z.string().regex(/^[A-Za-z0-9_-]{1,64}$/).optional()` and `Effect.fail`s with `widgetErrors.INVALID_ID()` before
    `renderWidget`, so `mount()` rejects with it; the span gets `widget` annotated.
  - `navigationHistory` passes `onError` to `createWebStorageHistory`: `log.warn({action: 'persistence', message:
    'the widget history could not be read or saved', error})`.
- [ ] **Step 4: Run** `pnpm vitest run test/e2e` in frontend-defaults, `turbo run test --filter=@conciv/app
  --filter=@conciv/react --filter=@conciv/preact --filter=@conciv/solid --filter=@conciv/unplugin` — PASS.
- [ ] **Step 5: Commit** `feat(app): a named widget keeps its history across a reload, and a rebind starts it over`.
      Body: +1 case in frontend-defaults (`a named widget comes back…`; no test remounts with a kept history today);
      frontend-defaults `testBudget` 129 → 130; app unchanged (folded).

### Task 5: One browser tab id per named widget, claimed with a Web Lock

**Files:**

- Create: `packages/frontend-defaults/src/runtime/browser-tab/tab-claim.ts`, exported from
  `frontend-defaults.tsx`; `packages/frontend-defaults/test/unit/tab-claim.unit.test.ts`
- Modify: `packages/app/src/mount.ts` (`renderWidget` runs the claim in the mount scope), `packages/app/src/mount-impl.tsx`
  (`Platform.browserTab`), `packages/frontend-defaults/src/app/platform.ts`, `runtime/plugin/host-apis.tsx:550-553`,
  `test/utils/mount-shell.tsx` (`browserTab?` option), READMEs of `runtime/browser-tab` and app,
  `packages/errors/src/tab.ts` (`NOT_CLAIMED`), `packages/errors/src/persistence.ts` (`NOT_READ`)
- Test: the unit file above, `test/e2e/shell.e2e.test.tsx`

**Interfaces:**

- Consumes: `BrowserTabId` (`@conciv/protocol/schema/browser-tab`), `WebStorage` (`@conciv/storage-history`).
- Produces: `claimBrowserTab(input: {widget: string; storage: WebStorage | undefined; locks: LockManager | undefined}):
  Effect.Effect<BrowserTabId, never, Scope.Scope>`. `Platform.browserTab?: BrowserTabId`.

- [ ] **Step 1: Write the failing unit tests** (node 26 has the real `navigator.locks`; storage is a `Map`
      `WebStorage` made in the test; another holder is a second `claimBrowserTab` in its own `Scope`). Two cases:
  - `a stored id is claimed, a second claim of it gets a new saved id, and the first id is claimed again once its scope
    closes` (one journey: stored id kept → held → the second scope's id differs and is saved under
    `conciv-tab-id:docs` → close the first scope and `await` its release → a third claim in a fresh storage seeded with
    the first id gets that id);
  - `it.each`: a foreign stored value, no lock manager, a storage whose `getItem` throws → a valid `BrowserTabId`
    (`BrowserTabId.safeParse(id).success`), and for the foreign value it is saved, for no lock manager it is the
    stored one, for the throwing storage nothing is saved.
- [ ] **Step 2: Run** `pnpm vitest run test/unit/tab-claim.unit.test.ts` — FAIL (module missing).
- [ ] **Step 3: Implement `claimBrowserTab`** as `Effect.fn('BrowserTab.claim')`:
  - `readStoredId`: `Effect.try` around `getItem` → `persistenceErrors.NOT_READ({key})`; the value is parsed with
    `BrowserTabId.safeParse`; a foreign value counts as none.
  - `saveId`: `Effect.try` around `setItem` → `persistenceErrors.NOT_STORED({key})`.
  - Both recovered with `Effect.catch` → `log.warn({action: 'persistence', message, error})`: a failed read gives a
    fresh id, a failed save leaves it unsaved.
  - `requestLock(name)`: `Effect.callback` around `locks.request(name, {ifAvailable: true}, (lock) => …)`. The callback
    resumes with `true` (granted) or `false` (refused) at once; when granted it returns a promise whose resolver is
    added to the scope with `Scope.addFinalizer`; a grant after the scope closed resolves at once. A rejected or
    throwing `request` fails with `tabErrors.NOT_CLAIMED({name})`, recovered with `Effect.catch` →
    `log.warn({action: 'browser tab', …})` and the id used unclaimed.
  - Refused: a new id, saved, requested once more; refused again → the new id unclaimed.
  - `Effect.annotateCurrentSpan`: `widget`, `claimed` (boolean), `fresh` (boolean, a new id was made).
- [ ] **Step 4: Run** the unit tests — PASS.
- [ ] **Step 5: Wire it.** `renderWidget` (app) runs `claimBrowserTab({widget: init.id, storage: sessionStorage
  (guarded), locks: navigator.locks})` in the mount scope only when `init.id` is set, and passes the id to
      `mountImpl`, which sets `Platform.browserTab`. `host-apis.tsx` uses
      `router.options.context.platform.browserTab ?? BrowserTabId.parse('tab_' + crypto.randomUUID())`. `mountShell`
      passes its `browserTab` option through.
- [ ] **Step 6: Write the e2e assert** in Task 4's `a named widget comes back…` test: mount with
      `browserTab: BrowserTabId.parse('tab_00000000-0000-4000-8000-000000000001')`; read the session id as in
      `settings.e2e.test.tsx:38-39`; `expect((await browserTabsOnceCounted(engine, sessionId, 1)).tabs[0]?.id).toBe(that id)`.
      Run — PASS.
- [ ] **Step 7: Run** `turbo run test --filter=@internal/frontend-defaults --filter=@conciv/app
  --filter=@internal/plugin-page` — PASS.
- [ ] **Step 8: Commit** `feat(app): a named widget keeps one browser tab id across reloads, claimed with a Web Lock`.
      Body: +2 unit cases (no test covers the tab id); frontend-defaults `testBudget` 130 → 132.

### Task 5b: Whole-branch check and changeset

- [ ] **Step 1:** `.changeset/settings-tabs-tab-identity.md`: patch for `@conciv/app`, `@conciv/storage-history`,
      `@conciv/errors`, `@conciv/unplugin`, `@conciv/react`, `@conciv/preact`, `@conciv/solid` (one fixed version line):
      settings keep the session tabs; Back returns to the view you came from; `ConcivInit.id` keeps a widget's history and
      browser tab id across a reload; a rebind starts the history over.
- [ ] **Step 2:** `TURBO_CONCURRENCY=70% turbo run test typecheck --filter=@internal/frontend-defaults
  --filter=@conciv/app --filter=@conciv/storage-history --filter=@internal/plugin-page --filter=@conciv/react
  --filter=@conciv/preact --filter=@conciv/solid --filter=@conciv/unplugin` — all pass.
- [ ] **Step 3:** `pnpm lint && pnpm format`, `pnpm exec fallow audit --changed-since main --format json` (nothing
      introduced), `pnpm conciv-publish check-changesets --require-coverage --base origin/main`,
      `pnpm conciv-publish check-test-budget` — all pass.
- [ ] **Step 4:** Commit `chore: changeset for settings tabs and widget identity`. Do NOT push, do NOT open a PR.
