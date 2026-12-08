# Launcher machine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the reducer-in-guards place machine with a real zag launcher machine that moves, and route every
resize through zag's floating-panel, so each drag runs one way and no state can hold a leftover.

**Architecture:**

- Two machines, each used the way zag uses it.
  - The house launcher machine in `shell/launcher/place/` (states `idle` and `dragging`) does every move. Its drag is
    `trackPointerMove`, its drag data is set on `POINTER_DOWN` and cleared in `idle.entry`, and its controlled keys
    are the kit's `value` and `open`.
  - zag floating-panel (`draggable: false`) does every resize.
- A pure `layoutBoxes` places the elements. The machine and the layout share small geometry helpers and never call
  each other.

**Tech Stack:**

- SolidJS 1.9, `@zag-js/core` 1.47, `@zag-js/dom-query` 1.47 (`trackPointerMove`, `resizeObserverBorderBox`,
  `isLeftClick`, `raf`), and the kit's `useMachine` from `@conciv/ui-kit-system/agent`.
- The kit's `useFloatingPanel` (`@zag-js/floating-panel` 1.47) and zod.
- vitest browser journeys.

**Spec:** `docs/specs/panel-drag-and-dock.md`. Read Behaviour, "Every edge is a drawer", and every section from
"One value, no impossible states (Omri, 2026-12-08)" to "Tests". Each design decision there cites the zag, main or
kit code it copies. Read that code before writing yours:

- `node_modules/.pnpm/@zag-js+splitter@1.47.0/node_modules/@zag-js/splitter/dist/splitter.machine.mjs`
- `node_modules/.pnpm/@zag-js+floating-panel@1.47.0/node_modules/@zag-js/floating-panel/dist/floating-panel.machine.mjs`
  and `floating-panel.connect.mjs`
- `node_modules/.pnpm/@zag-js+dom-query@1.47.0/node_modules/@zag-js/dom-query/dist/pointer-move.mjs`
- `packages/ui-kit-system/src/agent/use-machine.ts` and `packages/ui-kit-system/src/machines/button/`
- main's `packages/frontend-defaults/src/lib/draggable-position.ts` and `lib/draggable-physics.ts` at `63e18c4378`
  (`git show 63e18c4378:<path>`)

**Where:**

- Create a new worktree `/Users/omri/Public/web/aidx/.claude/worktrees/place-machine` on a new branch
  `pr-1458-machine` from `eb564b7ff5`, and run `pnpm install` there.
- The old worktree `agent-ab11598412240ad7f` holds uncommitted round-3 changes. Do not touch it.
- Package `packages/frontend-defaults`. Paths below are relative to its `src/` unless they start with `test/`.
- Commit locally only. Do NOT push, do NOT open a PR.

## Global Constraints

- Functions, not classes. No IIFEs. No `any`, no `as`, no `@ts-ignore`. No code comments. No identifier contains
  the word "of".
- No new raw `createSignal` or `createEffect`. State lives in the zag services. The morph effect in Task 3 is the one
  raw effect allowed (Omri, 2026-12-07).
- No module-level state. Nothing is added to any `ui-kit-*` package. UnoCSS preset classes only.
- Each constant and helper is defined once and imported. That covers `GUTTER`, `GAP`, `TAB_LENGTH`,
  `TAB_THICKNESS`, `TAB_PAD`, `DOCK_MAX_FRACTION`, `tabBox`, `readSide` and `toPercent`.
- Exact values:
  - drag threshold 4 px; docked pull breakaway 80 px; pull resistance 1/3;
  - hot corner snap 72 px; hot corner hold 2000 ms;
  - hot edge: the dragged box touches the window edge, with no zone;
  - launcher margin 16 px; panel gutter 16 px; panel gap 8 px; foot 54 px;
  - throw: friction 0.95, restitution 0.5, min speed 0.1 px per frame, frame cap 600, no throw when the release
    comes more than 50 ms after the last move, and never while the panel is open;
  - tab 44 × 18 px, edge padding 8 px;
  - drawers: width default 500, height default 400, min 12 rem, max 90 % of the window, key step 10 px;
  - floating panel: min 22.5 rem each way, key step 24 px; sheet default 0.7, keys 16 px (64 px with Shift);
  - keyboard nudge 16 px.
