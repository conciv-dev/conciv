import {frameDocument} from './cursors.js'
import {pageErrors} from './errors/errors.js'

export type PageRoot = {
  readonly document: Document
  readonly window: Window & typeof globalThis
  readonly scope: Document | Element
  readonly body: Element
}

function wholeDocument(page: Document): PageRoot {
  const view = page.defaultView
  if (view === null) throw pageErrors.ROOT_FRAME_UNREADABLE({selector: 'document'})
  return {document: page, window: view, scope: page, body: page.body ?? page.documentElement}
}

export function resolvePageRoot(selector: string | undefined): PageRoot {
  if (selector === undefined) return wholeDocument(document)
  const element = document.querySelector(selector)
  if (element === null) throw pageErrors.ROOT_NOT_FOUND({selector})
  if (element.localName !== 'iframe') return {document, window, scope: element, body: element}
  const inner = frameDocument(element)
  if (inner === null) throw pageErrors.ROOT_FRAME_UNREADABLE({selector})
  return wholeDocument(inner)
}
