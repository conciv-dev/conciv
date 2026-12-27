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
}

const HANDLE = '__concivViewport'

export function install(): ViewportRuntime {
  if (typeof document === 'undefined') throw viewportErrors.NO_RUNTIME()
  const already = readInstalled()
  if (already !== undefined) return already
  const askReal = window.matchMedia.bind(window)
  const real: Real = {
    innerWidth: nativeSize('innerWidth'),
    innerHeight: nativeSize('innerHeight'),
    matchMedia: askReal,
  }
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
  const runtime: ViewportRuntime = {set, box, real}
  Object.defineProperty(window, HANDLE, {configurable: true, value: runtime})
  return runtime
}

function readInstalled(): ViewportRuntime | undefined {
  const value: unknown = Object.getOwnPropertyDescriptor(window, HANDLE)?.value
  return isRuntime(value) ? value : undefined
}

function isRuntime(value: unknown): value is ViewportRuntime {
  if (typeof value !== 'object' || value === null) return false
  const field = (key: string) => Object.getOwnPropertyDescriptor(value, key)?.value
  return typeof field('set') === 'function' && typeof field('box') === 'function' && typeof field('real') === 'object'
}

function nativeSize(key: 'innerWidth' | 'innerHeight') {
  for (let node: object | null = window; node !== null; node = Object.getPrototypeOf(node)) {
    const read = Object.getOwnPropertyDescriptor(node, key)?.get
    if (read !== undefined) return () => Number(read.call(window))
  }
  return () => window[key]
}
