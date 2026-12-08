import {clamp} from 'es-toolkit'
import {
  besideBox,
  cornerAt,
  directionCorner,
  GUTTER,
  isSideEdge,
  LAUNCHER_SIZE,
  labelGrowsLeft,
  launcherAround,
  launcherBounds,
  panelBeside,
  pointSpot,
  quadrantCorner,
  readSide,
  spotBox,
  stackedBox,
  stacks,
  tabPercent,
  throwPath,
  thrownCorner,
  touchedEdge,
  type Bounds,
  type Point,
  type TriggerCorner,
  type TriggerEdge,
} from '../geometry.js'
import type {Box, Size} from '../layout.js'
import {readHome, type Floating, type Place, type Side} from '../place.js'

const DRAG_THRESHOLD = 4
const BREAKAWAY = 80
const RUBBER = 0.55
const STALE_RELEASE_MS = 50
const VELOCITY_FRAME_MS = 16
const FLIP_SLACK = 16
const HALF_PX = 0.5
const AXES: (keyof Side)[] = ['horizontal', 'vertical']

type Carried = {side: Side; first: Side; beside: boolean}

export type Drag = {
  from: 'launcher' | 'tab' | 'header' | 'foot'
  start: Point
  grab: Point
  box: Box
  launcher: Point
  panel: (Point & Size) | null
  carried: Carried | null
  moved: boolean
  broke: boolean
  snoozed: TriggerCorner | null
  velocity: Point
  last: {x: number; y: number; t: number}
}

function sideBetween(launcher: Box, panel: Box): Side {
  return {
    vertical: panel.top + panel.height / 2 < launcher.top + launcher.height / 2 ? 'above' : 'below',
    horizontal: panel.left + panel.width / 2 < launcher.left + launcher.width / 2 ? 'right' : 'left',
  }
}

function overlapsAcross(launcher: Box, panel: Box): boolean {
  return panel.top < launcher.top + launcher.height && panel.top + panel.height > launcher.top
}

function framed(options: {launcher: Box; panel: Box | null}): Pick<Drag, 'box' | 'launcher' | 'panel'> {
  const {launcher, panel} = options
  const left = Math.min(launcher.left, panel?.left ?? launcher.left)
  const top = Math.min(launcher.top, panel?.top ?? launcher.top)
  const right = Math.max(launcher.left + launcher.width, panel ? panel.left + panel.width : left)
  const bottom = Math.max(launcher.top + launcher.height, panel ? panel.top + panel.height : top)
  return {
    box: {left, top, width: right - left, height: bottom - top},
    launcher: {x: launcher.left - left, y: launcher.top - top},
    panel: panel ? {x: panel.left - left, y: panel.top - top, width: panel.width, height: panel.height} : null,
  }
}

export function startDrag({
  from,
  point,
  t,
  launcher,
  panel,
}: {
  from: Drag['from']
  point: Point
  t: number
  launcher: Box
  panel: Box | null
}): Drag {
  const frame = framed({launcher, panel})
  const side = panel ? sideBetween(launcher, panel) : null
  return {
    from,
    start: point,
    grab: {x: point.x - frame.box.left, y: point.y - frame.box.top},
    ...frame,
    carried: panel && side ? {side, first: side, beside: overlapsAcross(launcher, panel)} : null,
    moved: false,
    broke: false,
    snoozed: null,
    velocity: {x: 0, y: 0},
    last: {...point, t},
  }
}

function flip(side: Side, axis: keyof Side): Side {
  return axis === 'vertical'
    ? {...side, vertical: side.vertical === 'above' ? 'below' : 'above'}
    : {...side, horizontal: side.horizontal === 'right' ? 'left' : 'right'}
}

const NO_SLACK: Point = {x: 0, y: 0}

function fitsIn(options: {box: Box; bounds: Bounds; slack: Point}): boolean {
  const {box, bounds, slack} = options
  const shift = overflow(box, {
    minX: bounds.minX + slack.x,
    minY: bounds.minY + slack.y,
    maxX: bounds.maxX - slack.x,
    maxY: bounds.maxY - slack.y,
  })
  return Math.abs(shift.x) < HALF_PX && Math.abs(shift.y) < HALF_PX
}

