# TanStack devtools flight Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** TanStack's own floating devtools buttons fly into conciv's Router and Query tabs the first time the widget is
open on a project, then hide, with a toast to bring them back.

**Architecture:** Core fixes `ctx.layout.state` and the pane's `usePanel().visible()` to follow whether the widget is
open (no new API); that is Solid host code, so it stays memos. The plugin's flight is a pure machine,
`devtools-flight-machine.ts` (`transitionFlight(state, event) -> {state, effects}`), plus an Effect driver,
`devtools-flight.tsx`, as `.github/skills/code-review/SKILL.md` (Effect section) asks: the driver turns DOM and
Solid signals into events and runs the machine's effects (fly, hide, show, toast, persist). The flight visuals come
from the spike (`spike/tanstack-devtools-flight`, `packages/plugins/tanstack/src/devtools-flight.tsx`).

**Tech Stack:** Solid, Effect (`Scope`, `Effect.acquireRelease`, `FiberMap`, `Stream`), Web Animations API with CSS
`offset-path`, zod, vitest (node unit + browser mode).

**Spec:** `docs/specs/tanstack-devtools-flight.md`

## Global Constraints

- Branch `feat/tanstack-devtools-flight`, worktree `.claude/worktrees/tanstack-devtools-flight-real`. Commit locally;
  do NOT push; do NOT open a PR.
- AGENTS.md code style: functions not classes, no IIFEs, no comments, no `as`/`any`, no raw
  `createSignal`/`createEffect` in new code (use `createMemo`, `createKeyed` from `@conciv/frontend-plugin-api`,
  `@solid-primitives/*`), UnoCSS classes only, no module-level state.
- Effect rules (`.github/skills/code-review/SKILL.md`, Effect): the observer and each running animation are resources
  made with `Effect.acquireRelease` in a `Scope` tied to the plugin's Solid owner; running flights live in a
  `FiberMap` keyed by devtool; no bare forks, no hand-written cleanup lists, no `setTimeout`. Bridge Solid and Effect
  the way `packages/plugins/recorder/src/solid-runtime.ts` does (`accessorStream`, `runInOwnerScope`); if the tanstack
  plugin needs the same helpers, copy only what it uses into `src/solid-runtime.ts` (fallow will flag a duplicate;
  if it does, say so in the report rather than inventing a shared package).
- AGENTS.md tests: queries by role, label and text; `user-event`; no mocks, no sleeps, no geometry or CSS reads; one
  `describe` per flow; a machine's cases are an `it.each` table.
- Test budgets: `@conciv/plugin-tanstack` is 7 (all used), `@internal/frontend-defaults` is 123. Each raise carries
  the AGENTS.md account in the final report (new case, existing test checked, why it is not covered).
- Their button selectors, verbatim: `button[aria-label="Open TanStack Router Devtools"]`,
  `button[aria-label="Open Tanstack query devtools"]`, `button[aria-label^="Open TanStack Devtools"]`.
- Toast copy, verbatim: title `TanStack Router devtools moved into conciv` / `TanStack Query devtools moved into
  conciv` / `TanStack Devtools moved into conciv`; action `Show TanStack's button`.
- No replay command, no launcher lookup, no timers, no polling.
- Gates per task: `turbo run typecheck --filter=<pkg>`, `turbo run test --filter=<pkg>`, `pnpm lint`. Before each
  commit the fallow gate runs; fix what it flags as introduced.

## Review Focus

1. Widget closed with the tab active (the user left Router active, then closed the widget): `layout.state` must say
   `'closed'`, and `layout.toggle`/`hide` must still behave as before (they use the old "is this the active view"
   check internally). Pinned in Task 1 by its toggle step.
2. Their button mounts after the widget is already open (lazy devtools): it must still fly. Pinned in Task 3's table
   and Task 4's journey.
