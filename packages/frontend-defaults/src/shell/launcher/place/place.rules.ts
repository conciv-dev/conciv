import {clamp} from 'es-toolkit'
import {GUTTER, launcherBounds, launcherUnder, type Boxes} from '../boxes.js'
import {
  directionCorner,
  isSideEdge,
  offScreenEdge,
  quadrantCorner,
  stepAxis,
  toPercent,
  type Bounds,
  type TriggerCoords,
  type TriggerCorner,
  type TriggerEdge,
} from '../geometry.js'
import type {Box, Size} from '../layout.js'
import {readHome, type Carry, type Gesture, type PlaceState, type Settled, type Spot} from '../place.js'

const DRAG_THRESHOLD = 4
const DOCK_BREAKAWAY = 80
const MIN_SPEED = 0.1
const FRAME_MS = 16
const STALE_RELEASE_MS = 50
const NUDGE = 16
const TAB_LENGTH = 44
const TAB_PAD = 8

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
  | {type: 'release'; x: number; y: number; t: number; shift: boolean}
  | {type: 'cancel'}
  | {type: 'throw-step'}
  | {type: 'hold-elapsed'}
  | {type: 'tab-click'}
  | {type: 'choose'; at: TriggerEdge | 'float'}
  | {type: 'nudge'; dx: -1 | 0 | 1; dy: -1 | 0 | 1}
  | {type: 'pin'; dx: -1 | 0 | 1; dy: -1 | 0 | 1}
  | {type: 'reset'}
  | {type: 'place.set'; place: Settled}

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

type Idle = Extract<PlaceState, {phase: 'idle'}>
type Pulling = Extract<PlaceState, {phase: 'pulling'}>
type Moving = Exclude<PlaceState, Idle | Pulling>
type Press = Extract<PlaceEvent, {type: 'press'}>
type Move = Extract<PlaceEvent, {type: 'move'}>
type Release = Extract<PlaceEvent, {type: 'release'}>
type Aim = {corner: TriggerCorner | null; edge: TriggerEdge | null; snoozed: TriggerCorner | null}

const SAVE: PlaceEffect = {type: 'save'}

function still(state: PlaceState): PlaceStep {
  return {state, effects: []}
}

function settle(place: Settled, effects: readonly PlaceEffect[], carry: Carry | null = null): PlaceStep {
  return {state: {phase: 'idle', place, carry}, effects}
}

function idleAt(place: Settled): Idle {
  return {phase: 'idle', place, carry: null}
}

function readPointer(gesture: Gesture): TriggerCoords {
  return {x: gesture.at.x + gesture.grab.x, y: gesture.at.y + gesture.grab.y}
}

function readStart(gesture: Gesture): TriggerCoords {
  return {x: gesture.start.x - gesture.grab.x, y: gesture.start.y - gesture.grab.y}
}

function readBounds(env: PlaceEnv): Bounds {
  return launcherBounds({viewport: env.viewport, launcher: env.launcher})
}

function inBounds(at: TriggerCoords, bounds: Bounds): TriggerCoords {
  return {
    x: clamp(at.x, bounds.minX, Math.max(bounds.minX, bounds.maxX)),
    y: clamp(at.y, bounds.minY, Math.max(bounds.minY, bounds.maxY)),
  }
}

function pointSpot(at: TriggerCoords, bounds: Bounds): Spot {
  return {
    kind: 'point',
    x: toPercent({pos: at.x, min: bounds.minX, max: bounds.maxX}),
    y: toPercent({pos: at.y, min: bounds.minY, max: bounds.maxY}),
  }
}

function homeBox(place: Settled, env: PlaceEnv): Box {
  return env.boxes(idleAt({kind: 'floating', spot: readHome(place)})).launcher.box
}

