import {clamp, isEqual} from 'es-toolkit'
import {
  besideBox,
  cornerAt,
  GUTTER,
  directionCorner,
  isSideEdge,
  launcherAround,
  launcherBounds,
  mascotIn,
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
  labelLeft: boolean
  velocity: Point
  last: {x: number; y: number; t: number}
}

function carriedBy(launcher: Box, panel: Box): Carried {
  const side: Side = {
    vertical: panel.top + panel.height / 2 < launcher.top + launcher.height / 2 ? 'above' : 'below',
    horizontal: panel.left + panel.width / 2 < launcher.left + launcher.width / 2 ? 'right' : 'left',
  }
  const beside = panel.top < launcher.top + launcher.height && panel.top + panel.height > launcher.top
  return {side, first: side, beside}
}

function framed(parts: {launcher: Box; panel: Box | null}): Pick<Drag, 'box' | 'launcher' | 'panel'> {
  const {launcher, panel} = parts
  const boxes = panel ? [launcher, panel] : [launcher]
  const left = Math.min(...boxes.map((box) => box.left))
  const top = Math.min(...boxes.map((box) => box.top))
  const right = Math.max(...boxes.map((box) => box.left + box.width))
  const bottom = Math.max(...boxes.map((box) => box.top + box.height))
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
  labelLeft,
}: {
  from: Drag['from']
  point: Point
  t: number
  launcher: Box
  panel: Box | null
  labelLeft: boolean
}): Drag {
  const frame = framed({launcher, panel})
  return {
    from,
    start: point,
    grab: {x: point.x - frame.box.left, y: point.y - frame.box.top},
    ...frame,
    carried: panel ? carriedBy(launcher, panel) : null,
    moved: false,
    broke: false,
    snoozed: null,
    labelLeft,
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

function overflow(box: Box, bounds: Bounds): Point {
  return {
    x: clamp(box.left, bounds.minX, bounds.maxX) - box.left,
    y: clamp(box.top, bounds.minY, bounds.maxY) - box.top,
  }
}

function moveBy(box: Box, by: Point): Box {
  return {...box, left: box.left + by.x, top: box.top + by.y}
}

function within(box: Box, viewport: Size, gutter = GUTTER): Box {
  return moveBy(box, overflow(box, launcherBounds({viewport, launcher: box, gutter})))
}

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

function settle(options: {
  carried: Carried
  held: Box
  anchored: Box
  bounds: Bounds
  carriedAt: (held: Box, side: Side) => Box
}): {side: Side; shift: Point} {
  const {carried, held, anchored, bounds, carriedAt} = options
  const fits = (side: Side, slack: Point): boolean => fitsIn({box: carriedAt(anchored, side), bounds, slack})
  const back = AXES.reduce((side, axis) => {
    const slack = axis === 'horizontal' ? {x: FLIP_SLACK, y: 0} : {x: 0, y: FLIP_SLACK}
    return side[axis] !== carried.first[axis] && fits(flip(side, axis), slack) ? flip(side, axis) : side
  }, carried.side)
  const settled = [
    back,
    flip(back, 'horizontal'),
    flip(back, 'vertical'),
    flip(flip(back, 'horizontal'), 'vertical'),
  ].find((side) => fits(side, NO_SLACK))
  if (settled) return {side: settled, shift: NO_SLACK}
  const blocked = overflow(carriedAt(anchored, carried.side), bounds)
  const stop = overflow(carriedAt(held, carried.side), bounds)
  return {side: carried.side, shift: {x: blocked.x ? stop.x : 0, y: blocked.y ? stop.y : 0}}
}

function follow(options: {drag: Drag; point: Point; viewport: Size; launcher: Size}): Drag {
  const {drag, point, viewport, launcher} = options
  const {carried, panel} = drag
  if (!carried || !panel || drag.from === 'tab') {
    return {...drag, box: within({...drag.box, left: point.x - drag.grab.x, top: point.y - drag.grab.y}, viewport, 0)}
  }
  const header = drag.from === 'header'
  const panelSize = {width: panel.width, height: panel.height}
  const heldOffset = header ? panel : drag.launcher
  const reach = {x: drag.grab.x - heldOffset.x, y: drag.grab.y - heldOffset.y}
  const held = within(
    {...(header ? panelSize : launcher), left: point.x - reach.x, top: point.y - reach.y},
    viewport,
    0,
  )
  const anchored = within(held, viewport)
  const beside = carried.beside && (header || !stacks({launcher: anchored, panel: panelSize, viewport}))
  const panelNow = within({...panelSize, left: drag.box.left + panel.x, top: drag.box.top + panel.y}, viewport)
  const tie = {x: drag.box.left + drag.launcher.x - panelNow.left, y: drag.box.top + drag.launcher.y - panelNow.top}
  const carriedAt = header
    ? (box: Box, side: Side): Box => {
        const panelAt = within(box, viewport)
        return isEqual(side, carried.side)
          ? {...launcher, left: panelAt.left + tie.x, top: panelAt.top + tie.y}
          : launcherAround({panel: panelAt, launcher, side, beside, labelLeft: drag.labelLeft})
      }
    : (box: Box, side: Side): Box =>
        beside
          ? besideBox({launcher: box, panel: panelSize, side})
          : stackedBox({
              launcher: box,
              mascot: mascotIn({launcher: box, labelLeft: drag.labelLeft}),
              panel: panelSize,
              side,
            })
  const bounds = launcherBounds({viewport, launcher: header ? launcher : panelSize})
  const {side, shift} = settle({carried, held, anchored, bounds, carriedAt})
  const heldBox = moveBy(held, shift)
  const carriedBox = header
    ? moveBy(carriedAt(held, side), shift)
    : panelBeside({
        launcher: heldBox,
        mascot: mascotIn({launcher: heldBox, labelLeft: drag.labelLeft}),
        panel: panelSize,
        side,
        viewport,
      })
  const frame = framed(header ? {launcher: carriedBox, panel: heldBox} : {launcher: heldBox, panel: carriedBox})
  return {
    ...drag,
    ...frame,
    carried: {...carried, side, beside},
    grab: {x: heldBox.left - frame.box.left + reach.x, y: heldBox.top - frame.box.top + reach.y},
  }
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
      ...startDrag({
        from: drag.from,
        point: grabAt,
        t,
        launcher: floatingLauncher,
        panel: floatingPanel,
        labelLeft: drag.labelLeft,
      }),
      start: drag.start,
      broke: true,
    }
  }

  return {...follow({drag: next, point, viewport, launcher}), moved: true, velocity, last}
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
  return drag.carried?.side ?? readSide({mascot: mascotIn({launcher, labelLeft: drag.labelLeft}), viewport})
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
      : pointSpot({
          mascot: mascotIn({launcher: {left: end.x, top: end.y, ...launcher}, labelLeft: drag.labelLeft}),
          viewport,
        }),
    side,
  }
  return {value: floating, path: throwPlays ? path : []}
}
