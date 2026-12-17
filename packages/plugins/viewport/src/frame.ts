const CLASS = 'conciv-vp'

const PROPERTIES = [
  '--conciv-w',
  '--conciv-h',
  '--conciv-vw',
  '--conciv-vh',
  '--conciv-vmin',
  '--conciv-vmax',
  '--conciv-body',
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
  border: 0 !important;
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
  background-color: var(--conciv-body) !important;
}
`

const measure = Element.prototype.getBoundingClientRect

const askReal = window.matchMedia.bind(window)

export type Size = {width: number; height: number}

export type FrameHandle = {
  close: () => void
  probe: (query: string) => boolean
  origin: () => {x: number; y: number}
  size: () => Size
}

export function openFrame(size: Size): FrameHandle {
  const root = document.documentElement
  const hadStyle = root.hasAttribute('style')
  const hadClass = root.hasAttribute('class')
  const background = canvasBackground()
  const style = document.createElement('style')
  style.textContent = RULES
  document.head.append(style)
  setProperties(root, size, background)
  root.classList.add(CLASS)
  const probe = openProbe(size)
  return {
    close: () => {
      probe.remove()
      style.remove()
      root.classList.remove(CLASS)
      for (const name of PROPERTIES) root.style.removeProperty(name)
      if (!hadStyle) root.removeAttribute('style')
      if (!hadClass) root.removeAttribute('class')
    },
    probe: (query) => {
      const view = probe.contentWindow
      return view === null ? askReal(query).matches : view.matchMedia(query).matches
    },
    origin: () => {
      const rect = measure.call(root)
      return {x: rect.x, y: rect.y}
    },
    size: () => size,
  }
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
