import {GUTTER, isSideEdge, panelBeside, spotBox, tabBox, type TriggerEdge} from './geometry.js'
import type {Box, Size} from './layout.js'
import {readHome, type Docked, type Place, type Side} from './place.js'
import type {Drag} from './place/place.drag.js'

export {GUTTER}
export const DOCK_MAX_FRACTION = 0.9
const FOOT_HEIGHT = 54
const DRAWER_HANDLE_REM = 0.375
const PANEL_MIN_REM = 22.5

export type PartBox = {box: Box; shown: boolean}
export type Boxes = {
  launcher: PartBox & {foot: boolean}
  panel: PartBox & {side: Side}
  tab: (PartBox & {edge: TriggerEdge}) | null
}
type BoxesInput = {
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
}

export function panelMinSize(rem: number): Size {
  return {width: PANEL_MIN_REM * rem, height: PANEL_MIN_REM * rem}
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

function movingPanel(drag: Drag | null): Box | null {
  if (!drag?.moved || !drag.panel) return null
  return {
    left: drag.box.left + drag.panel.x,
    top: drag.box.top + drag.panel.y,
    width: drag.panel.width,
    height: drag.panel.height,
  }
}

function dockedBoxes(input: BoxesInput, value: Docked): Boxes {
  const {viewport, drag} = input
  const {edge, tab, home} = value
  const onEdge = tabBox({edge, tab, viewport, outside: false})
  if (!input.open) {
    const pulled = drag?.moved && drag.from === 'tab' ? drag.box : onEdge
    return {
      launcher: {box: pulled, shown: false, foot: false},
      panel: {box: pulled, shown: false, side: home.side},
      tab: {box: pulled, shown: true, edge},
    }
  }
  const hidden = {box: tabBox({edge, tab, viewport, outside: true}), shown: false, edge}
  if (input.phone) {
    const launcher = spotBox({spot: home.spot, viewport, launcher: input.launcher})
    return {
      launcher: {box: launcher, shown: true, foot: false},
      panel: {box: sheetBox(input), shown: true, side: home.side},
      tab: hidden,
    }
  }
  const drawer = movingPanel(drag) ?? drawerBox({edge, input})
  return {
    launcher: {box: footBox({drawer, edge, rem: input.rem}), shown: true, foot: true},
    panel: {box: drawer, shown: true, side: home.side},
    tab: hidden,
  }
}

export function layoutBoxes(input: BoxesInput): Boxes {
  const {drag, value, viewport, launcher, panel, phone, dockAllowed, open} = input
  const {spot, side} = readHome(value)
  const docked = value.kind === 'docked' && dockAllowed
  const moving = drag?.moved && (!docked || drag.broke || (phone && drag.from !== 'tab'))
  if (docked && !moving) return dockedBoxes(input, value)

  const anchor = moving
    ? {...launcher, left: drag.box.left + drag.launcher.x, top: drag.box.top + drag.launcher.y}
    : spotBox({spot, viewport, launcher})
  const min = panelMinSize(input.rem)
  const stored = {width: Math.max(panel.width, min.width), height: Math.max(panel.height, min.height)}
  const frame = phone
    ? sheetBox(input)
    : ((moving ? movingPanel(drag) : null) ?? panelBeside({launcher: anchor, panel: stored, side, viewport}))
  const horizontal =
    frame.left + frame.width <= anchor.left
      ? 'right'
      : frame.left >= anchor.left + anchor.width
        ? 'left'
        : side.horizontal
  return {
    launcher: {box: anchor, shown: true, foot: false},
    panel: {box: frame, shown: open, side: {...side, horizontal}},
    tab: null,
  }
}