function tabPercent(options: {edge: TriggerEdge; box: Box; env: PlaceEnv}): number {
  const {edge, box, env} = options
  const across = isSideEdge(edge)
  const pos = across ? box.top + (box.height - TAB_LENGTH) / 2 : box.left + (box.width - TAB_LENGTH) / 2
  const length = across ? env.viewport.height : env.viewport.width
  return toPercent({pos, min: TAB_PAD, max: length - TAB_LENGTH - TAB_PAD})
}

function tabShown(place: Settled, env: PlaceEnv): boolean {
  return place.kind === 'docked' && env.dockAllowed
}

function refocus(options: {from: Settled; to: Settled; env: PlaceEnv}): PlaceEffect[] {
  const {from, to, env} = options
  if (env.open || tabShown(from, env) === tabShown(to, env)) return []
  return [{type: 'focus', target: tabShown(to, env) ? 'tab' : 'launcher'}]
}

function ending(gesture: Gesture): PlaceEffect[] {
  return [{type: 'release-capture', pointer: gesture.pointer}, {type: 'cancel-hold'}]
}

function magneticFallback(state: Moving, env: PlaceEnv): TriggerCorner {
  const spot = readHome(state.place)
  if (spot.kind === 'corner') return spot.corner
  return quadrantCorner({at: readStart(state.gesture), size: env.launcher, viewport: env.viewport})
}

function magneticCorner(state: Moving, env: PlaceEnv): TriggerCorner | null {
  const {gesture} = state
  if (offScreenEdge({at: gesture.at, size: env.launcher, viewport: env.viewport})) return null
  const from = readStart(gesture)
  return directionCorner({
    dx: gesture.at.x - from.x,
    dy: gesture.at.y - from.y,
    fallback: magneticFallback(state, env),
  })
}

function aim(options: {state: Moving; env: PlaceEnv; magnetic: boolean}): Aim {
  const {state, env, magnetic} = options
  const marks = env.boxes({...state, gesture: {...state.gesture, snoozed: null}}).marks
  const found = magnetic ? magneticCorner(state, env) : marks.corner
  const snoozed = found !== null && found === state.gesture.snoozed ? found : null
  return {corner: snoozed ? null : found, edge: found ? null : marks.edge, snoozed}
}

function carriedBox(state: Moving, env: PlaceEnv): Box {
  const boxes = env.boxes({...state, phase: 'dragging', gesture: {...state.gesture, at: readStart(state.gesture)}})
  const launcher = boxes.launcher.box
  const panel = boxes.panel.box
  const left = Math.min(launcher.left, panel.left)
  const top = Math.min(launcher.top, panel.top)
  return {
    left,
    top,
    width: Math.max(launcher.left + launcher.width, panel.left + panel.width) - left,
    height: Math.max(launcher.top + launcher.height, panel.top + panel.height) - top,
  }
}

function readDelta(options: {state: Moving; event: Move; env: PlaceEnv}): TriggerCoords {
  const {state, event, env} = options
  const {gesture} = state
  const dx = event.x - gesture.start.x
  const dy = event.y - gesture.start.y
  if (!gesture.carry) return {x: dx, y: dy}
  const box = carriedBox(state, env)
  return {
    x: clamp(dx, GUTTER - box.left, env.viewport.width - GUTTER - box.left - box.width),
    y: clamp(dy, GUTTER - box.top, env.viewport.height - GUTTER - box.top - box.height),
  }
}

function follow(options: {state: Moving; event: Move; env: PlaceEnv; delta: TriggerCoords}): Gesture {
  const {state, event, env, delta} = options
  const {gesture} = state
  const from = readStart(gesture)
  const free = {x: from.x + delta.x, y: from.y + delta.y}
  const {width, height} = env.launcher
  const at = gesture.carry
    ? free
    : {
        x: clamp(free.x, -width / 2, env.viewport.width - width / 2),
        y: clamp(free.y, -height / 2, env.viewport.height - height / 2),
      }
  const elapsed = event.t - gesture.lastT
  const last = readPointer(gesture)
  const velocity =
    elapsed > 0
      ? {
          x: ((at.x + gesture.grab.x - last.x) / elapsed) * FRAME_MS,
          y: ((at.y + gesture.grab.y - last.y) / elapsed) * FRAME_MS,
        }
      : gesture.velocity
  return {...gesture, at, velocity, lastT: event.t}
}

