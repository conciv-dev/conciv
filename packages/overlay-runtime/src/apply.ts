import {isSafeCss, installStylesheet} from './css.js'
import {blockedHealth, isBlocked, isIntact, missingHealth, runOp, type Effect, type OpOutcome} from './ops.js'
import {matchesRoutes} from './route.js'
import type {ApplyOptions, Op, OpHealth, Overlay, OverlayHandle} from './types.js'

const CSS_ID = ':css'

type Slot = {op: Op; health: OpHealth | undefined; effect: Effect | undefined}

type Session = {
  slots: Slot[]
  stylesheet: (() => void) | undefined
  cssHealth: OpHealth | undefined
  frame: number | undefined
  disposed: boolean
  announced: string | undefined
}

type Navigator = {
  addEventListener(type: string, listener: () => void): void
  removeEventListener(type: string, listener: () => void): void
}

function isActive(doc: Document, overlay: Overlay, options: ApplyOptions): boolean {
  if (options.mode === 'preview' || overlay.routes === undefined) return true
  return matchesRoutes(overlay.routes, doc.location?.pathname ?? '/')
}

function isOpActive(doc: Document, op: Op, options: ApplyOptions): boolean {
  if (options.mode === 'preview' || op.route === undefined) return true
  return matchesRoutes([op.route], doc.location?.pathname ?? '/')
}

function release(slot: Slot): void {
  slot.effect?.undo()
  slot.effect = undefined
}

function syncStylesheet(doc: Document, overlay: Overlay, session: Session, active: boolean): void {
  if (!active || overlay.css === undefined) {
    session.stylesheet?.()
    session.stylesheet = undefined
    session.cssHealth = undefined
    return
  }
  if (session.stylesheet !== undefined || session.cssHealth !== undefined) return
  if (!isSafeCss(overlay.css)) {
    session.cssHealth = {opId: CSS_ID, status: 'blocked', detail: 'unsafe-css'}
    return
  }
  session.stylesheet = installStylesheet(doc, overlay.css)
}

function attempt(doc: Document, op: Op, fallbacks: boolean): OpOutcome {
  try {
    return runOp({doc, fallbacks}, op)
  } catch {
    return {health: {opId: op.id, status: 'error', detail: 'exception'}}
  }
}

function refresh(slot: Slot, retry: boolean, fallbacks: boolean, doc: Document): void {
  const live = slot.effect
  if (live !== undefined && isIntact(live)) {
    if (!isBlocked(live)) return
    release(slot)
    slot.health = blockedHealth(slot.op)
    return
  }
  release(slot)
  if (!retry) {
    slot.health = missingHealth(slot.op)
    return
  }
  const outcome = attempt(doc, slot.op, fallbacks)
  slot.effect = outcome.effect
  slot.health = outcome.health
}

function runPass(doc: Document, overlay: Overlay, options: ApplyOptions, session: Session, initial: boolean): void {
  const active = isActive(doc, overlay, options)
  syncStylesheet(doc, overlay, session, active)
  const fallbacks = doc.readyState !== 'loading'
  for (const slot of session.slots) {
    if (!active || !isOpActive(doc, slot.op, options)) {
      release(slot)
      slot.health = undefined
      continue
    }
    const retry = initial || slot.health === undefined || (options.observe === true && slot.op.observe !== false)
    refresh(slot, retry, fallbacks, doc)
  }
}

function readNavigation(view: Window): Navigator | undefined {
  return 'navigation' in view && typeof view.navigation === 'object' ? (view.navigation ?? undefined) : undefined
}

export function applyOverlay(doc: Document, overlay: Overlay, opts: ApplyOptions): OverlayHandle {
  const session: Session = {
    slots: overlay.ops.map((op) => ({op, health: undefined, effect: undefined})),
    stylesheet: undefined,
    cssHealth: undefined,
    frame: undefined,
    disposed: false,
    announced: undefined,
  }
  const view = doc.defaultView
  const observer =
    opts.observe === true && view !== null && doc.documentElement !== null
      ? new view.MutationObserver(schedule)
      : undefined
  const navigation = view === null ? undefined : readNavigation(view)

  function pass(initial: boolean): void {
    runPass(doc, overlay, opts, session, initial)
    observer?.takeRecords()
    announce()
  }

  function announce(): void {
    if (opts.onHealth === undefined) return
    const current = health()
    const key = JSON.stringify(current)
    if (key === session.announced) return
    session.announced = key
    opts.onHealth(current)
  }

  function schedule(): void {
    if (session.disposed || session.frame !== undefined || view === null) return
    session.frame = view.requestAnimationFrame(() => {
      session.frame = undefined
      if (!session.disposed) pass(false)
    })
  }

  function dispose(): void {
    if (session.disposed) return
    session.disposed = true
    observer?.disconnect()
    if (view !== null && session.frame !== undefined) view.cancelAnimationFrame(session.frame)
    doc.removeEventListener('readystatechange', schedule)
    view?.removeEventListener('popstate', schedule)
    navigation?.removeEventListener('currententrychange', schedule)
    for (const slot of session.slots.toReversed()) release(slot)
    session.stylesheet?.()
    session.stylesheet = undefined
    for (const slot of session.slots) slot.health = undefined
  }

  function health(): OpHealth[] {
    const ops = session.slots.flatMap((slot) => (slot.health === undefined ? [] : [{...slot.health}]))
    return session.cssHealth === undefined ? ops : [{...session.cssHealth}, ...ops]
  }

  pass(true)
  if (observer !== undefined) {
    observer.observe(doc.documentElement, {childList: true, subtree: true})
    doc.addEventListener('readystatechange', schedule)
    view?.addEventListener('popstate', schedule)
    navigation?.addEventListener('currententrychange', schedule)
  }
  return {health, dispose}
}
