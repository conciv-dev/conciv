import {clamp} from 'es-toolkit'
import {prefersReducedMotion} from '@conciv/ui-kit-system'
import type {PartBox} from '../shell/launcher/boxes.js'
import type {Box} from '../shell/launcher/layout.js'

type MorphOrigin = '0 0' | 'center'
type MorphMotion = 'glide' | 'spring'

export type MorphPart = {
  element: HTMLElement
  contents: HTMLElement[]
  origin: MorphOrigin
  from: PartBox
  to: PartBox
}
type Travel = {from: Box; to: Box; layout: Box; reveal: boolean}
type Point = {x: number; y: number}

const MORPH_ID = 'conciv-morph'
export const REVEAL_EVENT = 'conciv-reveal'
const DURATION_TOKEN = '--chat-duration-slow'
const EASE_TOKEN = '--chat-ease'
const REVEAL_EASE_TOKEN = '--chat-ease-in-out'
const FALLBACK_MS = 300
const FALLBACK_EASE = 'ease-out'
const DRIFT_BUDGET_PX = 0.25
const SPRING_SAMPLES = 40
const SPRING_SETTLE = 6.2

function sameBox(options: {a: Box; b: Box}): boolean {
  const {a, b} = options
  return a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height
}

function isEmpty(box: Box): boolean {
  return box.width === 0 || box.height === 0
}

function readToken(options: {element: HTMLElement; name: string}): string {
  return getComputedStyle(options.element).getPropertyValue(options.name).trim()
}

function readMs(element: HTMLElement): number {
  const raw = readToken({element, name: DURATION_TOKEN})
  const value = Number.parseFloat(raw)
  if (!Number.isFinite(value)) return FALLBACK_MS
  return raw.endsWith('ms') ? value : value * 1000
}

function springAt(progress: number): number {
  if (progress >= 1) return 1
  const elapsed = progress * SPRING_SETTLE
  return 1 - (1 + elapsed) * Math.exp(-elapsed)
}

function springEasing(): string {
  const points = Array.from({length: SPRING_SAMPLES + 1}, (_, index) => springAt(index / SPRING_SAMPLES))
  return `linear(${points.map((point) => point.toFixed(4)).join(', ')})`
}

function readEasing(options: {element: HTMLElement; travel: Travel; motion: MorphMotion}): string {
  const {element, travel, motion} = options
  if (motion === 'spring') return springEasing()
  return readToken({element, name: travel.reveal ? REVEAL_EASE_TOKEN : EASE_TOKEN}) || FALLBACK_EASE
}

function layoutBox(element: HTMLElement): Box {
  return {left: element.offsetLeft, top: element.offsetTop, width: element.offsetWidth, height: element.offsetHeight}
}

function stop(part: MorphPart): void {
  const elements = [part.element, ...part.contents]
  elements
    .flatMap((element) => element.getAnimations())
    .filter((animation) => animation.id === MORPH_ID)
    .forEach((animation) => animation.cancel())
}

function planTravel(part: MorphPart): Travel | null {
  const {element, from, to} = part
  if (!element.isConnected || (!from.shown && !to.shown)) return null
  if (sameBox({a: from.box, b: to.box})) return null
  const layout = layoutBox(element)
  if ([from.box, to.box, layout].some(isEmpty)) return null
  return {from: from.box, to: to.box, layout, reveal: from.shown !== to.shown}
}

function pathBox(options: {travel: Travel; progress: number}): Box {
  const {travel, progress} = options
  const {from, to} = travel
  const lerp = (a: number, b: number) => a + (b - a) * progress
  const grow = (a: number, b: number) => a * (b / a) ** progress
  return {
    left: lerp(from.left, to.left),
    top: lerp(from.top, to.top),
    width: grow(from.width, to.width),
    height: grow(from.height, to.height),
  }
}

function stepsAlong(options: {start: number; end: number; from: number; to: number; layout: number; content: number}) {
  const {start, end, from, to, layout, content} = options
  const spread = Math.abs(Math.log(to / from))
  const reach = Math.max(from, to, layout) + content
  const travel = 2 * (Math.abs(end - start) + Math.abs(to - from))
  return Math.max(
    spread * Math.sqrt(reach / (4 * DRIFT_BUDGET_PX)),
    Math.sqrt((spread * travel) / (2 * DRIFT_BUDGET_PX)),
  )
}