function settleSide(options: {carried: Carried; fits: (side: Side, slack: Point) => boolean}): Side | null {
  const {carried, fits} = options
  const back = AXES.reduce((side, axis) => {
    const slack = axis === 'horizontal' ? {x: FLIP_SLACK, y: 0} : {x: 0, y: FLIP_SLACK}
    return side[axis] !== carried.first[axis] && fits(flip(side, axis), slack) ? flip(side, axis) : side
  }, carried.side)
  if (fits(back, NO_SLACK)) return back
  const flips = [flip(back, 'horizontal'), flip(back, 'vertical'), flip(flip(back, 'horizontal'), 'vertical')]
  return flips.find((side) => fits(side, NO_SLACK)) ?? null
}

function mascotIn(launcher: Box, viewport: Size): Box {
  const left = labelGrowsLeft({box: launcher, viewport})
    ? launcher.left + launcher.width - LAUNCHER_SIZE.width
    : launcher.left
  return {...LAUNCHER_SIZE, left, top: launcher.top}
}

function insideWindow(box: Box, viewport: Size): Box {
  return {
    ...box,
    left: clamp(box.left, 0, Math.max(0, viewport.width - box.width)),
    top: clamp(box.top, 0, Math.max(0, viewport.height - box.height)),
  }
}

function overflow(box: Box, bounds: Bounds): Point {
  return {
    x: clamp(box.left, bounds.minX, bounds.maxX) - box.left,
    y: clamp(box.top, bounds.minY, bounds.maxY) - box.top,
  }
}

function gutterBounds(size: Size, viewport: Size): Bounds {
  return {
    minX: GUTTER,
    minY: GUTTER,
    maxX: Math.max(GUTTER, viewport.width - GUTTER - size.width),
    maxY: Math.max(GUTTER, viewport.height - GUTTER - size.height),
  }
}

function moveBy(box: Box, by: Point): Box {
  return {...box, left: box.left + by.x, top: box.top + by.y}
}

function carryPanel(options: {launcher: Box; panel: Size; carried: Carried; viewport: Size}) {
  const {panel, carried, viewport} = options
  const anchored = moveBy(
    options.launcher,
    overflow(options.launcher, launcherBounds({viewport, launcher: options.launcher})),
  )
  const beside = carried.beside && !stacks({launcher: anchored, panel, viewport})
  const ideal = (launcher: Box, side: Side): Box =>
    beside
      ? besideBox({launcher, panel, side})
      : stackedBox({launcher, mascot: mascotIn(launcher, viewport), panel, side})
  const settled = settleSide({
    carried,
    fits: (side, slack) => fitsIn({box: ideal(anchored, side), bounds: gutterBounds(panel, viewport), slack}),
  })
  const side = settled ?? carried.side
  const blocked = overflow(ideal(anchored, side), gutterBounds(panel, viewport))
  const stop = overflow(ideal(options.launcher, side), gutterBounds(panel, viewport))
  const launcher = settled
    ? options.launcher
    : moveBy(options.launcher, {x: blocked.x ? stop.x : 0, y: blocked.y ? stop.y : 0})
  const placed = panelBeside({launcher, mascot: mascotIn(launcher, viewport), panel, side, viewport})
  return {launcher, panel: placed, carried: {...carried, side, beside}}
}

function carryLauncher(options: {panel: Box; launcher: Size; tie: Point; carried: Carried; viewport: Size}) {
  const {launcher, tie, carried, viewport} = options
  const bounds = launcherBounds({viewport, launcher})
  const anchored = moveBy(options.panel, overflow(options.panel, gutterBounds(options.panel, viewport)))
  const around = (side: Side): Box =>
    side.vertical === carried.side.vertical && side.horizontal === carried.side.horizontal
      ? {...launcher, left: anchored.left + tie.x, top: anchored.top + tie.y}
      : launcherAround({panel: anchored, launcher, side, beside: carried.beside})
  const settled = settleSide({
    carried,
    fits: (side, slack) => fitsIn({box: around(side), bounds, slack}),
  })
  const side = settled ?? carried.side
  const shift = settled ? {x: 0, y: 0} : overflow(around(side), bounds)
  return {
    panel: moveBy(options.panel, shift),
    launcher: moveBy(around(side), shift),
    carried: {...carried, side},
  }
}