function restart(options: {gesture: Gesture; event: Move; at: TriggerCoords; carry: Carry | null}): Gesture {
  const {gesture, event, at, carry} = options
  return {
    ...gesture,
    start: {x: event.x, y: event.y},
    at,
    grab: {x: event.x - at.x, y: event.y - at.y},
    moved: true,
    carry,
    snoozed: null,
    velocity: {x: 0, y: 0},
    lastT: event.t,
  }
}

function capture(gesture: Gesture): PlaceEffect {
  return {type: 'capture', pointer: gesture.pointer}
}

function pullOff(options: {place: Settled; gesture: Gesture; event: Move; env: PlaceEnv}): PlaceStep {
  const {place, gesture, event, env} = options
  const at = {x: event.x - env.launcher.width / 2, y: event.y - env.launcher.height / 2}
  return {
    state: {phase: 'dragging', place, gesture: restart({gesture, event, at, carry: null})},
    effects: [capture(gesture)],
  }
}

function breakOut(options: {state: Pulling; event: Move; env: PlaceEnv}): PlaceStep {
  const {state, event, env} = options
  const {gesture} = state
  const floating: Settled = {kind: 'floating', spot: readHome(state.place)}
  const size = env.boxes(idleAt(floating)).panel.box
  const drawer = env.boxes(idleAt(state.place)).panel.box
  const fraction = clamp((gesture.start.x - drawer.left) / drawer.width, 0, 1)
  const under = launcherUnder({
    panel: {
      left: event.x - fraction * size.width,
      top: event.y - (gesture.start.y - drawer.top),
      width: size.width,
      height: size.height,
    },
    launcher: env.launcher,
    viewport: env.viewport,
  })
  const carry: Carry = {
    side: {
      vertical: under.launcher.top > under.panel.top ? 'above' : 'below',
      horizontal: under.launcher.left > under.panel.left ? 'right' : 'left',
    },
    height: size.height,
  }
  const at = {x: under.launcher.left, y: under.launcher.top}
  return {
    state: {phase: 'dragging', place: state.place, gesture: restart({gesture, event, at, carry})},
    effects: [capture(gesture)],
  }
}

function press(state: Idle, event: Press, env: PlaceEnv): PlaceStep {
  const {place} = state
  const shown = tabShown(place, env)
  if (event.on === 'tab' ? !shown || env.open : shown && !env.open) return still(state)
  const box = env.boxes(state).launcher.box
  const gesture: Gesture = {
    start: {x: event.x, y: event.y},
    at: {x: box.left, y: box.top},
    grab: {x: event.x - box.left, y: event.y - box.top},
    moved: false,
    carry: event.carry,
    snoozed: null,
    velocity: {x: 0, y: 0},
    lastT: event.t,
    pointer: event.pointer,
    on: event.on,
  }
  if (place.kind === 'docked' && shown && event.on !== 'tab')
    return still({phase: 'pulling', place, gesture: {...gesture, carry: null}})
  return still({phase: 'pressed', place, gesture})
}

function choose(state: Idle, at: TriggerEdge | 'float', env: PlaceEnv): PlaceStep {
  const {place} = state
  if (at === 'float') {
    if (place.kind === 'floating') return still(state)
    const next: Settled = {kind: 'floating', spot: place.home}
    return settle(next, [SAVE, ...refocus({from: place, to: next, env})])
  }
  const next: Settled = {
    kind: 'docked',
    edge: at,
    tab: tabPercent({edge: at, box: homeBox(place, env), env}),
    home: readHome(place),
  }
  return settle(next, [SAVE, ...refocus({from: place, to: next, env})])
}

