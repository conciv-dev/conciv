import {frameDocument} from './cursors.js'
import {pageErrors} from './errors/errors.js'

export type PageRoot = {
  readonly document: Document
  readonly window: Window & typeof globalThis
  readonly scope: Document | Element
  readonly body: Element
}

function frameRoot(frame: Element, selector: string): PageRoot {
  const inner = frameDocument(frame)
  const view = inner?.defaultView ?? null
  if (inner === null || view === null) throw pageErrors.ROOT_FRAME_UNREADABLE({selector})
  return {document: inner, window: view, scope: inner, body: inner.body ?? inner.documentElement}
}

export function resolvePageRoot(selector: string | undefined): PageRoot {
  if (selector === undefined)
    return {document, window, scope: document, body: document.body ?? document.documentElement}
  const element = document.querySelector(selector)
  if (element === null) throw pageErrors.ROOT_NOT_FOUND({selector})
  if (element.localName !== 'iframe') return {document, window, scope: element, body: element}
  return frameRoot(element, selector)
}
