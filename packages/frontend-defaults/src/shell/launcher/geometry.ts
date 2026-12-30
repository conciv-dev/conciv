import {z} from 'zod'
import {clamp} from 'es-toolkit'
import type {Side, Spot} from './place.js'
import type {Box, Size} from './layout.js'

export const TriggerCornerSchema = z.enum(['top-left', 'top-right', 'bottom-left', 'bottom-right'])
export const TriggerEdgeSchema = z.enum(['top', 'bottom', 'left', 'right'])

export type TriggerCorner = z.infer<typeof TriggerCornerSchema>
export type TriggerEdge = z.infer<typeof TriggerEdgeSchema>
type TriggerCoords = {x: number; y: number}
export type Point = TriggerCoords
export type Bounds = {minX: number; minY: number; maxX: number; maxY: number}
type SideEdge = Extract<TriggerEdge, 'left' | 'right'>

export const GUTTER = 16
export const LAUNCHER_SIZE: Size = {width: 52, height: 52}
const GAP = 8
const TAB_LENGTH = 44
const TAB_THICKNESS = 18
const TAB_PAD = 8
const MIN_SPEED = 0.1
const THROW_FRAME_CAP = 600
const HOT_CORNER_SNAP = 72
const FRICTION = 0.95
const RESTITUTION = 0.5
const DIRECTION_DEADZONE = 8
const DIRECTION_AXIS_RATIO = 0.5
const FULL_PERCENT = 100

export function cornerAt(options: {at: TriggerCoords; bounds: Bounds; snap?: number}): TriggerCorner | null {
  const {at, bounds, snap = HOT_CORNER_SNAP} = options
  const nearY = at.y - bounds.minY <= snap || bounds.maxY - at.y <= snap
  const nearX = at.x - bounds.minX <= snap || bounds.maxX - at.x <= snap
  if (!nearY || !nearX) return null
  return `${at.y - bounds.minY <= snap ? 'top' : 'bottom'}-${at.x - bounds.minX <= snap ? 'left' : 'right'}`
}

function cornerCoords(options: {corner: TriggerCorner; bounds: Bounds}): TriggerCoords {
  const {corner, bounds} = options
  return {
    x: clamp(corner.endsWith('left') ? bounds.minX : bounds.maxX, bounds.minX, Math.max(bounds.minX, bounds.maxX)),
    y: clamp(corner.startsWith('top') ? bounds.minY : bounds.maxY, bounds.minY, Math.max(bounds.minY, bounds.maxY)),
  }
}

export function directionCorner(options: {
  dx: number
  dy: number
  fallback: TriggerCorner | null
  deadzone?: number
}): TriggerCorner | null {
  const {dx, dy, fallback, deadzone = DIRECTION_DEADZONE} = options
  const ax = Math.abs(dx)
  const ay = Math.abs(dy)
  if (ax <= deadzone && ay <= deadzone) return fallback
  const up = ay > deadzone && ay >= ax * DIRECTION_AXIS_RATIO ? dy < 0 : (fallback?.startsWith('top') ?? false)
  const left = ax > deadzone && ax >= ay * DIRECTION_AXIS_RATIO ? dx < 0 : (fallback?.endsWith('left') ?? false)
  return `${up ? 'top' : 'bottom'}-${left ? 'left' : 'right'}`
}

export function quadrantCorner(options: {at: TriggerCoords; size: Size; viewport: Size}): TriggerCorner {
  const {at, size, viewport} = options
  const vertical = at.y + size.height / 2 < viewport.height / 2 ? 'top' : 'bottom'
  const horizontal = at.x + size.width / 2 < viewport.width / 2 ? 'left' : 'right'
  return `${vertical}-${horizontal}`
}

export function touchedEdge({box, viewport}: {box: Box; viewport: Size}): TriggerEdge | null {
  if (box.left <= 0) return 'left'
  if (box.left + box.width >= viewport.width) return 'right'
  if (box.top <= 0) return 'top'
  if (box.top + box.height >= viewport.height) return 'bottom'
  return null
}

function stepAxis(options: {pos: number; vel: number; min: number; max: number}): {pos: number; vel: number} {
  const {pos, vel, min, max} = options
  const next = pos + vel
  const slowed = vel * FRICTION
  if (next <= min) return {pos: min, vel: -slowed * RESTITUTION}
  if (next >= max) return {pos: max, vel: -slowed * RESTITUTION}
  return {pos: next, vel: slowed}
}

function toPercent(options: {pos: number; min: number; max: number}): number {
  const {pos, min, max} = options
  return max > min ? clamp(((pos - min) / (max - min)) * FULL_PERCENT, 0, FULL_PERCENT) : 0
}