function nudge(state: Idle, step: {dx: number; dy: number}, env: PlaceEnv): PlaceStep {
  const box = homeBox(state.place, env)
  const bounds = readBounds(env)
  const at = inBounds({x: box.left + step.dx * NUDGE, y: box.top + step.dy * NUDGE}, bounds)
  const next: Settled = {kind: 'floating', spot: pointSpot(at, bounds)}
  return settle(next, [SAVE, ...refocus({from: state.place, to: next, env})])
}

function pin(state: Idle, step: {dx: number; dy: number}, env: PlaceEnv): PlaceStep {
  const spot = readHome(state.place)
  const box = homeBox(state.place, env)
  const corner = directionCorner({
    dx: step.dx * NUDGE,
    dy: step.dy * NUDGE,
    fallback:
      spot.kind === 'corner'
        ? spot.corner
        : quadrantCorner({at: {x: box.left, y: box.top}, size: env.launcher, viewport: env.viewport}),
  })
  if (!corner) return still(state)
  const next: Settled = {kind: 'floating', spot: {kind: 'corner', corner}}
  return settle(next, [SAVE, ...refocus({from: state.place, to: next, env})])
}

function fromIdle(state: Idle, event: PlaceEvent, env: PlaceEnv): PlaceStep {
  switch (event.type) {
    case 'press':
      return press(state, event, env)
    case 'tab-click':
      if (!tabShown(state.place, env)) return still(state)
      return {state, effects: [{type: env.open ? 'close' : 'open'}]}
    case 'choose':
      return choose(state, event.at, env)
    case 'nudge':
      return nudge(state, event, env)
    case 'pin':
      return pin(state, event, env)
    case 'reset':
      return settle(env.seed, [SAVE, ...refocus({from: state.place, to: env.seed, env})])
    case 'place.set':
      return settle(event.place, [SAVE, ...refocus({from: state.place, to: event.place, env})])
    default:
      return still(state)
  }
}

function drag(options: {state: Moving; event: Move; env: PlaceEnv; effects: readonly PlaceEffect[]}): PlaceStep {
  const {state, event, env, effects} = options
  const gesture = follow({state, event, env, delta: readDelta({state, event, env})})
  const moved: Moving = {phase: 'dragging', place: state.place, gesture: {...gesture, moved: true}}
  const target = aim({state: moved, env, magnetic: env.magnetic || event.shift})
  const hold: PlaceEffect[] = target.corner ? [{type: 'hold'}] : []
  return {
    state: {...moved, gesture: {...moved.gesture, snoozed: target.snoozed}},
    effects: [...effects, {type: 'cancel-hold'}, ...hold],
  }
}

function fromPressed(state: Moving, event: PlaceEvent, env: PlaceEnv): PlaceStep {
  switch (event.type) {
    case 'move': {
      const delta = readDelta({state, event, env})
      if (Math.hypot(delta.x, delta.y) <= DRAG_THRESHOLD)
        return still({...state, gesture: follow({state, event, env, delta})})
      if (state.gesture.on === 'tab') return pullOff({place: state.place, gesture: state.gesture, event, env})
      return drag({state, event, env, effects: [capture(state.gesture)]})
    }
    case 'release':
      return settle(state.place, [])
    case 'cancel':
      return settle(state.place, ending(state.gesture))
    default:
      return still(state)
  }
}

function fromPulling(state: Pulling, event: PlaceEvent, env: PlaceEnv): PlaceStep {
  switch (event.type) {
    case 'move': {
      const {gesture} = state
      if (Math.hypot(event.x - gesture.start.x, event.y - gesture.start.y) > DOCK_BREAKAWAY)
        return gesture.on === 'header'
          ? breakOut({state, event, env})
          : pullOff({place: state.place, gesture, event, env})
      const at = {x: event.x - gesture.grab.x, y: event.y - gesture.grab.y}
      return still({...state, gesture: {...gesture, at, lastT: event.t}})
    }
    case 'release':
      return settle(state.place, [])
    case 'cancel':
      return settle(state.place, ending(state.gesture))
    default:
      return still(state)
  }
}

