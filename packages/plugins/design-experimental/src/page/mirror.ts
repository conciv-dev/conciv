import {CONCIV_UI} from './walk.js'
import {familiesLeftUndrawn} from './faces.js'
import type {MirrorLimits} from './measurement.js'

type Held = {
  readonly route: string
  readonly frame: HTMLIFrameElement
  readonly settled: boolean
  readonly html: string
  readonly scripts: number
  readonly stylesheets: number
}

export type MirrorSlot = {current: Held | null}

export type MirrorReading = {readonly root: HTMLElement; readonly limits: MirrorLimits}

export type MirrorRefusal = {readonly reason: string}

const UNLOADED = 'this page would not load into an offscreen frame, so that width could not be laid out'

const UNREADABLE = 'the offscreen frame holds a document this page may not read, so that width was never read'

const RESTLESS = 'this page never stopped changing, so that width was read while it was still moving'

const MIRROR_ATTRIBUTE = 'data-conciv-mirror'

const CAPTURE_ATTRIBUTE = 'data-conciv-capture'

const OFFSCREEN_STYLE = 'position:fixed;left:-100000px;top:0;pointer-events:none'

const FRAME_STYLE = 'border:0'

const FRAME_SANDBOX = 'allow-same-origin'

const STRIPPED = `script, noscript, template, ${CONCIV_UI}`

const CARRIERS = 'style, link'

const STYLESHEET = 'stylesheet'

const FIELDS = 'input, textarea'

const LOAD_MS = 10_000

const QUIET_MS = 800

const QUIET_FRAMES = 2

const QUIET_SPINS = 120

const FRAME_MS = 100

const SETTLE_MS = 2_000

const NONE = 0

const NEXT = 1

const INLINE_SIZED = '[style]'

const UNSET = ''

const UNCONDITIONED = ''

const UNNESTABLE: readonly string[] = ['@import', '@charset', '@namespace']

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

const settledWithin = (input: {readonly view: Window; readonly done: Promise<unknown>}): Promise<boolean> =>
  Promise.race([
    input.done.then(
      () => true,
      () => true,
    ),
    new Promise<boolean>((resolve) => {
      input.view.setTimeout(() => {
        resolve(false)
      }, SETTLE_MS)
    }),
  ])

const ends = (animation: Animation): boolean =>
  Number.isFinite(animation.effect?.getComputedTiming().iterations ?? Number.POSITIVE_INFINITY)

const animationsEnded = async (doc: Document): Promise<boolean> => {
  const view = doc.defaultView
  if (view === null) return true
  const played = doc.getAnimations().filter(ends)
  if (played.length === NONE) return true
  return settledWithin({view, done: Promise.all(played.map((animation) => animation.finished))})
}

const rested = async (doc: Document): Promise<boolean> => {
  const view = doc.defaultView
  if (view === null) return true
  const ran = await animationsEnded(doc)
  const drew = await settledWithin({view, done: doc.fonts.ready})
  const quieted = await quiet(doc.body)
  return ran && drew && quieted
}

const ruleTexts = (sheet: CSSStyleSheet): readonly string[] | null => {
  try {
    return Array.from(sheet.cssRules, (rule) => rule.cssText)
  } catch {
    return null
  }
}

const relinks = (node: Node | null): boolean =>
  node instanceof HTMLLinkElement && node.relList.contains(STYLESHEET) && !node.hasAttribute('disabled')

const nests = (rule: string): boolean => !UNNESTABLE.some((named) => rule.startsWith(named))

const underItsCondition = (input: {readonly rules: readonly string[]; readonly media: string}): string | null => {
  if (input.media === UNCONDITIONED) return input.rules.join('\n')
  if (!input.rules.every(nests)) return null
  return `@media ${input.media} {\n${input.rules.join('\n')}\n}`
}

const carriedInto = (
  sheet: CSSStyleSheet,
): {readonly css: string | null; readonly unread: boolean; readonly refetched: boolean} => {
  const rules = ruleTexts(sheet)
  if (rules === null)
    return relinks(sheet.ownerNode)
      ? {css: null, unread: false, refetched: true}
      : {css: null, unread: true, refetched: false}
  if (sheet.disabled) return {css: null, unread: false, refetched: false}
  const css = underItsCondition({rules, media: sheet.media.mediaText})
  return {css, unread: css === null, refetched: false}
}

const asStyle = (css: string): HTMLStyleElement => {
  const style = document.createElement('style')
  style.textContent = css
  return style
}

const readSheet = (element: Element): CSSStyleSheet | null =>
  element instanceof HTMLStyleElement || element instanceof HTMLLinkElement || element instanceof SVGStyleElement
    ? element.sheet
    : null

const carriedInPlace = (input: {readonly live: Element | undefined; readonly cloned: Element}): boolean => {
  const sheet = input.live === undefined ? null : readSheet(input.live)
  if (sheet === null) {
    if (input.live === undefined || !relinks(input.live)) input.cloned.remove()
    return false
  }
  const carried = carriedInto(sheet)
  if (carried.css !== null) {
    input.cloned.replaceWith(asStyle(carried.css))
    return false
  }
  if (!carried.refetched) input.cloned.remove()
  return carried.unread
}

const carrySheets = (input: {readonly from: ParentNode; readonly to: ParentNode}): number => {
  const live = Array.from(input.from.querySelectorAll(CARRIERS))
  const cloned = Array.from(input.to.querySelectorAll(CARRIERS))
  return cloned.filter((element, at) => carriedInPlace({live: live[at], cloned: element})).length
}

