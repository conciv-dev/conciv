import {viewportErrors} from './errors/errors.js'
import {openFrame, type FrameHandle, type Size} from './frame.js'
import {openLedger} from './ledger.js'
import {applySheets} from './sheets.js'
import {patchMedia, patchSurfaces} from './surfaces.js'

type Real = {innerWidth: () => number; innerHeight: () => number; matchMedia: (query: string) => MediaQueryList}

export type Box = {x: number; y: number; width: number; height: number}

export type ViewportRuntime = {
  set: (size: Size | null) => void
  box: () => Box | null
  real: Real
  dispose: () => void
}

export type ViewportInstall = ViewportRuntime & {release: () => void}

const HANDLE = '__concivViewport'

export function install(): ViewportInstall {
  if (typeof document === 'undefined') throw viewportErrors.NO_RUNTIME()
  const already = readInstalled()
  if (already !== undefined) return {...already, release: turningItOff(already)}
  const askReal = window.matchMedia.bind(window)
  const real: Real = {...nativeSize(), matchMedia: askReal}
  const ledger = openLedger()
  const open: {frame: FrameHandle | null; sheets: {recheck: () => void} | null} = {frame: null, sheets: null}
  const realSize = () => ({width: real.innerWidth(), height: real.innerHeight()})
  const handle: FrameHandle = {
    probe: (query) => (open.frame === null ? askReal(query).matches : open.frame.probe(query)),
    origin: () => open.frame?.origin() ?? {x: 0, y: 0},
    size: () => open.frame?.size() ?? realSize(),
    content: () => open.frame?.content() ?? realSize(),
    lock: (locked) => {
      open.frame?.lock(locked)
    },
    resize: (size) => {
      open.frame?.resize(size)
    },
    scroller: () => open.frame?.scroller() ?? document.documentElement,
  }
  const media = patchMedia(handle, ledger)
  const emulation = ledger.mark()
  const set = (size: Size | null) => {
    const offset = {left: window.scrollX, top: window.scrollY}
    const frame = open.frame
    const sheets = open.sheets
    if (size !== null && frame !== null && sheets !== null) {
      frame.resize(size)
      sheets.recheck()
    } else {
      ledger.undo(emulation)
      open.frame = null
      open.sheets = null
      if (size !== null) {
        open.frame = openFrame(size, ledger)
        open.sheets = applySheets(handle, ledger)
        patchSurfaces(handle, ledger)
      }
    }
    media.recheck()
    window.scrollTo(offset.left, offset.top)
    window.dispatchEvent(new Event('resize'))
    window.visualViewport?.dispatchEvent(new Event('resize'))
  }
  const box = (): Box | null => {
    if (open.frame === null) return null
    const origin = open.frame.origin()
    const content = open.frame.content()
    return {x: origin.x, y: origin.y, width: content.width, height: content.height}
  }
  const dispose = () => {
    set(null)
    ledger.undo()
    Reflect.deleteProperty(window, HANDLE)
  }
  const runtime: ViewportRuntime = {set, box, real, dispose}
  Object.defineProperty(window, HANDLE, {configurable: true, value: runtime})
  return {...runtime, release: dispose}
}

function turningItOff(runtime: ViewportRuntime): () => void {
  return () => {
    if (runtime.box() !== null) runtime.set(null)
  }
}

function readInstalled(): ViewportRuntime | undefined {
  const value: unknown = Object.getOwnPropertyDescriptor(window, HANDLE)?.value
  return isRuntime(value) ? value : undefined
}

function isRuntime(value: unknown): value is ViewportRuntime {
  if (typeof value !== 'object' || value === null) return false
  const field = (key: string) => Object.getOwnPropertyDescriptor(value, key)?.value
  return (
    typeof field('set') === 'function' &&
    typeof field('box') === 'function' &&
    typeof field('real') === 'object' &&
    typeof field('dispose') === 'function'
  )
}

function nativeSize(): {innerWidth: () => number; innerHeight: () => number} {
  const fresh = freshAccessors()
  const reader = (key: 'innerWidth' | 'innerHeight') => {
    const read = fresh[key] ?? Object.getOwnPropertyDescriptor(window, key)?.get
    return read === undefined ? () => window[key] : () => Number(read.call(window))
  }
  return {innerWidth: reader('innerWidth'), innerHeight: reader('innerHeight')}
}

function freshAccessors(): {innerWidth: (() => unknown) | undefined; innerHeight: (() => unknown) | undefined} {
  const host = document.createElement('iframe')
  host.setAttribute('aria-hidden', 'true')
  host.style.display = 'none'
  document.documentElement.append(host)
  const other = host.contentWindow
  const read = (key: string) => (other === null ? undefined : Object.getOwnPropertyDescriptor(other, key)?.get)
  const found = {innerWidth: read('innerWidth'), innerHeight: read('innerHeight')}
  host.remove()
  return found
}
