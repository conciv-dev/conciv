import {
  GUTTER,
  isSideEdge,
  LAUNCHER_SIZE,
  labelGrowsLeft,
  mascotBox,
  panelBeside,
  spotBox,
  tabBox,
  type TriggerEdge,
} from './geometry.js'
import type {Box, Size} from './layout.js'
import {drawerLength} from '../panel/dock.js'
import {panelMinSize} from '../panel/size.js'
import {bowAt, type Bend} from '../panel/bend.js'
import {readHome, type Docked, type Place, type Side} from './place.js'
import type {Drag, PullBend} from './place/place.drag.js'

export {GUTTER}
const FOOT_HEIGHT = 54
const DRAWER_HANDLE_REM = 0.375

export type PartBox = {box: Box; shown: boolean}
export type Boxes = {
  launcher: PartBox & {foot: boolean; labelLeft: boolean}
  panel: PartBox & {side: Side; bend: Bend | null}
  tab: (PartBox & {edge: TriggerEdge}) | null
}
type BoxesInput = {
  value: Place
  drag: Drag | null
  bend: PullBend | null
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

function drawerBox(options: {edge: TriggerEdge; input: BoxesInput}): Box {
  const {edge, input} = options
  const {viewport} = input
  if (isSideEdge(edge)) {
    const width = drawerLength({stored: input.dockWidth, length: viewport.width, rem: input.rem})
    return {left: edge === 'left' ? 0 : viewport.width - width, top: 0, width, height: viewport.height}
  }
  const height = drawerLength({stored: input.dockHeight, length: viewport.height, rem: input.rem})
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

function footRide(options: {foot: Box; drawer: Box; bend: Bend | null}): Box {
  const {foot, drawer, bend} = options
  if (!bend || bend.edge === 'bottom') return foot
  if (bend.edge === 'top') {
    const rise = bowAt({bend, length: drawer.width, at: foot.left - drawer.left + LAUNCHER_SIZE.width / 2})
    return {...foot, top: foot.top + rise}
  }
  const reach = bowAt({bend, length: drawer.height, at: foot.top - drawer.top + foot.height / 2})
  return bend.edge === 'left'
    ? {...foot, width: foot.width + reach}
    : {...foot, left: foot.left - reach, width: foot.width + reach}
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
      launcher: {box: pulled, shown: false, foot: false, labelLeft: false},
      panel: {box: pulled, shown: false, side: home.side, bend: null},
      tab: {box: pulled, shown: true, edge},
    }
  }
  const hidden = {box: tabBox({edge, tab, viewport, outside: true}), shown: false, edge}
  if (input.phone) {
    const launcher = spotBox({spot: home.spot, viewport, launcher: input.launcher})
    const mascot = mascotBox({spot: home.spot, viewport})
    return {
      launcher: {box: launcher, shown: true, foot: false, labelLeft: labelGrowsLeft({box: mascot, viewport})},
      panel: {box: sheetBox(input), shown: true, side: home.side, bend: null},
      tab: hidden,
    }
  }
  const drawer = drawerBox({edge, input})
  const bend = input.bend ? {...input.bend, edge} : null
  const foot = footRide({foot: footBox({drawer, edge, rem: input.rem}), drawer, bend})
  return {
    launcher: {box: foot, shown: true, foot: true, labelLeft: false},
    panel: {box: drawer, shown: true, side: home.side, bend},
    tab: hidden,
  }
}

function readShownSide(options: {frame: Box; anchor: Box; side: Side}): Side {
  const {frame, anchor, side} = options
  const horizontal =
    frame.left + frame.width <= anchor.left
      ? 'right'
      : frame.left >= anchor.left + anchor.width
        ? 'left'
        : side.horizontal
  const vertical =
    frame.top >= anchor.top + anchor.height ? 'below' : frame.top + frame.height <= anchor.top ? 'above' : side.vertical
  return {vertical, horizontal}
}

function floatingFrame(options: {input: BoxesInput; anchor: Box; mascot: Box; moving: boolean}): Box {
  const {input, anchor, mascot, moving} = options
  if (input.phone) return sheetBox(input)
  const carried = moving ? movingPanel(input.drag) : null
  if (carried) return carried
  const min = panelMinSize(input.rem)
  const stored = {width: Math.max(input.panel.width, min.width), height: Math.max(input.panel.height, min.height)}
  const {side} = readHome(input.value)
  return panelBeside({launcher: anchor, mascot, panel: stored, side, viewport: input.viewport})
}

export function layoutBoxes(input: BoxesInput): Boxes {
  const {drag, value, viewport, launcher, phone, dockAllowed, open} = input
  const {spot, side} = readHome(value)
  const docked = value.kind === 'docked' && dockAllowed
  const moving = drag?.moved && (!docked || drag.broke || (phone && drag.from !== 'tab'))
  if (docked && !moving) return dockedBoxes(input, value)

  const anchor = moving
    ? {...launcher, left: drag.box.left + drag.launcher.x, top: drag.box.top + drag.launcher.y}
    : spotBox({spot, viewport, launcher})
  const mascot = moving ? anchor : mascotBox({spot, viewport})
  const labelLeft = labelGrowsLeft({box: mascot, viewport})
  const frame = floatingFrame({input, anchor, mascot, moving: moving === true})
  return {
    launcher: {box: anchor, shown: true, foot: false, labelLeft},
    panel: {box: frame, shown: open, side: readShownSide({frame, anchor, side}), bend: null},
    tab: null,
  }
}
