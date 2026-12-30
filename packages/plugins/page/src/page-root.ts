import {frameDocument} from './cursors.js'
import {causeFrom, pageErrors} from './errors/errors.js'
import {isElement, isIframe, isShadowRoot} from './elements.js'

export type Page = {
  readonly document: Document
  readonly window: Window & typeof globalThis
  readonly scope: Document | Element
  readonly body: Element
}

function hostPage(): Page {
  return {document, window, scope: document, body: document.body ?? document.documentElement}
}

function elementPage(element: Element): Page | null {
  if (isIframe(element)) return framePage(element)
  return {document, window, scope: element, body: element}
}

function stillInitial(frame: HTMLIFrameElement, inner: Document): boolean {
  if (inner.URL !== 'about:blank') return false
  return frame.srcdoc !== '' || (frame.src !== '' && frame.src !== 'about:blank')
}

function framePage(frame: HTMLIFrameElement): Page | null {
  const inner = frameDocument(frame)
  const view = inner?.defaultView ?? null
  if (inner === null || view === null || inner.readyState !== 'complete' || stillInitial(frame, inner)) return null
  return {document: inner, window: view, scope: inner, body: inner.body ?? inner.documentElement}
}

function findRoot(selector: string): Element | null {
  try {
    return document.querySelector(selector)
  } catch (cause) {
    throw pageErrors.ROOT_NOT_FOUND({selector, ...causeFrom(cause)})
  }
}

export function resolvePage(selector: string | undefined): Page | null {
  if (selector === undefined) return hostPage()
  const element = findRoot(selector)
  return element && elementPage(element)
}

export function requirePage(selector: string | undefined): Page {
  if (selector === undefined) return hostPage()
  const element = findRoot(selector)
  if (!element) throw pageErrors.ROOT_NOT_FOUND({selector})
  const page = elementPage(element)
  if (!page) throw pageErrors.ROOT_FRAME_UNREADABLE({selector})
  return page
}

export function rootFrameLoad(selector: string | undefined, event: Event): Page | null {
  if (!selector || !isElement(event.target) || !isIframe(event.target)) return null
  const element = findRoot(selector)
  return element === event.target ? framePage(event.target) : null
}

export function insidePage(page: Page, element: Element): boolean {
  if (page.scope.contains(element)) return true
  const root = element.getRootNode()
  return isShadowRoot(root) && insidePage(page, root.host)
}
