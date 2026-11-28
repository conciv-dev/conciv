import {Clock, Context, Effect, Layer, Option, Ref, Result, Semaphore} from 'effect'
import type {EvlogError} from 'evlog'
import {designErrors} from '../errors/errors.js'
import {MIRROR_ATTRIBUTE, type MeasureInput} from '../model/live.js'
import type {Tolerances} from '../tolerances.js'
import {PageMachine} from './page-machine.js'
import type {RawThrown} from './raw.js'

type Slot = {readonly route: string; readonly frame: HTMLIFrameElement}

type Held = {readonly animation: Animation; readonly time: CSSNumberish | null; readonly state: AnimationPlayState}

type Frozen = {readonly style: HTMLStyleElement; readonly held: readonly Held[]}

export interface MirrorShape {
  readonly open: (input: MeasureInput) => Effect.Effect<Document, EvlogError>
  readonly frozen: <A, E, R>(doc: Document, effect: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>
  readonly settled: (doc: Document) => Effect.Effect<number | null>
  readonly errors: Effect.Effect<readonly RawThrown[]>
  readonly alone: <A, E, R>(effect: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>
}

export const Mirror = Context.Service<MirrorShape>('@conciv/plugin-design/Mirror')

const FREEZE_CSS = `*, *::before, *::after {
  animation-play-state: paused !important;
  transition-property: none !important;
}`
const OFFSCREEN_STYLE = 'position:fixed;left:-100000px;top:0;pointer-events:none'
const CAPTURE_ATTRIBUTE = 'data-conciv-capture'
const SHEET_OWNERS = 'style, link[rel~="stylesheet"]'
const LAZY = 'lazy'

export const mirrorLayer = (rules: Tolerances) =>
  Layer.effect(Mirror)(
    Effect.gen(function* () {
      const slot = yield* Ref.make<Slot | null>(null)
      const lock = yield* Semaphore.make(1)
      const errors = yield* Ref.make<readonly RawThrown[]>([])
      const record = (error: Thrown) =>
        Effect.runSync(
          Effect.flatMap(Clock.currentTimeMillis, (at) =>
            Ref.update(errors, (kept) => PageMachine.keptErrors(kept, {...error, at})),
          ),
        )
      yield* Effect.addFinalizer(() =>
        Effect.flatMap(Ref.get(slot), (current) => Effect.sync(() => current?.frame.parentElement?.remove())),
      )

      const idle = (view: Window) =>
        Effect.callback<void>((resume) => {
          if (!('requestIdleCallback' in view)) {
            const timer = setTimeout(() => resume(Effect.void), 0)
            return Effect.sync(() => clearTimeout(timer))
          }
          const id = view.requestIdleCallback(() => resume(Effect.void), {timeout: rules.idleMs})
          return Effect.sync(() => view.cancelIdleCallback(id))
        })

      const nextFrame = (view: Window) =>
        Effect.callback<void>((resume) => {
          const id = view.requestAnimationFrame(() => resume(Effect.void))
          return Effect.sync(() => view.cancelAnimationFrame(id))
        }).pipe(Effect.timeoutOption(rules.captureFrameMs), Effect.asVoid)

      const quiet = (doc: Document, view: Window & typeof globalThis) =>
        Effect.gen(function* () {
          const deadline = (yield* Clock.currentTimeMillis) + rules.settleWait
          const seen = {count: 0}
          const observer = new view.MutationObserver(() => {
            seen.count += 1
          })
          observer.observe(doc, {subtree: true, childList: true, attributes: true, characterData: true})
          const still: Effect.Effect<void> = Effect.gen(function* () {
            const before = seen.count
            yield* idle(view)
            const now = yield* Clock.currentTimeMillis
            if (PageMachine.keepQuieting({before, after: seen.count, now, deadline})) return yield* still
          })
          yield* still.pipe(Effect.ensuring(Effect.sync(() => observer.disconnect())))
        })

      const documentIn = (frame: HTMLIFrameElement) => {
        const doc = frame.contentDocument
        const view = doc?.defaultView ?? null
        if (doc === null || view === null)
          return Effect.fail(designErrors.PAGE({detail: 'the mirror frame has no document'}))
        return Effect.succeed({doc, view})
      }

      const resize = (frame: HTMLIFrameElement, input: MeasureInput) =>
        Effect.sync(() => {
          frame.setAttribute('width', String(input.width))
          frame.setAttribute('height', String(PageMachine.screenHeight(rules.screens, input)))
        })

      const load = (input: MeasureInput) =>
        Effect.gen(function* () {
          const host = document.createElement('div')
          host.setAttribute(MIRROR_ATTRIBUTE, '')
          host.setAttribute('aria-hidden', 'true')
          host.setAttribute('style', OFFSCREEN_STYLE)
          const frame = document.createElement('iframe')
          frame.setAttribute(CAPTURE_ATTRIBUTE, '')
          frame.setAttribute('tabindex', '-1')
          frame.setAttribute('aria-hidden', 'true')
          frame.setAttribute('style', 'border:0')
          yield* resize(frame, input)
          const loaded = Effect.callback<void>((resume) => {
            const done = () => resume(Effect.void)
            frame.addEventListener('load', done, {once: true})
            return Effect.sync(() => frame.removeEventListener('load', done))
          })
          const opened = yield* Effect.sync(() => {
            frame.src = input.route
            host.append(frame)
            document.body.append(host)
          }).pipe(Effect.andThen(loaded), Effect.timeoutOption(rules.measureTimeoutMs))
          if (Option.isNone(opened)) {
            host.remove()
            return yield* Effect.fail(designErrors.PAGE({detail: `the mirror frame did not load ${input.route}`}))
          }
          const {doc, view} = yield* documentIn(frame)
          yield* Ref.set(errors, [])
          yield* Effect.sync(() => listenErrors(view, record))
          yield* quiet(doc, view)
          return frame
        })

      const open = (input: MeasureInput) =>
        Effect.gen(function* () {
          const current = yield* Ref.get(slot)
          const known = current === null ? null : {route: current.route, connected: current.frame.isConnected}
          if (current !== null && PageMachine.reuseMirror(known, input)) {
            yield* resize(current.frame, input)
            return (yield* documentIn(current.frame)).doc
          }
          yield* Effect.sync(() => current?.frame.parentElement?.remove())
          yield* Ref.set(slot, null)
          const frame = yield* load(input)
          yield* Ref.set(slot, {route: input.route, frame})
          return (yield* documentIn(frame)).doc
        })

      const freeze = (doc: Document) =>
        Effect.gen(function* () {
          const view = doc.defaultView
          const before = doc.getAnimations().map(heldNow)
          const style = doc.createElement('style')
          style.textContent = FREEZE_CSS
          ;(doc.head ?? doc.documentElement).append(style)
          if (view !== null)
            yield* Effect.forEach(Array.from({length: rules.freezeFrames}), () => nextFrame(view), {discard: true})
          const held = doc.getAnimations().map((animation) => {
            const kept = before.find((each) => each.animation === animation) ?? heldNow(animation)
            pin(animation)
            return kept
          })
          return {style, held} satisfies Frozen
        })

      const frozen = <A, E, R>(doc: Document, effect: Effect.Effect<A, E, R>) =>
        Effect.acquireUseRelease(
          freeze(doc),
          () => effect,
          (state) => Effect.sync(() => thaw(state)),
        )

      const settled = (doc: Document) =>
        Effect.gen(function* () {
          const started = yield* Clock.currentTimeMillis
          const fonts = Effect.forEach(pendingSheets(doc), elementLoaded, {concurrency: 'unbounded'}).pipe(
            Effect.andThen(Effect.sync(() => doc.documentElement.getBoundingClientRect())),
            Effect.andThen(Effect.promise(() => doc.fonts.ready)),
            Effect.andThen(Effect.sync(() => doc.fonts.status === 'loaded')),
            Effect.timeoutOption(rules.settleWait),
          )
          const images = Effect.forEach(pendingImages(doc), elementLoaded, {concurrency: 'unbounded'}).pipe(
            Effect.timeoutOption(rules.settleWait),
          )
          const [loaded] = yield* Effect.all([fonts, images], {concurrency: 2})
          const now = yield* Clock.currentTimeMillis
          return PageMachine.fontsLoading(
            Option.getOrElse(loaded, () => false),
            now - started,
          )
        })

      return {open, frozen, settled, errors: Ref.get(errors), alone: lock.withPermits(1)} satisfies MirrorShape
    }),
  )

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
  void Result.try(() => {
    if (!PageMachine.endless(shape)) return animation.finish()
    animation.currentTime = 0
    animation.pause()
  })
}

function thaw(state: Frozen): void {
  state.style.remove()
  state.held.toReversed().forEach(({animation, time, state: playState}) => {
    void Result.try(() => {
      if (time !== null) animation.currentTime = time
      if (playState === 'running') animation.play()
      if (playState === 'paused') animation.pause()
    })
  })
}

function elementLoaded(element: Element) {
  return Effect.callback<void>((resume) => {
    const done = () => resume(Effect.void)
    element.addEventListener('load', done, {once: true})
    element.addEventListener('error', done, {once: true})
    return Effect.sync(() => {
      element.removeEventListener('load', done)
      element.removeEventListener('error', done)
    })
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

function importing(sheet: CSSStyleSheet, view: Window & typeof globalThis): boolean {
  return readableRules(sheet).some(
    (rule) => rule instanceof view.CSSImportRule && (rule.styleSheet === null || importing(rule.styleSheet, view)),
  )
}

export function readableRules(sheet: CSSStyleSheet | null): CSSRule[] {
  if (sheet === null) return []
  return Result.getOrElse(
    Result.try(() => [...sheet.cssRules]),
    () => [],
  )
}
