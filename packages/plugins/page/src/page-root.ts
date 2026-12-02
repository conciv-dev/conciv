import {Effect, Option} from 'effect'
import type {EvlogError} from 'evlog'
import {frameDocument} from './cursors.js'
import {isIframe, isShadowRoot} from './elements.js'
import {causeFrom, pageErrors} from './errors/errors.js'

export type Page = {
  readonly document: Document
  readonly window: Window & typeof globalThis
  readonly scope: Document | Element
  readonly body: Element
}

function hostPage(): Page {
  return {document, window, scope: document, body: document.body ?? document.documentElement}
}

function elementPage(element: Element): Page {
  return {document, window, scope: element, body: element}
}

function stillInitial(frame: HTMLIFrameElement, inner: Document): boolean {
  if (inner.URL !== 'about:blank') return false
  return frame.srcdoc !== '' || (frame.src !== '' && frame.src !== 'about:blank')
}

function framePage(frame: HTMLIFrameElement, selector: string): Effect.Effect<Page, EvlogError> {
  const inner = frameDocument(frame)
  const view = inner?.defaultView ?? null
  if (inner === null || view === null || inner.readyState !== 'complete' || stillInitial(frame, inner)) {
    return Effect.fail(pageErrors.ROOT_FRAME_UNREADABLE({selector}))
  }
  return Effect.succeed({document: inner, window: view, scope: inner, body: inner.body ?? inner.documentElement})
}

function findRoot(selector: string): Effect.Effect<Element, EvlogError> {
  return Effect.try({
    try: () => document.querySelector(selector),
    catch: (thrown) => pageErrors.ROOT_NOT_FOUND({selector, ...causeFrom(thrown)}),
  }).pipe(
    Effect.flatMap((element) =>
      element === null ? Effect.fail(pageErrors.ROOT_NOT_FOUND({selector})) : Effect.succeed(element),
    ),
  )
}

export function resolvePage(selector: string | undefined): Effect.Effect<Page, EvlogError> {
  if (selector === undefined) return Effect.sync(hostPage)
  return findRoot(selector).pipe(
    Effect.flatMap((element) =>
      isIframe(element) ? framePage(element, selector) : Effect.succeed(elementPage(element)),
    ),
  )
}

export function rootFrame(selector: string | undefined): HTMLIFrameElement[] {
  if (selector === undefined) return []
  const found = Effect.runSync(Effect.option(findRoot(selector)))
  return Option.isSome(found) && isIframe(found.value) ? [found.value] : []
}

export function insidePage(page: Page, element: Element): boolean {
  if (page.scope.contains(element)) return true
  const root = element.getRootNode()
  return isShadowRoot(root) && insidePage(page, root.host)
}
