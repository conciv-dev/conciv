# Launcher position machine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the launcher's six partial copies of "where it is" with one settled `Place` value driven by one
reducer machine. Every launcher, panel and tab box comes from one pure function, and one effect animates between
computed boxes.

**Architecture:**

- `place.ts` holds the types, the zod schema and the seed.
- `place/` is a zag package (anatomy, connect, machine, props, types), laid out like
  `ui-kit-system/src/machines/button/` and driven by the kit's `useMachine` with an agent key, so the conciv agent
  can dock (any edge), float, move, pin, open, close and reset the launcher. Its rules are pure functions in
  `place/place.rules.ts`, `transitionPlace(state, event, env) => {state, effects}`, unit-tested in node in the
  fold style of `test/unit/tab-claim-machine.unit.test.ts`.
- `boxes.ts` is `layoutBoxes(...)`, pure.
- `place-runner.ts` creates the service with `useMachine`, turns DOM events into zag events and exposes the boxes.
- The launcher element is never unmounted.
- `morph.ts` animates from the previous computed boxes to the next ones, with no DOM measuring of the boxes.

**Tech Stack:**

- SolidJS 1.9;
- `@zag-js/core` 1.47 (catalog) and the kit's `useMachine` from `@conciv/ui-kit-system/agent`;
- zod discriminated unions;
- `@solid-primitives/event-listener`, `@solid-primitives/timer`;
- zag floating-panel through the kit's `useFloatingPanel`, for resize only;
- vitest (node unit, browser e2e).

**Spec:** `docs/specs/panel-drag-and-dock.md`, section "Position machine (Omri, 2026-12-07)". Read the whole spec's
Behaviour section too: every behaviour there stays.

**Where:**

- Worktree `/Users/omri/Public/web/aidx/.claude/worktrees/agent-ab11598412240ad7f`, branch `pr-1458-edge-tab`, HEAD
  `de1a4008d3`.
- Package `packages/frontend-defaults`. All paths below are relative to `packages/frontend-defaults/src` unless they
  start with `test/`.
- Commit locally only. Do NOT push, do NOT open a PR.

## Global Constraints

- Functions, not classes. No IIFEs. No `any`, no `as`, no `@ts-ignore`. No code comments.
- Solid: no new raw `createSignal`/`createEffect`. The state lives in the zag service. The morph effect is a
  `createEffect(on(boxes, …))` in `place-runner.ts` and needs Omri's sign-off.
