import {viewportErrors} from './errors/errors.js'
import type {Ledger} from './ledger.js'

const CLASS = 'conciv-vp'

const LOCK = 'conciv-vp-lock'

const SHOWN = 'data-conciv-viewport'

export const WIDGET = '[data-conciv-root]'

const TOP_LAYER = [
  ['margin', '0'],
  ['border', '0'],
  ['padding', '0'],
  ['width', 'auto'],
  ['height', 'auto'],
  ['max-width', 'none'],
  ['max-height', 'none'],
  ['background', 'transparent'],
  ['overflow', 'visible'],
  ['position', 'fixed'],
  ['inset', '0'],
]

const RULES = `html.${CLASS} {
  box-sizing: border-box !important;
  position: relative !important;
  left: max(0px, calc((100% - var(--conciv-w)) / 2)) !important;
  top: max(0px, calc((100% - var(--conciv-h)) / 2)) !important;
  width: var(--conciv-w) !important;
  height: var(--conciv-h) !important;
  min-width: 0 !important;
  max-width: none !important;
  min-height: 0 !important;
  max-height: none !important;
  margin: 0 !important;
  padding: 0 !important;
  border-style: solid !important;
  border-color: transparent !important;
  border-width: 0 var(--conciv-band) 0 0 !important;
  contain: layout !important;
  overflow: auto !important;
  display: flex !important;
  flex-direction: column !important;
  background-color: Canvas !important;
  box-shadow: 0 0 0 1px GrayText !important;
}
html.${CLASS} > body {
  flex: 1 1 0 !important;
  height: auto !important;
  min-height: 0 !important;
  max-height: none !important;
  overflow: auto !important;
  margin-top: calc(var(--conciv-top) - var(--conciv-lift)) !important;
  background-color: var(--conciv-body) !important;
}
html.${CLASS}.${LOCK} > body {
  overflow: visible !important;
  margin-top: var(--conciv-top) !important;
}
html.${CLASS}, html.${CLASS} > body {
  scrollbar-width: none !important;
}
html.${CLASS}::-webkit-scrollbar, html.${CLASS} > body::-webkit-scrollbar {
  display: none !important;
}
`

const originals = capture()

export type Size = {width: number; height: number}

export type FrameHandle = {
  probe: (query: string) => boolean
  origin: () => {x: number; y: number}
  size: () => Size
  content: () => Size
  lock: (locked: boolean) => void
  resize: (size: Size) => void
  scroller: () => Element
}

export function openFrame(size: Size, ledger: Ledger): FrameHandle {
  if (originals === undefined) throw viewportErrors.NO_RUNTIME()
  const root = document.documentElement
  const band = scrollbarBand()
  const state = {reserved: 0, locked: false, size}
  const hoisted = new Set<HTMLElement>()
  const scroller = () => (state.locked ? root : document.body)
  const style = document.createElement('style')
  style.textContent = RULES
  ledger.apply({kind: 'node', parent: document.head, node: style})
  const flow = flowOffsets()
  for (const [name, value] of properties(size, canvasBackground()))
    ledger.apply({kind: 'style', target: root, name: name ?? '', next: value ?? ''})
  ledger.apply({kind: 'style', target: root, name: '--conciv-top', next: `${flow.top}px`})
  ledger.apply({kind: 'style', target: root, name: '--conciv-lift', next: `${flow.lift}px`})
  ledger.apply({kind: 'style', target: root, name: '--conciv-band', next: '0px'})
  ledger.apply({kind: 'class', target: root, name: CLASS, next: true})
  ledger.apply({kind: 'attribute', target: root, name: SHOWN, next: shown(size)})
  const probe = probeFrame(size)
  ledger.apply({kind: 'node', parent: root, node: probe})
  const reserve = () => {
    const target = scroller()
    const next = originals.readScrollHeight(target) > originals.readClientHeight(target) ? band : 0
    if (next === state.reserved) return
    state.reserved = next
    ledger.apply({kind: 'style', target: root, name: '--conciv-band', next: `${next}px`})
  }
  const hoist = () => hoistWidgets(hoisted, ledger)
  const sizes = new ResizeObserver(reserve)
  ledger.apply({kind: 'measure', observer: sizes, target: root})
  ledger.apply({kind: 'measure', observer: sizes, target: document.body})
  const content = new MutationObserver(() => {
    reserve()
    hoist()
  })
  ledger.apply({kind: 'watch', observer: content, target: root, options: {childList: true, subtree: true}})
  reserve()
  hoist()
  return {
    probe: (query) => {
      const view = probe.contentWindow
      return view === null ? originals.askReal(query).matches : view.matchMedia(query).matches
    },
    origin: () => {
      const rect = originals.measure.call(root)
      return {x: rect.x, y: rect.y}
    },
    size: () => state.size,
    content: () => ({width: state.size.width - state.reserved, height: state.size.height}),
    lock: (locked: boolean) => {
      state.locked = locked
      ledger.apply({kind: 'class', target: root, name: LOCK, next: locked})
      reserve()
    },
    resize: (next: Size) => {
      state.size = next
      for (const [name, value] of properties(next, canvasBackground()))
        ledger.apply({kind: 'style', target: root, name: name ?? '', next: value ?? ''})
      ledger.apply({kind: 'attribute', target: root, name: SHOWN, next: shown(next)})
      probe.style.width = `${next.width}px`
      probe.style.height = `${next.height}px`
      void probe.offsetWidth
      reserve()
    },
    scroller,
  }
}

