# Widget Mount Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `createConciv(el, init)` mounts at once and returns `{unmount(): void}`, rendering once, and the two layers that
created resources before `render` (`packages/app/src/mount.ts`'s promise machine and `mount-impl.tsx`) go: what they made
is created and released inside the tree, and hosts talk to the widget through typed events on the mount element.

**Architecture:** The tab claim becomes a plain function whose Web Lock lives until its owner's `AbortSignal` aborts,
started by `ConcivApp` and awaited by the history persistence that the router's first load already waits for. The
`Platform.widget` deferred is replaced by `Platform.element`: `__root.tsx` listens there for `conciv:panel` and
`conciv:engine` and dispatches its three outgoing events there. `mount.ts` imports the widget statically and renders a
`Widget` component that owns the engine, the page guards, the servers-mode history and the host router global.

**Tech Stack:** Solid (`render`, `createResource`, `onCleanup`), `@solid-primitives/event-listener`, TanStack Router,
zod, Web Locks, vitest browser mode.

**Spec:** `docs/specs/widget-mount.md`

## Global Constraints

- Work in a new worktree from `origin/main`: `git worktree add ../aidx-mount -b feat/widget-mount origin/main`, then
  `pnpm install`. Commit locally only: do NOT push, do NOT open a PR.
- No tests are added. Existing tests keep their steps and assertions and change only how they drive the widget.
- Functions, not classes; no IIFEs; no `any`, `as`, `@ts-ignore`; no code comments.
- No raw `createSignal`/`createEffect` in new code (`createResource`, `createMemo`, `makeEventListener` instead).
- zod validates every event detail a host page sends, where the widget reads it.
- No Effect in any new or rewritten browser code of this plan.
- Event names exactly: `conciv:panel` (detail `'open' | 'close' | 'toggle'`), `conciv:engine` (detail
  `{apiBase: string}`), `conciv:connection-changed`, `conciv:panel-toggled`, `conciv:dock-reveal` (cancelable), all
  dispatched on and listened to on the mount element, none on `window`.
- Gates per package: `TURBO_CONCURRENCY=70% turbo run test --filter=<pkg>` and `turbo run typecheck --filter=<pkg>`.
  Before each commit: `fallow audit --format json --quiet --explain --gate-marker agent` must not be `fail`.
- Each package's `src/README.md` invariants that name a changed function are updated in the same commit.

## Review Focus

No tests are added, so each line is checked by hand in the running app (Task 5), in Chrome and Firefox.

1. A host dispatches `conciv:panel` with a detail that is not `open`, `close` or `toggle`: nothing happens, one
   `log.warn`, and the host's `dispatchEvent` does not throw.
2. A host dispatches `conciv:engine` with an `apiBase` that is not an engine address: the widget stays on its engine
   (main's `readRebindApiBase` logs it).
3. The widget is unmounted before the tab claim answers: the lock is released, and a remount gets the same tab id.
4. An event dispatched on the element after `unmount`: nothing happens, no error.
5. The docked widget's `conciv:dock-reveal` is still cancelable on the dock's element: a reveal of an inactive dock entry
   switches to it.

---

### Task 1: The tab claim as a plain function

**Files:**

- Modify: `packages/frontend-defaults/src/runtime/browser-tab/tab-claim.ts`
- Modify: `packages/frontend-defaults/test/unit/tab-claim.unit.test.ts`
- Keep unchanged: `packages/frontend-defaults/src/runtime/browser-tab/tab-claim-machine.ts` and its unit test

**Interfaces:**

- Produces:

  ```ts
  type ClaimBrowserTabInput = {
    readonly widget: string
    readonly storage: WebStorage | undefined
    readonly locks: LockManager | undefined
    readonly log: Log
  }
  export function claimBrowserTab(input: ClaimBrowserTabInput, signal: AbortSignal): Promise<ClaimedTab>
  ```

  `ClaimedTab` stays `{tab: BrowserTabId; persist: boolean}` from the machine. `Log` is evlog's (what `useLog()` returns).

- [ ] **Step 1: Port the unit test off Effect.** Same two journeys, same assertions; each `Scope` becomes an
      `AbortController`, `Scope.close(scope)` becomes `controller.abort()`, and the call becomes
      `claimBrowserTab({widget: 'docs', storage, locks, log}, controller.signal)`. `log` is a real evlog logger with no
      drain.
- [ ] **Step 2: Run it and see it fail.** `cd packages/frontend-defaults && pnpm vitest run test/unit/tab-claim.unit.test.ts`.
      Expected: FAIL (signature mismatch).
- [ ] **Step 3: Rewrite `tab-claim.ts`.** Drive the unchanged machine (`startTabClaim`, `transitionTabClaim`) with a
      plain `async` loop: `read-id`, `save-id` and `make-uuid` effects are synchronous; the lock effect calls
      `navigator.locks.request(name, {ifAvailable: true}, callback)`. A granted lock's callback returns a Promise that
      resolves when `signal` aborts; a grant that arrives after the abort returns at once. A thrown `request` or storage
      error is `log.warn`'d with the same messages as today and answered as `failed`/`unreadable`/`saved: failed`. The
      Effect span annotations go.
- [ ] **Step 4: Run it and see it pass.** Same command. Expected: PASS, both journeys.
- [ ] **Step 5: Gate and commit.** `turbo run typecheck --filter=@internal/frontend-defaults` will fail only at the one
      caller, `packages/app/src/mount-impl.tsx:claimWidgetTab`. Fix that caller in Task 2, so commit Tasks 1 and 2 together
      (fallow and typecheck run once, at Task 2's commit).

### Task 2: The tab claim inside the tree

**Files:**

- Create: `packages/frontend-defaults/src/runtime/browser-tab/browser-tab-claim.ts`
- Modify: `packages/frontend-defaults/src/frontend-defaults.tsx` (`ConcivApp`, `BoundApp`, `widgetHistoryKey`,
  `followWidgetHistory`, exports)
- Modify: `packages/frontend-defaults/src/router.tsx` (`ConcivRouterContext`, `ConcivRouterConfig`)
- Modify: `packages/frontend-defaults/src/runtime/plugin/host-apis.tsx:542-545`
- Modify: `packages/frontend-defaults/src/app/platform.ts` (`navigation` loses `persist`, `browserTab` goes)
- Modify: `packages/app/src/mount-impl.tsx` (`claimWidgetTab`, `tabStorage` and the `claimed` parameter go)
- Modify: `packages/app/src/mount.ts` (`renderWidget` stops calling `claimWidgetTab`)
- Modify: `packages/frontend-defaults/test/utils/mount-shell.tsx` (`browserTab` and `navigation.persist` options go)
- Modify: `packages/frontend-defaults/test/e2e/shell.e2e.test.tsx:575-728` (the five `browserTab` call sites)

**Interfaces:**

- Consumes: `claimBrowserTab(input, signal)` from Task 1.
- Produces:
  ```ts
  export function createBrowserTabClaim(widget: WidgetId | undefined): Accessor<ClaimedTab | undefined>
  ```
  Call it in a component. It reads `sessionStorage` and `navigator.locks` (guarded as `tabStorage()` does today), takes
  `useLog()`, owns an `AbortController` aborted in `onCleanup`, and wraps the claim in `createResource`. For
  `widget === undefined` it answers `{tab: BrowserTabId.parse(`tab_${crypto.randomUUID()}`), persist: false}` without
  a lock.
- Router context gains `browserTab: Accessor<ClaimedTab | undefined>`; `platform.browserTab` reads go.

- [ ] **Step 1: Port the shell tests.** In `shell.e2e.test.tsx`, each `mountShell({..., browserTab: X, navigation:
  {widget: 'docs'}})` becomes: write `sessionStorage.setItem('conciv-tab-id:docs', X)` (removed in `onTestFinished`),
      then `mountShell({..., navigation: {widget: 'docs'}})`. Assertions unchanged.
- [ ] **Step 2: Run them and see them fail.** `cd packages/frontend-defaults && pnpm vitest run test/e2e/shell.e2e.test.tsx`.
      Expected: FAIL (the restored history is keyed by a fresh tab id).
- [ ] **Step 3: Claim in `ConcivApp`, wait in the history.** `ConcivApp` calls `createBrowserTabClaim` for a
      `{widget}` navigation and passes the accessor to `BoundApp` and into the router config. `followWidgetHistory` runs
      `persistWidgetHistory` on `[connection, claim]` only once the claim has answered, with key
      `{widget, tab: claim.tab}` when `claim.persist`, else `undefined` (memory adapter). The router's first load already
      waits for `navigation.settled`, so nothing else waits. `host-apis.tsx` builds `browserTab` as a `createMemo` over
      `router.options.context.browserTab()` with one `connectionId` per host; `attached` is `undefined` until it exists.
      `mount-impl.tsx` and `mount.ts` stop claiming.
- [ ] **Step 4: Run and see them pass.** Same command, plus
      `pnpm vitest run test/unit/tab-claim.unit.test.ts test/unit/tab-claim-machine.unit.test.ts`. Expected: PASS.
- [ ] **Step 5: Gate and commit (Tasks 1 and 2).**
      `turbo run test --filter=@internal/frontend-defaults --filter=@conciv/app` and the same `typecheck`, fallow, then
      `git commit -m "refactor(frontend-defaults): the widget claims its browser tab inside its tree, without Effect"`.

### Task 3: Events on the mount element replace the handle's rpc

**Files:**

- Modify: `packages/types/src/event-bus.ts`
- Modify: `packages/frontend-defaults/src/app/platform.ts` (`widget: Deferred<WidgetApi>` becomes `element: HTMLElement`)
- Modify: `packages/frontend-defaults/src/routes/__root.tsx:20-22, 220-224, 390-404, 440-490`
- Modify: `packages/app/src/mount.ts`, `packages/app/src/mount-impl.tsx`, `packages/app/src/global-entry.ts`,
  `packages/app/src/native-entry.ts`
- Modify: `packages/protocol/src/widget.ts` (`PanelDefinition`, `EngineDefinition`, `WidgetApi`, `WidgetRpc` go; `Engine`
  stays)
- Modify: `packages/errors/` widget errors that become unused (`NOT_MOUNTED`, `UNMOUNTED`, `MOUNT_FAILED`; fallow names
  them)
- Modify: `packages/plugins/ios/src/builtins.ts`, `packages/plugins/ios/src/client.tsx:35, 72-96, 160-170`
- Modify: `packages/react/src/react.ts:55-56`, `packages/preact/src/preact.ts:56-57`, `packages/solid/src/solid.ts:24-25`
- Modify: `packages/unplugin/src/core/widget-start.ts:10-11`, `packages/unplugin/src/core/widget-module.ts:30-60`
- Modify: `apps/site/src/lib/mount-live-widget.ts`, `apps/site/src/lib/live-widget.tsx`,
  `apps/site/src/components/landing/try-live-button.tsx`
- Modify: `apps/site/playground-shell/start-playground.ts:128-145`, `packages/frontend-defaults/src/entry-standalone.tsx`
- Modify: `packages/frontend-defaults/test/utils/mount-shell.tsx`, `packages/frontend-test-utils/src/render-test-app.tsx`
- Modify: `packages/frontend-defaults/test/e2e/settings.e2e.test.tsx:405-415`,
  `packages/frontend-defaults/test/e2e/shell.e2e.test.tsx:545-670`, `packages/app/test/e2e/mount.e2e.test.ts`

**Interfaces:**

- Produces in `@conciv/types/event-bus`:
  ```ts
  export const PANEL_COMMAND_EVENT = 'conciv:panel'
  export const ENGINE_COMMAND_EVENT = 'conciv:engine'
  export type PanelCommand = 'open' | 'close' | 'toggle'
  export type EngineCommandDetail = {apiBase: string}
  export type ConcivEventMap = {
    [PANEL_COMMAND_EVENT]: CustomEvent<PanelCommand>
    [ENGINE_COMMAND_EVENT]: CustomEvent<EngineCommandDetail>
    [CONNECTION_CHANGED_EVENT]: CustomEvent<WidgetConnectionChangedDetail>
    [PANEL_TOGGLED_EVENT]: CustomEvent<WidgetPanelToggledDetail>
    [DOCK_REVEAL_EVENT]: CustomEvent<undefined>
  }
  ```
- `createConciv(el: HTMLElement, init?: ConcivInit): ConcivHandle` with `ConcivHandle = {unmount: () => void}`; it throws
  `widget.INVALID_ID` for a bad id. `mountConciv(init): void`.
- `mountShell(options): HTMLElement` returns the container it mounted on; `renderTestApp(options): void`.
- iOS: `builtins(element: HTMLElement)` replaces `builtins(rpc: WidgetRpc)`.

- [ ] **Step 1: Port the tests.** Assertions unchanged; only the driving changes:
  - `mount.e2e.test.ts`: `handle.rpc(PanelDefinition).open()` becomes
    `element.dispatchEvent(new CustomEvent('conciv:panel', {detail: 'open'}))`, likewise `close` and `toggle`;
    `rpc(EngineDefinition).rebind({apiBase})` becomes `conciv:engine` with `{apiBase}`; `createConciv(init)` + `await handle.mount(el)` becomes
    `createConciv(el, init)`; `await expect(...mount(...)).rejects` for the bad id becomes `expect(() => createConciv(el, {id: 'not valid!'})).toThrow`
    matching `{code: 'widget.INVALID_ID'}`. Steps that only checked the removed promise machine (`NOT_MOUNTED` before
    mount, `UNMOUNTED` for a call waiting at unmount, the race on the rebind token) wait for what the user sees instead:
    the rebind step waits for the token request and then for the dialog after the token resolves; the
    `NO_ENGINE_TO_REBIND` step checks the servers-mode widget stays closed after `conciv:engine`.
  - `shell.e2e` and `settings.e2e`: `widget.panel.open()` and `widget.engine.rebind({apiBase})` become the same
    dispatches on the element `mountShell` returns, then the existing `expect.element(...)` waits.
- [ ] **Step 2: Run them and see them fail.** `pnpm vitest run test/e2e/mount.e2e.test.ts` in `packages/app` (after
      `pnpm turbo run build --filter=@conciv/app`), and the two shell files in `packages/frontend-defaults`. Expected: FAIL
      (no listener on the element).
- [ ] **Step 3: Listen and dispatch on the element in `__root.tsx`.** Replace
      `Effect.runSync(Deferred.succeed(context.platform.widget, {panel, engine}))` with two `makeEventListener` calls on
      `context.platform.element`: `conciv:panel` parses `event.detail` with `z.enum(['open', 'close', 'toggle'])` and runs
      the existing `panel[command]()`; `conciv:engine` parses `z.object({apiBase: z.string()})` and runs
      `context.rebind(apiBase)`. A parse failure is one `log.warn`; a rejected command is `log.error`. The three
      `window.dispatchEvent` calls dispatch on `context.platform.element` instead (`conciv:dock-reveal` keeps
      `cancelable: true`). `PanelDefinition`/`EngineDefinition` types leave `__root.tsx`.
- [ ] **Step 4: The handle loses rpc.** `mount.ts`: `createConciv` keeps one `dispose` slot, `mount` validates the id,
      calls `mountImpl(init, el)` synchronously (static import, no `import()`), and `unmount` runs `dispose`; `Mounted`,
      `call`, `clients`, the `Effect`/`Deferred` imports and the `PanelDefinition`/`EngineDefinition` exports go.
      `mount-impl.tsx` passes `element: el` instead of `widget`. `global-entry.ts` calls `mountConciv()`.
- [ ] **Step 5: Move the callers.**
  - Wrappers: `const conciv = createConciv(host, config.init)` in the effect, `conciv.unmount()` in its cleanup.
  - `widget-start.ts`: `mountConciv({logRedact, loginCode})` without `await`.
  - `widget-module.ts`: the page line calls `mountConciv(...)` inside `try`/`catch(logWidgetFailure)`; the dock renderer
    calls `createConciv(panel, {...})` likewise and listens for `conciv:dock-reveal` on `panel`, not `window`.
  - Site: `live-widget.tsx` passes `useQueryClient()` into `mountLiveWidget`; `mount-live-widget.ts` dispatches
    `conciv:panel` on `options.host` in `followTryParam`, listens for `conciv:panel-toggled` and
    `conciv:connection-changed` on `options.host` (the latter writes `['conciv-connected']` into the query cache) and
    unmounts synchronously; `try-live-button.tsx` reads `['conciv-connected']` from the query cache and stops listening
    on `window`. Their `WindowEventMap` declarations go.
  - iOS: `builtins(element)`; `followSignal` dispatches `conciv:panel`/`conciv:engine` on the element;
    `listenPanelToggled` listens on the element; `widgetCommand`'s promise wrapper goes.
  - `native-entry.ts`: `builtins(root)`, then `createConciv(root, {...})`; the `pagehide` unmount stays.
  - `start-playground.ts`, `entry-standalone.tsx`, `mount-shell.tsx`, `render-test-app.tsx`: pass `element: container`
    instead of the deferred; drop the `await` on it (`start-playground` chains `engine.ready` directly).
  - Delete what fallow reports unused (protocol widget types, widget errors).
- [ ] **Step 6: Run and see them pass.** The Step 2 commands, then gates for every changed package:
      `turbo run test` and `typecheck` with `--filter=@conciv/app --filter=@internal/frontend-defaults --filter=@conciv/types
  --filter=@conciv/protocol --filter=@conciv/errors --filter=@conciv/plugin-ios --filter=@conciv/react
  --filter=@conciv/preact --filter=@conciv/solid --filter=@conciv/unplugin --filter=@internal/frontend-test-utils
  --filter=site`. Expected: PASS.
- [ ] **Step 7: Commit.** fallow, then
      `git commit -m "feat(app)!: the widget takes commands and sends its events on the mount element; mount is synchronous"`.

### Task 4: `mount-impl.tsx` folds into the one composition layer

The spec's End State rule: one composition layer, `ConcivApp`. This task adds no wrapper and no `Widget` component.

**Files:**

- Create: `packages/frontend-defaults/src/mount-widget.tsx`
- Modify: `packages/frontend-defaults/src/frontend-defaults.tsx` (`ConcivApp` takes `element`, `root` and `options`;
  creates the engine; lists the page guards)
- Modify: `packages/frontend-defaults/src/router.tsx` (the router's creator saves and restores `window.__TSR_ROUTER__`)
- Modify: `packages/app/src/mount.ts`
- Delete: `packages/app/src/mount-impl.tsx`
- Modify: `apps/site/playground-shell/start-playground.ts`, `packages/frontend-defaults/src/entry-standalone.tsx`,
  `packages/frontend-test-utils/src/render-test-app.tsx`, `packages/frontend-defaults/test/utils/mount-shell.tsx`
  (each calls `mountWidget` instead of building a `Platform` and rendering `ConcivApp` itself)
- Modify: `packages/app/src/README.md`, `packages/frontend-defaults/src/README.md`

**Interfaces:**

- Produces in `@internal/frontend-defaults`:
  ```ts
  export type WidgetEngine =
    | {readonly apiBase: string | undefined; readonly tokenSource?: () => Promise<string>}
    | {readonly binding: EngineBinding}
  export type WidgetOptions = {
    id?: WidgetId
    engine: WidgetEngine
    settings?: ConcivSettingsInit
    plugins?: readonly ComposedPlugin[]
    builtins?: BuiltinPlugins
    grabProvider?: GrabProvider
    loginCode?: string
    logRedact?: boolean
    timings?: ConcivTimings
    draftStore?: (writable: () => boolean) => DraftStore | undefined
  }
  export function mountWidget(el: HTMLElement, options: WidgetOptions): {unmount: () => void}
  ```
  `mountWidget` creates the host element (placement styles, `attachShadow`, the container), calls
  `render(() => <ConcivApp element={el} root={root} options={options} />, container)` and returns `unmount` = dispose +
  remove the host element. It composes nothing.
- `createConciv(el, init)` in `@conciv/app`: validates the id, reads the browser defaults (`init.apiBase` else
  `__CONCIV_API_BASE__`, the `conciv-api-base` meta, `?core=`; `init.settings` else the `conciv-widget` meta), maps
  `init.engine` (`OpaqueEngine`) to `{binding}`, and returns `mountWidget(el, {...})`.

- [ ] **Step 1: Move the creators into `ConcivApp`, as entries of its one list.** The engine: `ConcivApp` creates it
      from `options.engine` (`createBrowserEngine` for `{apiBase}`, the binding as is for `{binding}`) and releases it with
      `onCleanup`, where it uses `platform.engine` today. The page guards (editable keys kept off the host page, selection
      kept inside the widget, the selection style once per document): owned by `ConcivApp` with `makeEventListener`. The
      servers-mode memory history: created where `navigationHistory` already builds histories. The host router global: the
      code that creates the router saves it before and restores it after creation and in `onCleanup`.
- [ ] **Step 2: `mount.ts` and every renderer call `mountWidget`.** `mount-impl.tsx` is deleted; `metaSettings`,
      `queryCore` and the api-base lookup live once in `mount.ts`. The playground, the standalone page and both test helpers
      call `mountWidget(container, options)` and stop building `Platform` themselves.
- [ ] **Step 3: Run the suites.** Build `@conciv/app` with turbo, run `test/e2e/mount.e2e.test.ts` in `packages/app`
      with vitest, then turbo test for `@internal/frontend-defaults`, `@internal/frontend-test-utils`, `@conciv/app` and
      `site`. Expected: PASS, including the leak check.
- [ ] **Step 4: Measure.** Count the places that compose the widget (expected: one, `ConcivApp`) and the places that
      build a `Platform` (expected: only `ConcivApp`). Rebuild and record the widget bundle's eager size next to main's.
      `git diff --stat origin/main -- packages/app/src` must show fewer files and lines.
- [ ] **Step 5: Gate and commit.** typecheck for the changed packages, fallow, then commit
      `refactor(app): one composition layer; mount-impl folds into ConcivApp and every renderer calls mountWidget`.

### Task 5: Changeset, docs and the running app

**Files:**

- Create: `.changeset/widget-mount-events.md` (`@conciv/app`, `@conciv/types`, `@conciv/protocol`, `@conciv/errors`,
  `@conciv/react`, `@conciv/preact`, `@conciv/solid`, `@conciv/unplugin`, `@conciv/plugin-ios`; each changed published
  package, major-in-v0 wording as other changesets)
- Modify: `README.md`s of the packages touched, and the site docs page that documents `conciv.rpc(Panel)` (find with
  `rg -l "rpc\(Panel|PanelDefinition" apps/site/content`)

- [ ] **Step 1: Write the changeset and docs.** Say what a host does now: `mount` returns nothing; dispatch
      `conciv:panel`/`conciv:engine` on the mount element; listen there for the three outgoing events.
- [ ] **Step 2: Check coverage.** `pnpm conciv-publish check-changesets --require-coverage --base origin/main`.
      Expected: pass.
- [ ] **Step 3: Run the app and walk the Review Focus by hand,** in Chrome and Firefox: the Vite playground page (open,
      close, toggle from the console with `dispatchEvent`; a bad detail; a bad `apiBase`; unmount then dispatch), the dock
      (reveal of an inactive entry), the site's live widget with `?try=1`, and a reload of a named widget restoring its
      last screen. Record what was seen in the commit message body.
- [ ] **Step 4: Whole-branch gates.** `pnpm test:affected`, `pnpm typecheck:affected`, `pnpm build:affected` with
      `TURBO_CONCURRENCY=70%`. Expected: PASS.
- [ ] **Step 5: Commit.** fallow, then `git commit -m "docs: hosts talk to the widget through events on its element"`.
