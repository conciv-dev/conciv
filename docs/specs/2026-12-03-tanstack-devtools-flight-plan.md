# TanStack devtools flight Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** TanStack's own floating devtools buttons fly into conciv's Router and Query tabs the first time the widget is
open on a project, then hide, with a toast to bring them back.

**Architecture:** Core fixes `ctx.layout.state` and the pane's `usePanel().visible()` to follow whether the widget is
open (no new API). The tanstack plugin ports the spike's flight (`spike/tanstack-devtools-flight`,
`packages/plugins/tanstack/src/devtools-flight.tsx`), landing on its own tab label element and starting only when
`ctx.layout.state` says the tab is in the open widget.

**Tech Stack:** Solid, Web Animations API with CSS `offset-path`, zod, vitest browser mode.

**Spec:** `docs/specs/tanstack-devtools-flight.md`

## Global Constraints

- Branch `feat/tanstack-devtools-flight`, worktree `.claude/worktrees/tanstack-devtools-flight-real`. Commit locally;
  do NOT push; do NOT open a PR.
- AGENTS.md code style: functions not classes, no IIFEs, no comments, no `as`/`any`, no raw
  `createSignal`/`createEffect` in new code (use `createMemo`, `createKeyed` from `@conciv/frontend-plugin-api`,
  `@solid-primitives/*`), UnoCSS classes only, no module-level state.
- AGENTS.md tests: queries by role, label and text; `user-event`; no mocks, no sleeps, no geometry or CSS reads; one
  `describe` per flow.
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
   check internally). Pinned in Task 1 by a toggle step.
2. Their button mounts after the widget is already open (lazy devtools): it must still fly. Pinned in Task 3.
3. Only one of Router or Query exists in the app: only that one flies; no toast for the absent one. Pinned in Task 3
   (test 1 starts with Router alone and sees only the Router toast).
4. A project where the user restored the button: a reload does not hide it again. Pinned in Task 3 by re-rendering.
5. The user closes the widget mid-flight: the button ends hidden, `land` runs once, no flier stays on screen. Not
   pinned (a test cannot close the widget inside a 1100 ms flight without a sleep); Task 3 Step 3 names the rule and
   the reviewer checks it by reading and in Task 4.

