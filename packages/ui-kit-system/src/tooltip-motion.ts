import {
  clamp,
  isSpringSettled,
  readSkinEase,
  springEasing,
  springStep,
  type PlacementSide,
  type Spring,
} from './motion.js'
import {resolveView} from './realm.js'

export type SwapTravel = {direction: number; across: boolean}

export type FuseOrientation = 'horizontal' | 'vertical'

type Offset = {x: number; y: number}

const SWAP_DURATION = 140
const SWAP_SHIFT = 10
const SWAP_BLUR = 3
const SHOWN_SWAP: Keyframe = {opacity: 1, translate: '0px 0px', filter: 'blur(0px)'}
const GLIDE_BOUNCE = 0.1
const FULL_LEAN_SPEED = 1200
const LEAN_SPRING = {stiffness: 260, damping: 22, mass: 0.4}
const LEAN_SIGN: Record<PlacementSide, number> = {top: 1, bottom: -1, left: -1, right: 1}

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

export function swapIn(options: {element: HTMLElement; travel: SwapTravel}): void {
  const {element, travel} = options
  element.animate([hiddenSwap(travel), SHOWN_SWAP], {duration: SWAP_DURATION, easing: readSkinEase(element)})
}

export function swapOut(options: {element: HTMLElement; travel: SwapTravel}): Animation {
  const {element, travel} = options
  const away = {direction: -travel.direction, across: travel.across}
  element.getAnimations().forEach((animation) => animation.cancel())
  return element.animate([SHOWN_SWAP, hiddenSwap(away)], {
    duration: SWAP_DURATION,
    easing: readSkinEase(element),
    fill: 'forwards',
  })
}

function hiddenSwap(travel: SwapTravel): Keyframe {
  const distance = SWAP_SHIFT * travel.direction
  const translate = travel.across ? `0px ${distance}px` : `${distance}px 0px`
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

export function fuseOrientation(side: PlacementSide): FuseOrientation {
  return isTopOrBottom(side) ? 'horizontal' : 'vertical'
}

export function burnFuse(options: {element: HTMLElement; orientation: FuseOrientation; duration: number}): void {
  const empty = options.orientation === 'horizontal' ? '0 1' : '1 0'
  options.element.animate([{scale: empty}, {scale: '1 1'}], {duration: options.duration, easing: 'linear'})
}