- Names and roles stay:
  - "Open conciv chat" and "Minimize conciv chat";
  - "Show conciv launcher", with ", working" and ", N waiting";
  - "Unauthorized. Authorize conciv";
  - "Panel position", "Resize chat height", "Resize chat width", "Resize chat sheet";
  - the launcher root group "conciv launcher".
- Store keys stay: `launcher-spot`, `panel-size`, `sheet-height`, `dock-width`, `dock-height` and `magnetic`.
  Pre-release, so there is no migration. A saved value of the old shape is read as the seed.
- Tests are user journeys only. Each test drives the widget as a user does and asserts roles, names, focus,
  on-screen rects and the page selection. No test imports a function written for this plan.
  - The test budget is `conciv.testBudget` 138. Fold steps into the existing journeys; do not raise it.
  - `test/e2e/shell.e2e.test.tsx` must stay under 1,000 lines.
- Subagents run no tests. The orchestrator runs every test and every gate:
  - the package gate: `TURBO_CONCURRENCY=70% pnpm turbo run test typecheck --filter=@internal/frontend-defaults`;
  - one file: `cd packages/frontend-defaults && pnpm vitest run <file>`.
- Before each commit, run `fallow audit --format json --quiet --explain --gate-marker agent`; a `fail` blocks the
  commit.

## Review Focus

1. **The stored panel is taller than the room beside the launcher.** Example: a 1280×560 window, a panel stored at
   600, and the launcher in the bottom-right corner.
   - Expected: the panel is 528 tall (the window less the gutters), inside the window, with the launcher on top of
     it and clickable.
   - Back at 800 tall, the panel is 600 again: nothing rewrote the stored size.
   - Test in Task 1.
2. **A click right after a drag.** Expected: dragging the closed launcher 100 px and letting go does not open the
   panel, and dragging the tab off its edge does not open it either. Test in Task 1.
3. **A drag across the page's text, in Firefox above all.** Expected: after a launcher drag and after a resize drag,
   the page's selection is empty. Tests in Tasks 1 and 2, and a check by hand in Firefox in Task 5.
4. **Escape in the middle of a resize drag.** Expected: the panel stays open (Escape does not close it while a
   resize is in progress). Test in Task 2.
5. **The carried panel stops at a window edge on one axis while the pointer keeps going.** Expected: the panel keeps
   its size, the edge it touches is the one a release docks to, and moving back off the edge un-marks it. Test in
   Task 1 (the bottom-edge step).

---

### Task 1: The launcher machine moves the launcher and the panel

**Files:**

- Rewrite: `shell/launcher/place.ts`:
  - `Side`, `Spot`, `Floating`, `Docked`, `Place` and `PlaceSchema`;
  - `seedPlace`, `readHome`;
  - drop `Carry`, `Gesture`, `PlaceState` and `Settled`.
- Modify: `shell/launcher/geometry.ts`:
  - add `touchedEdge`, `spotBox`, `panelBeside`, `launcherBeside` and `readSide`, moved from `boxes.ts`;
  - add `throwPath` and `thrownCorner`, ported from main's `lib/draggable-physics.ts` and
    `lib/draggable-position.ts`;
  - drop `offScreenEdge`.
- Create: `shell/launcher/place/place.drag.ts`, the pure drag math the machine's actions call.
- Rewrite: `shell/launcher/place/place.machine.ts`, `place.connect.ts`, `place.types.ts`, `place.props.ts`,
  `place.anatomy.ts` and `place.dom.ts`.
- Delete: `shell/launcher/place/place.rules.ts`.
- Rewrite: `shell/launcher/boxes.ts`, keeping `layoutBoxes` with the new input. Delete:
  - `HOT_EDGE`, `nearEdge`, `readPointer`, `pulled`;
  - `carriedSide`, `launcherUnder`, `freeHeight`;
  - `marksAt`, because the marks come from the machine.
