import {designErrors} from '../errors/errors.js'
import {MIRROR_ATTRIBUTE, type MeasureInput} from '../model/live.js'
import type {Tolerances} from '../tolerances.js'
import {PageMachine} from './page-machine.js'
import type {RawThrown} from './raw.js'

type Slot = {readonly route: string; readonly frame: HTMLIFrameElement}

type Held = {readonly animation: Animation; readonly time: CSSNumberish | null; readonly state: AnimationPlayState}

type Frozen = {readonly style: HTMLStyleElement; readonly held: readonly Held[]}

type View = Window & typeof globalThis

export type Mirror = {
  readonly open: (input: MeasureInput, signal: AbortSignal) => Promise<Document>
  readonly frozen: <A>(doc: Document, run: () => Promise<A>) => Promise<A>
  readonly settled: (doc: Document, signal: AbortSignal) => Promise<number | null>
  readonly errors: () => readonly RawThrown[]
  readonly alone: <A>(signal: AbortSignal, run: () => Promise<A>) => Promise<A>
}

const FREEZE_CSS = `*, *::before, *::after {
  animation-play-state: paused !important;
  transition-property: none !important;
}`
const OFFSCREEN_STYLE = 'position:fixed;left:-100000px;top:0;pointer-events:none'
const CAPTURE_ATTRIBUTE = 'data-conciv-capture'
const SHEET_OWNERS = 'style, link[rel~="stylesheet"]'
const LAZY = 'lazy'

export function waitFor(signal: AbortSignal, start: (done: () => void) => () => void): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason)
    const stop = start(done)
    signal.addEventListener('abort', aborted, {once: true})
    function done(): void {
      signal.removeEventListener('abort', aborted)
      stop()
      resolve()
    }
    function aborted(): void {
      stop()
      reject(signal.reason)
    }
  })
}

async function within<A>(
  ms: number,
  signal: AbortSignal,
  run: (signal: AbortSignal) => Promise<A>,
): Promise<A | undefined> {
  const timer = AbortSignal.timeout(ms)
  try {
    return await run(AbortSignal.any([signal, timer]))
  } catch (cause) {
    if (timer.aborted && !signal.aborted) return undefined
    throw cause
  }
}

function idle(view: Window, idleMs: number, signal: AbortSignal): Promise<void> {
  return waitFor(signal, (done) => {
    if (!('requestIdleCallback' in view)) {
      const timer = setTimeout(done, 0)
      return () => clearTimeout(timer)
    }
    const id = view.requestIdleCallback(done, {timeout: idleMs})
    return () => view.cancelIdleCallback(id)
  })
}

async function nextFrame(view: Window, frameMs: number): Promise<void> {
  await within(frameMs, new AbortController().signal, (signal) =>
    waitFor(signal, (done) => {
      const id = view.requestAnimationFrame(done)
      return () => view.cancelAnimationFrame(id)
    }),
  )
}

function documentIn(frame: HTMLIFrameElement): {readonly doc: Document; readonly view: View} {
  const doc = frame.contentDocument
  const view = doc?.defaultView ?? null
  if (doc === null || view === null) throw designErrors.PAGE({detail: 'the mirror frame has no document'})
  return {doc, view}
}