Not covered by a test: `prefers-reduced-motion` (the test kit has no media emulation; adding one is a new test-utils
export that needs the maintainer's yes). The code path is one early return; review it by reading.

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

### Task 3: the flight in the tanstack plugin

**Files:**
- Create: `packages/plugins/tanstack/src/devtools-flight.tsx` (from the spike, hacks replaced)
- Modify: `packages/plugins/tanstack/src/devtools-panel.tsx` (tab label hands its element to the flight)
- Modify: `packages/plugins/tanstack/src/plugin-experimental.tsx` (call `addDevtoolsFlight`)
- Modify: `packages/plugins/tanstack/package.json` (`@tanstack/react-devtools: catalog:` in devDependencies;
  `testBudget` 7 to 9)
- Create: `.changeset/tanstack-devtools-flight.md` (`@conciv/plugin-tanstack: patch`, `@conciv/app: patch`)
- Test: `packages/plugins/tanstack/test/e2e/tanstack.e2e.test.tsx`

**Interfaces:**
- Consumes: Task 1's `ctx.layout.state`.
- Produces:
  - `type Devtool = 'router' | 'query' | 'unified'`.
  - `type FlightTargets = {readonly set: (id: 'router' | 'query', element: HTMLElement | undefined) => void;
    readonly get: (id: 'router' | 'query') => HTMLElement | undefined}`, made by
    `createFlightTargets(): FlightTargets` in `devtools-flight.tsx` (a Solid store, owned by the plugin's setup).
  - `addDevtoolsPanels(ctx, tree, targets: FlightTargets)`: each tab label puts `ref={(element) =>
    targets.set(spec.id, element)}` on a wrapper `<span class="inline-flex gap-1 items-center">` around icon and
    title, and `onCleanup(() => targets.set(spec.id, undefined))`.
  - `addDevtoolsFlight(ctx: Context, targets: FlightTargets, logo: IconName): void`.

- [ ] **Step 1: Write the failing tests**, in a new `describe('the app's own floating TanStack devtools', ...)`, with
  `renderTestApp` (full shell, `initialEntries: ['/']`, widget closed) and the React app from the existing devtools
  test plus `<TanStackRouterDevtools router={router} />` and `<ReactQueryDevtools />`:
  1. Two buttons, Query mounting late: the app first renders only `<TanStackRouterDevtools />`.
     `getByRole('button', {name: 'Open TanStack Router Devtools'})` is visible and no toast shows. Open the widget:
     `findByText('TanStack Router devtools moved into conciv')`; the Router button `not.toBeVisible()`. Now
     `app.render` again with `<ReactQueryDevtools />` added: `findByText('TanStack Query devtools moved into
     conciv')`; the Query button `not.toBeVisible()`. Click `Show TanStack's button` in the Router toast: the Router
     button `toBeVisible()`. Unmount and render the shell again, widget open: the Router button stays visible, the
     Query button stays hidden, and `queryByText(/moved into conciv/)` is null.
  2. Unified: the same app with `<TanStackDevtools plugins={[{name: 'TanStack Query', render:
     <ReactQueryDevtoolsPanel />}, {name: 'TanStack Router', render: <TanStackRouterDevtoolsPanel router={router} />}]}
     />` and no separate buttons. Open the widget: exactly one `TanStack Devtools moved into conciv` toast; its
     description names `Router and Query tabs`; the `Open TanStack Devtools` button is not visible; `Show TanStack's
     button` brings it back.
- [ ] **Step 2: Run** `pnpm vitest run test/e2e/tanstack.e2e.test.tsx -t 'floating TanStack devtools'` in
  `packages/plugins/tanstack`. Expected: FAIL (no toast).
- [ ] **Step 3: Implement** `devtools-flight.tsx` from the spike, with these changes:
  - Ready to fly: their button found, not in `flown`, and `ctx.layout.state(tabKey, session) !== 'closed'` for the
    devtool's tab (unified: the Router tab) and `ctx.sessions.attached()`. The landing element is
    `targets.get(...)`; unified flies one logo to each of `router` and `query`.
  - Their buttons are found with one `MutationObserver` on `document.body` (`childList: true, subtree: true`) whose
    callback only re-reads a memo's trigger; created in setup, `disconnect` in `onCleanup`, and disconnected once
    every devtool is in `flown`. The callback re-runs only the three `querySelector` calls.
  - Remove `LAUNCHER`, `findTarget`'s tab search, and the replay `Command`.
  - Keep: the `FlightState` store (`scope: 'project'`), the head `<style data-conciv="tanstack-devtools-hidden">` with
    `display:none !important`, the flight (`offset-path` quadratic path, 1100 ms, tab bump on finish), the reduced
    motion early return, the toasts.
  - If the widget closes mid-flight, the flight's `finished` still resolves or rejects; both paths call `land` once.
- [ ] **Step 4: Run** the tests. Expected: PASS. Then `turbo run test --filter=@conciv/plugin-tanstack`,
  `turbo run typecheck --filter=@conciv/plugin-tanstack`, `pnpm lint`, and
  `pnpm conciv-publish check-changesets --require-coverage --base origin/main`: PASS.
- [ ] **Step 5: Commit** `feat(plugin-tanstack): TanStack's own devtools buttons fly into the Router and Query tabs`.

### Task 4: end-to-end check in a real browser

**Files:** none in the repo. The spike's demo host `.scratch/devtools-app` in the spike worktree, pointed at this
worktree's packages.

- [ ] **Step 1:** Build: `TURBO_CONCURRENCY=70% pnpm turbo run build --filter=@conciv/plugin-tanstack
  --filter=@conciv/it`.
- [ ] **Step 2:** Headless, both setups (`?devtools=unified` and two buttons): widget closed, buttons stay and no
  flight; open the widget, each logo ends on its tab centre; reload, nothing flies; restore brings it back. Save frames
  to `.scratch/shots/real-*`.
- [ ] **Step 3:** Run `pnpm exec fallow audit --changed-since main --format json`; fix anything introduced.
