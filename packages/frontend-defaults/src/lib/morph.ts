import {prefersReducedMotion} from '@conciv/ui-kit-system'

export type MorphPart = {
  box: HTMLElement
  contents: HTMLElement[]
  origin: string
  hidden?: () => DOMRect | undefined
}
type Capture = {part: MorphPart; from: DOMRect; shown: boolean}
export type Morph = Capture[]
type Travel = {from: DOMRect; to: DOMRect; layout: DOMRect; reveal: boolean}

const MORPH_ID = 'conciv-morph'
const DURATION_TOKEN = '--chat-duration-slow'
const EASE_TOKEN = '--chat-ease'
const REVEAL_EASE_TOKEN = '--chat-ease-in-out'
const FALLBACK_MS = 300
const FALLBACK_EASE = 'ease-out'
const CONTENT_STEPS = 12

function isShown(box: HTMLElement): boolean {
  return getComputedStyle(box).visibility !== 'hidden'
}

export function captureMorph(parts: MorphPart[]): Morph {
  return parts.map((part) => ({part, from: part.box.getBoundingClientRect(), shown: isShown(part.box)}))
}

function sameBox(options: {a: DOMRect; b: DOMRect}): boolean {
  const {a, b} = options
  return a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height
}

function isEmpty(rect: DOMRect): boolean {
  return rect.width === 0 || rect.height === 0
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

function stop(part: MorphPart): void {
  const elements = [part.box, ...part.contents]
  elements
    .flatMap((element) => element.getAnimations())
    .filter((animation) => animation.id === MORPH_ID)
    .forEach((animation) => animation.cancel())
}

function planTravel(options: {part: MorphPart; capture: Capture | undefined}): Travel | null {
  const {part, capture} = options
  if (!part.box.isConnected) return null
  const layout = part.box.getBoundingClientRect()
  const shown = isShown(part.box)
  const seen = capture?.shown ? capture : undefined
  if (!seen && !shown) return null
  if (seen && shown) return {from: seen.from, to: layout, layout, reveal: false}
  const spot = part.hidden?.()
  if (!spot) return null
  return {from: seen ? seen.from : spot, to: shown ? layout : spot, layout, reveal: true}
}

function scaleAt(options: {travel: Travel; progress: number}): {x: number; y: number} {
  const {travel, progress} = options
  const {from, to, layout} = travel
  return {
    x: (from.width + (to.width - from.width) * progress) / layout.width,
    y: (from.height + (to.height - from.height) * progress) / layout.height,
  }
}

function placeAt(options: {travel: Travel; rect: DOMRect}): Keyframe {
  const {travel, rect} = options
  const {layout, reveal} = travel
  return {
    translate: `${rect.left - layout.left}px ${rect.top - layout.top}px`,
    scale: `${rect.width / layout.width} ${rect.height / layout.height}`,
    transformOrigin: '0 0',
    overflow: 'clip',
    ...(reveal ? {visibility: 'visible'} : {}),
  }
}

function play(options: {part: MorphPart; travel: Travel; timing: {ms: number; ease: string; reveal: string}}): void {
  const {part, travel, timing} = options
  const easing = travel.reveal ? timing.reveal : timing.ease
  const effect = {id: MORPH_ID, duration: timing.ms, easing}
  part.box.animate([placeAt({travel, rect: travel.from}), placeAt({travel, rect: travel.to})], effect)
  const steps = Array.from({length: CONTENT_STEPS + 1}, (_, step) => step / CONTENT_STEPS)
  part.contents.forEach((content) =>
    content.animate(
      steps.map((offset) => {
        const scale = scaleAt({travel, progress: offset})
        return {offset, scale: `${1 / scale.x} ${1 / scale.y}`, transformOrigin: part.origin}
      }),
      effect,
    ),
  )
}

export function playMorph(before: Morph, parts: MorphPart[] = before.map((capture) => capture.part)): void {
  if (prefersReducedMotion()) return
  const [first] = parts
  if (!first) return
  const timing = {
    ms: readMs(first.box),
    ease: readToken({element: first.box, name: EASE_TOKEN}) || FALLBACK_EASE,
    reveal: readToken({element: first.box, name: REVEAL_EASE_TOKEN}) || FALLBACK_EASE,
  }
  parts.forEach((part) => {
    stop(part)
    const travel = planTravel({part, capture: before.find((capture) => capture.part.box === part.box)})
    if (!travel || [travel.from, travel.to, travel.layout].some(isEmpty)) return
    if (sameBox({a: travel.from, b: travel.to})) return
    play({part, travel, timing})
  })
}

export function morph(options: {parts: MorphPart[]; change: () => void}): void {
  const before = captureMorph(options.parts)
  options.change()
  playMorph(before)
}
