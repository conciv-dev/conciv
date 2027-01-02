import {isServer} from 'solid-js/web'
import {resolveView} from './realm.js'
import {type Accessor, createSignal, onCleanup} from 'solid-js'
import {useEnvironmentContext} from '@ark-ui/solid/environment'
import {REDUCED_MOTION_QUERY} from '@internal/uno-preset/media'

export type Spring = {value: number; velocity: number}

export type SpringConfig = {stiffness: number; damping: number; mass: number}

export type PlacementSide = 'top' | 'bottom' | 'left' | 'right'

export type Point = {x: number; y: number}

export type FrameTick = 'next-frame' | 'done'

const MAX_FRAME_SECONDS = 1 / 20
const MIN_FRAME_SECONDS = 1 / 240
const SUBSTEP_SECONDS = 1 / 240
const SPRING_SAMPLES = 40
const SPRING_SETTLE = 6.2

const POP_IN_DURATION = 160
const POP_OUT_DURATION = 128
const POP_SCALE = 0.94
const POP_BLUR = 4
const POP_RISE = 4
const SHOWN_POP: Keyframe = {opacity: 1, scale: '1', translate: '0px 0px', filter: 'blur(0px)'}
const TOWARD_TRIGGER: Record<PlacementSide, Point> = {
  top: {x: 0, y: 1},
  bottom: {x: 0, y: -1},
  left: {x: 1, y: 0},
  right: {x: -1, y: 0},
}

const documentReducedMotion = Symbol('conciv.reduced-motion')
type ReducedMotionDocument = Document & {[documentReducedMotion]?: Accessor<boolean>}

function askReducedMotion(view: Window & typeof globalThis): Accessor<boolean> {
  const query = view.matchMedia(REDUCED_MOTION_QUERY)
  const [matches, setMatches] = createSignal(query.matches)
  query.addEventListener('change', (event) => setMatches(event.matches))
  return matches
}

export function prefersReducedMotion(): boolean {
  if (isServer) return false
  const doc: ReducedMotionDocument = useEnvironmentContext()().getDocument()
  const view = doc.defaultView
  if (!view?.matchMedia) return false
  return (doc[documentReducedMotion] ??= askReducedMotion(view))()
}

export function clamp(options: {value: number; min: number; max: number}): number {
  return Math.min(options.max, Math.max(options.min, options.value))
}

export function springStep(options: {spring: Spring; target: number; config: SpringConfig; seconds: number}): Spring {
  const steps = Math.max(1, Math.ceil(options.seconds / SUBSTEP_SECONDS))
  const seconds = options.seconds / steps
  return Array.from({length: steps}).reduce<Spring>(
    (spring) => springSubstep({spring, target: options.target, config: options.config, seconds}),
    options.spring,
  )
}

function springSubstep(options: {spring: Spring; target: number; config: SpringConfig; seconds: number}): Spring {
  const {spring, target, config, seconds} = options
  const force = config.stiffness * (target - spring.value) - config.damping * spring.velocity
  const velocity = spring.velocity + (force / config.mass) * seconds
  return {value: spring.value + velocity * seconds, velocity}
}

export function isSpringSettled(options: {spring: Spring; target: number; precision?: number}): boolean {
  const precision = options.precision ?? 0.001
  return (
    Math.abs(options.spring.value - options.target) < precision && Math.abs(options.spring.velocity) < precision * 10
  )
}

export function springEasing(bounce: number): string {
  const points = Array.from({length: SPRING_SAMPLES + 1}, (_, index) =>
    index === SPRING_SAMPLES ? 1 : springProgress({time: index / SPRING_SAMPLES, bounce}),
  )
  return `linear(${points.map((point) => point.toFixed(4)).join(', ')})`
}

function springProgress(options: {time: number; bounce: number}): number {
  const {time, bounce} = options
  const damping = 1 - bounce
  const natural = SPRING_SETTLE / damping
  const envelope = Math.exp(-damping * natural * time)
  if (bounce === 0) return 1 - envelope * (1 + natural * time)
  const damped = natural * Math.sqrt(1 - damping * damping)
  return 1 - envelope * (Math.cos(damped * time) + ((damping * natural) / damped) * Math.sin(damped * time))
}

export type FrameLoop = {start: () => void; stop: () => void; running: () => boolean}

export function createFrameLoop(tick: (seconds: number) => FrameTick): FrameLoop {
  const frame = {id: 0, time: 0}
  const stop = (): void => {
    cancelAnimationFrame(frame.id)
    frame.id = 0
  }
  const step = (time: number): void => {
    const seconds = clamp({value: (time - frame.time) / 1000, min: MIN_FRAME_SECONDS, max: MAX_FRAME_SECONDS})
    frame.time = time
    if (tick(seconds) === 'done') {
      frame.id = 0
      return
    }
    frame.id = requestAnimationFrame(step)
  }
  const start = (): void => {
    if (frame.id !== 0) return
    frame.time = performance.now()
    frame.id = requestAnimationFrame(step)
  }
  onCleanup(stop)
  return {start, stop, running: () => frame.id !== 0}
}

export function sideFromPlacement(placement: string | undefined): PlacementSide {
  const side = placement?.split('-')[0]
  if (side === 'bottom' || side === 'left' || side === 'right') return side
  return 'top'
}

export function readEaseOut(element: Element): string | undefined {
  return resolveView(element).getComputedStyle(element).getPropertyValue('--ease-out').trim() || undefined
}

export function popIn(options: {element: HTMLElement; side: PlacementSide}): void {
  const {element, side} = options
  element.animate([hiddenPop(side), SHOWN_POP], {duration: POP_IN_DURATION, easing: readEaseOut(element)})
}

export function popOut(options: {element: HTMLElement; side: PlacementSide}): Animation {
  const {element, side} = options
  return element.animate([SHOWN_POP, hiddenPop(side)], {duration: POP_OUT_DURATION, easing: readEaseOut(element)})
}

function hiddenPop(side: PlacementSide): Keyframe {
  const toward = TOWARD_TRIGGER[side]
  return {
    opacity: 0,
    scale: `${POP_SCALE}`,
    translate: `${toward.x * POP_RISE}px ${toward.y * POP_RISE}px`,
    filter: `blur(${POP_BLUR}px)`,
  }
}
