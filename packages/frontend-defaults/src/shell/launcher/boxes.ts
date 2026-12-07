import {clamp, minBy} from 'es-toolkit'
import {
  cornerAt,
  cornerCoords,
  isSideEdge,
  offScreenEdge,
  toPixels,
  type Bounds,
  type TriggerCoords,
  type TriggerCorner,
  type TriggerEdge,
} from './geometry.js'
import type {Box, Size} from './layout.js'
import {readHome, type Carry, type Gesture, type PlaceState, type Settled, type Side, type Spot} from './place.js'

export const GUTTER = 16
const GAP = 8
const VIEWPORT_MARGIN = 16
const HOT_EDGE = 72
const TAB_LENGTH = 44
const TAB_THICKNESS = 18
const TAB_PAD = 8
const FOOT_HEIGHT = 54
const DRAWER_HANDLE_REM = 0.375
const DOCK_MAX_FRACTION = 0.9
const PULL_RESISTANCE = 1 / 3
const PANEL_MIN_REM: Size = {width: 22.5, height: 22.5}

export type Placed = Box & Side
type PartBox = {box: Box; shown: boolean}
export type Boxes = {
  launcher: PartBox & {foot: boolean}
  panel: PartBox & {side: Side}
  tab: (PartBox & {edge: TriggerEdge}) | null
  marks: {corner: TriggerCorner | null; edge: TriggerEdge | null}
}
type BoxesInput = {
  state: PlaceState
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
}

type Docked = Extract<Settled, {kind: 'docked'}>
type Marks = Boxes['marks']

export function panelMinSize(rem: number): Size {
  return {width: PANEL_MIN_REM.width * rem, height: PANEL_MIN_REM.height * rem}
}

function readSide(options: {launcher: Box | null; viewport: Size}): Side {
  const {launcher, viewport} = options
  if (!launcher) return {vertical: 'above', horizontal: 'right'}
  const spaceAbove = launcher.top
  const spaceBelow = viewport.height - launcher.top - launcher.height
  return {
    vertical: spaceAbove >= spaceBelow ? 'above' : 'below',
    horizontal: launcher.left + launcher.width / 2 >= viewport.width / 2 ? 'right' : 'left',
  }
}

export function freeHeight(options: {launcher: Box | null; viewport: Size; vertical: Side['vertical']}): number {
  const {launcher, viewport, vertical} = options
  if (!launcher) return viewport.height - GUTTER * 2
  if (vertical === 'above') return launcher.top - GAP - GUTTER
  return viewport.height - launcher.top - launcher.height - GAP - GUTTER
}

function clampSize(options: {size: Size; max: Size; min: Size}): Size {
  const {size, max, min} = options
  return {
    width: clamp(size.width, Math.min(min.width, max.width), max.width),
    height: clamp(size.height, Math.min(min.height, max.height), max.height),
  }
}

function placePanel(options: {launcher: Box | null; size: Size; viewport: Size; side: Side}): Placed {
  const {launcher, size, viewport, side} = options
  const anchor = launcher ?? {left: viewport.width - GUTTER, top: viewport.height - GUTTER, width: 0, height: 0}
  const top = side.vertical === 'above' ? anchor.top - GAP - size.height : anchor.top + anchor.height + GAP
  const left = side.horizontal === 'right' ? anchor.left + anchor.width - size.width : anchor.left
  return {
    ...side,
    width: size.width,
    height: size.height,
    left: clamp(left, GUTTER, Math.max(GUTTER, viewport.width - GUTTER - size.width)),
    top: clamp(top, GUTTER, Math.max(GUTTER, viewport.height - GUTTER - size.height)),
  }
}

export function launcherUnder(options: {panel: Box; launcher: Size; viewport: Size}): {launcher: Box; panel: Box} {
  const {panel, launcher, viewport} = options
  const right = panel.left + panel.width - launcher.width
  const above = panel.top + panel.height + GAP
  const left = right >= (viewport.width - launcher.width) / 2 ? right : panel.left
  const top = above >= (viewport.height - launcher.height) / 2 ? above : panel.top - GAP - launcher.height
  const outer = {
    left: Math.min(panel.left, left),
    top: Math.min(panel.top, top),
    right: Math.max(panel.left + panel.width, left + launcher.width),
    bottom: Math.max(panel.top + panel.height, top + launcher.height),
  }
  const dx = clamp(0, GUTTER - outer.left, viewport.width - GUTTER - outer.right)
  const dy = clamp(0, GUTTER - outer.top, viewport.height - GUTTER - outer.bottom)
  return {
    launcher: {...launcher, left: left + dx, top: top + dy},
    panel: {...panel, left: panel.left + dx, top: panel.top + dy},
  }
}

