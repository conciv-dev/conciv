import type {MirrorLimits} from './measurement.js'
import {CONCIV_UI} from './walk.js'

type Held = {readonly route: string; readonly frame: HTMLIFrameElement}

export type MirrorSlot = {current: Held | null}

export type MirrorReading = {readonly root: HTMLElement; readonly limits: MirrorLimits}

export type MirrorRefusal = {readonly reason: string}

const UNLOADED = 'this page would not load into an offscreen frame, so that width could not be laid out'

const UNREADABLE = 'the offscreen frame holds a document this page may not read, so that width was never read'

const REDIRECTED = 'the offscreen frame left this route, so what it holds is a different page'

const RESTLESS = 'this page never stopped changing, so that width was read while it was still moving'

const MIRROR_ATTRIBUTE = 'data-conciv-mirror'

const CAPTURE_ATTRIBUTE = 'data-conciv-capture'

const OFFSCREEN_STYLE = 'position:fixed;left:-100000px;top:0;pointer-events:none'

const FRAME_STYLE = 'border:0'

const LOAD_MS = 10_000

const QUIET_MS = 800

const QUIET_FRAMES = 2

const QUIET_SPINS = 120

const FRAME_MS = 100

const NONE = 0

const NEXT = 1

const INLINE_SIZED = '[style]'

const UNSET = ''

const SCREENS: readonly {readonly from: number; readonly height: number}[] = [
  {from: 0, height: 844},
  {from: 768, height: 900},
  {from: 1920, height: 1080},
]

export const screenHeight = (input: {readonly width: number; readonly height: number}): number => {
  const screen = SCREENS.findLast((entry) => entry.from <= input.width)
  return Math.min(input.height, screen?.height ?? input.height)
}

export const createMirrorSlot = (): MirrorSlot => ({current: null})

export const releaseMirror = (slot: MirrorSlot): void => {
  const held = slot.current
  slot.current = null
  held?.frame.parentElement?.remove()
}

const sizeFrame = (input: {frame: HTMLIFrameElement; width: number; height: number}): void => {
  input.frame.setAttribute('width', String(input.width))
  input.frame.setAttribute('height', String(screenHeight(input)))
}

const frameDocument = (frame: HTMLIFrameElement): Document | null => {
  try {
    return frame.contentDocument
  } catch {
    return null
  }
}

const readRoute = (href: string, base: string): string | null => {
  try {
    const url = new URL(href, base)
    return `${url.pathname}${url.search}`
  } catch {
    return null
  }
}

const nextFrame = (view: Window): Promise<void> =>
  new Promise((resolve) => {
    const timer = view.setTimeout(() => {
      resolve()
    }, FRAME_MS)
    view.requestAnimationFrame(() => {
      view.clearTimeout(timer)
      resolve()
    })
  })

const still = async (input: {
  readonly view: Window
  readonly seen: {count: number}
  readonly until: number
  readonly spins: number
  readonly frames: number
}): Promise<boolean> => {
  if (input.frames >= QUIET_FRAMES) return true
  if (input.spins >= QUIET_SPINS || performance.now() > input.until) return false
  const before = input.seen.count
  await nextFrame(input.view)
  return still({
    ...input,
    spins: input.spins + NEXT,
    frames: input.seen.count === before ? input.frames + NEXT : NONE,
  })
}

const quiet = async (root: HTMLElement): Promise<boolean> => {
  const view = root.ownerDocument.defaultView
  if (view === null) return true
  const seen = {count: NONE}
  const observer = new view.MutationObserver(() => {
    seen.count += NEXT
  })
  observer.observe(root, {subtree: true, childList: true, attributes: true, characterData: true})
  try {
    return await still({view, seen, until: performance.now() + QUIET_MS, spins: NONE, frames: NONE})
  } finally {
    observer.disconnect()
  }
}

const loadFrame = async (input: {
  readonly route: string
  readonly width: number
  readonly height: number
  readonly signal: AbortSignal
}): Promise<HTMLIFrameElement | null> => {
  const host = document.createElement('div')
  host.setAttribute(MIRROR_ATTRIBUTE, UNSET)
  host.setAttribute('aria-hidden', 'true')
  host.setAttribute('style', OFFSCREEN_STYLE)
  const frame = document.createElement('iframe')
  frame.setAttribute(CAPTURE_ATTRIBUTE, UNSET)
  frame.setAttribute('tabindex', '-1')
  frame.setAttribute('aria-hidden', 'true')
  frame.setAttribute('style', FRAME_STYLE)
  sizeFrame({frame, width: input.width, height: input.height})
  const loaded = new Promise<boolean>((resolve) => {
    const settle = (value: boolean) => () => {
      resolve(value)
    }
    frame.addEventListener('load', settle(true), {once: true})
    frame.addEventListener('error', settle(false), {once: true})
    input.signal.addEventListener('abort', settle(false), {once: true})
    setTimeout(settle(false), LOAD_MS)
  })
  frame.src = input.route
  host.append(frame)
  document.body.append(host)
  if (await loaded) return frame
  host.remove()
  return null
}

const mirrorLimits = (input: {readonly doc: Document; readonly settled: boolean}): MirrorLimits => {
  const {doc} = input
  const mirrored = new Set(Array.from(doc.fonts, (face) => face.family))
  const missing = Array.from(document.fonts)
    .filter((face) => face.status === 'loaded' && !mirrored.has(face.family))
    .map((face) => face.family)
  const sized = Array.from(document.querySelectorAll<HTMLElement>(INLINE_SIZED)).filter(
    (element) =>
      element.closest(CONCIV_UI) === null && (element.style.width !== UNSET || element.style.height !== UNSET),
  )
  return {
    fonts: Array.from(new Set(missing)),
    canvases: document.querySelectorAll('canvas').length,
    inlineSizes: sized.length,
    unsettled: input.settled ? null : RESTLESS,
  }
}

export const openMirror = async (input: {
  readonly slot: MirrorSlot
  readonly route: string
  readonly width: number
  readonly height: number
  readonly signal: AbortSignal
}): Promise<MirrorReading | MirrorRefusal> => {
  const {slot, route, width, height} = input
  const held = slot.current
  const kept = held !== null && held.route === route && held.frame.isConnected ? held.frame : null
  if (kept === null) releaseMirror(slot)
  const frame = kept ?? (await loadFrame({route, width, height, signal: input.signal}))
  if (frame === null) return {reason: UNLOADED}
  slot.current = {route, frame}
  if (kept !== null) sizeFrame({frame, width, height})
  const doc = frameDocument(frame)
  const root = doc?.body ?? null
  if (doc === null || root === null) return {reason: UNREADABLE}
  if (readRoute(doc.location.href, location.href) !== readRoute(route, location.href)) return {reason: REDIRECTED}
  const settled = await quiet(root)
  return {root, limits: mirrorLimits({doc, settled})}
}