function toPixels(options: {percent: number; min: number; max: number}): number {
  const {percent, min, max} = options
  return min + (Math.max(max, min) - min) * (clamp(percent, 0, FULL_PERCENT) / FULL_PERCENT)
}

export function isSideEdge(edge: TriggerEdge | null): edge is SideEdge {
  return edge === 'left' || edge === 'right'
}

export function launcherBounds(options: {viewport: Size; launcher: Size; gutter?: number}): Bounds {
  const {viewport, launcher, gutter = GUTTER} = options
  return {
    minX: gutter,
    minY: gutter,
    maxX: Math.max(gutter, viewport.width - launcher.width - gutter),
    maxY: Math.max(gutter, viewport.height - launcher.height - gutter),
  }
}

export function mascotBox(options: {spot: Spot; viewport: Size}): Box {
  const {spot, viewport} = options
  const bounds = launcherBounds({viewport, launcher: LAUNCHER_SIZE})
  const at =
    spot.kind === 'corner'
      ? cornerCoords({corner: spot.corner, bounds})
      : {
          x: toPixels({percent: spot.x, min: bounds.minX, max: bounds.maxX}),
          y: toPixels({percent: spot.y, min: bounds.minY, max: bounds.maxY}),
        }
  return {left: at.x, top: at.y, ...LAUNCHER_SIZE}
}

export function labelGrowsLeft({box, viewport}: {box: Box; viewport: Size}): boolean {
  return box.left + box.width / 2 >= viewport.width / 2
}

export function spotBox(options: {spot: Spot; viewport: Size; launcher: Size}): Box {
  const {launcher, viewport} = options
  const mascot = mascotBox(options)
  const left = labelGrowsLeft({box: mascot, viewport}) ? mascot.left + mascot.width - launcher.width : mascot.left
  return {left, top: mascot.top, ...launcher}
}