export function launcherBounds(options: {viewport: Size; launcher: Size}): Bounds {
  const {viewport, launcher} = options
  return {
    minX: VIEWPORT_MARGIN,
    minY: VIEWPORT_MARGIN,
    maxX: viewport.width - launcher.width - VIEWPORT_MARGIN,
    maxY: viewport.height - launcher.height - VIEWPORT_MARGIN,
  }
}

function spotBox(options: {spot: Spot; viewport: Size; launcher: Size}): Box {
  const {spot, launcher} = options
  const bounds = launcherBounds(options)
  const at =
    spot.kind === 'corner'
      ? cornerCoords({corner: spot.corner, bounds})
      : {
          x: toPixels({percent: spot.x, min: bounds.minX, max: bounds.maxX}),
          y: toPixels({percent: spot.y, min: bounds.minY, max: bounds.maxY}),
        }
  return {left: at.x, top: at.y, ...launcher}
}

function tabBox(options: {edge: TriggerEdge; tab: number; viewport: Size; outside: boolean}): Box {
  const {edge, tab, viewport, outside} = options
  if (isSideEdge(edge)) {
    const top = toPixels({percent: tab, min: TAB_PAD, max: viewport.height - TAB_LENGTH - TAB_PAD})
    const flush = edge === 'left' ? 0 : viewport.width - TAB_THICKNESS
    const beyond = edge === 'left' ? -TAB_THICKNESS : viewport.width
    return {left: outside ? beyond : flush, top, width: TAB_THICKNESS, height: TAB_LENGTH}
  }
  const left = toPixels({percent: tab, min: TAB_PAD, max: viewport.width - TAB_LENGTH - TAB_PAD})
  const flush = edge === 'top' ? 0 : viewport.height - TAB_THICKNESS
  const beyond = edge === 'top' ? -TAB_THICKNESS : viewport.height
  return {left, top: outside ? beyond : flush, width: TAB_LENGTH, height: TAB_THICKNESS}
}

function drawerBox(options: {edge: TriggerEdge; input: BoxesInput}): Box {
  const {edge, input} = options
  const {viewport} = input
  if (isSideEdge(edge)) {
    const width = Math.min(input.dockWidth, viewport.width * DOCK_MAX_FRACTION)
    return {left: edge === 'left' ? 0 : viewport.width - width, top: 0, width, height: viewport.height}
  }
  const height = Math.min(input.dockHeight, viewport.height * DOCK_MAX_FRACTION)
  return {left: 0, top: edge === 'top' ? 0 : viewport.height - height, width: viewport.width, height}
}

export function footPad(options: {edge: TriggerEdge; rem: number}): number {
  return FOOT_HEIGHT + (options.edge === 'top' ? DRAWER_HANDLE_REM * options.rem : 0)
}

function footBox(options: {drawer: Box; edge: TriggerEdge; rem: number}): Box {
  const {drawer} = options
  return {
    left: drawer.left,
    top: drawer.top + drawer.height - footPad(options),
    width: drawer.width,
    height: FOOT_HEIGHT,
  }
}

function sheetBox(input: BoxesInput): Box {
  const {viewport} = input
  const height = Math.max(
    panelMinSize(input.rem).height,
    Math.min(viewport.height - GUTTER, input.sheet * viewport.height),
  )
  return {left: 0, top: viewport.height - height, width: viewport.width, height}
}

function readPointer(gesture: Gesture): TriggerCoords {
  return {x: gesture.at.x + gesture.grab.x, y: gesture.at.y + gesture.grab.y}
}

function pulled(options: {box: Box; pull: Gesture | null}): Box {
  const {box, pull} = options
  if (!pull) return box
  const pointer = readPointer(pull)
  return {
    ...box,
    left: box.left + (pointer.x - pull.start.x) * PULL_RESISTANCE,
    top: box.top + (pointer.y - pull.start.y) * PULL_RESISTANCE,
  }
}

function carriedSide(options: {launcher: Box; viewport: Size; carry: Carry | null}): Side {
  const {launcher, viewport, carry} = options
  const natural = readSide({launcher, viewport})
  if (!carry) return natural
  const fits = freeHeight({launcher, viewport, vertical: carry.side.vertical}) >= carry.height
  return fits ? carry.side : {...carry.side, vertical: natural.vertical}
}

