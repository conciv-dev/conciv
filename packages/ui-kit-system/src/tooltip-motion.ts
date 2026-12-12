import {clamp, prefersReducedMotion, springStep, springSettled, type Spring} from './motion.js'
import {resolveView} from './realm.js'

export type TooltipSide = 'top' | 'bottom' | 'left' | 'right'

export type SwapTravel = {direction: number; across: boolean}

type Offset = {x: number; y: number}

const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)'
const POP_DURATION = 160
const SWAP_DURATION = 140
const GLIDE_DURATION = 320
const GLIDE_BOUNCE = 0.1

const POP_SCALE = 0.94
const POP_BLUR = 4
const RISE = 4
const SWAP_SHIFT = 10
const SWAP_BLUR = 3
const FULL_LEAN_SPEED = 1200
const LEAN_SPRING = {stiffness: 260, damping: 22, mass: 0.4}
const SPRING_SAMPLES = 40
const SPRING_SETTLE = 6.2

const TOWARD_TRIGGER: Record<TooltipSide, Offset> = {
  top: {x: 0, y: 1},
  bottom: {x: 0, y: -1},
  left: {x: 1, y: 0},
  right: {x: -1, y: 0},
}

const LEAN_SIGN: Record<TooltipSide, number> = {top: 1, bottom: -1, left: -1, right: 1}

export function sideFromPlacement(placement: string | undefined): TooltipSide {
  const [side] = (placement ?? 'top').split('-')
  if (side === 'bottom' || side === 'left' || side === 'right') return side
  return 'top'
}

function alongX(side: TooltipSide): boolean {
  return side === 'top' || side === 'bottom'
}

function hiddenPop(side: TooltipSide): Keyframe {
  const toward = TOWARD_TRIGGER[side]
  return {
    opacity: 0,
    scale: `${POP_SCALE}`,
    translate: `${toward.x * RISE}px ${toward.y * RISE}px`,
    filter: `blur(${POP_BLUR}px)`,
  }
}

const SHOWN_POP: Keyframe = {opacity: 1, scale: '1', translate: '0px 0px', filter: 'blur(0px)'}

export function popIn(options: {element: HTMLElement; side: TooltipSide}): void {
  if (prefersReducedMotion()) return
  options.element.animate([hiddenPop(options.side), SHOWN_POP], {duration: POP_DURATION, easing: EASE_OUT})
}

export function popOut(options: {element: HTMLElement; side: TooltipSide}): Animation {
  return options.element.animate([SHOWN_POP, hiddenPop(options.side)], {
    duration: Math.round(POP_DURATION * 0.8),
    easing: EASE_OUT,
  })
}

export function swapTravel(options: {from: Element | null; to: Element | null}): SwapTravel {
  if (options.from === null || options.to === null) return {direction: 0, across: false}
  const from = centre(options.from)
  const to = centre(options.to)
  const across = Math.abs(to.y - from.y) > Math.abs(to.x - from.x)
  return {direction: Math.sign(across ? to.y - from.y : to.x - from.x), across}
}

function centre(element: Element): Offset {
  const rect = element.getBoundingClientRect()
  return {x: rect.left + rect.width / 2, y: rect.top + rect.height / 2}
}

function swapShift(travel: SwapTravel): string {
  const distance = SWAP_SHIFT * travel.direction
  if (travel.across) return `0px ${distance}px`
  return `${distance}px 0px`
}

const SHOWN_SWAP: Keyframe = {opacity: 1, translate: '0px 0px', filter: 'blur(0px)'}

export function swapIn(options: {element: HTMLElement; travel: SwapTravel}): void {
  const hidden = {opacity: 0, translate: swapShift(options.travel), filter: `blur(${SWAP_BLUR}px)`}
  options.element.animate([hidden, SHOWN_SWAP], {duration: SWAP_DURATION, easing: EASE_OUT})
}

export function swapOut(options: {element: HTMLElement; travel: SwapTravel}): Animation {
  const away = {direction: -options.travel.direction, across: options.travel.across}
  const hidden = {opacity: 0, translate: swapShift(away), filter: `blur(${SWAP_BLUR}px)`}
  options.element.getAnimations().forEach((animation) => animation.cancel())
  return options.element.animate([SHOWN_SWAP, hidden], {duration: SWAP_DURATION, easing: EASE_OUT, fill: 'forwards'})
}

export function glideEasing(): string {
  return springEasing({duration: GLIDE_DURATION, bounce: GLIDE_BOUNCE})
}

function springAt(options: {seconds: number; duration: number; bounce: number}): number {
  const damping = 1 - options.bounce
  const natural = SPRING_SETTLE / (damping * options.duration)
  const damped = natural * Math.sqrt(1 - damping * damping)
  const envelope = Math.exp(-damping * natural * options.seconds)
  return (
    1 -
    envelope *
      (Math.cos(damped * options.seconds) + ((damping * natural) / damped) * Math.sin(damped * options.seconds))
  )
}

function springEasing(options: {duration: number; bounce: number}): string {
  const seconds = options.duration / 1000
  const points = Array.from({length: SPRING_SAMPLES + 1}, (_, index) =>
    index === SPRING_SAMPLES
      ? 1
      : springAt({seconds: (index / SPRING_SAMPLES) * seconds, duration: seconds, bounce: options.bounce}),
  )
  return `linear(${points.map((point) => point.toFixed(4)).join(', ')})`
}

export function readGlideOffset(options: {positioner: HTMLElement; side: TooltipSide}): number {
  const {positioner, side} = options
  const matrix = new DOMMatrixReadOnly(resolveView(positioner).getComputedStyle(positioner).transform)
  return alongX(side) ? matrix.m41 : matrix.m42
}

export function leanStep(options: {spring: Spring; speed: number; seconds: number}): Spring {
  const target = clamp({value: -options.speed / FULL_LEAN_SPEED, min: -1, max: 1})
  return springStep({spring: options.spring, target, config: LEAN_SPRING, seconds: options.seconds})
}

export function leanSettled(spring: Spring): boolean {
  return springSettled({spring, target: 0})
}

export function leanRotation(options: {spring: Spring; lean: number; side: TooltipSide}): string {
  return `${(options.spring.value * options.lean * LEAN_SIGN[options.side]).toFixed(3)}deg`
}

export function burnFuse(options: {element: HTMLElement; side: TooltipSide; duration: number}): void {
  const empty = alongX(options.side) ? '0 1' : '1 0'
  options.element.animate([{scale: empty}, {scale: '1 1'}], {duration: options.duration, easing: 'linear'})
}
