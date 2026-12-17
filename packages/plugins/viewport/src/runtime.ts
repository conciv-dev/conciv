import {viewportErrors} from './errors/errors.js'
import {openFrame, type FrameHandle, type Size} from './frame.js'
import {applySheets} from './sheets.js'
import {patchSurfaces} from './surfaces.js'

type Sheets = ReturnType<typeof applySheets>

type Surfaces = ReturnType<typeof patchSurfaces>

type Real = {innerWidth: () => number; innerHeight: () => number; matchMedia: (query: string) => MediaQueryList}

export type ViewportRuntime = {
  set: (size: Size | null) => void
  size: () => Size | null
  real: Real
}

const HANDLE = '__concivViewport'

const REAL_HANDLE = '__concivRealViewport'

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
  const open: {frame: FrameHandle | null; sheets: Sheets | null; surfaces: Surfaces | null} = {
    frame: null,
    sheets: null,
    surfaces: null,
  }
  const realSize = () => ({width: real.innerWidth(), height: real.innerHeight()})
  const handle: FrameHandle = {
    close: () => open.frame?.close(),
    probe: (query) => (open.frame === null ? askReal(query).matches : open.frame.probe(query)),
    origin: () => open.frame?.origin() ?? {x: 0, y: 0},
    size: () => open.frame?.size() ?? realSize(),
    content: () => open.frame?.content() ?? realSize(),
    lock: (locked) => {
      open.frame?.lock(locked)
    },
  }
  const set = (size: Size | null) => {
    open.sheets?.()
    open.sheets = null
    open.frame?.close()
    open.frame = null
    if (size !== null) {
      open.frame = openFrame(size)
      open.sheets = applySheets(handle)
      if (open.surfaces === null) open.surfaces = patchSurfaces(handle)
      else handle.lock(bodyLocked())
    }
    open.surfaces?.recheck()
    if (size === null) {
      open.surfaces?.()
      open.surfaces = null
    }
    window.dispatchEvent(new Event('resize'))
    window.visualViewport?.dispatchEvent(new Event('resize'))
  }
  const runtime: ViewportRuntime = {set, size: () => open.frame?.size() ?? null, real}
  Object.defineProperty(window, HANDLE, {configurable: true, value: runtime})
  Object.defineProperty(window, REAL_HANDLE, {configurable: true, value: real})
  return runtime
}

function readInstalled(): ViewportRuntime | undefined {
  const value: unknown = Object.getOwnPropertyDescriptor(window, HANDLE)?.value
  return isRuntime(value) ? value : undefined
}

function isRuntime(value: unknown): value is ViewportRuntime {
  if (typeof value !== 'object' || value === null) return false
  const field = (key: string) => Object.getOwnPropertyDescriptor(value, key)?.value
  return typeof field('set') === 'function' && typeof field('size') === 'function' && typeof field('real') === 'object'
}

function nativeSize(key: 'innerWidth' | 'innerHeight') {
  for (let node: object | null = window; node !== null; node = Object.getPrototypeOf(node)) {
    const read = Object.getOwnPropertyDescriptor(node, key)?.get
    if (read !== undefined) return () => Number(read.call(window))
  }
  return () => window[key]
}

function bodyLocked(): boolean {
  return getComputedStyle(document.body).position === 'fixed'
}
