# Panel drag and dock: port the preview-branches toolbar

## Goal

The widget's panel moves by its header, resizes from its free corner as well as its free sides, and docks to the
left or right edge of the window. The behaviour is the one Omri built for the preview-branches toolbar; this spec ports
that code into `@internal/frontend-defaults` and removes every piece of the current launcher and panel placement code,
so no old path is left.

## Source

The preview-branches toolbar, newest copy (backup of 2026-10-31):

`/Volumes/Samsung_X5_p2/mac_latest_web/backup-2026-10-31/repositories/mono/mono-staff-enrollment-v3-cepa/packages/preview-branches/preview-branches-toolbar/src`

| file                         | what it holds                                                                                                                                                       |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `host/shell/pill/spot.ts`    | trigger constants and pure helpers (from TanStack Devtools' trigger), the stored spot, pinned corner, tucked edge, side dock, footer mode, edge tab style, hot side |
| `host/shell/pill/gesture.ts` | press, drag, carry, throw, Escape undo, release (dock, tuck, pin, throw)                                                                                            |
| `host/shell/pill/drag.tsx`   | `createPillDrag` (the drag other handles share), `DraggablePill` (the pill element, edge tab, hot corner and dock marks, dock press, keyboard nudge)                |
| `host/shell/panel/size.ts`   | panel size and place beside the pill, carried side and height, Ark `useFloatingPanel` resize math, offered resize axes                                              |
| `host/shell/panel/dock.ts`   | side dock: stored side and width, docked box, width drag and keys, morph parts                                                                                      |
| `host/shell/panel/panel.tsx` | panel shell: place style, resize triggers, dock handle, header drag, position menu                                                                                  |
| `ui/morph/morph.ts`          | FLIP layout animation, transforms only                                                                                                                              |
| `host/layout/layout.ts`      | `LayoutHost`: viewport, narrow, pill box, side                                                                                                                      |

## Decisions (Omri, 2026-12-06)

- Port the preview code, do not extend `draggable-position.ts`.
- Raw `createSignal` is allowed in the ported files (maintainer sign-off on the house rule).
- Footer mode is ported: docked and open, the launcher (mascot) is the docked panel's foot.
- All four edges dock (Omri, 2026-12-07, superseding the top and bottom tuck): see "Every edge is a drawer".
- Our keyboard separators stay beside Ark's pointer-only resize triggers.
- Everything the preview does is ported; nothing is dropped. That includes the phone bottom sheet with its grabber
  (drag and keys, default 70 % of the window, the pill floating over its bottom), the whole `LayoutHost` (held,
  input mode, typing, visibility, fonts) and Alt+M magnetic saved per user.
- All of it is saved per browser with conciv's store API, `Persist.global` (Omri, 2026-12-07): the preview's
  `Store.browser`, so it works before sign-in. See Saved state.
- The resize triggers come from a new `FloatingPanel` in `@conciv/ui-kit-system` (Omri, 2026-12-07). See
  FloatingPanel in ui-kit-system.
- Panel limits follow the preview (Omri, 2026-12-07): no collapse-to-close on a resize drag, and the preview's
  minimum, 22.5rem each way (`PANEL_SIZES.narrow`). Both are one switch each, in one place in `shell/panel/size.ts`:
  a `PANEL_MIN` size and a `COLLAPSE_BELOW` value that is `null` (off) by default; setting it to a px height makes a
  resize drag below it close the panel, as `collapseAt: 140` did. The default size stays conciv's (500 wide, height
  as `panel-edges.tsx` today).
- The preview's position menu is ported: a "Panel position" button in the session header, hidden at phone width
  and under `surface: 'dock'`, opening a radio menu Floating / Top / Bottom / Left / Right that docks or undocks
  with the morph. It is
  the keyboard path to docking and shows that docking exists.

## Behaviour

### Floating

- The launcher drags as today (4 px threshold, hot corners that pin, 2 s hold snoozes a corner, Shift or Alt+M
  magnetic, throw with friction and bounce, Escape puts it back). The panel follows it.
- The panel opens away from the launcher toward the larger free space vertically, and toward the window's centre
  horizontally (`sideOf`), lined up with the launcher's outer edge, 8 px gap, 16 px window gutter.
- The panel follows the launcher only when the launcher's lined-up corner moves, not when its size changes (a label
  appearing) (`sameCorner`). The spot places the mascot (52 × 52), and a label grows the launcher toward the
  window's centre, so the launcher's outer edge, the one the panel lines up with, never moves when a label appears
  or goes (Fable, 2026-12-08). A panel that sits to the launcher's left or right (it fits neither above nor below)
  moves away from a growing label: the panel never covers the launcher, and that rule wins.
- Header drag: a press on the session header's empty space (not `button, a, input, [role=button], [data-no-drag]`)
  starts the launcher's own drag carrying the panel 1:1. The panel goes up to the window's edge; when it touches an
  edge, that edge's mark shows and a release there docks, open, exactly as a launcher drag to that edge does (Omri,
  2026-12-08). The mark shows if and only if a release there would dock. No
  throw on release; the release does what a launcher release does at that spot. Dragging never resizes the panel
  (Omri, 2026-12-08): it keeps its size during and after the drag, and the grabbed point stays under the pointer.
  Where it does not fit, it is moved back inside the gutter, never shrunk. Nothing from the drag is kept after the
  release.
