import {Effect, type Scope} from 'effect'
import {frameDocument} from './cursors.js'
import {pageErrors} from './errors/errors.js'

export type PageRoot = {
  readonly document: Document
  readonly window: Window & typeof globalThis
  readonly scope: Document | Element
  readonly body: Element
}

const FRAME_LOAD_WAIT_MS = 400

function isFrame(element: Element): boolean {
  return element.localName === 'iframe'
}

function rootElement(selector: string): Element {
  const element = document.querySelector(selector)
  if (element === null) throw pageErrors.ROOT_NOT_FOUND({selector})
  return element
}

function loadedPage(frame: Element): Document | null {
  const inner = frameDocument(frame)
  if (inner === null || inner.readyState !== 'complete') return null
  const initial = inner.URL === 'about:blank' && (frame.hasAttribute('src') || frame.hasAttribute('srcdoc'))
  return initial ? null : inner
}

function frameRoot(frame: Element, selector: string): PageRoot {
  const inner = loadedPage(frame)
  const view = inner?.defaultView ?? null
  if (inner === null || view === null) throw pageErrors.ROOT_FRAME_UNREADABLE({selector})
  return {document: inner, window: view, scope: inner, body: inner.body ?? inner.documentElement}
}

export function readPageRoot(selector: string | undefined): PageRoot {
  if (selector === undefined)
    return {document, window, scope: document, body: document.body ?? document.documentElement}
  const element = rootElement(selector)
  if (isFrame(element)) return frameRoot(element, selector)
  return {document, window, scope: element, body: element}
}

function loadingFrame(selector: string | undefined): Element | null {
  if (selector === undefined) return null
  const element = rootElement(selector)
  if (!isFrame(element) || frameDocument(element) === null) return null
  return loadedPage(element) === null ? element : null
}

function frameLoad(frame: Element): Effect.Effect<void> {
  return Effect.callback((resume, signal) => {
    frame.addEventListener('load', () => resume(Effect.void), {once: true, signal})
  })
}

function caught(error: unknown): unknown {
  return error
}

export const resolvePageRoot = Effect.fnUntraced(function* (selector: string | undefined) {
  const frame = yield* Effect.try({try: () => loadingFrame(selector), catch: caught})
  if (frame !== null) yield* frameLoad(frame).pipe(Effect.timeoutOption(FRAME_LOAD_WAIT_MS))
  return yield* Effect.try({try: () => readPageRoot(selector), catch: caught})
})

function findFrame(selector: string | undefined): Element | null {
  if (selector === undefined) return null
  const found = Effect.runSync(
    Effect.try({try: () => document.querySelector(selector), catch: caught}).pipe(Effect.orElseSucceed(() => null)),
  )
  return found !== null && isFrame(found) ? found : null
}

export function watchRootFrame(
  selector: () => string | undefined,
  onPage: (frame: Element, view: PageRoot['window']) => void,
): Effect.Effect<void, never, Scope.Scope> {
  return Effect.acquireRelease(
    Effect.sync(() => {
      const stop = new AbortController()
      const watched = new WeakSet<Element>()
      const follow = (frame: Element) => {
        const view = loadedPage(frame)?.defaultView
        if (view) onPage(frame, view)
      }
      const check = () => {
        const frame = findFrame(selector())
        if (frame === null || watched.has(frame)) return
        watched.add(frame)
        frame.addEventListener('load', () => follow(frame), {signal: stop.signal})
        follow(frame)
      }
      const observer = new MutationObserver(check)
      observer.observe(document, {childList: true, subtree: true})
      check()
      return {stop, observer}
    }),
    ({stop, observer}) =>
      Effect.sync(() => {
        observer.disconnect()
        stop.abort()
      }),
  )
}

const XHTML = 'http://www.w3.org/1999/xhtml'

export function isHtml(element: Element): element is HTMLElement {
  return element.namespaceURI === XHTML
}

export function isElement(node: unknown): node is Element {
  return typeof node === 'object' && node !== null && 'nodeType' in node && node.nodeType === Node.ELEMENT_NODE
}

export function isShadowRoot(node: Node): node is ShadowRoot {
  return node.nodeType === Node.DOCUMENT_FRAGMENT_NODE && 'host' in node
}

export function insideRoot(root: PageRoot, element: Element): boolean {
  if (root.scope.contains(element)) return true
  const node = element.getRootNode()
  return isShadowRoot(node) && insideRoot(root, node.host)
}