- Rewrite: `shell/launcher/place-runner.ts` and `shell/launcher/drag.tsx`. No window listeners remain in `drag.tsx`.
- Modify:
  - `shell/panel/place.tsx`: `dragFromHeader` goes; the header spreads `getDragHandleProps({from: 'header'})`;
  - `shell/session-header.tsx`;
  - `shell/panel/position-menu.tsx`: `chooseDock` calls `api().dock(edge)` or `api().float()`;
  - `shell/panel/size.ts`: it reads the panel box from `boxes()`. Drop the `room` that came from the launcher: the
    max is the window less the gutters;
  - `shell/place-stores.ts`: `PlaceSchema`;
  - `routes/__root.tsx`: delete the `launcherSize` signal and its `createResizeObserver`;
  - `routes/panel._authed.$sessionId.settings.general.lazy.tsx`.
- Test:
  - `test/e2e/launcher-place.e2e.test.tsx`;
  - `test/e2e/shell.e2e.test.tsx`: the floating test "a saved place of the old shape…";
  - `test/e2e/agent.e2e.test.tsx`: the launcher steps;
  - `test/utils/launcher-place.ts`: `DOCKED_LEFT` gets the new `home` shape.

**Interfaces:**

- Produces, in `shell/launcher/place.ts`:
  ```ts
  export type Side = {vertical: 'above' | 'below'; horizontal: 'left' | 'right'}
  export type Spot = {kind: 'point'; x: number; y: number} | {kind: 'corner'; corner: TriggerCorner}
  export type Floating = {kind: 'floating'; spot: Spot; side: Side}
  export type Docked = {kind: 'docked'; edge: TriggerEdge; tab: number; home: Floating}
  export type Place = Floating | Docked
  export const PlaceSchema: z.ZodType<Place>
  export function seedPlace(input: {position: TriggerPosition; viewport: Size; launcher: Size}): Place
  export function readHome(place: Place): Floating
  ```
  `seedPlace`'s side is `readSide` of the launcher's box at the seed spot.
- Produces, in `shell/launcher/geometry.ts`:
  ```ts
  export type Point = TriggerCoords
  export function touchedEdge(input: {box: Box; viewport: Size}): TriggerEdge | null
  export function spotBox(input: {spot: Spot; viewport: Size; launcher: Size}): Box
  export function readSide(input: {launcher: Box; viewport: Size}): Side
  export function panelBeside(input: {launcher: Box; panel: Size; side: Side; viewport: Size}): Box
  export function launcherBeside(input: {panel: Box; launcher: Size; side: Side}): Box
  export function throwPath(input: {from: Point; velocity: Point; bounds: Bounds}): Point[]
  export function thrownCorner(input: {
    velocity: Point
    end: Point
    bounds: Bounds
    magnetic: boolean
    fallback: TriggerCorner
  }): TriggerCorner | null
  ```
  - `touchedEdge` returns `left` when `box.left <= 0`, then `right`, `top`, `bottom` in that order.
  - `panelBeside` places the panel at `side` with the 8 px gap, lined up with the launcher's outer edge. Its size is
    clamped to the window less 16 px on each side. Then it is moved inside the 16 px gutter.
- Produces, in `shell/launcher/place/place.drag.ts`:
  ```ts
  export type Drag = {
    from: 'launcher' | 'tab' | 'header' | 'foot'
    start: Point
    grab: Point
    box: Box
    launcher: Point
    panel: Point | null
    moved: boolean
    broke: boolean
    snoozed: TriggerCorner | null
    velocity: Point
    last: {x: number; y: number; t: number}
  }
  export function startDrag(input: {
    from: Drag['from']
    point: Point
    t: number
    launcher: Box
    panel: Box | null
  }): Drag
  export function moveDrag(input: {
    drag: Drag
    point: Point
    t: number
    value: Place
    viewport: Size
    launcher: Size
    panel: Size
  }): Drag
  export function hotEdge(input: {drag: Drag; viewport: Size; dockAllowed: boolean}): TriggerEdge | null
  export function hotCorner(input: {
    drag: Drag
    viewport: Size
    launcher: Size
    magnetic: boolean
  }): TriggerCorner | null
  export function releasePlace(input: {
    drag: Drag
    value: Place
    viewport: Size
    launcher: Size
    open: boolean
    dockAllowed: boolean
    magnetic: boolean
    t: number
  }): {value: Place; path: Point[]}
  ```
  The rules, all from the spec's "The drag", "Hot targets" and "Release":
  - `moveDrag` with `from: 'tab'` puts the launcher's centre under the pointer.
  - `from: 'header'` or `'foot'` on a `Docked` value is the spring until 80 px. At 80 px, `broke` turns on and the
    box becomes `panelBeside`/`launcherBeside` at `home.side` with the stored `panel` size, re-grabbed.
  - Otherwise the box is the pointer less `grab`, clamped inside `[0, viewport]`.
  - `path` is empty unless the release throws.