function carry(options: {drag: Drag; point: Point; viewport: Size; launcher: Size}): Drag {
  const {drag, point, viewport} = options
  const {carried, panel} = drag
  if (!carried || !panel) return drag
  const held: Point = drag.from === 'header' ? panel : drag.launcher
  const reach = {x: drag.grab.x - held.x, y: drag.grab.y - held.y}
  const launcherBox = {...options.launcher, left: drag.box.left + drag.launcher.x, top: drag.box.top + drag.launcher.y}
  const panelSize = {width: panel.width, height: panel.height}
  const panelAt = {...panelSize, left: drag.box.left + panel.x, top: drag.box.top + panel.y}
  const anchoredAt = moveBy(panelAt, overflow(panelAt, gutterBounds(panelSize, viewport)))
  const parts =
    drag.from === 'header'
      ? carryLauncher({
          panel: insideWindow({...panelSize, left: point.x - reach.x, top: point.y - reach.y}, viewport),
          launcher: options.launcher,
          tie: {x: launcherBox.left - anchoredAt.left, y: launcherBox.top - anchoredAt.top},
          carried,
          viewport,
        })
      : carryPanel({
          launcher: insideWindow({...launcherBox, left: point.x - reach.x, top: point.y - reach.y}, viewport),
          panel: panelSize,
          carried,
          viewport,
        })
  const frame = framed(parts)
  const heldAt = drag.from === 'header' ? (frame.panel ?? frame.launcher) : frame.launcher
  return {...drag, ...frame, carried: parts.carried, grab: {x: heldAt.x + reach.x, y: heldAt.y + reach.y}}
}

export function isDrawerPull(drag: Drag, value: Place): boolean {
  const pulled = drag.from === 'tab' || (drag.panel !== null && (drag.from === 'header' || drag.from === 'foot'))
  return value.kind === 'docked' && pulled && !drag.broke
}

export type PullBend = {depth: number; peak: number}

function rubber(distance: number): number {
  return (1 - 1 / ((RUBBER * distance) / BREAKAWAY + 1)) * BREAKAWAY
}

export function pullBend(drag: Drag, value: Place): PullBend | null {
  if (value.kind !== 'docked' || drag.from === 'tab' || !drag.moved || !isDrawerPull(drag, value)) return null
  const dx = drag.last.x - drag.start.x
  const dy = drag.last.y - drag.start.y
  const distance = Math.hypot(dx, dy)
  const toward = {left: dx, right: -dx, top: dy, bottom: -dy}[value.edge]
  return {
    depth: distance > 0 ? (rubber(distance) * toward) / distance : 0,
    peak: isSideEdge(value.edge) ? drag.last.y : drag.last.x,
  }
}

export function moveDrag({
  drag,
  point,
  t,
  value,
  viewport,
  launcher,
  panel,
}: {
  drag: Drag
  point: Point
  t: number
  value: Place
  viewport: Size
  launcher: Size
  panel: Size
}): Drag {
  const dx = point.x - drag.start.x
  const dy = point.y - drag.start.y
  const distance = Math.hypot(dx, dy)
  const elapsed = t - drag.last.t
  const velocity =
    elapsed > 0
      ? {
          x: ((point.x - drag.last.x) * VELOCITY_FRAME_MS) / elapsed,
          y: ((point.y - drag.last.y) * VELOCITY_FRAME_MS) / elapsed,
        }
      : drag.velocity
  const last = {...point, t}
  if (!drag.moved && distance <= DRAG_THRESHOLD) return {...drag, velocity, last}

  const pulled = isDrawerPull(drag, value)
  if (pulled && distance < BREAKAWAY) {
    const stretch = distance > 0 ? rubber(distance) / distance : 0
    return {
      ...drag,
      moved: true,
      velocity,
      last,
      box: {
        ...drag.box,
        left: drag.start.x - drag.grab.x + dx * stretch,
        top: drag.start.y - drag.grab.y + dy * stretch,
      },
    }
  }

  let next = drag
  if (drag.from === 'tab') {
    next = {
      ...drag,
      box: {...drag.box, ...launcher},
      grab: {x: launcher.width / 2, y: launcher.height / 2},
      broke: drag.broke || pulled,
    }
  } else if (pulled) {
    const {side, spot} = readHome(value)
    const floatingLauncher = spotBox({spot, viewport, launcher})
    const floatingPanel = panelBeside({launcher: floatingLauncher, panel, side, viewport})
    const panelGrab = {
      x: clamp(drag.grab.x - (drag.panel?.x ?? 0), 0, floatingPanel.width),
      y: clamp(drag.grab.y - (drag.panel?.y ?? 0), 0, floatingPanel.height),
    }
    const grabAt =
      drag.from === 'foot'
        ? {x: floatingLauncher.left + launcher.width / 2, y: floatingLauncher.top + launcher.height / 2}
        : {x: floatingPanel.left + panelGrab.x, y: floatingPanel.top + panelGrab.y}
    next = {
      ...startDrag({from: drag.from, point: grabAt, t, launcher: floatingLauncher, panel: floatingPanel}),
      start: drag.start,
      broke: true,
    }
  }

  return {...follow({drag: next, point, viewport, launcher}), moved: true, velocity, last}
}