function stepCount(options: {travel: Travel; contents: Box[]}): number {
  const {travel, contents} = options
  const {from, to, layout} = travel
  const widest = Math.max(0, ...contents.map((content) => content.width))
  const tallest = Math.max(0, ...contents.map((content) => content.height))
  const across = stepsAlong({
    start: from.left,
    end: to.left,
    from: from.width,
    to: to.width,
    layout: layout.width,
    content: widest,
  })
  const down = stepsAlong({
    start: from.top,
    end: to.top,
    from: from.height,
    to: to.height,
    layout: layout.height,
    content: tallest,
  })
  return Math.max(1, Math.ceil(Math.max(across, down)))
}

function fitAxis(options: {at: number; room: number; size: number}): number {
  const {at, room, size} = options
  return size > room ? (room - size) / 2 : clamp(at, 0, room - size)
}

function placeContent(options: {box: Box; content: Box}): Point {
  const {box, content} = options
  return {
    x: box.left + fitAxis({at: content.left, room: box.width, size: content.width}),
    y: box.top + fitAxis({at: content.top, room: box.height, size: content.height}),
  }
}

function contentBox(options: {element: HTMLElement; content: HTMLElement}): Box {
  const {element, content} = options
  const inside = content.offsetParent === element
  return {
    left: inside ? content.offsetLeft + element.clientLeft : 0,
    top: inside ? content.offsetTop + element.clientTop : 0,
    width: content.offsetWidth,
    height: content.offsetHeight,
  }
}

function contentFrame(options: {travel: Travel; content: Box; origin: MorphOrigin; progress: number}): Keyframe {
  const {travel, content, origin, progress} = options
  const {layout} = travel
  const box = pathBox({travel, progress})
  const scale = {x: box.width / layout.width, y: box.height / layout.height}
  const start = placeContent({box: travel.from, content})
  const end = placeContent({box: travel.to, content})
  const share = origin === 'center' ? 0.5 : 0
  const anchor = {x: content.left + content.width * share, y: content.top + content.height * share}
  const want = {
    x: start.x + (end.x - start.x) * progress + content.width * share,
    y: start.y + (end.y - start.y) * progress + content.height * share,
  }
  return {
    translate: `${(want.x - box.left) / scale.x - anchor.x}px ${(want.y - box.top) / scale.y - anchor.y}px`,
    scale: `${1 / scale.x} ${1 / scale.y}`,
    transformOrigin: origin,
  }
}

function placeAt(options: {travel: Travel; box: Box}): Keyframe {
  const {travel, box} = options
  const {layout, reveal} = travel
  return {
    translate: `${box.left - layout.left}px ${box.top - layout.top}px`,
    scale: `${box.width / layout.width} ${box.height / layout.height}`,
    transformOrigin: '0 0',
    overflow: 'clip',
    ...(reveal ? {visibility: 'visible'} : {}),
  }
}

function play(options: {part: MorphPart; travel: Travel; motion: MorphMotion}): void {
  const {part, travel, motion} = options
  const effect = {
    id: MORPH_ID,
    duration: readMs(part.element),
    easing: readEasing({element: part.element, travel, motion}),
  }
  const contents = part.contents.map((content) => ({content, box: contentBox({element: part.element, content})}))
  const count = stepCount({travel, contents: contents.map(({box}) => box)})
  const steps = Array.from({length: count + 1}, (_, step) => step / count)
  part.element.animate(
    steps.map((progress) => placeAt({travel, box: pathBox({travel, progress})})),
    effect,
  )
  contents.forEach(({content, box}) => {
    content.animate(
      steps.map((progress) => contentFrame({travel, content: box, origin: part.origin, progress})),
      effect,
    )
  })
  if (travel.reveal) part.element.dispatchEvent(new Event(REVEAL_EVENT))
}

export function playMorphBetween(parts: MorphPart[], motion: MorphMotion = 'glide'): void {
  if (prefersReducedMotion()) return
  parts.forEach((part) => {
    const travel = planTravel(part)
    if (!travel) return
    stop(part)
    play({part, travel, motion})
  })
}