- Carried part flips (Omri, 2026-12-08): in any drag that carries the open panel, the part you hold keeps going to the
  window's edge; the part it carries never blocks it. When the carried part reaches an edge and the held part could
  still move that way, the carried part moves to the held part's other side on that axis, gliding there, and the held
  part keeps following the pointer:
  - Held launcher (launcher or foot drag), panel above or below it: a vertical block swaps above and below; a
    horizontal block swaps the panel's alignment from the launcher's left edge to its right edge, or back.
  - Held launcher, panel to its left or right: a horizontal block swaps the panel to the launcher's other side; a
    vertical block swaps the panel's alignment from the launcher's top edge to its bottom edge, or back.
  - Held panel (header drag): the launcher flips the same way around the panel, so the panel reaches the edge.
  - A flip happens only where the flipped arrangement fits inside the gutter; otherwise the drag stops at the edge as
    today. It flips back only once the carried part has room on its first side again, never back and forth while
    the pointer jitters at one spot.
  - The release keeps the flipped arrangement: the floating value's `side` is the arrangement shown at the release,
    and the layout after the release is exactly the layout the drag showed, with no jump. Repeated drops into the same
    edge never creep the widget a few px at a time.
- Resize handles straddle the panel's border, 6 px outside and 6 px inside, corners 20 px square, outside the panel's
  rounded clip so the whole area takes the pointer (Omri, 2026-12-08: "I can barely catch the resize corners"). A
  drawer's separator is the same 12 px.
- Handles are never filled (Omri, 2026-12-08: the solid hover square and bar are not shippable). The panel's rulers
  show the handle instead: the perforation ticks (`bg-perforation-x`, `bg-perforation-y`, every 12 px) run along the
  inner side of each edge that resizes now, not always the top and the left: the floating card's free top or bottom
  and free left or right, a drawer's page-side edge. Hover on a side handle, focus-visible on its separator, or a
  drag of it lights that edge's ruler: its ticks turn the panel's text colour (`chat-text`, Omri, 2026-12-08: not the accent blue) and grow longer. The corner handle lights both
  rulers. The lit ruler is the separator's focus indicator, so no separate focus ring. Under reduced motion the
  change is instant. The phone sheet keeps its grabber and gets no ruler.
- The rulers are graduated like a real ruler (Omri, 2026-12-08): a 1 px tick every 12 px, and every 5th tick (every
  60 px) about twice as long. Lit, every tick grows by the same ratio, so the major ticks stay the longer ones, and
  the colour and the length still transition together both ways. The same element and the same lines at rest and lit.
- Resize: only the free edges, the side away from the launcher and the top or bottom away from it, and the corner
  between them, each offered only while it can move. Hit areas 8 px for sides, 14 px for the corner, invisible.
  Double-click a handle resets the size. The size is the stored size, clamped only to the window less the gutter;
  moving the launcher never changes it (Omri, 2026-12-08).
- Keyboard: the two free sides keep focusable separators ("Resize chat height", "Resize chat width") with arrow keys,
  writing the same stored size as the pointer handles. The corner is pointer only.

### Side dock

- During a drag an edge is hot only when the dragged launcher reaches it: dragged to the edge of the window. There is
  no distance zone (Omri, 2026-12-08: "it should dock wherever I dragged to the edge and released"). A strip the
  drawer's size marks the hot edge.
- Release on a hot side docks: the panel is fixed, full height on that side, stored width (default 500, min 12 rem,
  max 90 % of the window), over the page. The launcher's floating spot stays at the drag start. Float to dock and back
  play the morph.
- Docked and closed: the ">" edge tab; see "Docked: the edge tab and its motion" below.
- Docked and open: the launcher is the panel's foot, the panel's width along its bottom; the panel keeps its height
  clear.
- Docked: one separator on the page-side edge, "Resize chat width", arrows 10 px, lit on hover and focus.
- Docked, on any of the four edges: a double-click on that separator (the drag border) closes the panel, with the
  docked close motion (Omri, 2026-12-08). Floating, a double-click on a resize handle still resets the size; the
  phone sheet's grabber still resets the sheet.
- Docked, on any of the four edges: dragging the separator below the drawer's minimum (12rem, `DOCK_MIN_REM`)
  closes the panel, the way TanStack Devtools does below `PANEL_CLOSE_THRESHOLD` (`@tanstack/devtools` 0.17.0,
  `updateHeight`: `isOpen = height >= threshold` on every move) (Omri, 2026-12-09). The close is live: the moment
  the dragged length crosses below the minimum the panel closes with the docked close motion, and dragging back
  above it in the same press opens it again; releasing below it leaves it closed. The threshold is the minimum, as
  theirs is: arrow keys stop at the minimum and never close. Unlike theirs (which reopens at the tiny dragged
  height), the stored drawer size stays the one from before the press, so the tab reopens it at that size. The
  floating panel keeps no collapse-to-close (`COLLAPSE_BELOW` stays `null`).