function follow(options: {drag: Drag; point: Point; viewport: Size; launcher: Size}): Drag {
  const {drag, point, viewport} = options
  if (drag.carried && drag.from !== 'tab') return carry(options)
  const {box, grab} = drag
  return {
    ...drag,
    box: {
      ...box,
      left: clamp(point.x - grab.x, 0, Math.max(0, viewport.width - box.width)),
      top: clamp(point.y - grab.y, 0, Math.max(0, viewport.height - box.height)),
    },
  }
}

export function hotEdge({
  drag,
  viewport,
  launcher,
  dockAllowed,
}: {
  drag: Drag
  viewport: Size
  launcher: Size
  dockAllowed: boolean
}): TriggerEdge | null {
  if (!drag.moved || !dockAllowed) return null
  const at = launcherAt(drag)
  const box = drag.from === 'header' ? drag.box : {left: at.x, top: at.y, ...launcher}
  return touchedEdge({box, viewport})
}

function launcherAt(drag: Drag): Point {
  return {x: drag.box.left + drag.launcher.x, y: drag.box.top + drag.launcher.y}
}

export function hotCorner({
  drag,
  viewport,
  launcher,
  magnetic,
}: {
  drag: Drag
  viewport: Size
  launcher: Size
  magnetic: boolean
}): TriggerCorner | null {
  if (!drag.moved) return null
  const at = launcherAt(drag)
  const corner = magnetic
    ? directionCorner({
        dx: drag.last.x - drag.start.x,
        dy: drag.last.y - drag.start.y,
        fallback: quadrantCorner({at, size: launcher, viewport}),
      })
    : cornerAt({at, bounds: launcherBounds({viewport, launcher})})
  return corner === drag.snoozed ? null : corner
}

function releasedSide(options: {drag: Drag; launcher: Box; viewport: Size}): Side {
  const {drag, launcher, viewport} = options
  return drag.carried?.side ?? readSide({launcher, viewport})
}

export function releasePlace({
  drag,
  value,
  viewport,
  launcher,
  open,
  dockAllowed,
  magnetic,
  throwPlays,
  t,
}: {
  drag: Drag
  value: Place
  viewport: Size
  launcher: Size
  open: boolean
  dockAllowed: boolean
  throwPlays: boolean
  magnetic: boolean
  t: number
}): {value: Place; path: Point[]} {
  if (!drag.moved || isDrawerPull(drag, value)) return {value, path: []}

  const at = launcherAt(drag)
  const box = {left: at.x, top: at.y, ...launcher}
  const home = readHome(value)
  const side = releasedSide({drag, launcher: box, viewport})
  const corner = hotCorner({drag, viewport, launcher, magnetic})
  if (corner) return {value: {kind: 'floating', spot: {kind: 'corner', corner}, side}, path: []}

  const edge = hotEdge({drag, viewport, launcher, dockAllowed})
  if (edge) return {value: {kind: 'docked', edge, tab: tabPercent({edge, launcher: box, viewport}), home}, path: []}

  const bounds = launcherBounds({viewport, launcher})
  const resting = {x: clamp(at.x, bounds.minX, bounds.maxX), y: clamp(at.y, bounds.minY, bounds.maxY)}
  const path =
    drag.from === 'launcher' && !open && t - drag.last.t <= STALE_RELEASE_MS
      ? throwPath({from: resting, velocity: drag.velocity, bounds})
      : []
  const end = path.at(-1) ?? resting
  const pinned = path.length
    ? thrownCorner({
        velocity: drag.velocity,
        end,
        bounds,
        magnetic,
        fallback: quadrantCorner({at, size: launcher, viewport}),
      })
    : null
  const floating: Floating = {
    kind: 'floating',
    spot: pinned
      ? {kind: 'corner', corner: pinned}
      : pointSpot({box: {left: end.x, top: end.y, ...launcher}, viewport}),
    side,
  }
  return {value: floating, path: throwPlays ? path : []}
}
