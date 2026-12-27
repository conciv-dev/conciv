import gsap from 'gsap'
import type {EmitterPoint} from '../core/path.js'
import {createParticleNozzleEmitter} from '../core/effects/effect-support.js'
import type {EffectMount} from '../core/effects/effect.js'

const PIXEL_BUBBLES_ACCENT_COLOR = '#e0218a'

const PIXEL_BUBBLES_INK_COLOR = '#2f3142'

export const PIXEL_BUBBLES_COUNT = 6

const PIXEL_BUBBLES_TOP_PX = -8

const PIXEL_BUBBLES_LEFT_EVEN_PX = 0

const PIXEL_BUBBLES_LEFT_ODD_PX = -4

const PIXEL_BUBBLES_SMALL_SIZE_PX = 3

const PIXEL_BUBBLES_LARGE_SIZE_PX = 5

export const PIXEL_BUBBLES_RISE_PX = -56

const PIXEL_BUBBLES_DRIFT_PX = 7

export const PIXEL_BUBBLES_RISE_DURATION_S = 2.1

const PIXEL_BUBBLES_STAGGER_S = 0.35

const SQUARE_INDEXES = Array.from({length: PIXEL_BUBBLES_COUNT}, (_, index) => index)

const isEvenLane = (index: number): boolean => index % 2 === 0

function createSquare(factor: number, index: number): HTMLElement {
  const square = document.createElement('span')
  const even = isEvenLane(index)
  const size = (index % 3 === 0 ? PIXEL_BUBBLES_LARGE_SIZE_PX : PIXEL_BUBBLES_SMALL_SIZE_PX) * factor
  const left = (even ? PIXEL_BUBBLES_LEFT_EVEN_PX : PIXEL_BUBBLES_LEFT_ODD_PX) * factor
  const color = even ? PIXEL_BUBBLES_ACCENT_COLOR : PIXEL_BUBBLES_INK_COLOR
  square.style.cssText =
    `position:absolute;left:${left}px;top:${PIXEL_BUBBLES_TOP_PX * factor}px;` +
    `width:${size}px;height:${size}px;background:${color}`
  return square
}

const driftLaunch = (nozzle: EmitterPoint): gsap.TweenVars => ({
  y: () => nozzle.y,
  x: () => nozzle.x,
  opacity: 0,
})

const driftTravel = (nozzle: EmitterPoint, factor: number, index: number): gsap.TweenVars => ({
  y: () => nozzle.y + PIXEL_BUBBLES_RISE_PX * factor,
  x: () => nozzle.x + (isEvenLane(index) ? PIXEL_BUBBLES_DRIFT_PX : -PIXEL_BUBBLES_DRIFT_PX) * factor,
  opacity: 0,
  duration: PIXEL_BUBBLES_RISE_DURATION_S,
  ease: 'none',
  repeat: -1,
  repeatRefresh: true,
  immediateRender: false,
  keyframes: {opacity: [0, 1, 1, 0], easeEach: 'none'},
})

function createDriftTimeline(squares: HTMLElement[], factor: number, nozzle: EmitterPoint): gsap.core.Timeline {
  gsap.set(squares, {x: 0, y: 0, opacity: 0})
  const timeline = gsap.timeline()
  squares.forEach((square, index) => {
    timeline.fromTo(square, driftLaunch(nozzle), driftTravel(nozzle, factor, index), index * PIXEL_BUBBLES_STAGGER_S)
  })
  return timeline
}

export const pixelBubblesEffect: EffectMount = (context) =>
  createParticleNozzleEmitter({
    context,
    createParticles: (factor) => SQUARE_INDEXES.map((index) => createSquare(factor, index)),
    buildTimeline: createDriftTimeline,
  })