- Produces, in `shell/launcher/place/place.types.ts`:
  ```ts
  interface PlaceProps {
    id?: string
    ids?: {root?: string; launcher?: string; tab?: string; panel?: string}
    getRootNode?: () => ShadowRoot | Document | Node
    value?: Place
    defaultValue?: Place
    onValueChange?: (details: {value: Place}) => void
    onValueChangeEnd?: (details: {value: Place}) => void
    open?: boolean
    onOpenChange?: (details: {open: boolean}) => void
    seed: Place
    dockAllowed: boolean
    magnetic: boolean
    viewport: Size
    panelSize: Size
  }
  interface PlaceSchema {
    props: PlaceProps
    context: {value: Place; drag: Drag | null; launcherSize: Size}
    state: 'idle' | 'dragging' | 'dragging.moving' | 'dragging.cornered'
  }
  interface PlaceApi<T extends PropTypes = PropTypes> {
    value: Place
    open: boolean
    dragging: boolean
    drag: Drag | null
    hotEdge: TriggerEdge | null
    hotCorner: TriggerCorner | null
    launcherSize: Size
    dock(edge: TriggerEdge): void
    float(): void
    moveTo(at: Point): void
    pin(corner: TriggerCorner): void
    setOpen(open: boolean): void
    setValue(place: unknown): void
    reset(): void
    getRootProps(): T['element']
    getLauncherProps(): T['element']
    getTabProps(): T['button']
    getDragHandleProps(input: {from: 'header' | 'foot'}): T['element']
    getMarkProps(): T['element']
  }
  ```
  - The machine's states, effects and actions are exactly the spec's state chart. Event names: `POINTER_DOWN`,
    `POINTER_MOVE`, `POINTER_UP`, `ESCAPE`, `HOLD`, `LAUNCHER.RESIZE`, `VALUE.SET`, `NUDGE`, `PIN` and `RESET`.
  - The value bindable is `{defaultValue: prop('defaultValue') ?? prop('seed'), value: prop('value'), isEqual:
    es-toolkit isEqual, onChange: value => prop('onValueChange')?.({value})}`. `invokeOnValueChangeEnd` calls
    `prop('onValueChangeEnd')?.({value})`.
  - `setOpen` calls `prop('onOpenChange')?.({open})`. `open` reads `prop('open')`. `setValue` parses with `PlaceSchema`
    and sends `VALUE.SET` only when the parse succeeds, as select's `setValue` sets its held value.
  - `place.props.ts` lists every key of `PlaceProps`. The kit's `useMachine` finds `value`, `open` and their
    callbacks there.
- Produces, in `shell/launcher/place-runner.ts`:
  ```ts
  export function createPlace(options: {
    stored: {value: Accessor<Place>; save: (place: Place) => void}
    seed: Place
    open: Accessor<boolean>
    setOpen: (open: boolean) => void
    dockAllowed: Accessor<boolean>
    magnetic: Accessor<boolean>
    sizes: Accessor<{viewport: Size; panel: Size; sheet: number; dockWidth: number; dockHeight: number; phone: boolean}>
  }): {api: Accessor<PlaceApi>; boxes: Accessor<Boxes>}
  ```
  - It calls `useMachine({machine: place, props, agent: {actions: ['dock', 'float', 'moveTo', 'pin', 'setOpen',
    'setValue', 'reset']}})`.
  - `boxes` is `createMemo(() => layoutBoxes({value: api().value, drag: api().drag, launcher:
    api().launcherSize, open: options.open(), ...options.sizes(), dockAllowed: options.dockAllowed(), rem}))`.