- No module-level state. State is created by its owner (`__root.tsx`) and passed in.
- Style with UnoCSS preset classes only; no new `.css`. Nothing is added to any `ui-kit-*` package.
- zod validates the stored `launcher-spot` value where it is read.
- Exact values that must not change (from the spec and today's code):
  - drag threshold 4 px; dock pull breakaway 80 px; pull resistance 1/3;
  - hot corner snap 72 px; hot corner hold 2000 ms;
  - side hot zone: pointer within 72 px of the edge, or the launcher's centre past it;
  - viewport margin 16 px; panel gutter 16 px; panel gap 8 px;
  - throw: friction 0.95, restitution 0.5, min speed 0.1 px per frame, frame 16 ms, a release more than 50 ms after
    the last move does not throw, a carried drag never throws;
  - tab: length 44 px, thickness 18 px (`w-4.5`), edge padding 8 px;
  - dock: left and right width default 500, top and bottom height default 400; min 12 rem, max 90 % of the window,
    key step 10 px;
  - keyboard nudge 16 px.
- Names and roles stay: "Open conciv chat", "Minimize conciv chat", "Show conciv launcher" (with ", working" and
  ", N waiting"), "Unauthorized. Authorize conciv", "Panel position", "Resize chat width", "Resize chat height",
  "Resize chat sheet".
- Store keys stay `launcher-spot`, `panel-size`, `sheet-height`, `dock-width` and `magnetic`. `dock-height`
  (`{height}` px) is new. `panel-dock` is removed. Pre-release, so there is no migration.
- Subagents run no tests. The orchestrator runs every test. Each task's "run" steps are for the orchestrator.
- Gate commands:
  - `TURBO_CONCURRENCY=70% pnpm turbo run test typecheck --filter=@internal/frontend-defaults`;
  - one file: `cd packages/frontend-defaults && pnpm vitest run <file>`.

## Decided by Omri (2026-12-07)

- Every edge is a drawer: top and bottom dock exactly like left and right (spec "Every edge is a drawer"). There is
  no tuck. A top or bottom tab click opens the drawer out of the tab; a close shrinks it back into the tab.
- The morph effect (`createEffect(on(boxes, …))`) is the one raw effect allowed.
- Execution: one fresh agent per task in a Herdr pane, then the orchestrator's review and test run before the next.

## Tests: user journeys only (Omri, 2026-12-07)

- Every test does what a user does and checks what a user sees. It drives the widget with
  `browserUserEvent.pointer`, `user` clicks and keys, reloads (`cleanup()` and mount again) and the engine's
  `agent_snapshot` and `agent_act` tools. It asserts roles, names, visibility, focus and the on-screen rects of the
  launcher, the tab and the panel.
- No test calls `layoutBoxes`, `transitionPlace`, `readPlace` or any other function an agent wrote for this plan.
  The unit files Tasks 1-3 added are scaffolding: `test/unit/launcher-boxes.unit.test.ts`,
  `test/unit/launcher-place-machine.unit.test.ts` and all of `test/unit/launcher-place.unit.test.ts`, including
  the helper checks it carried over from `launcher-spot.unit.test.ts`. Task 5 deletes them, after every behaviour
  they check is a step in a journey below.
- `test/e2e/shell.e2e.test.tsx` is at its 1,000-line limit. The journeys live in a new
  `test/e2e/launcher-place.e2e.test.tsx`. The old "tucking and docking the launcher" journey moves there and
  becomes journey 1.
- One `describe` per journey, consecutive steps in one test:
  1. **docking on every edge.** Drag the launcher past each of the four edges, with the panel closed and open:
     - the tab sits where it was released;
     - a tab click opens the drawer and a close returns it into the tab;
     - the resize separators work with their keys;
     - a reload keeps the drawer and its size;
     - the Position menu lists the five options and each one moves it.
  2. **leaving a dock.**
     - A short header pull springs back and a long one breaks out.
     - A foot pull and a tab pull float the launcher under the pointer.
     - Escape in the middle of each of these restores the dock, and a reload still shows the dock.
  3. **moving the floating launcher.**
     - A release near a corner pins it there, and a window resize keeps it in that corner.
     - A release mid-screen stays where it was dropped.
     - Shift and an arrow send it to that corner; an arrow alone nudges it.
     - Escape mid-drag puts it back.
     - Reset puts it back at the default.
  4. **saved places.**
     - A saved old-shape or broken `launcher-spot` mounts the launcher at the default corner without an error.
     - At phone width an open drawer is the bottom sheet, and a wider window brings the drawer back.
  5. **the agent moves the launcher** lives in `test/e2e/agent.e2e.test.tsx` (Task 5).
  6. **moving between places**, the frame check (Task 6).
- The 2 s corner hold and the throw depend on real time, and the house rules ban sleeps and timers in tests. The
  orchestrator checks them by hand in the acceptance recordings (Task 7), not in a test.
- The orchestrator checks every journey step by running it against the code before the change it covers and
  seeing it fail, and reads every test for implementation checks before accepting a task.

## Review Focus

1. **Window resized while docked,** including down to phone width. Expected: the tab stays on its edge at the same
   percent; at phone width an open drawer shows as the bottom sheet, and the drawer comes back when the window
   widens. The test goes in Task 2.
2. **Reload during each settled place, with the panel open and closed.** Expected: the same place and no animation
   on the first frame. The test goes in Task 5.
3. **Escape, or a lost pointer, in every gesture phase** (pressed, pulling, dragging, throwing). Expected: the exact
   starting place and no save. The test goes in Task 3.
4. **A saved `launcher-spot` with the old shape, or garbage.** Expected: the zod parse fails and the seed is used,
   with no throw. The test goes in Task 1.
5. **Opening while docked top from a shortcut, not the tab.** Expected: the same layout as a tab click. The test
   goes in Task 5.

---

### Task 1: The `Place` type, its schema and the seed

**Files:**

- Create: `shell/launcher/place.ts`
- Create: `shell/launcher/geometry.ts`, moving the pure helpers out of `shell/launcher/spot.ts`: `cornerAt`,
  `cornerCoords`, `directionCorner`, `quadrantCorner`, `offScreenEdge`, `stepAxis`, `toPercent`, `toPixels`,
  `isSideEdge`, and the types `TriggerCorner`, `TriggerEdge`, `TriggerCoords`, `DockSide`, `Bounds`.
- Modify: `test/unit/launcher-spot.unit.test.ts`. Rename it to `test/unit/launcher-place.unit.test.ts` and point its
  imports at `geometry.ts`.

**Interfaces:**

- Produces, in `place.ts`:
  ```ts
  export type Spot = {kind: 'point'; x: number; y: number} | {kind: 'corner'; corner: TriggerCorner}
  export type Settled =
    | {kind: 'floating'; spot: Spot}
    | {kind: 'docked'; edge: TriggerEdge; tab: number; home: Spot}
  export const SettledSchema: z.ZodType<Settled>
  export function seedPlace(position: TriggerPosition): Settled
  export function readPlace(stored: unknown, seed: Settled): Settled
  export function readHome(place: Settled): Spot
  ```
- `x`, `y` and `tab` are percents from 0 to 100. `DockSide` lives in `geometry.ts` until Task 5 deletes it with
  `spot.ts`; every edge docks.
- Done in `4b485336c3`.

- [ ] **Step 1: Write the failing tests** in `test/unit/launcher-place.unit.test.ts`, under
      `describe('the launcher place is one saved value')`:
  - `seedPlace('bottom-right')` equals `{kind: 'floating', spot: {kind: 'corner', corner: 'bottom-right'}}`.
  - `seedPlace('middle-left')` equals `{kind: 'floating', spot: {kind: 'point', x: 0, y: 50}}`.
  - `readPlace({kind: 'docked', edge: 'top', tab: 50, home: {kind: 'point', x: 10, y: 20}}, seed)` returns that
    value.
  - `readPlace({triggerCorner: 'top-left'}, seed)` returns `seed`. That is the old shape.
  - `readPlace({kind: 'docked', edge: 'middle', tab: 50, home: …}, seed)` returns `seed`.
  - `readPlace({kind: 'tucked', edge: 'top', along: 30, home: …}, seed)` returns `seed`: there is no tuck.
  - `readPlace('garbage', seed)` returns `seed`.
  - `readHome({kind: 'docked', edge: 'top', tab: 30, home: H})` returns `H`. For a floating place it returns `spot`.
- [ ] **Step 2: Run it and check that it fails.**
      `cd packages/frontend-defaults && pnpm vitest run test/unit/launcher-place.unit.test.ts`. Expected: FAIL, cannot
      resolve `place.js`.
- [ ] **Step 3: Implement `place.ts` and `geometry.ts`.**
  - `SettledSchema` is `z.discriminatedUnion('kind', …)` with `tab` as `z.number().min(0).max(100)`.
  - `readPlace` uses `SettledSchema.safeParse`.
  - `spot.ts` re-imports the helpers from `geometry.ts` until Task 5 deletes it.
- [ ] **Step 4: Run it and check that it passes.** Expected: PASS. Also run the package typecheck.
- [ ] **Step 5: Commit** `feat(frontend-defaults): the launcher's place is one typed value with its schema and seed`.

### Task 2: `layoutBoxes`, every box from one function

**Files:**

- Create: `shell/launcher/boxes.ts`
- Modify: `shell/panel/size.ts`. Move `readSide`, `freeHeight`, `clampSize`, `placePanel` and `launcherUnder` into
  `boxes.ts`. `size.ts` keeps the resize api, keys and sheet, and reads the placed panel from `boxes.ts`.
- Test: `test/unit/launcher-boxes.unit.test.ts`

**Interfaces:**

- Consumes: Task 1's types.
- Produces:

  ```ts
  export type PartBox = {box: Box; shown: boolean}
  export type Boxes = {
    launcher: PartBox & {foot: boolean}
    panel: PartBox & {side: Side}
    tab: (PartBox & {edge: TriggerEdge}) | null
    marks: {corner: TriggerCorner | null; edge: TriggerEdge | null}
  }
  export type BoxesInput = {
    state: PlaceState
    open: boolean
    viewport: Size
    launcher: Size
    panel: Size
    sheet: number
    dockWidth: number
    dockHeight: number
    rem: number
    phone: boolean
    dockAllowed: boolean
  }
  export function layoutBoxes(input: BoxesInput): Boxes
  ```
  - `Gesture` and `PlaceState` (types only, exactly as listed in Task 3) are declared in `place.ts` in this task.
    Task 3 imports them.
  - `phone` changes only one thing: an open docked place lays its panel out as the bottom sheet. `dockAllowed` false
    (under `surface: 'dock'`, or no launcher shown) makes no edge hot and lays a docked place out as floating at
    `home`. Nothing else branches on them.

- [ ] **Step 1: Write the failing tests**, viewport 1280×800, launcher 52×52, panel 500×680, dock width 500, dock
      height 400, sheet 0.7, `phone: false`, `dockAllowed: true`. All in one `describe('every box comes from the place')` and one `it` per
      place kind. Assert:
  - **Floating, `corner: 'bottom-right'`, closed:**
    - launcher `{left: 1212, top: 732, width: 52, height: 52}`, shown, `foot: false`;
    - panel hidden;
    - `tab` is `null`.
  - **The same place, open:**
    - panel `{left: 764, top: 44, width: 500, height: 680}`, shown, side `{vertical: 'above', horizontal: 'right'}`.
  - **Docked left, `tab: 50`, closed:**
    - tab `{left: 0, top: 378, width: 18, height: 44}`, shown, edge `left`;
    - panel `{0, 378, 18, 44}`, not shown;
    - launcher at the same box, not shown.
  - **Docked left, open:**
    - panel `{0, 0, 500, 800}`, shown;
    - launcher `{left: 0, top: 746, width: 500, height: 54}`, shown, `foot: true`;
    - tab `{left: -18, top: 378, width: 18, height: 44}`, not shown.
  - **Docked right, open:**
    - panel left is 780;
    - tab hidden at left 1280.
  - **Docked top, `tab: 50`, closed:**
    - tab `{left: 618, top: 0, width: 44, height: 18}`, shown, edge `top`;
    - launcher and panel hidden at the tab's box.
  - **Docked top, open:**
    - panel `{left: 0, top: 0, width: 1280, height: 400}`, shown;
    - launcher `{left: 0, top: 346, width: 1280, height: 54}`, shown, `foot: true`;
    - tab `{left: 618, top: -18, width: 44, height: 18}`, not shown.
  - **Docked bottom, open:**
    - panel `{left: 0, top: 400, width: 1280, height: 400}`;
    - launcher foot top 746;
    - tab hidden at top 800.
  - **Review Focus 1:**
    - `phone: true`, docked left, closed: the tab is on the left edge as above;
    - `phone: true`, docked left, open: the panel is the bottom sheet, `{left: 0, top: 240, width: 1280, height:
      560}`;
    - viewport 900×600 with a left dock and `tab: 50`: tab top `8 + (600 - 44 - 8 - 8) × 0.5 = 278`;
    - `dockAllowed: false`, docked left: the launcher is at `home` and `tab` is `null`.
  - **Dragging:**
    - gesture `at {x: 640, y: -40}`, carry null: the launcher box sits at `at`, shown;
    - `marks.edge === 'top'` (the centre is past the top) and `marks.corner` is null;
    - with `at {x: 10, y: 400}`, `marks.edge === 'left'`.
  - **Pulling a docked-open panel** with the pointer 30 px right of `start`: the panel box shifts by 10 px.
- [ ] **Step 2: Run it and check that it fails.** Expected: FAIL, cannot resolve `boxes.js`.
- [ ] **Step 3: Implement `layoutBoxes`** from the moved helpers.
  - The foot is 54 px (today's `place.tsx:107` read of the launcher height while docked).
  - The tab's percent maps with `toPixels({percent, min: 8, max: length - 44 - 8})`.
  - A drawer's size: left and right use `min(dockWidth, 0.9 × viewport.width)`, top and bottom use
    `min(dockHeight, 0.9 × viewport.height)`.
- [ ] **Step 4: Run it and check that it passes.** Then run the package typecheck and the whole package suite: the
      shell journeys must still pass, because `size.ts` now reads the same numbers through `boxes.ts`.
- [ ] **Step 5: Commit** `feat(frontend-defaults): every launcher, panel and tab box comes from layoutBoxes`.

### Task 3: The rules, then the zag package the agent drives

**Files:**

- Create: `shell/launcher/place/place.rules.ts` (`transitionPlace`, pure)
- Create: `shell/launcher/place/place.anatomy.ts`, `place.machine.ts`, `place.connect.ts`, `place.props.ts`,
  `place.types.ts` and `place.ts` (re-exports `anatomy`, `connect`, `machine` and `props`, as
  `machines/button/button.ts` does). The anatomy scope is `launcher-place`, with parts `launcher`, `tab` and
  `panel`.
- Modify: `packages/frontend-defaults/package.json`: add `"@zag-js/core": "catalog:"`.
- Test: `test/unit/launcher-place-machine.unit.test.ts`, in the fold style of
  `test/unit/tab-claim-machine.unit.test.ts`, on `transitionPlace`.

**Interfaces:**

- Consumes: Tasks 1 and 2.
- Uses, from `place.ts` (declared in Task 2): `Gesture` and `PlaceState`:
  ```ts
  export type Gesture = {
    start: TriggerCoords
    at: TriggerCoords
    grab: TriggerCoords
    moved: boolean
    carry: Carry | null
    snoozed: TriggerCorner | null
    velocity: TriggerCoords
    lastT: number
    pointer: number
    on: 'launcher' | 'tab' | 'header' | 'foot'
  }
  export type PlaceState =
    | {phase: 'idle'; place: Settled; carry: Carry | null}
    | {phase: 'pressed' | 'dragging' | 'throwing'; place: Settled; gesture: Gesture}
    | {phase: 'pulling'; place: Extract<Settled, {kind: 'docked'}>; gesture: Gesture}
  ```
- Produces, in `place/place.rules.ts`:
  ```ts
  export type PlaceEvent =
    | {
        type: 'press'
        on: Gesture['on']
        x: number
        y: number
        t: number
        pointer: number
        shift: boolean
        carry: Carry | null
      }
    | {type: 'move'; x: number; y: number; t: number; shift: boolean}
    | {type: 'release'; x: number; y: number; t: number}
    | {type: 'cancel'}
    | {type: 'throw-step'}
    | {type: 'hold-elapsed'}
    | {type: 'tab-click'}
    | {type: 'choose'; at: TriggerEdge | 'float'}
    | {type: 'nudge'; dx: -1 | 0 | 1; dy: -1 | 0 | 1}
    | {type: 'pin'; dx: -1 | 0 | 1; dy: -1 | 0 | 1}
    | {type: 'reset'}
  export type PlaceEffect =
    | {type: 'save'}
    | {type: 'open'}
    | {type: 'close'}
    | {type: 'focus'; target: 'tab' | 'launcher'}
    | {type: 'hold'}
    | {type: 'cancel-hold'}
    | {type: 'frame'}
    | {type: 'capture'; pointer: number}
    | {type: 'release-capture'; pointer: number}
  export type PlaceEnv = {
    viewport: Size
    launcher: Size
    open: boolean
    dockAllowed: boolean
    magnetic: boolean
    seed: Settled
    boxes: (state: PlaceState) => Boxes
  }
  export type PlaceStep = {state: PlaceState; effects: readonly PlaceEffect[]}
  export function startPlace(place: Settled): PlaceStep
  export function transitionPlace(state: PlaceState, event: PlaceEvent, env: PlaceEnv): PlaceStep
  ```
  - Hot targets come from `env.boxes(state).marks`, plus the magnetic direction corner the rules add when
    `env.magnetic` or Shift. The rules never store marks.
  - `idle.carry`: a release that floats a carried open panel keeps the gesture's `carry`, so the panel does not
    flip sides after the drop (today's `carriedFrom`). Every other transition into `idle` sets `null`, and the next
    `press` drops it. `layoutBoxes` uses it only while open and floating.
  - `Boxes` and `PartBox` get `export` here (Task 2 left them unexported for fallow).
- Produces, in the zag package:
  - zag states `idle | pressed | pulling | dragging | throwing`. Context `place` is a bindable `Settled` with
    `onPlaceChange` and `onPlaceChangeEnd` (commit saves). Context `gesture` is `Gesture | null`.
  - Every zag event runs one action that calls `transitionPlace` on the view
    `{phase: state, place, gesture}`. It writes back the state and context and runs the returned effects through
    props:
    - `open` and `close`: props `onOpenRequest` and `onCloseRequest`;
    - `focus`: prop `onFocusRequest`;
    - pointer capture: through `scope`;
    - `hold` and `frame`: zag state `effects` on `dragging` and `throwing`, which clean up on exit.
  - Props: `open: boolean`, `dockAllowed: boolean`, `magnetic: boolean`, `seed: Settled`, `place?: Settled`,
    `defaultPlace?: Settled`, `boxes: (state: PlaceState) => Boxes`, plus the callbacks above.
  - The api, `PlaceApi`:
    - reads: `place`, `phase`, `gesture`;
    - methods: `dock(edge: TriggerEdge)`, `float()`, `moveTo(at: TriggerCoords)`,
      `pin(corner: TriggerCorner)`, `openPanel()`, `closePanel()`, `reset()`, `send(event: PlaceEvent)`;
    - prop getters: `getLauncherProps()`, `getTabProps()`, `getPanelProps()`. They carry the anatomy attrs.
  - The agent key, in `place-runner.ts`: `{actions: ['dock', 'float', 'moveTo', 'pin', 'openPanel', 'closePanel',
    'reset']}`.

- [ ] **Step 1: Write the failing tests.** Use one `describe` per flow, each folding events through
      `transitionPlace` and asserting the final state and the joined effects. Env as in Task 2, closed unless stated.
  - **`a short press is a click and changes nothing`:**
    - `press` on the launcher at (1238, 758), then `move` 3 px, then `release`;
    - result: `idle`, the same place, effects `[]`.
  - **`a drag past the threshold to the left strip docks at the release height, panel closed`:**
    - `press`, then `move` to x 10, y 400, then `release`;
    - result: `idle` `{kind: 'docked', edge: 'left', tab: toPercent({pos: launcherTop + (52 - 44) / 2, min: 8,
      max: 748}), home: {kind: 'corner', corner:
      'bottom-right'}}`;
    - effects include `capture`, `save` and `release-capture`, and no `close`.
  - **`a drag of an open panel's launcher past the top docks it as the top drawer, still open`:** with
    `env.open = true`, `move` to (640, -40), then `release`. Result: `docked`, `edge: 'top'`,
    `tab: toPercent({pos: 614 + (52 - 44) / 2, min: 8, max: 1228})` (= 50); effects include `save`, and no `close`.
  - **`the bottom edge docks the same way`:** `move` to (640, 830), then `release`: `docked`, `edge: 'bottom'`.
  - **`a release in a hot corner pins it`:** `move` to (20, 20), then `release`. Result:
    `floating{spot: {kind: 'corner', corner: 'top-left'}}`.
  - **`a held hot corner snoozes after the hold`:**
    - `move` into the top-left corner: effects include `hold`;
    - `hold-elapsed`, then `release`: result `floating` at a point, not a corner.
  - **`a fast release throws and the throw settles`:** two `move`s 20 px apart, 16 ms apart, then `release` at the
    same `t`. Phase `throwing`, effect `frame`. Fold `throw-step` until `idle`: the result is a floating point
    inside the bounds, and the effects end with `save`.
  - **`a release more than 50 ms after the last move does not throw`.**
  - **`Escape restores the start in every gesture phase` (Review Focus 3):**
    - for `pressed`, `dragging`, `throwing`, and `pulling` (from a docked-open place pressed `on: 'header'`): `cancel`
      returns `idle` with the start place;
    - effects include `release-capture` and `cancel-hold`, and never `save`.
  - **`the docked header pull springs back short and breaks out long`:**
    - docked left, open, `press` `on: 'header'`, then `move` 60 px: phase `pulling`; `release` gives back `idle`
      docked;
    - again, with `move` 120 px: phase `dragging` with `carry` set, the place becomes `floating{spot: home}`, and
      `release` mid-screen floats it there with `save`.
  - **`the tab click opens without moving the place`:**
    - docked left, closed: `tab-click` gives effects `[{type: 'open'}]`, place unchanged;
    - docked top, closed: the same.
  - **`pulling the tab off the edge drags the launcher under the pointer`:** docked top, `press` `on: 'tab'`, then
    `move` 10 px. Phase `dragging`, the place is `floating{spot: home}`, and the gesture's `at` puts the launcher's
    centre under the pointer.
  - **`the menu and setting choose an edge or float`:** floating, `choose` `left` gives `docked{edge: 'left', tab: the
    launcher centre's percent, home: the floating spot}` with `save`; `choose` `top` gives `docked{edge: 'top', …}`;
    `choose` `float` gives `floating{spot: home}`.
  - **`with docking not allowed no edge is hot`:** `env.dockAllowed = false`, `move` to (10, 400), then `release`:
    `floating` at a point.
  - **`the keys nudge and pin`:** floating at a point, `nudge` dx 1 moves x by 16 px in percent; `pin` dx 1, dy 1
    gives the `bottom-right` corner.
  - **`reset returns the seed`.**
  - **`a gesture never nests`:** a `press` while not `idle` returns the same state with no effects.
- [ ] **Step 2: Run it and check that it fails.** Expected: FAIL, cannot resolve `place.rules.js`.
- [ ] **Step 3: Implement `transitionPlace`** as one `switch` on `state.phase`, delegating to small named functions
      per phase (as `tab-claim-machine.ts` does). The throw's step uses `stepAxis` per axis. Add a test asserting that
      `gesture` is `null` exactly in `idle` after every fold in this file.
- [ ] **Step 4: Run it and check that it passes.**
- [ ] **Step 5: Implement the zag package** over the rules, following `ui-kit-system/src/machines/button/` file for
      file. Run the package typecheck.
- [ ] **Step 6: Commit** `feat(frontend-defaults): the launcher's place is a zag machine the agent can drive, over
  pure rules`.

### Task 4: The store holds the settled place (lands in Task 5's commit)

**Files:**

- Modify: `shell/place-stores.ts`: `launcher-spot` uses `SettledSchema`; remove `panel-dock`; `reset` writes the seed.
- Modify: `shell/panel/dock.ts`: drop `side`, `tab`, `set`, `drop` and the `PanelDock` store. The drag and keys
  resize the drawer on its page-side edge: width for left and right (`dock-width`, ArrowLeft and ArrowRight),
  height for top and bottom (new `dock-height` store, `{height}` px, default 400, ArrowUp and ArrowDown). The
  separator is named "Resize chat width" or "Resize chat height". `style` is gone: the drawer is placed from
  `boxes.panel`.
- Test: extend `test/unit/launcher-place.unit.test.ts` with the Review Focus 4 rows (already written in Task 1, so
  check they cover the store's read path through `readPlace`).

**Interfaces:**

- Produces: `createPlaceStores(...)` returns `place: {value: Accessor<Settled>; save: (place: Settled) => void}` in
  place of `spot` and `dock`, and `dockHeight: Kept<number>` beside `dockWidth`.

- [ ] **Step 1:** Change the store and dock. Run the package typecheck: the expected failures are only in the files
      Task 5 rewrites (`spot.ts`, `gesture.ts`, `drag.tsx`, `fab.tsx`, `__root.tsx`, `place.tsx`, `position-menu.tsx`,
      the general settings route).
- [ ] **Step 2: Commit together with Task 5.** The tree does not typecheck between Tasks 4 and 5. Tasks 4 and 5 are
      one commit.

### Task 5: The runner and the DOM wiring; the launcher is never unmounted

**Files:**

- Create: `shell/launcher/place-runner.ts`
- Rewrite: `shell/launcher/drag.tsx` → `DraggableLauncher`:
  - the launcher `div` is always mounted, placed from `boxes.launcher`, with the `invisible` class when not
    `shown`;
  - one edge tab is placed from `boxes.tab`;
  - the marks come from `boxes.marks`;
  - pointer, key and click handlers only build `PlaceEvent`s.
- Delete: `shell/launcher/spot.ts` (`createLauncherSpot`, `seedSpot`), `shell/launcher/gesture.ts`,
  `createLauncherDrag`, and `DockSide` from `geometry.ts`.
- Modify:
  - `shell/fab.tsx`;
  - `shell/panel/place.tsx` (header and foot presses send `press` with `on: 'header'` or `'foot'` and the panel's
    carry; the foot height comes from `boxes.launcher`);
  - `shell/panel/size.ts`;
  - `shell/panel/position-menu.tsx`: `POSITIONS` has five rows, in this order: Floating (`AppWindow`), Top
    (`ArrowUp`), Bottom (`ArrowDown`), Left (`ArrowLeft`), Right (`ArrowRight`), values `float | TriggerEdge`.
    `chooseDock` parses with a zod enum of those five and sends `choose`. The Position menu and the settings radio
    both render `POSITIONS`, so both get the five;
  - `routes/panel._authed.$sessionId.settings.general.lazy.tsx`;
  - `routes/__root.tsx`: create the runner; `panelBox` and `digitObstacle` read `boxes.panel`; remove
    `createLauncherDrag`.
- Test: new `test/e2e/launcher-place.e2e.test.tsx` with journeys 1-4 from "Tests: user journeys only". The
  "tucking and docking the launcher" journey moves out of `shell.e2e.test.tsx` into journey 1, and the phone test's
  tuck steps become drawer steps. Delete the three unit scaffolding files. The step list below belongs in those
  journeys.

**Interfaces:**

- Consumes: Tasks 1-4.
- Produces:

  ```ts
  export function createPlace(options: {
    stored: {value: Accessor<Settled>; save: (place: Settled) => void}
    seed: Settled
    open: Accessor<boolean>
    dockAllowed: Accessor<boolean>
    magnetic: Accessor<boolean>
    sizes: Accessor<{
      viewport: Size
      launcher: Size
      panel: Size
      sheet: number
      dockWidth: number
      dockHeight: number
      phone: boolean
    }>
    onOpenRequest: () => void
    onCloseRequest: () => void
    onFocusRequest: (target: 'tab' | 'launcher') => void
  }): {api: Accessor<PlaceApi>; boxes: Accessor<Boxes>}
  ```
  - It calls `useMachine({machine: place, props, agent: {actions: [...]}})` from `@conciv/ui-kit-system/agent`.
  - `place` is controlled from `stored`, and `onPlaceChangeEnd` saves.
  - `boxes` is a memo over `layoutBoxes` with the service's state and context.
  - Check that the launcher renders inside `AgentRegistryProvider` (`agent/ui-agent.tsx:323`). If it does not, it
    goes inside it, so the agent sees the launcher place.

- [ ] **Step 1: Change the shell journey first.**
  - Add a step to `test/e2e/agent.e2e.test.tsx`'s first flow ('an agent reaches the widget that shows its
    session'), with the same `engine.session.tool(...)` calls it already makes:
    - `agent_snapshot` lists the launcher place (ref "Open conciv chat") with actions `dock`, `float`, `moveTo`,
      `pin`, `openPanel`, `closePanel` and `reset`;
    - `agent_act({steps: [{ref: 'Open conciv chat', action: 'dock', args: ['left']}]})` puts the "Show conciv
      launcher" tab on the left edge;
    - `agent_act` with `float` brings back the floating launcher at its spot.
  - Drag the launcher past the top with the panel open: the panel is the top drawer (full width, top 0, height
    400), the launcher is its foot, and the composer can be clicked.
  - "Resize chat height" with ArrowDown twice: the drawer is 420 tall; reload keeps 420.
  - Close: the top tab is shown and the launcher button is not visible. A top-tab click opens the top drawer again.
  - Drag the top tab down 200 px: the launcher floats under the pointer.
  - The same drag past the bottom docks the bottom drawer.
  - Review Focus 5: dock top, close, open with the panel shortcut; the same layout as the tab click.
  - The Position menu lists Floating, Top, Bottom, Left and Right; choosing Bottom docks the bottom drawer.
  - In `test/e2e/settings.e2e.test.tsx`, after the existing `combobox` "Position" becomes visible again: it lists
    the same five options, and choosing Top docks the top drawer. The general settings route shows it when
    `dockAllowed`, and its value is the place's edge or `float`.
  - Review Focus 2: `cleanup()`, remount while docked top open, docked top closed and docked left closed; the tab,
    panel and launcher are where they were, and the composer and Chat tab can be clicked when open.
- [ ] **Step 2: Run it and check that it fails** on the current code: at the top drawer assertion, and at the agent
      listing no launcher place.
      `pnpm vitest run test/e2e/launcher-place.e2e.test.tsx` and
      `pnpm vitest run test/e2e/agent.e2e.test.tsx`.
- [ ] **Step 3: Implement** the runner and rewire the files above. No `<Show when={tucked}>` around the launcher
      remains. The launcher, tab and panel elements spread `api().getLauncherProps()`, `getTabProps()` and
      `getPanelProps()`.
- [ ] **Step 4: Run the whole package gate.** Expected: all green. Also run
      `pnpm conciv-publish check-test-budget` and `pnpm lint`.
- [ ] **Step 5: Commit** `refactor(frontend-defaults): the launcher's place lives in one machine and the launcher is
  never unmounted`.

### Task 6: One morph, from computed boxes

**Files:**

- Modify: `lib/morph.ts`:
  - replace `captureMorph`, `playMorph` and `morph` with
    `playMorphBetween(parts: {element: HTMLElement; contents: HTMLElement[]; origin: '0 0' | 'center'; from: PartBox; to: PartBox}[]): void`;
  - keep the counter-scale of contents and the content drift;
  - the before and after boxes are arguments, never measured.
- Modify: `shell/launcher/place-runner.ts`: the one morph effect, `on(boxes, (next, previous) => …)`:
  - skips while the phase is not `idle`;
  - skips a floating open or close where no box moved (the CSS shutter keeps it);
  - otherwise calls `playMorphBetween`.
- Delete: the router `onBeforeNavigate` capture and the `panelShown` effect in `__root.tsx`, every `morph(…)` in
  `drag.tsx`, `dock.ts` `arrive`, and `chooseDock`'s morph.
- Test: `test/e2e/shell.e2e.test.tsx`, a frame check (below).

**Interfaces:**

- Consumes: `Boxes` and `PartBox` from Task 2; the runner from Task 5.

- [ ] **Step 1: Write the failing frame check.**
  - Add `test/utils/frames.ts` `recordFrames(page, names: string[], ms: number)`. It reads each named element's
    `getBoundingClientRect` and computed `visibility` and `opacity` once per animation frame, inside the page.
  - Add one test, `describe('moving between places')`, `test('every move keeps the launcher, panel or tab on its path
    and on screen')`, that runs these moves with motion on:
    - drag-dock left with the panel open;
    - close into the tab;
    - tab click;
    - drag the open panel's launcher past the top;
    - close into the top tab;
    - top-tab click;
    - drag the top drawer's header down past the breakaway;
    - drag the launcher past the bottom;
    - close;
    - menu Right;
    - menu Floating.
  - For each move assert:
    - on every frame, at least one of the launcher, panel and tab is visible with opacity above 0;
    - no visible launcher or panel box lies outside the rectangle spanning its before and after boxes, plus 2 px.
  - This is the assertion that catches the bottom-right flash.
- [ ] **Step 2: Run it and check that it fails** on Task 5's tree, where the old DOM-measured morphs still play.
      Expected: FAIL on at least one move with a frame outside its path, or a blank frame. If it passes, report it and
      do not weaken the assertion.
- [ ] **Step 3: Implement** `playMorphBetween` and the one effect. Delete the old entry points.
- [ ] **Step 4: Run the package gate and the frame test** with `--repeat-each=3`. Expected: green every time.
- [ ] **Step 5: Commit** `refactor(frontend-defaults): one morph plays between computed boxes`.

### Task 7: Docs and acceptance

**Files:**

- Modify: `shell/README.md` and `shell/launcher` and `shell/panel` mentions in `lib/README.md`. Describe `place.ts`,
  `place/`, `boxes.ts` and `place-runner.ts`; drop `spot.ts` and `gesture.ts`.
- Modify: `docs/specs/panel-drag-and-dock.md` "Files" section (the orchestrator does this, not the subagent).

- [ ] **Step 1:** Update the READMEs. `pnpm format:fix`. Run
      `fallow audit --format json --quiet --explain --gate-marker agent`; verdict not `fail`.
- [ ] **Step 2: Commit** `docs(frontend-defaults): the shell README describes the place machine`.
- [ ] **Step 3 (orchestrator):** rebuild `:3002` (`TURBO_CONCURRENCY=70% pnpm turbo run build --filter=@conciv/it`).
      Run the acceptance flows from the spec in Firefox and Chromium with motion on, recorded, frame-checked every
      20 ms:
  - the flows in "Docked: the edge tab and its motion";
  - the top and bottom drawers with the panel open and closed, including the open-panel drag past the top (the
    flicker Omri reported).

  Then run `e2e/vite-react` storage-refused with `--repeat-each=5`.
