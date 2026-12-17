import {viewportErrors} from './errors/errors.js'

const CLASS = 'conciv-vp'

const LOCK = 'conciv-vp-lock'

const WIDGET = '[data-conciv-root]'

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

const PROPERTIES = [
  '--conciv-w',
  '--conciv-h',
  '--conciv-vw',
  '--conciv-vh',
  '--conciv-vmin',
  '--conciv-vmax',
  '--conciv-body',
  '--conciv-band',
  '--conciv-top',
  '--conciv-lift',
]

const RULES = `html.${CLASS} {
  box-sizing: border-box !important;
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
  close: () => void
  probe: (query: string) => boolean
  origin: () => {x: number; y: number}
  size: () => Size
  content: () => Size
  lock: (locked: boolean) => void
}

export function openFrame(size: Size): FrameHandle {
  if (originals === undefined) throw viewportErrors.NO_RUNTIME()
  const root = document.documentElement
  const hadStyle = root.hasAttribute('style')
  const hadClass = root.hasAttribute('class')
  const background = canvasBackground()
  const band = scrollbarBand()
  const state = {reserved: 0, locked: false}
  const style = document.createElement('style')
  style.textContent = RULES
  document.head.append(style)
  const flow = flowOffsets()
  setProperties(root, size, background)
  root.style.setProperty('--conciv-top', `${flow.top}px`)
  root.style.setProperty('--conciv-lift', `${flow.lift}px`)
  root.style.setProperty('--conciv-band', '0px')
  root.classList.add(CLASS)
  const probe = openProbe(size)
  const scroller = () => (state.locked ? root : document.body)
  const reserve = () => {
    const target = scroller()
    const next = originals.readScrollHeight(target) > originals.readClientHeight(target) ? band : 0
    if (next === state.reserved) return
    state.reserved = next
    root.style.setProperty('--conciv-band', `${next}px`)
  }
  const widgets = hoistWidgets()
  const sizes = new ResizeObserver(reserve)
  sizes.observe(root)
  sizes.observe(document.body)
  const content = new MutationObserver(() => {
    reserve()
    widgets.hoist()
  })
  content.observe(root, {childList: true, subtree: true})
  reserve()
  widgets.hoist()
  return {
    close: () => {
      sizes.disconnect()
      content.disconnect()
      widgets.release()
      probe.remove()
      style.remove()
      root.classList.remove(CLASS)
      root.classList.remove(LOCK)
      for (const name of PROPERTIES) root.style.removeProperty(name)
      if (!hadStyle) root.removeAttribute('style')
      if (!hadClass) root.removeAttribute('class')
    },
    probe: (query) => {
      const view = probe.contentWindow
      return view === null ? originals.askReal(query).matches : view.matchMedia(query).matches
    },
    origin: () => {
      const rect = originals.measure.call(root)
      return {x: rect.x, y: rect.y}
    },
    size: () => size,
    content: () => ({width: size.width - state.reserved, height: size.height}),
    lock: (locked: boolean) => {
      state.locked = locked
      root.classList.toggle(LOCK, locked)
      reserve()
    },
  }
}

function hoistWidgets() {
  const held = new Map<HTMLElement, {popover: string | null; style: string | null}>()
  return {
    hoist: () => {
      for (const host of held.keys()) if (!host.isConnected) held.delete(host)
      for (const node of document.querySelectorAll(WIDGET)) {
        if (!hoistable(node) || held.has(node)) continue
        held.set(node, {popover: node.getAttribute('popover'), style: node.getAttribute('style')})
        lift(node)
      }
    },
    release: () => {
      for (const [host, kept] of held) putBack(host, kept)
      held.clear()
    },
  }
}

function hoistable(node: Element): node is HTMLElement {
  if (!(node instanceof HTMLElement) || typeof node.showPopover !== 'function') return false
  if (node.matches(':popover-open')) return false
  return getComputedStyle(node).position === 'fixed'
}

function lift(host: HTMLElement): void {
  host.setAttribute('popover', 'manual')
  host.showPopover()
  for (const [name, value] of TOP_LAYER) host.style.setProperty(name ?? '', value ?? '', 'important')
}

function putBack(host: HTMLElement, kept: {popover: string | null; style: string | null}): void {
  if (host.isConnected && host.matches(':popover-open')) host.hidePopover()
  if (kept.popover === null) host.removeAttribute('popover')
  else host.setAttribute('popover', kept.popover)
  if (kept.style === null) host.removeAttribute('style')
  else host.setAttribute('style', kept.style)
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

function setProperties(root: HTMLElement, size: Size, background: string): void {
  root.style.setProperty('--conciv-w', `${size.width}px`)
  root.style.setProperty('--conciv-h', `${size.height}px`)
  root.style.setProperty('--conciv-vw', `${size.width / 100}px`)
  root.style.setProperty('--conciv-vh', `${size.height / 100}px`)
  root.style.setProperty('--conciv-vmin', `${Math.min(size.width, size.height) / 100}px`)
  root.style.setProperty('--conciv-vmax', `${Math.max(size.width, size.height) / 100}px`)
  root.style.setProperty('--conciv-body', background)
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

function openProbe(size: Size): HTMLIFrameElement {
  const probe = document.createElement('iframe')
  probe.setAttribute('aria-hidden', 'true')
  probe.tabIndex = -1
  probe.style.cssText = `position: fixed; left: 0; top: 0; width: ${size.width}px; height: ${size.height}px; border: 0; opacity: 0; pointer-events: none;`
  document.documentElement.append(probe)
  return probe
}