3. The user closes the widget mid-flight: the button ends hidden, the toast shows once, no flier stays. Pinned in
   Task 3's table (`closed` while `flying`); Task 4's driver cancels the animation in its release.
4. Only one of Router or Query exists in the app: only that one flies; no toast for the absent one. Pinned in Task 4
   (the journey starts with Router alone and sees only the Router toast).
5. `prefers-reduced-motion`: no flight; hide and toast at once. Pinned in Task 3's table (`ready` with `reduced:
   true`).

---

### Task 1: `ctx.layout.state` follows the open widget

**Files:**

- Modify: `packages/frontend-defaults/src/runtime/plugin/host-apis.tsx` (`createPluginAttachment`: `state`, ~612;
  its internal callers `hide`, `closeAt`, `toggle`, ~624-642)
- Modify: `packages/frontend-plugin-api/src/host-apis.ts` (doc comment on `Layout.state`, ~293)
- Test: `packages/frontend-defaults/test/e2e/pane.e2e.test.tsx`

**Interfaces:**

- Produces: `ctx.layout.state(key: string, session: SessionRef): PanelState` returning `'closed'` while the widget is
  closed, the session is not the one shown, or the tab is not in the session's pane strip; `'open'` while the widget
  is open, shows the session, and lists the tab but another is active; `'visible'` while the widget is open and the tab
  is active. `'active'` is never returned. `key` is `${plugin}:${tab id}`.

- [ ] **Step 1: Write the failing test** in a new `describe('a plugin asks where its tab stands', ...)`: an inline
      plugin (as `releaseTrainSlotsPlugin` in this file's utils) adds a pane `Panel` with one tab `{id: 'ledger', title:
  'Ledger'}` and a `page.overlay` `Slot` rendering `` `Ledger: ${ctx.layout.state(`${plugin}:ledger`, session)}` ``
      for `ctx.sessions.attached()`. Mount the shell closed (`initialEntries: ['/']`).
  - `expect(await screen.findByText('Ledger: closed')).toBeVisible()`
  - click `Open conciv chat`: `findByText('Ledger: open')`
  - click tab `Ledger`: `findByText('Ledger: visible')`
  - close the widget (its close button): `findByText('Ledger: closed')`
  - reopen: `findByText('Ledger: visible')` (the tab is still active)
  - the overlay also renders a button `Toggle ledger` calling `ctx.layout.toggle(`${plugin}:ledger`, session)`; click
    it: `findByText('Ledger: open')` (toggle still closes the active tab, as before)
- [ ] **Step 2: Run** `pnpm vitest run test/e2e/pane.e2e.test.tsx -t 'where its tab stands'` in
      `packages/frontend-defaults`. Expected: FAIL at `Ledger: closed` or `Ledger: open` (today it says `visible` closed,
      `closed` when not active).
- [ ] **Step 3: Implement.** Read the open state in `createPluginAttachment` the way `routes/__root.tsx:284` reads
      `shutterOpen` (`useLocation({select: (location) => location.search.open === true})`). Keep the old check as a
      private `active(key, session): boolean` (today's `shown === key`) and switch `hide`, `closeAt` and `toggle` to it, so
      their behaviour does not change. The public `state` uses open state, `active`, and the mounted region's
      `entries()` keys for `'open'`. Update the doc comment on `Layout.state` to list the three values.
- [ ] **Step 4: Run** the test again. Expected: PASS. Then `turbo run test --filter=@internal/frontend-defaults` and
      `turbo run typecheck --filter=@internal/frontend-defaults`: PASS. Raise `testBudget` 123 to 124.
- [ ] **Step 5: Commit** `feat(frontend-defaults): ctx.layout.state says closed while the widget is closed, open for a
  listed tab`.

### Task 2: the pane's `usePanel().visible()` follows the open widget

**Files:**

- Modify: `packages/frontend-defaults/src/shell/plugin-surfaces.tsx` (pane frame `shown: () => true`, ~315)
- Test: `packages/frontend-defaults/test/e2e/pane.e2e.test.tsx` (extend Task 1's test; no new case)

**Interfaces:**

- Consumes: the open-state read from Task 1 (same `useLocation` select).
- Produces: inside a pane `Panel.render`, `usePanel().visible()` is false while the widget is closed.

- [ ] **Step 1: Extend Task 1's test**: the `ledger` panel renders `` `Ledger shown: ${usePanel().visible()}` ``.
      After clicking tab `Ledger`: `findByText('Ledger shown: true')`. After closing the widget, reopen and assert
      `Ledger shown: true` again; while closed, `expect(await screen.findByText('Ledger shown: false')).toBeInTheDocument()`
      (the closed widget keeps the pane mounted but invisible, so not `toBeVisible`).
- [ ] **Step 2: Run** it. Expected: FAIL (`Ledger shown: true` while closed).
- [ ] **Step 3: Implement**: the pane frame's `shown` reads the open state. Grep every reader of `visible()` and of the
      frame's `shown()` in `packages/frontend-defaults/src`, `packages/frontend-app-api/src` and `packages/plugins/*/src`;
      list each in the commit body with one line on why pausing while the widget is closed is right for it.
- [ ] **Step 4: Run** `turbo run test --filter=@internal/frontend-defaults`, then `turbo run test --filter=<pkg>` for
      each plugin package Step 3's grep found reading `visible()`. Expected: PASS.
- [ ] **Step 5: Commit** `fix(frontend-defaults): a pane panel is not visible while the widget is closed`.

### Task 3: the flight machine

**Files:**

- Create: `packages/plugins/tanstack/src/devtools-flight-machine.ts`
- Test: `packages/plugins/tanstack/test/unit/devtools-flight-machine.unit.test.ts`
- Modify: `packages/plugins/tanstack/package.json` (`testBudget` 7 to N, N from the table's row count plus Task 4's
  two; give the account)

**Interfaces:**

- Produces, as `export * as FlightMachine from './devtools-flight-machine.js'` style (see
  `packages/plugins/design/src/page/live-machine.ts`):
  - `type Devtool = 'router' | 'query' | 'unified'`
  - `type Phase = 'absent' | 'waiting' | 'flying' | 'hidden' | 'shown'` (one per devtool)
  - `type State = {readonly phases: Readonly<Record<Devtool, Phase>>}`
  - `type Event =`
    `| {type: 'loaded'; flown: readonly Devtool[]; hidden: readonly Devtool[]}` (the project store arrived)
    `| {type: 'found'; id: Devtool}` (their button is on the page)
    `| {type: 'lost'; id: Devtool}` (their button left the page)
    `| {type: 'ready'; id: Devtool; reduced: boolean}` (our tab is in the open widget)
    `| {type: 'closed'}` (the widget closed)
    `| {type: 'landed'; id: Devtool}` (the animation finished or was cancelled)
    `| {type: 'restore'; id: Devtool}` (the toast action)
  - `type Action =` (not `Effect`, which would shadow the library)
    `| {type: 'fly'; id: Devtool}` `| {type: 'cancel'; id: Devtool}` `| {type: 'hide'; id: Devtool}`
    `| {type: 'show'; id: Devtool}` `| {type: 'toast'; id: Devtool}` `| {type: 'persist'; flown: Devtool[]; hidden:
    Devtool[]}`
  - `initial: State` (every devtool `'absent'`), `transitionFlight(state: State, event: Event): {state: State;
    effects: readonly Action[]}`. Pure: no DOM, no Effect, no Solid.

- [ ] **Step 1: Write the failing test**: one `it.each` table over `[name, events, expectedPhases, expectedEffects]`,
      each row folding its events from `initial` and asserting the last phases and all effects. Rows:
  - `found` then `ready` (reduced false): `flying`, effects `[fly]`; then `landed`: `hidden`, effects `[hide, toast,
    persist{flown:[id], hidden:[id]}]`.
  - `ready` with reduced true after `found`: straight to `hidden`, effects `[hide, toast, persist]`, no `fly`.
  - `ready` before `found` (button mounts late, widget already open): nothing until `found`, then `fly`.
  - `found` with the widget closed (no `ready`): stays `waiting`, no effects.
  - `closed` while `flying`: effects `[cancel]`; the following `landed` ends `hidden` with one `toast`.
  - `loaded` with `flown: [id], hidden: [id]` then `found`: `hidden`, effects `[hide]`, no `fly`, no `toast`.
  - `loaded` with `flown: [id], hidden: []` then `found`: `shown`, no effects.
  - `restore` from `hidden`: `shown`, effects `[show, persist{hidden: []}]`.
  - `unified`: same as the first row, one `toast` (the driver flies one logo per tab).
  - `lost` while `flying`: effects `[cancel]`, then `landed` goes to `absent` with no toast.
- [ ] **Step 2: Run** `pnpm vitest run test/unit/devtools-flight-machine.unit.test.ts` in `packages/plugins/tanstack`.
      Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `transitionFlight` to make every row pass.
- [ ] **Step 4: Run** it again. Expected: PASS.
- [ ] **Step 5: Commit** `feat(plugin-tanstack): the devtools flight machine`.

### Task 4: the driver, the tab targets and the journey

**Files:**

- Create: `packages/plugins/tanstack/src/devtools-flight.tsx` (driver + flier rendering)
- Modify: `packages/plugins/tanstack/src/devtools-panel.tsx` (tab label hands its element to the flight)
- Modify: `packages/plugins/tanstack/src/plugin-experimental.tsx` (call `addDevtoolsFlight`)
- Modify: `packages/plugins/tanstack/package.json` (`@tanstack/react-devtools: catalog:` in devDependencies)
- Create: `.changeset/tanstack-devtools-flight.md` (`@conciv/plugin-tanstack: patch`, `@conciv/app: patch`)
- Test: `packages/plugins/tanstack/test/e2e/tanstack.e2e.test.tsx`

**Interfaces:**

- Consumes: Task 1's `ctx.layout.state`; Task 3's `FlightMachine` (`transitionFlight`, `Event`, `Action`, `Devtool`).
- Produces:
  - `createFlightTargets(): FlightTargets` in `devtools-flight.tsx`, `type FlightTargets = {readonly set: (id:
    'router' | 'query', element: HTMLElement | undefined) => void; readonly get: (id: 'router' | 'query') =>
    HTMLElement | undefined}` (a Solid store owned by the plugin's setup).
  - `addDevtoolsPanels(ctx, tree, targets: FlightTargets)`: each tab label wraps icon and title in `<span
    class="inline-flex gap-1 items-center" ref={(element) => targets.set(spec.id, element)}>` with
    `onCleanup(() => targets.set(spec.id, undefined))`.
  - `addDevtoolsFlight(ctx: Context, targets: FlightTargets, logo: IconName): void`.

- [ ] **Step 1: Write the failing tests**, in a new `describe('the app's own floating TanStack devtools', ...)`, with
      `renderTestApp` (full shell, `initialEntries: ['/']`, widget closed) and the React app from the existing devtools
      test:
  1. Two buttons, Query mounting late: the app first renders only `<TanStackRouterDevtools router={router} />`.
     `getByRole('button', {name: 'Open TanStack Router Devtools'})` is visible and no toast shows. Open the widget:
     `findByText('TanStack Router devtools moved into conciv')`; the Router button `not.toBeVisible()`. `app.render`
     again with `<ReactQueryDevtools />` added: `findByText('TanStack Query devtools moved into conciv')`; the Query
     button `not.toBeVisible()`. Click `Show TanStack's button` in the Router toast: the Router button
     `toBeVisible()`. Unmount and render the shell again, widget open: the Router button stays visible, the Query
     button stays hidden, and `queryByText(/moved into conciv/)` is null.
  2. Unified: `<TanStackDevtools plugins={[{name: 'TanStack Query', render: <ReactQueryDevtoolsPanel />}, {name:
     'TanStack Router', render: <TanStackRouterDevtoolsPanel router={router} />}]} />` and no separate buttons. Open
     the widget: exactly one `TanStack Devtools moved into conciv` toast naming `Router and Query tabs`; the `Open
     TanStack Devtools` button is not visible; `Show TanStack's button` brings it back.
- [ ] **Step 2: Run** `pnpm vitest run test/e2e/tanstack.e2e.test.tsx -t 'floating TanStack devtools'` in
      `packages/plugins/tanstack`. Expected: FAIL (no toast).
- [ ] **Step 3: Implement the driver** in `devtools-flight.tsx`:
  - State is a `SubscriptionRef<FlightMachine.State>`; every event goes through one `dispatch(event)` that runs
    `transitionFlight`, sets the ref, and runs each effect.
  - Events in: `loaded` from the `ctx.storage.store('devtools-flight', {schema, initial: {flown: [], hidden: []},
    scope: 'project'})` value; `found`/`lost` from a `Stream` over one `MutationObserver` on `document.body`
    (`childList: true, subtree: true`) made with `Effect.acquireRelease` (release: `disconnect`), each emission
    re-reading the three selectors; `ready`/`closed` from `accessorStream` over `ctx.layout.state(tabKey,
    ctx.sessions.attached())` (unified uses the Router tab), with `reduced` read from `matchMedia('(prefers-reduced-
    motion: reduce)')`; `restore` from the toast action.
  - Actions out: `fly` forks into a `FiberMap` keyed by devtool an Effect that renders the flier (the spike's `<img
    src={LOGO_URL}>` in the `page.overlay` `Slot`), reads both rects, starts the spike's animation (quadratic
    `offset-path`, 1100 ms, tab bump on finish) as an `Effect.acquireRelease` whose release calls `animation.cancel()`,
    awaits `animation.finished` with `Effect.promise`, then dispatches `landed`; `cancel` removes that key from the
    `FiberMap` (the release runs, then `landed`); `hide`/`show` rewrite the one head `<style
    data-conciv="tanstack-devtools-hidden">` (`display:none !important` on the hidden devtools' selectors, made with
    `Effect.acquireRelease` so removal restores them); `toast` calls `ctx.toast.show`; `persist` updates the store.
  - The whole driver runs in one `Scope` tied to the plugin's Solid owner (`runInOwnerScope`-style); closing it ends
    the observer, the fibers and the style tag.
- [ ] **Step 4: Run** the tests. Expected: PASS. Then `turbo run test --filter=@conciv/plugin-tanstack`,
      `turbo run typecheck --filter=@conciv/plugin-tanstack`, `pnpm lint`, and
      `pnpm conciv-publish check-changesets --require-coverage --base origin/main`: PASS.
- [ ] **Step 5: Commit** `feat(plugin-tanstack): TanStack's own devtools buttons fly into the Router and Query tabs`.

### Task 5: end-to-end check in a real browser

**Files:** none in the repo. The spike's demo host `.scratch/devtools-app` in the spike worktree, pointed at this
worktree's packages.

- [ ] **Step 1:** Build: `TURBO_CONCURRENCY=70% pnpm turbo run build --filter=@conciv/plugin-tanstack
  --filter=@conciv/it`.
- [ ] **Step 2:** Headless, both setups (`?devtools=unified` and two buttons): widget closed, buttons stay and no
      flight; open the widget, each logo ends on its tab centre; reload, nothing flies; restore brings it back. Save frames
      to `.scratch/shots/real-*`.
- [ ] **Step 3:** Run `pnpm exec fallow audit --changed-since main --format json`; fix anything introduced.