export function createMirror(rules: Tolerances, lifetime: AbortSignal): Mirror {
  const held: {slot: Slot | null; errors: readonly RawThrown[]; tail: Promise<unknown>} = {
    slot: null,
    errors: [],
    tail: Promise.resolve(),
  }
  const record = (error: Thrown) => {
    held.errors = PageMachine.keptErrors(held.errors, {...error, at: Date.now()})
  }
  lifetime.addEventListener('abort', () => held.slot?.frame.parentElement?.remove(), {once: true})

  const quiet = async (doc: Document, view: View, signal: AbortSignal) => {
    const deadline = Date.now() + rules.settleWait
    const seen = {count: 0}
    const observer = new view.MutationObserver(() => {
      seen.count += 1
    })
    observer.observe(doc, {subtree: true, childList: true, attributes: true, characterData: true})
    try {
      for (;;) {
        const before = seen.count
        await idle(view, rules.idleMs, signal)
        if (!PageMachine.keepQuieting({before, after: seen.count, now: Date.now(), deadline})) return
      }
    } finally {
      observer.disconnect()
    }
  }

  const resize = (frame: HTMLIFrameElement, input: MeasureInput) => {
    frame.setAttribute('width', String(input.width))
    frame.setAttribute('height', String(PageMachine.screenHeight(rules.screens, input)))
  }

  const load = async (input: MeasureInput, signal: AbortSignal) => {
    const host = document.createElement('div')
    host.setAttribute(MIRROR_ATTRIBUTE, '')
    host.setAttribute('aria-hidden', 'true')
    host.setAttribute('style', OFFSCREEN_STYLE)
    const frame = document.createElement('iframe')
    frame.setAttribute(CAPTURE_ATTRIBUTE, '')
    frame.setAttribute('tabindex', '-1')
    frame.setAttribute('aria-hidden', 'true')
    frame.setAttribute('style', 'border:0')
    resize(frame, input)
    const opened = await within(rules.measureTimeoutMs, signal, async (loading) => {
      const loaded = waitFor(loading, (done) => {
        frame.addEventListener('load', done, {once: true})
        return () => frame.removeEventListener('load', done)
      })
      frame.src = input.route
      host.append(frame)
      document.body.append(host)
      await loaded
      return true
    })
    if (opened === undefined) {
      host.remove()
      throw designErrors.PAGE({detail: `the mirror frame did not load ${input.route}`})
    }
    const {doc, view} = documentIn(frame)
    held.errors = []
    listenErrors(view, record)
    await quiet(doc, view, signal)
    return frame
  }

  const open = async (input: MeasureInput, signal: AbortSignal) => {
    const current = held.slot
    const known = current === null ? null : {route: current.route, connected: current.frame.isConnected}
    if (current !== null && PageMachine.reuseMirror(known, input)) {
      resize(current.frame, input)
      return documentIn(current.frame).doc
    }
    current?.frame.parentElement?.remove()
    held.slot = null
    const frame = await load(input, signal)
    held.slot = {route: input.route, frame}
    return documentIn(frame).doc
  }

  const freeze = async (doc: Document): Promise<Frozen> => {
    const view = doc.defaultView
    const before = doc.getAnimations().map(heldNow)
    const style = doc.createElement('style')
    style.textContent = FREEZE_CSS
    ;(doc.head ?? doc.documentElement).append(style)
    if (view !== null)
      for (let frame = 0; frame < rules.freezeFrames; frame++) await nextFrame(view, rules.captureFrameMs)
    const kept = doc.getAnimations().map((animation) => {
      const found = before.find((each) => each.animation === animation) ?? heldNow(animation)
      pin(animation)
      return found
    })
    return {style, held: kept}
  }

  const frozen = async <A>(doc: Document, run: () => Promise<A>): Promise<A> => {
    const state = await freeze(doc)
    try {
      return await run()
    } finally {
      thaw(state)
    }
  }

  const settled = async (doc: Document, signal: AbortSignal) => {
    const started = Date.now()
    const fonts = within(rules.settleWait, signal, async (waiting) => {
      await Promise.all(pendingSheets(doc).map((element) => elementLoaded(element, waiting)))
      doc.documentElement.getBoundingClientRect()
      await waitFor(waiting, (done) => {
        void doc.fonts.ready.then(done)
        return () => {}
      })
      return doc.fonts.status === 'loaded'
    })
    const images = within(rules.settleWait, signal, (waiting) =>
      Promise.all(pendingImages(doc).map((element) => elementLoaded(element, waiting))),
    )
    const [loaded] = await Promise.all([fonts, images])
    return PageMachine.fontsLoading(loaded ?? false, Date.now() - started)
  }

  const alone = <A>(signal: AbortSignal, run: () => Promise<A>): Promise<A> => {
    const result = held.tail.then(() => {
      signal.throwIfAborted()
      return run()
    })
    held.tail = result.catch(() => undefined)
    return result
  }

  return {open, frozen, settled, errors: () => held.errors, alone}
}

type Thrown = Omit<RawThrown, 'at'>

function listenErrors(target: Window, record: (error: Thrown) => void): void {
  const onError = (event: ErrorEvent) => {
    const cause: unknown = event.error
    record({message: event.message, stack: cause instanceof Error ? (cause.stack ?? '') : ''})
  }
  const onRejection = (event: PromiseRejectionEvent) => {
    const reason: unknown = event.reason
    const message = reason instanceof Error ? reason.message : String(reason)
    record({message, stack: reason instanceof Error ? (reason.stack ?? '') : ''})
  }
  target.addEventListener('error', onError)
  target.addEventListener('unhandledrejection', onRejection)
}

function heldNow(animation: Animation): Held {
  return {animation, time: animation.currentTime, state: animation.playState}
}

function pin(animation: Animation): void {
  const timing = animation.effect?.getComputedTiming() ?? null
  const shape = timing === null ? null : {iterations: timing.iterations ?? 1, duration: timing.duration ?? 0}
  try {
    if (!PageMachine.endless(shape)) return animation.finish()
    animation.currentTime = 0
    animation.pause()
  } catch {
    return
  }
}

function thaw(state: Frozen): void {
  state.style.remove()
  state.held.toReversed().forEach(({animation, time, state: playState}) => {
    try {
      if (time !== null) animation.currentTime = time
      if (playState === 'running') animation.play()
      if (playState === 'paused') animation.pause()
    } catch {
      return
    }
  })
}

function elementLoaded(element: Element, signal: AbortSignal): Promise<void> {
  return waitFor(signal, (done) => {
    element.addEventListener('load', done, {once: true})
    element.addEventListener('error', done, {once: true})
    return () => {
      element.removeEventListener('load', done)
      element.removeEventListener('error', done)
    }
  })
}

function pendingImages(doc: Document): HTMLImageElement[] {
  return [...doc.images].filter((image) => !image.complete && image.loading !== LAZY)
}

function pendingSheets(doc: Document): Element[] {
  const view = doc.defaultView
  if (view === null) return []
  return [...doc.querySelectorAll(SHEET_OWNERS)].filter((element) => {
    if (!(element instanceof view.HTMLStyleElement) && !(element instanceof view.HTMLLinkElement)) return false
    return element.sheet === null || importing(element.sheet, view)
  })
}

function importing(sheet: CSSStyleSheet, view: View): boolean {
  return readableRules(sheet).some(
    (rule) => rule instanceof view.CSSImportRule && (rule.styleSheet === null || importing(rule.styleSheet, view)),
  )
}

export function readableRules(sheet: CSSStyleSheet | null): CSSRule[] {
  if (sheet === null) return []
  try {
    return [...sheet.cssRules]
  } catch {
    return []
  }
}