function shown(size: Size): string {
  return `${size.width}x${size.height}`
}

function hoistWidgets(hoisted: Set<HTMLElement>, ledger: Ledger): void {
  for (const host of hoisted) if (!host.isConnected) hoisted.delete(host)
  for (const node of document.querySelectorAll(WIDGET)) {
    if (!hoistable(node) || hoisted.has(node)) continue
    hoisted.add(node)
    ledger.apply({kind: 'attribute', target: node, name: 'popover', next: 'manual'})
    ledger.apply({kind: 'popover', target: node})
    for (const [name, value] of TOP_LAYER)
      ledger.apply({kind: 'style', target: node, name: name ?? '', next: value ?? '', priority: 'important'})
  }
}

function hoistable(node: Element): node is HTMLElement {
  if (!(node instanceof HTMLElement) || typeof node.showPopover !== 'function') return false
  if (node.matches(':popover-open')) return false
  return getComputedStyle(node).position === 'fixed'
}

function flowOffsets(): {top: number; lift: number} {
  const top = Number.parseFloat(getComputedStyle(document.body).marginTop)
  const first = document.body.firstElementChild
  const child = first === null ? 0 : Number.parseFloat(getComputedStyle(first).marginTop)
  return {top, lift: Math.min(Number.isFinite(top) ? top : 0, Number.isFinite(child) ? child : 0)}
}

function capture() {
  if (typeof document === 'undefined') return undefined
  return {
    measure: Element.prototype.getBoundingClientRect,
    readClientHeight: reader('clientHeight'),
    readScrollHeight: reader('scrollHeight'),
    askReal: window.matchMedia.bind(window),
  }
}

function reader(key: 'clientHeight' | 'scrollHeight') {
  const get = Object.getOwnPropertyDescriptor(Element.prototype, key)?.get
  return (element: Element) => (get === undefined ? 0 : Number(get.call(element)))
}

function scrollbarBand(): number {
  const probe = document.createElement('div')
  probe.style.cssText =
    'position: fixed; top: 0; left: 0; width: 100px; height: 100px; overflow: scroll; visibility: hidden;'
  probe.setAttribute('aria-hidden', 'true')
  document.body.append(probe)
  const band = probe.offsetWidth - probe.clientWidth
  probe.remove()
  return band
}

function properties(size: Size, background: string): string[][] {
  return [
    ['--conciv-w', `${size.width}px`],
    ['--conciv-h', `${size.height}px`],
    ['--conciv-vw', `${size.width / 100}px`],
    ['--conciv-vh', `${size.height / 100}px`],
    ['--conciv-vmin', `${Math.min(size.width, size.height) / 100}px`],
    ['--conciv-vmax', `${Math.max(size.width, size.height) / 100}px`],
    ['--conciv-body', background],
  ]
}

function canvasBackground(): string {
  const fromRoot = getComputedStyle(document.documentElement).backgroundColor
  if (!clear(fromRoot)) return fromRoot
  const fromBody = getComputedStyle(document.body).backgroundColor
  return clear(fromBody) ? 'Canvas' : fromBody
}

function clear(color: string): boolean {
  if (color === 'transparent') return true
  const parts = color.match(/[\d.]+/g)
  return parts?.length === 4 && Number(parts[3]) === 0
}

function probeFrame(size: Size): HTMLIFrameElement {
  const probe = document.createElement('iframe')
  probe.setAttribute('aria-hidden', 'true')
  probe.tabIndex = -1
  probe.style.cssText = `position: fixed; left: 0; top: 0; width: ${size.width}px; height: ${size.height}px; border: 0; opacity: 0; pointer-events: none;`
  return probe
}
