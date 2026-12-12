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

function framePage(frame: HTMLIFrameElement, selector: string): Page {
  const inner = frameDocument(frame)
  const view = inner?.defaultView ?? null
  if (inner === null || view === null || inner.readyState !== 'complete' || stillInitial(frame, inner)) {
    throw pageErrors.ROOT_FRAME_UNREADABLE({selector})
  }
  return {document: inner, window: view, scope: inner, body: inner.body ?? inner.documentElement}
}

function findRoot(selector: string): Element {
  let element: Element | null
  try {
    element = document.querySelector(selector)
  } catch (thrown) {
    throw pageErrors.ROOT_NOT_FOUND({selector, ...causeFrom(thrown)})
  }
  if (element === null) throw pageErrors.ROOT_NOT_FOUND({selector})
  return element
}

export function resolvePage(selector: string | undefined): Page {
  if (selector === undefined) return hostPage()
  const element = findRoot(selector)
  return isIframe(element) ? framePage(element, selector) : elementPage(element)
}

export function readPage(selector: string | undefined): Page | undefined {
  try {
    return resolvePage(selector)
  } catch {
    return undefined
  }
}

export function rootFrameLoad(selector: string | undefined, event: Event): Page | undefined {
  const page = readPage(selector)
  return page !== undefined && page.window !== window && page.window.frameElement === event.target ? page : undefined
}

export function insidePage(page: Page, element: Element): boolean {
  if (page.scope.contains(element)) return true
  const root = element.getRootNode()
  return isShadowRoot(root) && insidePage(page, root.host)
}
