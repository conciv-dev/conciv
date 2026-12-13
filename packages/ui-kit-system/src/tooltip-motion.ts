import {
  clamp,
  isSpringSettled,
  readEaseOut,
  springEasing,
  springStep,
  type PlacementSide,
  type Point,
  type Spring,
} from './motion.js'
import {resolveView} from './realm.js'

export type Orientation = 'horizontal' | 'vertical'

export type SwapTravel = {direction: TravelDirection; orientation: Orientation}

type TravelDirection = -1 | 0 | 1

type SwapEdge = 'ahead' | 'behind'

const SWAP_DURATION = 140
const SWAP_SHIFT = 10
const SWAP_BLUR = 3
const SHOWN_SWAP: Keyframe = {opacity: 1, translate: '0px 0px', filter: 'blur(0px)'}
const STILL: SwapTravel = {direction: 0, orientation: 'horizontal'}
const GLIDE_BOUNCE = 0.1
const FULL_LEAN_SPEED = 1200
const LEAN_SPRING = {stiffness: 260, damping: 22, mass: 0.4}
const LEAN_SIGN: Record<PlacementSide, number> = {top: 1, bottom: -1, left: -1, right: 1}

export function swapTravel(options: {from: Element | null; to: Element | null}): SwapTravel {
  if (options.from === null || options.to === null) return STILL
  const from = centre(options.from)
  const to = centre(options.to)
  const isStacked = Math.abs(to.y - from.y) > Math.abs(to.x - from.x)
  if (isStacked) return {direction: directionBetween(from.y, to.y), orientation: 'vertical'}
  return {direction: directionBetween(from.x, to.x), orientation: 'horizontal'}
}

function centre(element: Element): Point {
  const rect = element.getBoundingClientRect()
  return {x: rect.left + rect.width / 2, y: rect.top + rect.height / 2}
}

function directionBetween(from: number, to: number): TravelDirection {
  if (to > from) return 1
  if (to < from) return -1
  return 0
}

export function swapIn(options: {element: HTMLElement; travel: SwapTravel}): Animation {
  const {element, travel} = options
  element.getAnimations().forEach((animation) => animation.cancel())
  return element.animate([hiddenSwap(travel, 'ahead'), SHOWN_SWAP], {
    duration: SWAP_DURATION,
    easing: readEaseOut(element),
  })
}

export function swapOut(options: {element: HTMLElement; travel: SwapTravel}): Animation {
  const {element, travel} = options
  element.getAnimations().forEach((animation) => animation.cancel())
  return element.animate([SHOWN_SWAP, hiddenSwap(travel, 'behind')], {
    duration: SWAP_DURATION,
    easing: readEaseOut(element),
    fill: 'forwards',
  })
}

function hiddenSwap(travel: SwapTravel, edge: SwapEdge): Keyframe {
  const shift = edge === 'ahead' ? SWAP_SHIFT : -SWAP_SHIFT
  const distance = shift * travel.direction
  const translate = travel.orientation === 'vertical' ? `0px ${distance}px` : `${distance}px 0px`
  return {opacity: 0, translate, filter: `blur(${SWAP_BLUR}px)`}
}

export function glideEasing(): string {
  return springEasing(GLIDE_BOUNCE)
}

export function readGlideOffset(options: {positioner: HTMLElement; side: PlacementSide}): number {
  const {positioner, side} = options
  const matrix = new DOMMatrixReadOnly(resolveView(positioner).getComputedStyle(positioner).transform)
  return isTopOrBottom(side) ? matrix.m41 : matrix.m42
}

function isTopOrBottom(side: PlacementSide): boolean {
  return side === 'top' || side === 'bottom'
}

export function leanStep(options: {spring: Spring; speed: number; seconds: number}): Spring {
  const target = clamp({value: -options.speed / FULL_LEAN_SPEED, min: -1, max: 1})
  return springStep({spring: options.spring, target, config: LEAN_SPRING, seconds: options.seconds})
}

export function isLeanSettled(spring: Spring): boolean {
  return isSpringSettled({spring, target: 0})
}

export function leanRotation(options: {spring: Spring; lean: number; side: PlacementSide}): string {
  return `${(options.spring.value * options.lean * LEAN_SIGN[options.side]).toFixed(3)}deg`
}

export function fuseOrientation(side: PlacementSide): Orientation {
  return isTopOrBottom(side) ? 'horizontal' : 'vertical'
}

export function burnFuse(options: {element: HTMLElement; orientation: Orientation; duration: number}): void {
  const empty = options.orientation === 'horizontal' ? '0 1' : '1 0'
  options.element.animate([{scale: empty}, {scale: '1 1'}], {duration: options.duration, easing: 'linear'})
}