function drop(state: Moving, event: Release, env: PlaceEnv): PlaceStep {
  const {place, gesture} = state
  const target = aim({state, env, magnetic: env.magnetic || event.shift})
  if (target.edge) {
    const box = {left: gesture.at.x, top: gesture.at.y, ...env.launcher}
    const tab = tabPercent({edge: target.edge, box, env})
    return settle({kind: 'docked', edge: target.edge, tab, home: readHome(place)}, [...ending(gesture), SAVE])
  }
  if (target.corner)
    return settle(
      {kind: 'floating', spot: {kind: 'corner', corner: target.corner}},
      [...ending(gesture), SAVE],
      gesture.carry,
    )
  const bounds = readBounds(env)
  const at = inBounds(gesture.at, bounds)
  const stale = event.t - gesture.lastT > STALE_RELEASE_MS || gesture.carry !== null
  const velocity = stale ? {x: 0, y: 0} : gesture.velocity
  if (Math.hypot(velocity.x, velocity.y) > MIN_SPEED)
    return {
      state: {phase: 'throwing', place, gesture: {...gesture, at, velocity, snoozed: null}},
      effects: [...ending(gesture), {type: 'frame'}],
    }
  return settle({kind: 'floating', spot: pointSpot(at, bounds)}, [...ending(gesture), SAVE], gesture.carry)
}

function fromDragging(state: Moving, event: PlaceEvent, env: PlaceEnv): PlaceStep {
  switch (event.type) {
    case 'move':
      return drag({state, event, env, effects: []})
    case 'release':
      return drop(state, event, env)
    case 'hold-elapsed': {
      const {corner} = aim({state, env, magnetic: env.magnetic})
      return corner ? still({...state, gesture: {...state.gesture, snoozed: corner}}) : still(state)
    }
    case 'cancel':
      return settle(state.place, ending(state.gesture))
    default:
      return still(state)
  }
}

function glide(state: Moving, env: PlaceEnv): PlaceStep {
  const {gesture} = state
  const bounds = readBounds(env)
  const x = stepAxis({pos: gesture.at.x, vel: gesture.velocity.x, min: bounds.minX, max: bounds.maxX})
  const y = stepAxis({pos: gesture.at.y, vel: gesture.velocity.y, min: bounds.minY, max: bounds.maxY})
  const thrown: Moving = {...state, gesture: {...gesture, at: {x: x.pos, y: y.pos}, velocity: {x: x.vel, y: y.vel}}}
  if (Math.hypot(x.vel, y.vel) > MIN_SPEED) return {state: thrown, effects: [{type: 'frame'}]}
  const corner = env.magnetic
    ? directionCorner({dx: x.vel, dy: y.vel, fallback: magneticFallback(thrown, env), deadzone: 0})
    : env.boxes(thrown).marks.corner
  const spot: Spot = corner ? {kind: 'corner', corner} : pointSpot(thrown.gesture.at, bounds)
  return settle({kind: 'floating', spot}, [SAVE])
}

function fromThrowing(state: Moving, event: PlaceEvent, env: PlaceEnv): PlaceStep {
  switch (event.type) {
    case 'throw-step':
      return glide(state, env)
    case 'cancel':
      return settle(state.place, ending(state.gesture))
    default:
      return still(state)
  }
}

export function startPlace(place: Settled): PlaceStep {
  return still(idleAt(place))
}

export function transitionPlace(state: PlaceState, event: PlaceEvent, env: PlaceEnv): PlaceStep {
  switch (state.phase) {
    case 'idle':
      return fromIdle(state, event, env)
    case 'pressed':
      return fromPressed(state, event, env)
    case 'pulling':
      return fromPulling(state, event, env)
    case 'dragging':
      return fromDragging(state, event, env)
    case 'throwing':
      return fromThrowing(state, event, env)
  }
}
