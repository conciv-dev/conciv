import {prefersReducedMotion} from '@conciv/ui-kit-system'

export type MorphPart = {box: HTMLElement; contents: HTMLElement[]; origin: string}
export type Morph = (MorphPart & {from: DOMRect})[]

const DURATION_TOKEN = '--chat-duration-slow'
const EASE_TOKEN = '--chat-ease'
const FALLBACK_MS = 300
const FALLBACK_EASE = 'ease-out'

export function captureMorph(parts: MorphPart[]): Morph {
  return parts.map((part) => ({...part, from: part.box.getBoundingClientRect()}))
}

function sameBox(options: {a: DOMRect; b: DOMRect}): boolean {
  const {a, b} = options
  return a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height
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

function reset(parts: MorphPart[]): void {
  parts.forEach(({box, contents}) => {
    box.style.removeProperty('transform')
    box.style.removeProperty('transform-origin')
    box.style.removeProperty('overflow')
    box.style.removeProperty('transition')
    contents.forEach((content) => {
      content.style.removeProperty('transform')
      content.style.removeProperty('transform-origin')
    })
  })
}

export function playMorph(morph: Morph): void {
  if (prefersReducedMotion()) return
  const moving = morph.flatMap((part) => {
    const to = part.box.getBoundingClientRect()
    const empty = to.width === 0 || to.height === 0 || part.from.width === 0 || part.from.height === 0
    return empty || sameBox({a: part.from, b: to}) ? [] : [{...part, to}]
  })
  const [first] = moving
  if (!first) return
  const clock = first.box.animate([], {
    duration: readMs(first.box),
    easing: readToken({element: first.box, name: EASE_TOKEN}) || FALLBACK_EASE,
  })
  moving.forEach(({box, contents, origin}) => {
    box.style.transformOrigin = '0 0'
    box.style.overflow = 'clip'
    box.style.transition = 'none'
    contents.forEach((content) => {
      content.style.transformOrigin = origin
    })
  })
  const frame = (): void => {
    const eased = clock.playState === 'finished' ? 1 : (clock.effect?.getComputedTiming().progress ?? 1)
    moving.forEach(({box, contents, from, to}) => {
      const scaleX = (from.width + (to.width - from.width) * eased) / to.width
      const scaleY = (from.height + (to.height - from.height) * eased) / to.height
      box.style.transform = `translate(${(from.left - to.left) * (1 - eased)}px, ${(from.top - to.top) * (1 - eased)}px) scale(${scaleX}, ${scaleY})`
      contents.forEach((content) => {
        content.style.transform = `scale(${1 / scaleX}, ${1 / scaleY})`
      })
    })
    if (eased < 1) {
      requestAnimationFrame(frame)
      return
    }
    reset(moving)
  }
  requestAnimationFrame(frame)
}

export function morph(options: {parts: MorphPart[]; change: () => void}): void {
  const before = captureMorph(options.parts)
  options.change()
  playMorph(before)
}