const carryAdopted = (): {readonly css: string; readonly unread: number} => {
  const parts = document.adoptedStyleSheets.map(carriedInto)
  return {
    css: parts.flatMap((part) => (part.css === null ? [] : [part.css])).join('\n'),
    unread: parts.filter((part) => part.unread).length,
  }
}

const copyFields = (input: {readonly from: ParentNode; readonly to: ParentNode}): void => {
  const live = Array.from(input.from.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(FIELDS))
  const cloned = Array.from(input.to.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(FIELDS))
  for (const [at, element] of cloned.entries()) {
    const source = live[at]
    if (source === undefined) continue
    if (element instanceof HTMLTextAreaElement) element.textContent = `\n${source.value}`
    else element.setAttribute('value', source.value)
    if (!(source instanceof HTMLInputElement)) continue
    if (source.checked) element.setAttribute('checked', UNSET)
    else element.removeAttribute('checked')
  }
}

const withoutABrowsingContext = (): Document => document.implementation.createHTMLDocument(UNSET)

const laidOut = (): {readonly html: string; readonly scripts: number; readonly stylesheets: number} => {
  const clone = withoutABrowsingContext().importNode(document.documentElement, true)
  const adopted = carryAdopted()
  if (!(clone instanceof HTMLElement)) return {html: UNSET, scripts: NONE, stylesheets: adopted.unread}
  copyFields({from: document.documentElement, to: clone})
  const scripts = clone.querySelectorAll('script').length
  const unread = carrySheets({from: document.documentElement, to: clone})
  for (const element of clone.querySelectorAll(STRIPPED)) element.remove()
  const head = clone.querySelector('head') ?? clone
  const base = document.createElement('base')
  base.setAttribute('href', document.baseURI)
  head.prepend(base)
  if (adopted.css !== UNSET) (clone.querySelector('body') ?? head).append(asStyle(adopted.css))
  return {html: `<!doctype html>${clone.outerHTML}`, scripts, stylesheets: unread + adopted.unread}
}

const mirrorLimits = (input: {
  readonly doc: Document
  readonly settled: boolean
  readonly scripts: number
  readonly stylesheets: number
}): MirrorLimits => {
  const sized = Array.from(document.querySelectorAll<HTMLElement>(INLINE_SIZED)).filter(
    (element) =>
      element.closest(CONCIV_UI) === null && (element.style.width !== UNSET || element.style.height !== UNSET),
  )
  return {
    fonts: familiesLeftUndrawn({drew: input.doc.fonts, asked: document.fonts}),
    canvases: document.querySelectorAll('canvas').length,
    inlineSizes: sized.length,
    scripts: input.scripts,
    stylesheets: input.stylesheets,
    unsettled: input.settled ? null : RESTLESS,
  }
}

const openFrame = async (input: {
  readonly route: string
  readonly width: number
  readonly height: number
  readonly signal: AbortSignal
}): Promise<Held | MirrorRefusal> => {
  const stillWhenCloned = await quiet(document.body)
  const page = laidOut()
  const host = document.createElement('div')
  host.setAttribute(MIRROR_ATTRIBUTE, UNSET)
  host.setAttribute('aria-hidden', 'true')
  host.setAttribute('style', OFFSCREEN_STYLE)
  const frame = document.createElement('iframe')
  frame.setAttribute(CAPTURE_ATTRIBUTE, UNSET)
  frame.setAttribute('tabindex', '-1')
  frame.setAttribute('aria-hidden', 'true')
  frame.setAttribute('style', FRAME_STYLE)
  frame.setAttribute('sandbox', FRAME_SANDBOX)
  sizeFrame({frame, width: input.width, height: input.height})
  const waiting = new AbortController()
  const once = {once: true, signal: waiting.signal}
  const loaded = new Promise<boolean>((resolve) => {
    const settle = (value: boolean) => () => {
      resolve(value)
    }
    const timer = setTimeout(settle(false), LOAD_MS)
    waiting.signal.addEventListener('abort', () => {
      clearTimeout(timer)
    })
    frame.addEventListener('load', settle(true), once)
    frame.addEventListener('error', settle(false), once)
    input.signal.addEventListener('abort', settle(false), once)
  })
  frame.srcdoc = page.html
  host.append(frame)
  document.body.append(host)
  const arrived = await loaded
  waiting.abort()
  if (!arrived) {
    host.remove()
    return {reason: UNLOADED}
  }
  const doc = frameDocument(frame)
  if (doc === null) {
    host.remove()
    return {reason: UNREADABLE}
  }
  const settled = stillWhenCloned && (await rested(doc))
  return {route: input.route, frame, settled, html: page.html, scripts: page.scripts, stylesheets: page.stylesheets}
}

const standsForThePageNow = (input: {readonly current: Held | null; readonly route: string}): Held | null => {
  const {current} = input
  if (current === null || current.route !== input.route || !current.frame.isConnected) return null
  return current.html === laidOut().html ? current : null
}

export const openMirror = async (input: {
  readonly slot: MirrorSlot
  readonly route: string
  readonly width: number
  readonly height: number
  readonly signal: AbortSignal
}): Promise<MirrorReading | MirrorRefusal> => {
  const {slot, route, width, height} = input
  const kept = standsForThePageNow({current: slot.current, route})
  if (kept === null) releaseMirror(slot)
  const held = kept ?? (await openFrame({route, width, height, signal: input.signal}))
  if ('reason' in held) return held
  slot.current = held
  if (kept !== null) sizeFrame({frame: held.frame, width, height})
  const doc = frameDocument(held.frame)
  if (doc === null) return {reason: UNREADABLE}
  const settled = held.settled && (await animationsEnded(doc))
  return {
    root: doc.body,
    limits: mirrorLimits({doc, settled, scripts: held.scripts, stylesheets: held.stylesheets}),
  }
}