- A press on any resize handle, floating, docked or sheet, cancels its `pointerdown`, so the browser starts no native
  drag or text selection from it. Without that, once the edge moves off the press point, Chromium starts a native
  drag of whatever host content is now under it (a link, an image), fires `pointercancel` and the resize stops after
  its first move (found on the right drawer over the starter's links, 2026-12-09).
- A press on the docked panel's header or foot dragged past the threshold undocks the same way.
- At phone width a docked place opens as the bottom sheet; under `surface: 'dock'` or with no launcher shown, no
  edge docks.

### Docked: the edge tab and its motion (Omri, 2026-12-07)

Rebuilt in one change from `1b0b6323bc`. It replaces the attempts in 18e49144c4..7dfaf3817f, which are dropped.

Where things are:

- A release on a hot edge docks (see "Side dock" for when an edge is hot). Docking never opens or closes the panel: closed stays closed, open stays open.
- The ">" tab of a docked, closed panel sits on that edge at the height where the launcher was released, clamped by
  the tab's padding. That height is saved as a percent in the place value (`tab`, see "One value, no impossible
  states"). Docking from the Position menu or setting clears it, and the tab then uses the launcher's current height.
- The launcher's floating spot stays where the drag began. Going back to floating (the menu, the setting, or a pull)
  puts the launcher there, and the panel opens at its stored size, exactly as before the dock.
- Docked and open: the launcher is the panel's foot, at the bottom, and only the mascot is a button. The rest of the
  foot is a drag handle with the spring pull. The tooltip sits above the mascot.
- The tab:
  - a click opens the panel docked
  - a press and drag past the threshold pulls it off the edge with the launcher under the pointer, and clears the dock
  - after a close, focus goes to the tab
- A reload keeps the same side, tab height and open state.

Motion. Reduced motion makes all of it instant. Every motion uses `--chat-duration-slow` and `--chat-ease-in-out`.

- Close while docked:
  - the panel and its foot shrink toward the tab's spot
  - meanwhile the tab slides in from outside the window through its edge
  - the two arrive together
- Open from the tab: the reverse. The tab slides out through its edge, and the panel and its foot grow from the tab's
  spot into the docked box.
- Drag-dock with the panel closed: the launcher shrinks into the tab's spot under the finger, while the tab slides in
  from the edge.
- Drag-dock with the panel open: the existing float-to-dock morph.
- Reload while docked and closed: the tab slides in from the edge.
- Floating open and close are unchanged from `1b0b6323bc`.
- From the first frame of an open or a close to its last, the panel or the tab is always on screen. No blank frame.

Acceptance: before Omri sees it, I play every flow below in Firefox and Chromium with motion on, and record it. Each
open and close is checked frame by frame, every 20 ms.

1. Panel closed and floating: drag the mascot to the left strip and release inside the window at y 400. The tab is at
   400 and the panel stays closed. Do the same on the right, then the same with the release past the edge.
2. Panel open and floating: drag the mascot to the left strip. The panel docks open, with the foot at the bottom.
   Close it: the panel shrinks into the tab at the drop height.
3. Click the tab: the panel grows out of it, docked. Close it again: the tab returns at the same height.
4. Position menu Left, then Right: the tab sits at the mascot's height. Floating: the launcher and panel are back at
   their pre-dock spot and size.
5. Reload while docked and closed, then while docked and open.
6. Drag the tab off the edge: the panel floats with the launcher under the pointer.
7. The header pull and the foot pull still spring back on a short pull and break out on a long one.
8. Unchanged: the phone sheet, Reset. The top and bottom edges dock as drawers (see "Every edge is a drawer").

### Unchanged

- Phone width: the preview's bottom sheet replaces ours (see Decisions).
- `surface: 'dock'`: the panel fills its host container, no handles, no drag.
- `modal.position` (host config) seeds the first spot: a corner pins it, `middle-left` and `middle-right` seed a free
  spot at 0 % or 100 % across, 50 % down.
- The launcher's content, names and roles ("Open conciv chat", "Minimize conciv chat", "Show conciv launcher").

## Position machine (Omri, 2026-12-07)

Replaces how the launcher's place is held today. The bugs Omri found came from six partial copies of one fact: the
live coords (`spot.ts:156`), the saved spot with a seed fallback (`spot.ts:13-17`, `:153`), the dock store
(`dock.ts:42-49`), the launcher box mirrored for the panel (`spot.ts:157-163`), `footer` (`spot.ts:184-190`) and
`stowed` (`drag.tsx:39`). Four animation entry points measure the DOM at different moments (`__root.tsx:321-336`,
`drag.tsx:222`, `drag.tsx:267`, `dock.ts:86`). A tuck unmounts the launcher (`drag.tsx:410`), so a closing panel
loses its anchor and falls back to the bottom-right (`size.ts:68`). Frames confirmed it.

### Every edge is a drawer (Omri, 2026-12-07)

Top and bottom dock the same way left and right do. There is no tuck. This replaces the "top and bottom tuck" in
Decisions and Behaviour.

- **Hot edge:** the same rule on all four edges: an edge docks only when the launcher is dragged to it and released
  there. No distance zone. A hot corner wins in a corner.
- **Size:** a top or bottom drawer is full width, at the stored `dock-height` (a new store, `{height}` px). The
  default is 400, the minimum 12 rem, the maximum 90 % of the window. Left and right keep `dock-width`.
- **Resize:** one separator on the drawer's page-side edge. "Resize chat width" for left and right, "Resize chat
  height" for top and bottom. Arrows move it 10 px.
- **Foot:** open, the launcher is the drawer's foot along its bottom, the same as on the sides.
- **Tab:** closed, the tab sits on the edge at the saved percent: 44 × 18 on top and bottom, 18 × 44 on left and
  right. A click opens the drawer out of the tab, and a close shrinks it back into the tab. Pulling the tab off the
  edge floats the launcher under the pointer.
- **Header pull:** the spring pull and the 80 px breakaway work on every edge.
- **Position menu and settings:** both list five options, in this order: Floating, Top, Bottom, Left, Right.

### One value, no impossible states (Omri, 2026-12-08)

The launcher's place is one value of one type. Each variant carries exactly what a settled place needs:

```ts
type Side = {vertical: 'above' | 'below'; horizontal: 'left' | 'right'}
type Spot = {kind: 'point'; x: number; y: number} | {kind: 'corner'; corner: TriggerCorner}
type Floating = {kind: 'floating'; spot: Spot; side: Side}
type Docked = {kind: 'docked'; edge: TriggerEdge; tab: number; home: Floating}
type Place = Floating | Docked
```

- `spot` is a percent of the launcher's bounds, or a pinned corner. `tab` is a percent along the edge. `home` is the
  floating place a dock returns to: the place the launcher had when the drag that docked it began.
- `side` is where the open panel sits beside the launcher. A drag of the closed launcher sets it from the launcher's
  quadrant on release. A drag that carries the open panel keeps it, so the panel is where it was dropped and never
  jumps sides. This replaces `Carry` kept in `idle`, which was the impossible leftover (`place.ts:28` at
  `eb564b7ff5`).
- A drag is not a place. It lives in the machine's `drag` context only while the machine is in `dragging`: set by
  the `POINTER_DOWN` transition, cleared on entering `idle`. This is zag's splitter pattern (`setDraggingState` on
  `POINTER_DOWN`, `clearDraggingState` in `idle.entry`, `@zag-js/splitter` `splitter.machine.mjs`). The place
  changes only on release, so Escape is "go to `idle` with no change" and nothing restores anything.