function floatingPanel(options: {launcher: Box; input: BoxesInput; carry: Carry | null; held: boolean}): Placed {
  const {launcher, input, carry, held} = options
  const {viewport} = input
  const side = carriedSide({launcher, viewport, carry})
  const max = {
    width: Math.max(0, viewport.width - GUTTER * 2),
    height: Math.max(0, freeHeight({launcher, viewport, vertical: side.vertical})),
  }
  const fitted = clampSize({size: input.panel, max, min: panelMinSize(input.rem)})
  const size = held && carry ? {...fitted, height: Math.min(fitted.height, carry.height)} : fitted
  return placePanel({launcher, size, viewport, side})
}

function nearEdge(options: {pointer: TriggerCoords; viewport: Size}): TriggerEdge | null {
  const {pointer, viewport} = options
  const gaps: {edge: TriggerEdge; gap: number}[] = [
    {edge: 'left', gap: pointer.x},
    {edge: 'right', gap: viewport.width - pointer.x},
    {edge: 'top', gap: pointer.y},
    {edge: 'bottom', gap: viewport.height - pointer.y},
  ]
  return (
    minBy(
      gaps.filter((each) => each.gap <= HOT_EDGE),
      (each) => each.gap,
    )?.edge ?? null
  )
}

function marksAt(options: {input: BoxesInput; gesture: Gesture; edges: boolean}): Marks {
  const {input, gesture, edges} = options
  const {viewport, launcher} = input
  const off = offScreenEdge({at: gesture.at, size: launcher, viewport})
  const found = off ? null : cornerAt({at: gesture.at, bounds: launcherBounds({viewport, launcher})})
  const corner = found === gesture.snoozed ? null : found
  if (!edges || !input.dockAllowed || found) return {corner, edge: null}
  return {corner, edge: off ?? nearEdge({pointer: readPointer(gesture), viewport})}
}

function floatingBoxes(options: {
  input: BoxesInput
  launcher: Box
  carry: Carry | null
  held: boolean
  marks: Marks
}): Boxes {
  const {input, launcher, carry, held, marks} = options
  const {vertical, horizontal, ...placed} = floatingPanel({launcher, input, carry, held})
  return {
    launcher: {box: launcher, shown: true, foot: false},
    panel: {box: input.phone ? sheetBox(input) : placed, shown: input.open, side: {vertical, horizontal}},
    tab: null,
    marks,
  }
}

function dockedBoxes(options: {input: BoxesInput; place: Docked; pull: Gesture | null; marks: Marks}): Boxes {
  const {input, place, pull, marks} = options
  const {viewport} = input
  const {edge, tab} = place
  const onEdge = tabBox({edge, tab, viewport, outside: false})
  if (!input.open)
    return {
      launcher: {box: onEdge, shown: false, foot: false},
      panel: {box: onEdge, shown: false, side: readSide({launcher: onEdge, viewport})},
      tab: {box: onEdge, shown: true, edge},
      marks,
    }
  const hidden = {box: tabBox({edge, tab, viewport, outside: true}), shown: false, edge}
  if (input.phone) {
    const launcher = spotBox({spot: place.home, viewport, launcher: input.launcher})
    return {
      launcher: {box: launcher, shown: true, foot: false},
      panel: {box: sheetBox(input), shown: true, side: readSide({launcher, viewport})},
      tab: hidden,
      marks,
    }
  }
  const drawer = drawerBox({edge, input})
  const foot = footBox({drawer, edge, rem: input.rem})
  return {
    launcher: {box: foot, shown: true, foot: true},
    panel: {box: pulled({box: drawer, pull}), shown: true, side: readSide({launcher: foot, viewport})},
    tab: hidden,
    marks,
  }
}

export function layoutBoxes(input: BoxesInput): Boxes {
  const {state, viewport} = input
  const none: Marks = {corner: null, edge: null}
  if (state.phase === 'dragging' || state.phase === 'throwing') {
    const {gesture} = state
    return floatingBoxes({
      input,
      launcher: {left: gesture.at.x, top: gesture.at.y, ...input.launcher},
      carry: gesture.carry,
      held: false,
      marks: marksAt({input, gesture, edges: state.phase === 'dragging'}),
    })
  }
  const place = state.place
  if (place.kind === 'docked' && input.dockAllowed)
    return dockedBoxes({input, place, pull: state.phase === 'pulling' ? state.gesture : null, marks: none})
  const launcher = spotBox({spot: readHome(place), viewport, launcher: input.launcher})
  const carry = state.phase === 'idle' && input.open && place.kind === 'floating' ? state.carry : null
  return floatingBoxes({input, launcher, carry, held: true, marks: none})
}