export function tabBox(options: {edge: TriggerEdge; tab: number; viewport: Size; outside: boolean}): Box {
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

export function tabPercent({edge, launcher, viewport}: {edge: TriggerEdge; launcher: Box; viewport: Size}): number {
  const side = isSideEdge(edge)
  const center = side ? launcher.top + launcher.height / 2 : launcher.left + launcher.width / 2
  const length = side ? viewport.height : viewport.width
  return toPercent({pos: center - TAB_LENGTH / 2, min: TAB_PAD, max: length - TAB_LENGTH - TAB_PAD})
}

export function readSide({mascot, viewport}: {mascot: Box; viewport: Size}): Side {
  return {
    vertical: mascot.top + mascot.height / 2 >= viewport.height / 2 ? 'above' : 'below',
    horizontal: labelGrowsLeft({box: mascot, viewport}) ? 'right' : 'left',
  }
}

export function stackedBox(options: {launcher: Box; mascot: Box; panel: Size; side: Side}): Box {
  const {launcher, mascot, panel, side} = options
  return {
    ...panel,
    left: side.horizontal === 'right' ? mascot.left + mascot.width - panel.width : mascot.left,
    top: side.vertical === 'above' ? launcher.top - GAP - panel.height : launcher.top + launcher.height + GAP,
  }
}

export function besideBox(options: {launcher: Box; panel: Size; side: Side}): Box {
  const {launcher, panel, side} = options
  return {
    ...panel,
    left: side.horizontal === 'right' ? launcher.left - GAP - panel.width : launcher.left + launcher.width + GAP,
    top: side.vertical === 'above' ? launcher.top + launcher.height - panel.height : launcher.top,
  }
}

export function launcherAround(options: {panel: Box; launcher: Size; side: Side; beside: boolean}): Box {
  const {panel, launcher, side, beside} = options
  const right = panel.left + panel.width
  const bottom = panel.top + panel.height
  if (beside)
    return {
      ...launcher,
      left: side.horizontal === 'right' ? right + GAP : panel.left - GAP - launcher.width,
      top: side.vertical === 'above' ? bottom - launcher.height : panel.top,
    }
  return {
    ...launcher,
    left: side.horizontal === 'right' ? right - launcher.width : panel.left,
    top: side.vertical === 'above' ? bottom + GAP : panel.top - GAP - launcher.height,
  }
}

export function stackRoom({launcher, viewport}: {launcher: Box; viewport: Size}): number {
  const above = launcher.top - GAP - GUTTER
  const below = viewport.height - GUTTER - (launcher.top + launcher.height + GAP)
  return Math.max(above, below)
}

export function besideLauncher({launcher, panel}: {launcher: Box; panel: Box}): boolean {
  return panel.top < launcher.top + launcher.height && panel.top + panel.height > launcher.top
}

export function stacks(options: {launcher: Box; panel: Size; viewport: Size}): boolean {
  const {launcher, panel, viewport} = options
  return Math.min(panel.height, Math.max(0, viewport.height - GUTTER * 2)) <= stackRoom({launcher, viewport})
}

export function roomyTop({launcher, panel, viewport}: {launcher: Box; panel: Size; viewport: Size}): number {
  const across = Math.max(
    launcher.left - GAP - GUTTER,
    viewport.width - GUTTER - (launcher.left + launcher.width + GAP),
  )
  if (across >= panel.width) return launcher.top
  const belowFrom = viewport.height - GUTTER - GAP - launcher.height - panel.height
  const aboveFrom = panel.height + GAP + GUTTER
  if (launcher.top <= belowFrom || launcher.top >= aboveFrom) return launcher.top
  const tops = [belowFrom, aboveFrom].filter(
    (top) => top >= GUTTER && top <= viewport.height - GUTTER - launcher.height,
  )
  return tops.reduce(
    (nearest, top) => (Math.abs(top - launcher.top) < Math.abs(nearest - launcher.top) ? top : nearest),
    tops[0] ?? launcher.top,
  )
}

export function panelBeside({
  launcher,
  mascot = launcher,
  panel,
  side,
  viewport,
}: {
  launcher: Box
  mascot?: Box
  panel: Size
  side: Side
  viewport: Size
}): Box {
  const width = Math.min(panel.width, Math.max(0, viewport.width - GUTTER * 2))
  const height = Math.min(panel.height, Math.max(0, viewport.height - GUTTER * 2))
  const lowerStart = launcher.top + launcher.height + GAP
  const room = {above: launcher.top - GAP - GUTTER, below: viewport.height - GUTTER - lowerStart}
  const other: Side['vertical'] = side.vertical === 'above' ? 'below' : 'above'
  const roomier: Side['vertical'] = room.above >= room.below ? 'above' : 'below'
  const fitting = [side.vertical, other].find((vertical) => height <= room[vertical])
  if (!fitting) {
    const across = {
      right: launcher.left - GAP - GUTTER,
      left: viewport.width - GUTTER - (launcher.left + launcher.width + GAP),
    }
    const flipped: Side['horizontal'] = side.horizontal === 'right' ? 'left' : 'right'
    const toward = [side.horizontal, flipped].find((horizontal) => width <= across[horizontal])
    if (toward) {
      const beside = besideBox({launcher, panel: {width, height}, side: {...side, horizontal: toward}})
      return {...beside, top: clamp(beside.top, GUTTER, viewport.height - GUTTER - height)}
    }
  }
  const vertical = fitting ?? roomier
  const fittedHeight = Math.min(height, Math.max(0, room[vertical]))
  const stacked = stackedBox({launcher, mascot, panel: {width, height: fittedHeight}, side: {...side, vertical}})
  return {
    ...stacked,
    left: clamp(stacked.left, GUTTER, viewport.width - GUTTER - width),
    top: clamp(stacked.top, GUTTER, viewport.height - GUTTER - fittedHeight),
  }
}

export function mascotIn({launcher, labelLeft}: {launcher: Box; labelLeft: boolean}): Box {
  const left = labelLeft ? launcher.left + launcher.width - LAUNCHER_SIZE.width : launcher.left
  return {...LAUNCHER_SIZE, left, top: launcher.top}
}

export function pointSpot({mascot, viewport}: {mascot: Box; viewport: Size}): Spot {
  const bounds = launcherBounds({viewport, launcher: LAUNCHER_SIZE})
  return {
    kind: 'point',
    x: toPercent({pos: mascot.left, min: bounds.minX, max: bounds.maxX}),
    y: toPercent({pos: mascot.top, min: bounds.minY, max: bounds.maxY}),
  }
}

export function throwPath({from, velocity, bounds}: {from: Point; velocity: Point; bounds: Bounds}): Point[] {
  const path: Point[] = []
  let x = {pos: from.x, vel: velocity.x}
  let y = {pos: from.y, vel: velocity.y}
  while (Math.hypot(x.vel, y.vel) > MIN_SPEED && path.length < THROW_FRAME_CAP) {
    x = stepAxis({...x, min: bounds.minX, max: bounds.maxX})
    y = stepAxis({...y, min: bounds.minY, max: bounds.maxY})
    path.push({x: x.pos, y: y.pos})
  }
  return path
}

export function thrownCorner({
  velocity,
  end,
  bounds,
  magnetic,
  fallback,
}: {
  velocity: Point
  end: Point
  bounds: Bounds
  magnetic: boolean
  fallback: TriggerCorner
}): TriggerCorner | null {
  return magnetic
    ? directionCorner({dx: velocity.x, dy: velocity.y, fallback, deadzone: 0})
    : cornerAt({at: end, bounds})
}