- Produces, in `shell/launcher/boxes.ts`:

  ```ts
  export type PartBox = {box: Box; shown: boolean}
  export type Boxes = {
    launcher: PartBox & {foot: boolean}
    panel: PartBox & {side: Side}
    tab: (PartBox & {edge: TriggerEdge}) | null
  }
  export function layoutBoxes(input: {
    value: Place
    drag: Drag | null
    open: boolean
    viewport: Size
    launcher: Size
    panel: Size
    sheet: number
    dockWidth: number
    dockHeight: number
    phone: boolean
    dockAllowed: boolean
    rem: number
  }): Boxes
  ```

- [ ] **Step 1: Change the journeys to the new behaviour.** Use viewport 1280×800, `SETTINGS`, `placedEngine(SIZE)`
      (panel 500×600, launcher 52×52). All steps go in existing tests.
  - In `launcher-place.e2e`, "docking on every edge…":
    - **The first dock:** `dragTo(launcher, {x: 0, y: 400})`, then `LEFT_TAB`.
    - **No zone, first:** from the start, `pressAndMove(launcher, {x: 60, y: 400})`. While the pointer is still
      down, the launcher's box is `{left: 34, top: 374, width: 52, height: 52}` and no edge is marked. Then
      `letGo()`: there is no "Show conciv launcher" button and the panel is closed. The release may throw, so do
      not check the box after it.
    - **Omri's bug:** a drag cannot leave the tab that low any more, because a release there is in the bottom-left
      hot corner and pins it. So the step starts from a saved place:
      - `cleanup()`, then mount with `'launcher-spot'` set to `{kind: 'docked', edge: 'left', tab: 100, home:
        {kind: 'floating', spot: {kind: 'corner', corner: 'bottom-right'}, side: {vertical: 'above',
        horizontal: 'right'}}}`. The tab box is `{left: 0, top: 748, width: 18, height: 44}`;
      - `pressAndMove(tab, {x: 200, y: 760})`, then `letGo()`: no tab, and the launcher is at
        `{left: 174, top: 732}`.
    - **The panel keeps its size:**
      - with the panel open and floating at bottom-right, its box is `{left: 764, top: 124, width: 500,
        height: 600}`;
      - press the launcher at its centre (1238, 758) and move to (1238, 658), then `letGo()`. The panel's box is
        `{left: 764, top: 24, width: 500, height: 600}` and stays so after the release;
      - press the panel header at (1044, 52) and move to (600, 0). That point is in the toolbar's empty `TOOLBAR_FILL` span, 280 px in from the panel's left and 28 px below its top. It is clear of:
        - the `n` resize trigger, the panel's top 8 px;
        - the lights and buttons, which end about 186 px in;
        - the history buttons, which start about 390 px in.

        The panel's top reaches 0, so it touches the top edge: the top edge is touched. Release: the panel's
        box is the top drawer `{left: 0, top: 0, width: 1280, height: 400}`.
    - **Review Focus 5:**
      - back to Floating with the menu: the panel's box is `{left: 764, top: 24, width: 500, height: 600}`;
      - press the header at (1044, 52) and move to (1044, 400). The launcher and panel together are 660 tall, so they
        stop with the launcher's bottom at 800;
      - move to (1044, 72), then let go. The launcher's top is 652, 80 px above its bottom bound of 732, so it is
        outside the 72 px bottom-right snap zone and does not pin. (At (1044, 112) its top would be 692, inside the
        zone, and the release would pin bottom-right.) The panel's box is `{left: 764, top: 44, width: 500,
        height: 600}`, and after a close there is no "Show conciv launcher".
    - The existing spring-pull steps (`{left: 10, top: 10}` after a 30 px pull) and the break-out step stay as they
      are.
  - In `shell.e2e`, the floating test:
    - **Review Focus 2:** drag the closed launcher 100 px left and let go; no `dialog` "conciv chat agent" is
      open.
    - **Review Focus 3:** render `<p>The host page text</p>` and drag the launcher across it; then
      `document.getSelection()?.toString()` is `''`.
    - **Review Focus 1:** with the launcher pinned bottom-right (Shift and ArrowDown, then Shift and ArrowRight) and the panel open, `page.viewport(1280, 560)`. 500 would be the phone sheet: `SHEET_MEDIA_QUERY` includes `max-height: 400px + 7.5rem`. The launcher's top is 492:
      - the panel's height is 528, `top >= 16` and `bottom <= 544`;
      - clicking "Minimize conciv chat" closes it;
      - `page.viewport(1280, 800)`, then open: the height is 600.
  - In `agent.e2e`: the launcher's actions are `['dock', 'float', 'moveTo', 'pin', 'setOpen', 'setValue', 'reset']`;
    `openPanel` and `closePanel` are gone.
- [ ] **Step 2: Run them on `eb564b7ff5` and check that they fail** (orchestrator):
      `pnpm vitest run test/e2e/launcher-place.e2e.test.tsx test/e2e/shell.e2e.test.tsx test/e2e/agent.e2e.test.tsx`.
  - Expected failures:
    - the no-zone step: docked at x 60;
    - the bug step: the bottom dock;
    - the size step: height capped;
    - the agent step: the action names.
  - Record which steps passed already.
- [ ] **Step 3: Implement** the files above to the Interfaces. Keep the `drag.tsx` markup and classes. Change only:
  - where the boxes and handlers come from;
  - the marks: show when `api().hotEdge` or `api().hotCorner`.
- [ ] **Step 4: Run the package gate, `pnpm conciv-publish check-test-budget` and `pnpm lint`** (orchestrator).
      Expected: all green, and the budget at or under 138. The orchestrator reads the whole diff against the spec's
      state chart and greps the result:
  - no `transitionPlace`;
  - no `window, 'pointermove'` under `shell/launcher`;
  - no `HOT_EDGE`;
  - no `carry`;
  - no `createSignal` added.
- [ ] **Step 5: Commit** `refactor(frontend-defaults): one zag launcher machine moves the launcher and the panel, and an edge docks only when it is touched`.

### Task 2: Every resize goes through zag floating-panel

**Files:**

- Modify: `shell/panel/size.ts`.
  - One `useFloatingPanel` for the panel, `draggable: false`, `open: true`. Its `size`, `minSize` and `maxSize`
    depend on the look:
    - floating: the `panel-size` store, min 22.5 rem, max the window less 32 px;
    - drawer on the left or right: `{dockWidth, viewport height}`;
    - drawer on the top or bottom: `{viewport width, dockHeight}`;
    - sheet: `{viewport width, sheet px}`.
  - `onSizeChange` sets that look's store and `onSizeChangeEnd` saves it.
  - One `resizeByKey({axis, step})` serves every separator's keys.
  - Delete `sheetPress`, `startSheetDrag`, its window listeners and `room`.
- Modify: `shell/panel/dock.ts`. Delete `startDrag`, `press`, `stopDrag`, its window listeners and `resizing`.
  `size`, `minSize` and the morph parts stay for Task 3.
- Modify: `shell/panel/place.tsx`. `PanelHandles` renders `FloatingPanel.ResizeTrigger` for every look, inside
  `FloatingPanel.RootProvider`:
  - the offered axes while floating;
  - one axis on a drawer: `e` for left, `w` for right, `s` for top, `n` for bottom;
  - `n` on the sheet.

  The separator attributes (`role`, `aria-label`, `aria-value*`, `tabIndex`, keys) go on those triggers.
  `panelResizing` reads `size.api().resizing` only.

- Modify: `routes/__root.tsx`, the panel's Escape close: `onKeyDown` (about line 495), which returns early on
  `layerTookEscape || layers.anyOpen()`. It also returns early while `panelSize.api().resizing`.
- Test: `test/e2e/launcher-place.e2e.test.tsx` (the drawer), `test/e2e/shell.e2e.test.tsx` (the floating panel and
  the phone width test).

**Interfaces:**

- Consumes: Task 1's `boxes()` and `api().value`.
- Produces: `createPanelSize(...)` keeps its name and return shape, except:
  - `sheetResizing`, `startSheetDrag` and `room` are gone;
  - `resizeByKey(input: {axis: Axis; event: KeyboardEvent}): void` replaces `heightKeys`, `widthKeys`, `sheetKeys`
    and `dock.keys`.

- [ ] **Step 1: Add the journey steps.**
  - **The top drawer (`launcher-place.e2e`):** pointer-drag "Resize chat height" 40 px down; the drawer is 460.
  - **The same separator, Review Focus 3:** with `<p>The host page text</p>` rendered, the drag leaves
    `document.getSelection()?.toString()` at `''`.
  - **The floating panel (`shell.e2e`, "the panel size" test), Review Focus 4:**
    - press "Resize chat width" with the pointer, move 100 px, then press Escape: the `dialog` "conciv chat agent"
      is still visible;
    - `letGo()`.
  - **Phone width (`shell.e2e`):** pointer-drag "Resize chat sheet" 80 px up; its `aria-valuenow` grows by 80.
- [ ] **Step 2: Run them on Task 1's commit and check that they fail** (orchestrator). Expected: the Escape step
      closes the panel, and the selection step fails in a browser that selects. Record which pass already.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the package gate, the budget and lint** (orchestrator). Then grep: no `makeEventListener(window`
      in `shell/panel/`, and no `createSignal` in `size.ts` or `dock.ts`.
- [ ] **Step 5: Commit** `refactor(frontend-defaults): every panel resize goes through zag floating-panel`.

### Task 3: One morph, from computed boxes

**Files:**

- Modify: `lib/morph.ts`.
  - Replace `captureMorph`, `playMorph` and `morph` with `playMorphBetween(parts: {element: HTMLElement;
    contents: HTMLElement[]; origin: '0 0' | 'center'; from: PartBox; to: PartBox}[]): void`.
  - Keep the counter-scale of contents and the content drift.
  - The before and after boxes are arguments, never measured.
- Modify: `shell/launcher/place-runner.ts`. Add the one morph effect, `createEffect(on(boxes, (next, previous) =>
  …))`. It skips:
  - while `api().dragging`;
  - on the release that started a throw (`playThrow` owns that motion);
  - on a floating open or close where no box moved (the CSS shutter keeps it).

  Otherwise it calls `playMorphBetween`.

- Delete:
  - the router `onBeforeNavigate` capture and the `panelShown` effect in `routes/__root.tsx`;
  - `dock.ts` `arrive` and `parts`, and `drag.tsx`'s `onMount(() => props.dock.arrive(element))`;
  - in `routes/panel._authed.$sessionId.settings.advanced.lazy.tsx`, the reset's `morph({parts:
    place.dock.parts(), change: () => place.reset()})`. It becomes `place.reset()`, and the effect plays the
    morph.

  `position-menu.tsx` has no morph call.

- Create: `test/utils/frames.ts` with `recordFrames(names: string[], ms: number)`. Once per animation frame, inside
  the page, it reads each named element's `getBoundingClientRect`, `visibility` and `opacity`.
- Test: `test/e2e/shell.e2e.test.tsx`, one new test.

**Interfaces:**

- Consumes: `PartBox` and `Boxes` from Task 1.

- [ ] **Step 1: Write the failing frame check:** `describe('moving between places')`, `test('every move keeps the
  launcher, panel or tab on its path and on screen')`. Run these moves with motion on:
  1. a launcher drag-dock with the panel open to each edge in turn: left, right, top, bottom (closing and floating
     the panel between them);
  2. a close into the tab;
  3. a tab click;
  4. a drag of the open panel's header to the top edge;
  5. a close into the top tab;
  6. a top-tab click;
  7. a pull of the top drawer's header past the breakaway;
  8. a drag of the launcher to the bottom edge;
  9. a close;
  10. menu Right;
  11. menu Floating.

  For each move assert:
  - on every frame, at least one of the launcher, panel and tab is visible with opacity above 0;
  - each part shown both before and after the move is visible with opacity above 0 on every frame, and travels:
    in every dock (left, right, top, bottom; by drag or by the menu) the launcher goes from its box before the dock
    to the drawer's foot and the panel to the drawer, neither vanishing nor jumping (Omri, 2026-12-08: "the mascot just
    disappears and the widget suddenly docks; it should be the same widget moving to its place");
  - no visible launcher or panel box lies outside the rectangle spanning its before and after boxes, plus 2 px.
    Elastic undock (spec "Undocking is elastic"), in the same test:
  - on each edge's drawer in turn (left, right, top, bottom; pull away from that edge), a header pull to 40 px, sampled each frame: the drawer's offset equals `rubber(40)` (about
    17 px), and on release it returns to its docked box over several frames, every frame between the two;
  - the same pull to 120 px: at the breakaway the panel glides to its floating box under the pointer, every frame on
    the path between the stretched box and the floating box, no frame jumping;
  - a foot pull on the left drawer behaves the same;
  - on each edge's tab, a pull to 40 px stretches it out by `rubber(40)` and springs back on release.

- [ ] **Step 2: Run it on Task 2's commit** (orchestrator). Expected: FAIL on at least one move. If it passes,
      report that and keep the assertion as it is.
- [ ] **Step 3: Implement** `playMorphBetween` and the one effect, the rubber-band offset in `place.drag.ts` (replacing `PULL_RESISTANCE`; `BREAKAWAY` stays 80 and is the pointer distance), the spring home on an unbroken release, and the glide at the breakaway (the one morph played while `dragging`). Delete the old entry points.
- [ ] **Step 4: Run the package gate, and the frame test three times** (orchestrator). Expected: green every time.
- [ ] **Step 5: Commit** `refactor(frontend-defaults): one morph plays between computed boxes`.

### Task 4: The header grip goes and the Position select opens unclipped

**Files:**

- Modify: `shell/session-header.tsx`. Remove `GRIP` and its `SHEET_GRABBER_BAR` span. The header keeps its grab
  cursor.
- Modify: `settings/setting-fields.tsx`. `SelectRow`'s `Select.Root` gets `positioning={{boundary: () =>
  control?.closest('[data-settings-page]') ?? 'clippingAncestors'}}`, with `control` kept from
  `Select.Control`'s ref.
- Modify: `routes/panel._authed.$sessionId.settings.lazy.tsx`. The page's root `div` gets `data-settings-page`.
- Test: `test/e2e/settings.e2e.test.tsx`, "the general settings change the panel".

- [ ] **Step 1: Add the step.** With the panel at its default size, open the "Position" combobox. Every option's
      box lies inside the `dialog` "conciv chat agent"'s box.
- [ ] **Step 2: Run it on Task 3's commit and check that it fails** (orchestrator).
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the package gate** (orchestrator).
- [ ] **Step 5: Commit** `fix(frontend-defaults): the session header drops the grip and the Position select opens inside the settings page`.

### Task 5: Docs and acceptance

**Files:**

- Modify: `shell/README.md` and the `shell/launcher` and `shell/panel` lines in `lib/README.md`. Describe:
  - `place.ts`;
  - the `place/` package and its state chart;
  - `place.drag.ts`, `boxes.ts` and `place-runner.ts`;
  - floating-panel for every resize.

  Drop `place.rules.ts`.

- Modify (orchestrator, not the subagent): the spec's "Files" section in `docs/specs/panel-drag-and-dock.md`.

- [ ] **Step 1:** Update the READMEs, run `pnpm format:fix` and the fallow audit, then commit
      `docs(frontend-defaults): the shell README describes the launcher machine`.
- [ ] **Step 2 (orchestrator):** Build the preview and play every acceptance flow in the spec's "Tests" section, in
      Firefox first, then Chromium. Use motion on, record each flow, and check each open and close frame by frame every
      20 ms. Include:
  - a resize of every look over page text, and a launcher drag over page text, in Firefox;
  - a header drag to each of the four edges.

  Only then show Omri.
