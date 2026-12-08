import {clamp} from 'es-toolkit'
import {
  cornerAt,
  directionCorner,
  isSideEdge,
  launcherBounds,
  panelBeside,
  pointSpot,
  quadrantCorner,
  readSide,
  spotBox,
  tabPercent,
  throwPath,
  thrownCorner,
  touchedEdge,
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

export type Drag = {
  from: 'launcher' | 'tab' | 'header' | 'foot'
  start: Point
  grab: Point
  box: Box
  launcher: Point
  panel: (Point & Size) | null
  moved: boolean
  broke: boolean
  snoozed: TriggerCorner | null
  velocity: Point
  last: {x: number; y: number; t: number}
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
  const left = Math.min(launcher.left, panel?.left ?? launcher.left)
  const top = Math.min(launcher.top, panel?.top ?? launcher.top)
  const right = Math.max(launcher.left + launcher.width, panel ? panel.left + panel.width : left)
  const bottom = Math.max(launcher.top + launcher.height, panel ? panel.top + panel.height : top)
  return {
    from,
    start: point,
    grab: {x: point.x - left, y: point.y - top},
    box: {left, top, width: right - left, height: bottom - top},
    launcher: {x: launcher.left - left, y: launcher.top - top},
    panel: panel ? {x: panel.left - left, y: panel.top - top, width: panel.width, height: panel.height} : null,
    moved: false,
    broke: false,
    snoozed: null,
    velocity: {x: 0, y: 0},
    last: {...point, t},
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
      ...startDrag({from: drag.from, point: grabAt, t, launcher: floatingLauncher, panel: floatingPanel}),
      start: drag.start,
      broke: true,
    }
  }

  const {box, grab} = next
  return {
    ...next,
    moved: true,
    velocity,
    last,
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

function releasedSide(options: {drag: Drag; home: Side; launcher: Box; viewport: Size}): Side {
  const {drag, home, launcher, viewport} = options
  const carried = drag.panel
  if (!carried) return readSide({launcher, viewport})
  if (carried.y >= drag.launcher.y + launcher.height) return {...home, vertical: 'below'}
  if (carried.y + carried.height <= drag.launcher.y) return {...home, vertical: 'above'}
  return home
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
  const side = releasedSide({drag, home: home.side, launcher: box, viewport})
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