- At phone width a docked place keeps its tab on its edge while closed and opens as the bottom sheet. The value is
  not rewritten, so the drawer comes back when the window widens. Under `surface: 'dock'`, or with no launcher
  shown, nothing docks.
- Not places, and they stay their own stores: panel size, sheet height, dock width, dock height, magnetic. Whether
  the panel is open lives only in the router (`?open`, Back undoes it).

### Two zag machines, each used the way zag uses it (Omri, 2026-12-08)

- **Moving** is one house zag machine, the launcher's (below). It moves the launcher, and the open panel with it,
  from every handle: the launcher, the edge tab, the panel header and the docked foot.
- **Resizing** is zag's floating-panel through the kit's `useFloatingPanel` (`ui-kit-system/src/floating-panel.tsx`),
  for every resize: the floating panel's free sides and corner, the drawer's page-side edge and the phone sheet.
  `draggable: false`. Its `resizing` state, `trackPointerMove` effect, `setSizeFromDrag` clamp and `ESCAPE` →
  `restoreSize` (`@zag-js/floating-panel` `floating-panel.machine.mjs`) replace the hand-written drags in
  `panel/dock.ts` and `panel/size.ts`.
- floating-panel's own drag is not used for the header. It moves only the panel and has no dock, so a header drag
  through it would need a second release path. One machine moves; one resizes.

### The launcher machine: a zag package the agent can drive

A zag package in `frontend-defaults/src/shell/launcher/place/`, laid out file for file like the kit's
`ui-kit-system/src/machines/button/` (anatomy, dom, machine, connect, props, types, and an index that re-exports
them). It is driven by the kit's `useMachine` from `@conciv/ui-kit-system/agent` with an agent key. Nothing is added
to a `ui-kit-*` package.

**Controlled keys.** The kit's `useMachine` controls only `open`, `value` and `checked`, plus a primitive's held keys,
each paired with `on<Key>Change`, and commits on `on<Key>ChangeEnd` (`agent/use-machine.ts`, `defaultControlled`,
`ownCommitName`). So:

- `value: Place`, `defaultValue`, `onValueChange`, `onValueChangeEnd`. The `launcher-spot` store is `value`, and
  `onValueChangeEnd` saves it.
- `open`, `onOpenChange`. `open` reads the router; `onOpenChange` navigates. The machine never keeps a copy.

`place`/`onPlaceChange` and `onOpenRequest`/`onCloseRequest` are gone: they bypassed the kit.

**States** (no others):

```
idle        entry: clearDrag
            POINTER_DOWN  -> dragging   actions: cancelThrow, setDrag
            VALUE.SET, NUDGE, PIN, RESET   actions: set the value, invokeOnValueChangeEnd
dragging    effects: trackPointerMove, trackEscape     initial: moving
  moving    POINTER_MOVE  actions: moveDrag; -> cornered when the launcher is in a hot corner
  cornered  effects: waitForHold
            POINTER_MOVE  actions: moveDrag; -> moving when it leaves that corner
            HOLD          actions: snoozeCorner; -> moving
            POINTER_UP    -> idle       actions: release, invokeOnValueChangeEnd, playThrow, suppressClick
            ESCAPE        -> idle
root        effects: trackLauncherSize     LAUNCHER.RESIZE  actions: setLauncherSize
```

- `trackPointerMove` is dom-query's (`pointer-move.mjs`), as splitter, slider and floating-panel use it: document
  `pointermove`, `pointerup`, `pointercancel` and `contextmenu`, and `disableTextSelection` while it runs. That last
  part is the Firefox text-selection bug.
- `waitForHold` is the 2 s hot-corner hold as an effect, the way splitter's `hover:temp` waits with `waitForHoverDelay`.
- `trackEscape` listens for Escape on the document in the capture phase while dragging and sends `ESCAPE`.
- `trackLauncherSize` observes the launcher element with dom-query's `resizeObserverBorderBox`, as splitter's
  `trackRootResize` does. It is the launcher's untransformed size, so a press scale or a morph never skews it. It
  replaces `__root.tsx`'s raw `createSignal` and `ResizeObserver`.
- `setDrag` reads the launcher's and the panel's boxes from the DOM at the press, untransformed (`offsetLeft`,
  `offsetTop`, `offsetWidth`, `offsetHeight`), as splitter's `setDraggingState` reads the handle's rect. The machine
  never calls the layout, and the layout never calls the machine.

**The drag** (context, `null` in `idle`):

```ts
type Drag = {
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
```

- `box` is what moves: the launcher alone, or the launcher and the open panel together. `launcher` and `panel` are
  their offsets inside it. `grab` is the pressed point inside `box`, so the grabbed point stays under the pointer.
- Floating, a move puts `box` at the pointer less `grab`, clamped inside the window. Its size never changes. Where
  it does not fit, it stops at the window's edge.
- **Undocking is elastic (Omri, 2026-12-08).** A pull on a docked drawer's header or foot, or on a docked tab,
  follows the pointer with rubber-band resistance: the pulled part moves `rubber(d) = (1 - 1 / (0.55 * d / 80 + 1)) *
  80` px along the pointer's direction, where `d` is the pointer's distance from `start`, so it strains ever harder
  (at d = 80 it has moved about 28 px). Let go before the breakaway and it springs home: a spring animation from where
  it was to its docked box, not a jump. At d = 80 it breaks free: `broke` turns on, `box` becomes the floating
  launcher and panel at `home`'s side and the stored size (a tab pull: the launcher alone, its centre under the
  pointer), `grab` is re-read so the grabbed point is still under the pointer, and the parts glide from their
  stretched boxes to the new ones (the one morph that plays during a drag) instead of jumping. After that they
  follow the pointer 1:1.
- **The drawer bends like a rubber band held at both ends (Omri, 2026-12-08: "it should bend the panel … like a
  rubber band"; corrected the same day with a drawing: the edge you grab bends, held at the window's corners).** A
  pull on a drawer's header or foot bends the whole drawer as one band. Its two ends stay pinned where the docked
  edge meets the window's corners, and the part under the grab point follows the pointer:
  - Every slice of the drawer across the docked edge moves toward the pointer by `bow(along)`: `rubber(d)` (the pull
    direction's component across the edge) at the grab point's position along the edge, falling smoothly to zero at
    both ends of the edge. Pulling along the edge moves the peak with the pointer.
  - So both long edges of the drawer curve in parallel: the docked edge leaves the window's edge in a smooth dip
    under the grab point (the page shows in the gap), and the page-side edge bows by the same amount. A top drawer
    pulled down from its header dips its top edge toward the pointer, exactly as a rubber band pulled in its middle.
  - One physics on all four edges, only the axis turns (Omri, 2026-12-08): the same `bow(along)`, the same pins at
    the two ends of the docked edge, the same spring and breakaway. Top: the band runs left to right and dips down.
    Bottom: it dips up. Left: it runs top to bottom and bows right. Right: it bows left. One function computes the
    warp for every edge from the edge alone; no edge has its own branch of the math.
  - It is the real panel element warped, content included, not a copy or an overlay; the border, the rulers and the
    launcher in the foot ride the same warp. Focus, scroll and hit-testing stay on the real element.
  - Let go before the breakaway and the band springs flat with the same spring as today, one overshoot and settle.
  - At the breakaway the band snaps: the panel comes free and glides to the floating box under the pointer as
    today, and nothing is left bent.
  - A docked tab pull keeps the rigid rubber move; a tab has no band to bend.
  - Under reduced motion the pull shows no bend (the drawer stays still) and the breakaway is instant.
  - The band is one pure calculation in one module (Omri, 2026-12-08: "no extra states, no extra mess, a simple
    calculation kept in one place"): the bend is derived from the running drag, never stored. The machine gains no
    state, event, context value, effect or action for it. The band's depth is one spring value
    (`@solid-primitives/spring`'s `createSpring`, Omri, 2026-12-08): its target is `rubber(d)` while the pull runs and 0
    after it, so the spring back flat (one overshoot, settle) is that value going home. The warp is shown while the
    value is not 0. Nothing else keeps the bend alive after the release.
- `moved` turns on past the 4 px threshold. Under it nothing moves.

**Hot targets are computed, never stored** (the connect computes them for the marks; `release` computes them the
same way):

- **Edge:** in a launcher, tab or foot drag an edge is hot when the launcher's own box touches it; the panel it
  carries never makes an edge hot, so an open panel stopping at an edge does not dock. Only a header drag tests the
  carried panel's box (Omri, 2026-12-08). No distance zone. Not while `dockAllowed` is off.
- **Corner:** the launcher within 72 px of a corner of its bounds, unless that corner is `snoozed`; with Shift or
  magnetic, the corner the drag points to (main's `directionCorner`). A hot corner wins over a hot edge.
- The mark shows if and only if a release there would do what it marks.

**Release** (`release`, then `invokeOnValueChangeEnd`):

| the drag                            | the new value                                                                                                                                                                     |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| not `moved`                         | unchanged: it was a click                                                                                                                                                         |
| docked, header or foot, not `broke` | unchanged: the drawer springs back                                                                                                                                                |
| a hot edge                          | `docked{edge, tab: the launcher centre's percent along that edge, clamped by the tab padding, home}`; `home` is the start value if it was floating, else the start value's `home` |
| a hot corner                        | `floating{spot: corner, side}`                                                                                                                                                    |
| anywhere else                       | `floating{spot: the launcher's point clamped into its bounds, side}`                                                                                                              |

`side` is the start's side when the drag carried the open panel. Otherwise it is the launcher's quadrant at the
release.

**Throw.** Only from the launcher, with the panel closed, and only when the last move was within 50 ms. The end is
main's `throwPath` (`lib/draggable-physics.ts` at `63e18c4378`: friction 0.95, restitution 0.5, min speed 0.1 px per
frame, 600 frames at most) from the resting point with the release velocity; it ends pinned when it ends in a corner
(main's `thrownCorner`). The value is set to the end at once and committed. `playThrow` plays the path as one
`element.animate` on the launcher, as main's `settle` does, and `cancelThrow` cancels it on the next press. There is
no throwing state and no frame events.

**Click after a drag.** A release after a `moved` drag does not also click: `suppressClick` swallows the next click
on the launcher or the tab in the capture phase and stops swallowing on the next frame.

**Keys.** On the launcher, an arrow nudges it 16 px (`NUDGE`); Shift and an arrow pin it to that corner (`PIN`).

**Agent.** The agent runs only methods the API declares (`agent.ts`, `ACTION_UNAVAILABLE`), and the kit reads each
held key from the connected API (`use-machine.ts` `instance.get`), the way the kit's select exposes `setOpen` and
`setValue` (`agent/primitives.ts`). So the API reads `value` and `open`, and the agent key's actions are `dock(edge)`,
`float()`, `moveTo({x, y})`, `pin(corner)`, `setOpen(open)`, `setValue(place)` and `reset()`. `setValue` parses its
argument with `PlaceSchema` and ignores what does not parse. `dock(edge)` sets
`docked{edge, tab: the launcher centre's percent, home: the floating value}` and does not open or close the panel.
`float()` sets `home`. The root part is labelled "conciv launcher" in every place.

**Connect.** Reads: `value`, `open`, `dragging`, `drag`, `hotEdge`, `hotCorner`, `launcherSize`. Prop getters:
`getRootProps`, `getLauncherProps` (press from the launcher, or the foot while it is the drawer's foot; the keys),
`getTabProps` (press from the tab; a click opens the panel), `getDragHandleProps({from: 'header' | 'foot'})` (press
from the panel; a press on `button, a, input, textarea, [role=button], [data-no-drag]` does not drag, as
floating-panel's `getDragTriggerProps` skips buttons and `[data-no-drag]`), `getMarkProps`. A press is a left
button only (`isLeftClick`) and calls `preventDefault`, as the kit's button and floating-panel handlers do.

### Layout: one pure function

`layoutBoxes({value, drag, open, viewport, launcher, panel, dockWidth, dockHeight, sheet, phone, dockAllowed})`
returns the launcher, panel and tab boxes. The machine never calls it. Every element is placed from it.

- **Dragging:** the launcher and the carried panel are at `drag.box` plus their offsets. The tab is hidden.
- **Floating, open:** the panel sits beside the launcher at `value.side`, 8 px gap, lined up with the launcher's
  outer edge. Its size is the stored size clamped only to the window less the 16 px gutter on each side. The panel
  never covers the launcher (Omri, 2026-12-08: the launcher sat on the header's Close button): it sits on
  `value.side.vertical` where it fits there, else on the other vertical side where it fits there; where it fits
  neither above nor below the launcher, it sits to the launcher's left or right, whichever has more room, 8 px gap,
  moved inside the gutter vertically. Only where it fits on no side is its height shrunk to the room above or below the
  launcher. A drag never shrinks it: the shrink is a layout rule for a small window, the stored size is untouched.
- **Docked:** the drawer, the foot and the tab as in "Every edge is a drawer". At phone width an open docked place
  is the bottom sheet.
- Under `surface: 'dock'`, or with no launcher shown, a docked value lays out as floating at `home`, with no tab.

### Motion

The boxes before and after a change are both computed values, so no animation measures the DOM. A single effect
watches the result of `layoutBoxes`. When it changes outside a drag, it plays the morph from the previous result to
the new one. During a drag it applies the boxes directly.

- Each part's result is `{box: Box; shown: boolean}`. A hidden part's box is where it hides: the tab's spot for the
  panel and the launcher, and the tab's spot just outside its edge for the tab itself.
- The morph runs from the old box to the new one, with the reveal ease when `shown` changes.
- A floating open or close with no box moving keeps the CSS shutter (`panel.tsx` `panelClass`, `usePanelMotion`).
- The throw is the launcher's own animation (above). The morph skips the release that started it.

No other `morph`, `playMorph`, `captureMorph` or `arrive` call remains.

### Each value and function once

`GUTTER` 16, `GAP` 8, the tab's 44, 18 and 8 px, `DOCK_MAX_FRACTION` 0.9, the 12 rem drawer minimum, the 80 px
breakaway, the 72 px corner snap and the 4 px threshold are each defined once. `tabBox`, `readSide` and `toPercent`
are each defined once and imported. `readPointer`, `nearEdge`, `HOT_EDGE`, `carriedSide`, `launcherUnder`,
`freeHeight`, `place.rules.ts` and `transitionPlace` are gone.

### What stays

- Every behaviour in Behaviour above.
- The tab's signals and the settings page.
- The names and roles.
- The keys `launcher-spot`, `panel-size`, `sheet-height`, `dock-width`, `dock-height` and `magnetic`.

### Tests

- Browser journeys only: they drive the widget as a user does (pointer, keys, clicks, reload, the engine's agent
  tools) and check what a user sees (roles, names, focus, on-screen rects, the page's text selection). No test calls
  a function written for this.
- One frame check per transition: from the first frame to the last, the launcher, panel or tab is on screen, never
  blank, and never at a box outside the path from the before box to the after box.
- Acceptance, before Omri sees it, recorded in Firefox first, then Chromium: the flows in "Docked: the edge tab and
  its motion", the top and bottom drawers open and closed, a header drag to each edge, and a resize of every look
  over page text.

## Saved state

The preview kept each store in `localStorage` per browser (`Store.browser`). Conciv has the same thing:
`persisted(target, schema, initial, rpc, local)` with the target `Persist.global(key)`
(`@internal/frontend-app-api/persistence/storage`, `GLOBAL_STORAGE` `conciv.global`), the local persistence from
`useLocalPersistence()` in frontend-defaults. It reads `localStorage` without the engine, so it works before sign-in,
and it validates with the schema, keeps `copyFrom` (the preview's `from`) and evicts when the storage is full.

### Stores

One `Persist.global` store per preview store, each with its zod schema and initial value:

| key             | from preview     | value                                                                                                          | initial                                                                                                                                                                                     |
| --------------- | ---------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `launcher-spot` | `spotStore`      | the place value: floating `{spot, side}` or docked `{edge, tab, home}` (see "One value, no impossible states") | seeded from `modal.position`                                                                                                                                                                |
| `panel-size`    | `sizeStore`      | `{width, height}` px                                                                                           | default is conciv's today (Omri): width 500, height min(750, 90 % of the window, window − 7.5rem). Minimum follows the preview: 22.5rem each way (`PANEL_MIN_REM` in `shell/panel/size.ts`) |
| `sheet-height`  | `sheetStore`     | `{height}`, a fraction of the window                                                                           | 0.7                                                                                                                                                                                         |
| `dock-height`   | (new)            | `{height}` px                                                                                                  | 400                                                                                                                                                                                         |
| `dock-width`    | `dockWidthStore` | `{width}` px                                                                                                   | 500                                                                                                                                                                                         |
| `magnetic`      | `magneticStore`  | `{on}`                                                                                                         | false                                                                                                                                                                                       |

No `copyFrom`: today's `conciv-fab-position`, `conciv-modal-height` and `conciv-modal-width` are not read; their code
goes. Nothing of this goes in `PreferencesSchema`.

### Reading and writing

- Written when the preview writes: on release (drag end, resize end, dock, menu pick, Alt+M), never per pointer move;
  during a drag the live position is the launcher machine's `drag` context, and the place is written once, on
  release (`onValueChangeEnd`).
- `persisted` does not follow other tabs today (no storage-event sync); the preview's collections did. Open below.

### Settings page (Omri, 2026-12-07)

- General › Panel shows a Position select, Floating / Top / Bottom / Left / Right (Omri asked for top and bottom
  docking, 2026-12-07), reading and writing the same place value as the header menu and dragging.
- Advanced › Reset gets a "Position and size" row that sets the place, size, sheet, dock-width and dock-height stores back to
  their initial values. It is not a preferences reset, so it is its own action, beside the `RESETS` rows.

- Other tabs do not follow a change for now (Omri, 2026-12-07).

### The edge tab's busy and waiting signals (Omri, 2026-12-07)

Options B and C of the "Edge tab: busy and waiting signals" mock-ups, combined.

- At rest the tab keeps its size; its chevron becomes the signal:
  - a small spinner while the agent works;
  - the waiting count while something waits for the user.
  - When both apply, the count wins. When neither applies, the chevron is back.
- On hover (fine pointer) and on keyboard focus, the tab slides out from its edge into a short label:
  - "Working…" with the spinner;
  - "1 needs you" with the count. The count is one element and is never shown twice (Omri, 2026-12-07). On
    slide-out the tab's own count glides from the tab's centre to the label's start, so the label reads "1 needs
    you", like the mascot moves its count. On a right-edge tab it travels left past the text. On slide-in it glides
    back. The label text itself holds only "needs you" / "need you".
  - waiting wins when both apply.
  - It slides back when the pointer or focus leaves. There is no automatic peek when a state starts.
- Idle and locked tabs do not slide out: idle keeps its tooltip; locked keeps the warning badge and its tooltip.
- Locked beats both signals: while locked the tab shows only the warning badge.
- The accessible name carries the state, e.g. "Show conciv launcher, working, 1 waiting". The label is
  `aria-hidden` and does not duplicate it.
- The signals come from the same sources as the mascot's: `working` and the waiting notices.
- Reduced motion: the spinner holds still and the label appears without sliding.
- The tab's saved height, its hit area and the dock morph do not change. The label grows outward from the edge
  and does not shift the tab along it.
- Top and bottom tabs (Fable, 2026-12-08): the same signals and the same slide-out. Text stays horizontal, so the
  label grows along the edge toward the window's centre from the tab's inner end, and the tab itself stays where
  it is.
- The count is a badge (Omri, 2026-12-08): a circle (`rounded-chat-pill`) sized by `pad-optical` around the
  number, in inverted colours on the accent tab (`bg-chat-panel text-chat-accent`, the lock badge's pairing), both
  on the resting tab and as the label's first item. The label reads "(1) needs you".
- The label uses the optical padding (Omri, 2026-12-08): its signal is an `icon-line` cell (a `1lh` square) at the
  label's start, so it sits exactly where the resting tab shows it, and the text is `text-cap-box` with
  `pad-optical-0` on both sides: the space between the signal and the text equals the space after the text. No
  fixed glyph cells or end padding. The resting tab stays 44 × 18 with the signal centred.

## FloatingPanel in ui-kit-system

The resize triggers are Ark's, wrapped in `@conciv/ui-kit-system` like every other Ark component there
(`.oxlintrc.json` allows `@ark-ui` only in ui-kit-system). Maintainer's request, 2026-12-07.

- `src/floating-panel.tsx`: the house pattern (`docs/agents/frameworks.md`, `drawer.tsx`): `useMachine` from
  `./agent/use-machine.js` with `@zag-js/floating-panel`, the api from `floatingPanel.connect(service,
  service.normalize)`, Ark's `FloatingPanel.RootProvider`, never Ark's `Root`. Exports the parts Ark has: Root,
  RootProvider, `useFloatingPanel`, Trigger, Positioner, Content, DragTrigger, Header, Title, Control, StageTrigger,
  CloseTrigger, Body, ResizeTrigger.
- Styling: UnoCSS preset tokens on each part, matching Ark's example CSS (`floating-panel.module.css` of the Ark
  examples: content with border, radius, shadow, column; header with grab cursor; control buttons; body scroll; data
  attributes `data-topmost`, `data-behind`, `data-dragging`, `data-axis`) mapped to the `chat-*` tokens. The resize
  trigger sizes are the preview's: 8 px on a side, 14 px on a corner, invisible.
- `src/floating-panel.stories.tsx`: one story per Ark example (basic, controlled open, controlled position,
  controlled size, anchor position, context, lazy mount), plus the preview's use: an open, non-draggable panel with
  only the free resize triggers.
- Agent access: `useMachine({machine: floatingPanel, props, agent: AGENT})` with
  `AGENT = {actions: ['setOpen', 'setSize', 'setPosition', 'minimize', 'maximize', 'restore']}` (the api methods of
  `@zag-js/floating-panel` 1.47), so the engine's `agent_*` tools see and drive every floating panel, as they do the
  drawer. In the conciv panel the size store is written on every committed size change, a resize drag or an agent
  call, not only while `resizing` as in the preview, so a size an agent sets is kept.
- Exported from `src/ui-kit-system.tsx`; `src/README.md` lists it.
- frontend-defaults then uses the kit's `useFloatingPanel` and `FloatingPanel.ResizeTrigger` as the preview used
  Ark's (`size.ts`, `panel.tsx`); no `@zag-js/floating-panel` in frontend-defaults.

## Port rules

- valibot to zod. `Store.browser(...)` to `persisted(Persist.global(key), …)` (see Saved state).
- Panda `css()` to UnoCSS preset tokens; no arbitrary values (the blocklist), no margins. Pixel values computed at
  runtime stay inline styles.
- `LayoutHost`: ported whole. `visible` and `fontsReady` stay in it for future plugins with no reader yet (Omri,
  2026-12-07): conciv's mascot already pauses through GSAP's ticker and its IntersectionObserver and has no
  font-sized text. If fallow flags them unused, that is expected; do not delete them.
- `addCommand` Escape: the window keydown capture the launcher uses today, with the layer stack.
- `useFloatingPanel` and `FloatingPanel.ResizeTrigger` from `@conciv/ui-kit-system` (see FloatingPanel in ui-kit-system).
- Morph tokens: the preset's duration and ease tokens.
- No comments (lint removes them); names carry the meaning.
- No module-level state; every store and signal is created by its owner.

## Files

### New, in `packages/frontend-defaults/src`

| file                        | from                                                         |
| --------------------------- | ------------------------------------------------------------ |
| `shell/launcher/spot.ts`    | `pill/spot.ts`                                               |
| `shell/launcher/gesture.ts` | `pill/gesture.ts`                                            |
| `shell/launcher/drag.tsx`   | `pill/drag.tsx`                                              |
| `shell/panel/size.ts`       | `panel/size.ts`                                              |
| `shell/panel/dock.ts`       | `panel/dock.ts`                                              |
| `shell/panel/place.tsx`     | the place, resize and header-drag parts of `panel/panel.tsx` |
| `shell/launcher/layout.ts`  | the four parts of `layout/layout.ts` above                   |
| `lib/morph.ts`              | `ui/morph/morph.ts`                                          |

### Deleted

- `lib/draggable-position.ts`, `lib/draggable-physics.ts`
- `shell/panel-edges.tsx`, `shell/panel-placement.ts`
- In `shell/fab.tsx`: `EdgeTab`, the hot-corner mark, `fabClass` drag classes, `launcherPlacement`; the launcher's
  content (mascot, busy ring, lock, count, label) stays and renders inside `DraggablePill`.
- In `app/context.ts`: `fabAnchor`, `panelWidthCap`, `useFabAnchor`, `usePanelWidthCap`.
- `h-panel-float` in `packages/uno-preset/src/shortcuts.ts`.
- Storage keys `conciv-fab-position`, `conciv-modal-height`, `conciv-modal-width`.

### Edited

- `routes/__root.tsx`: create layout, drag, spot and dock; `digitObstacle` reads the panel's placed box.
- `routes/panel.tsx`: the panel place from `shell/panel/place.tsx`; the header drag handed down by context.
- `shell/session-header.tsx`: `onPointerDown` on the header to the header drag.
- `lib/README.md`, `shell/README.md`: the new files.

## Tests

In `packages/frontend-defaults/test/e2e/shell.e2e.test.tsx`, by role and value only:

- Panel size by keyboard on both separators; a resize stops at the minimum and the panel stays open.
- The corner handle dragged changes both separators' values.
- A press on a header button still clicks it (no drag).
- Tucking: the launcher dragged past the top edge goes into "Show conciv launcher", which brings it back with focus.
- Docking: the launcher dragged past the left edge; "Show conciv launcher" opens the docked panel; its one separator is
  "Resize chat width"; Escape closes it.
- Phone width: the sheet's grabber resizes the sheet by keys; no side dock.
- The tab-order test follows the new separators.

Pure helpers keep the preview's unit cases (throw, corners, edges, percent mapping) as a unit test next to
`spot.ts`. Positions on screen are checked by hand in the example app at narrow and wide widths, with before and after
screenshots in the PR.

## Verification

- `turbo run typecheck --filter=@internal/frontend-defaults`, `turbo run test --filter=@internal/frontend-defaults`,
  `pnpm lint`, `fallow audit`.
- `rg 'draggable-position|draggable-physics|panel-edges|panel-placement|fabAnchor|panelWidthCap|h-panel-float|conciv-fab-position|conciv-modal-'`
  over `packages apps e2e` returns nothing outside dated docs.
- Example app (`pnpm dev`, port 3000): drag the launcher and the header, resize from sides and corner, dock left and
  right, top and bottom, undock from header, foot and tab, reload and find it where it was left.

## The mascot's binary digits (Omri, 2026-12-07)

Ships in its own PR after #1458: that PR is frozen to bug fixes (Omri, 2026-12-07).

Revised by Omri on 2026-12-09, after #1495 kept the digits inside the foot bar and they lay sideways, crammed
over the robot's head.

- While docked and open, the digits take the route the planner already draws around the panel: a short hop out
  through the panel's nearest side edge (about 30px from the robot), then a climb up the outside of that edge,
  turning with the path. They follow the panel's outline; they never run across the host page.
- The bug on main: the route is planned only when the panel box changes, which happens when the panel opens, while
  the robot is still at its closed spot or moving to the foot. The plan keeps that stale start, about a panel's
  width away, so the digits run that far sideways. Fix: before each cycle the emitter re-reads the room, and it
  re-plans if the robot moved since the last plan. This lives inside `@conciv/mascot`, with no new prop.
- Digits move at one constant speed everywhere: the speed of today's plain 54px rise in 2.2s, about 24.5px/s.
  Each flight's duration = its path length / that speed. The stagger between digits keeps them apart at that speed.
- Reduced motion keeps today's behaviour. The panel stays an obstacle even though the robot sits inside it,
  because that is what sends the digits out through the edge.
- A lane more than one run (about 75px) from the robot never wins: the digits never crawl to a far edge.
- No room (Omri, 2026-12-10): when no lane is open within one run, the digits take a short run (about 75px)
  toward the side with more room. If that run would pass closer than the clearance under the obstacle's bottom
  (the panel holds the robot when docked left, top or bottom or on the phone sheet, or the robot sits just under a
  floating panel), it slopes down into the empty space beside the mascot: to halfway between the start and the
  panel's bottom, and at least a third of a rise below the start. It never climbs into the panel's content, never
  brushes the panel's edge, and never runs over the controls above the robot.
