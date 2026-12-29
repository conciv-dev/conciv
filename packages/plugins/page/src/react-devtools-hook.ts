import {instrument, _fiberRoots} from 'bippy'
import * as ourReact from 'react'
import {activate, initialize as installDevtoolsHook} from 'react-devtools-inline/backend'
import {outsideConcivUi} from './conciv-ui.js'

const HOOK_KEY = '__REACT_DEVTOOLS_GLOBAL_HOOK__'

const SOURCE_KEY = '_instrumentationSource'

const AGENT_KEY = 'reactDevtoolsAgent'

const COPIED = [
  'listeners',
  'backends',
  'rendererInterfaces',
  'settings',
  'emit',
  'sub',
  'on',
  'off',
  'getFiberRoots',
  'setStrictMode',
  'supportsFlight',
]

const REACT_DOM_KEY = /^__reactContainer\$|^__reactFiber\$/

const PAGE_REACT_URL = /\/deps\/react\.js(\?|$)/

const SCRIPT_LIKE: readonly string[] = ['script', 'fetch', 'link', 'xmlhttprequest']

const REACT_INTERNALS = '__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE'

export type HookState = 'devtools' | 'upgraded' | 'joined' | 'conflict' | 'unknown'

export type HookReport = {
  readonly incumbent: string
  readonly renderers: number
  readonly readable: number
  readonly readingOurs: boolean
  readonly roots: number
  readonly interfaces: number
  readonly foreignAgent: boolean
}

export type ReadResult = {readonly renderers: number; readonly pageReact: boolean}

export type DevtoolsHook = {
  readonly state: HookState
  readonly read: () => Promise<ReadResult>
  readonly report: () => HookReport
}

const OUR_REACT_INTERNALS: unknown = Reflect.get(ourReact, REACT_INTERNALS)

type Hook = Record<string, unknown>

type Fn = (...args: unknown[]) => unknown

function isFn(value: unknown): value is Fn {
  return typeof value === 'function'
}

function isRecord(value: unknown): value is Hook {
  return typeof value === 'object' && value !== null
}

function globalHook(): Hook | undefined {
  const hook: unknown = Reflect.get(globalThis, HOOK_KEY)
  return isRecord(hook) ? hook : undefined
}

function freshDevtoolsHook(): Hook | undefined {
  const carrier: Hook = {}
  installDevtoolsHook(carrier)
  const hook = carrier[HOOK_KEY]
  return isRecord(hook) ? hook : undefined
}

function readable(renderer: unknown): boolean {
  if (!isRecord(renderer)) return false
  return (
    isFn(renderer.getCurrentComponentInfo) ||
    isFn(renderer.findFiberByHostInstance) ||
    renderer.currentDispatcherRef != null ||
    renderer.ComponentTree != null
  )
}

type PageReact = {readonly internals: unknown; readonly version: string}

function moduleRecord(loaded: unknown): Hook | undefined {
  if (!isRecord(loaded)) return undefined
  return isRecord(loaded.default) ? loaded.default : loaded
}

function pageReactFrom(loaded: unknown): PageReact | undefined {
  const react = moduleRecord(loaded)
  const internals = react?.[REACT_INTERNALS]
  const version = react?.version
  if (internals == null || internals === OUR_REACT_INTERNALS || typeof version !== 'string') return undefined
  return {internals, version}
}

function servedByThisOrigin(url: string): boolean {
  try {
    return new URL(url, location.href).origin === location.origin
  } catch {
    return false
  }
}

function isResourceTiming(entry: PerformanceEntry): entry is PerformanceResourceTiming {
  return entry.entryType === 'resource' && 'initiatorType' in entry
}

function pageReactUrl(): string | undefined {
  return performance
    .getEntriesByType('resource')
    .filter(isResourceTiming)
    .filter((entry) => SCRIPT_LIKE.includes(entry.initiatorType) && servedByThisOrigin(entry.name))
    .map((entry) => entry.name)
    .filter((name) => PAGE_REACT_URL.test(name))
    .at(-1)
}

async function findPageReact(): Promise<PageReact | undefined> {
  const url = pageReactUrl()
  if (url === undefined || !servedByThisOrigin(url)) return undefined
  try {
    return pageReactFrom(await import(/* webpackIgnore: true */ /* @vite-ignore */ url))
  } catch {
    return undefined
  }
}

function pageRenderer(react: PageReact): Hook {
  return {
    bundleType: 1,
    version: react.version,
    reconcilerVersion: react.version,
    rendererPackageName: 'react-dom',
    currentDispatcherRef: react.internals,
  }
}

function foreignHook(incumbent: Hook): boolean {
  return isFn(incumbent.sub) && incumbent.rendererInterfaces !== undefined
}

function describeIncumbent(incumbent: Hook | undefined): string {
  if (incumbent === undefined) return 'none on the page'
  if (foreignHook(incumbent))
    return incumbent[AGENT_KEY] == null
      ? 'a full React DevTools hook we did not install, with no agent on it'
      : 'another React DevTools, with its agent already running'
  const source = incumbent[SOURCE_KEY]
  if (typeof source === 'string') return `bippy's patched hook (${source})`
  if (incumbent.renderers instanceof Map && isFn(incumbent.inject)) return "react-refresh's stub"
  return 'unrecognised'
}

function countRenderers(incumbent: Hook | undefined): {renderers: number; readable: number} {
  const renderers = incumbent?.renderers
  if (!(renderers instanceof Map)) return {renderers: 0, readable: 0}
  const values = [...renderers.values()]
  return {renderers: values.length, readable: values.filter((renderer) => readable(renderer)).length}
}

function countInterfaces(hook: Hook | undefined): number {
  const interfaces = hook?.rendererInterfaces
  return interfaces instanceof Map ? interfaces.size : 0
}

function countRoots(dev: Hook, rendererId: unknown): number {
  const getFiberRoots = dev.getFiberRoots
  if (rendererId === undefined || !isFn(getFiberRoots)) return 0
  const known = getFiberRoots(rendererId)
  return known instanceof Set ? known.size : 0
}

function readingOurReact(incumbent: Hook | undefined): boolean {
  const renderers = incumbent?.renderers
  if (!(renderers instanceof Map) || OUR_REACT_INTERNALS == null) return false
  return [...renderers.values()].some(
    (renderer) => isRecord(renderer) && renderer.currentDispatcherRef === OUR_REACT_INTERNALS,
  )
}

function rendererIdentity(renderer: Hook): unknown {
  return renderer.currentDispatcherRef ?? renderer
}

function pageRoot(root: unknown): boolean {
  return isRecord(root) && outsideConcivUi(root.containerInfo)
}

function topFiber(fiber: unknown): Hook | undefined {
  let node = fiber
  for (let depth = 0; isRecord(node) && depth < 10_000; depth++) {
    const parent: unknown = node.return
    if (!isRecord(parent)) return node
    node = parent
  }
  return undefined
}

function scannedRoots(): unknown[] {
  const roots: unknown[] = []
  for (const element of document.querySelectorAll('*')) {
    const key = Object.keys(element).find((name) => REACT_DOM_KEY.test(name))
    if (key === undefined) continue
    const top = topFiber(Reflect.get(element, key))
    const root = top?.stateNode
    if (isRecord(root) && root.current != null && pageRoot(root) && !roots.includes(root)) roots.push(root)
  }
  return roots
}

function trackedRoots(): unknown[] {
  try {
    return Array.from(_fiberRoots).filter((root) => isRecord(root) && root.current != null && pageRoot(root))
  } catch {
    return []
  }
}

function seedRoots(dev: Hook, rendererId: unknown, roots: readonly unknown[]): void {
  const getFiberRoots = dev.getFiberRoots
  if (!isFn(getFiberRoots)) return
  const known = getFiberRoots(rendererId)
  if (!(known instanceof Set)) return
  for (const root of roots) known.add(root)
}

function copyMembers(incumbent: Hook, dev: Hook): void {
  for (const name of COPIED) {
    if (dev[name] !== undefined) incumbent[name] = dev[name]
  }
}

function forwardCommits(dev: Hook, reading: {current: unknown}): void {
  const onCommitFiberRoot = dev.onCommitFiberRoot
  const onPostCommitFiberRoot = dev.onPostCommitFiberRoot
  const onCommitFiberUnmount = dev.onCommitFiberUnmount
  instrument({
    name: 'conciv-react-devtools',
    onCommitFiberRoot: (_rendererId, root, priority) => {
      if (reading.current !== undefined && pageRoot(root) && isFn(onCommitFiberRoot))
        onCommitFiberRoot(reading.current, root, priority)
    },
    onPostCommitFiberRoot: (_rendererId, root) => {
      if (reading.current !== undefined && pageRoot(root) && isFn(onPostCommitFiberRoot))
        onPostCommitFiberRoot(reading.current, root)
    },
    onCommitFiberUnmount: (_rendererId, fiber) => {
      if (reading.current !== undefined && isFn(onCommitFiberUnmount)) onCommitFiberUnmount(reading.current, fiber)
    },
  })
}

function injectIncumbentRenderers(
  incumbent: Hook,
  dev: Hook,
  inject: Fn,
  roots: readonly unknown[],
  reading: {current: unknown},
): ReadResult {
  const renderers = incumbent.renderers
  if (!(renderers instanceof Map)) return {renderers: 0, pageReact: false}
  const seen = new Set<unknown>()
  for (const renderer of renderers.values()) {
    if (!isRecord(renderer) || !readable(renderer)) continue
    const identity = rendererIdentity(renderer)
    if (seen.has(identity)) continue
    seen.add(identity)
    const devId = inject(renderer)
    seedRoots(dev, devId, roots)
    reading.current ??= devId
  }
  return {renderers: seen.size, pageReact: false}
}

async function readPageRenderers(
  incumbent: Hook,
  dev: Hook,
  reading: {current: unknown; result: ReadResult | undefined},
): Promise<ReadResult> {
  if (reading.result !== undefined) return reading.result
  const inject = dev.inject
  if (!isFn(inject)) return {renderers: 0, pageReact: false}
  const roots = [...trackedRoots(), ...scannedRoots()]
  const react = await findPageReact()
  if (reading.result !== undefined) return reading.result
  if (react !== undefined) {
    const devId = inject(pageRenderer(react))
    seedRoots(dev, devId, roots)
    reading.current ??= devId
    reading.result = {renderers: 1, pageReact: true}
    activate(window)
    return reading.result
  }
  reading.result = injectIncumbentRenderers(incumbent, dev, inject, roots, reading)
  return reading.result
}

const noRenderers = async (): Promise<ReadResult> => ({renderers: 0, pageReact: false})

function plainReport(incumbent: Hook | undefined): () => HookReport {
  const described = describeIncumbent(incumbent)
  return () => ({
    incumbent: described,
    ...countRenderers(globalHook()),
    readingOurs: false,
    roots: 0,
    interfaces: countInterfaces(globalHook()),
    foreignAgent: incumbent !== undefined && globalHook()?.[AGENT_KEY] != null,
  })
}

async function useForeignHook(incumbent: Hook, reading: {current: unknown; result: ReadResult | undefined}) {
  if (reading.result !== undefined) return reading.result
  const ready = countInterfaces(incumbent)
  if (ready > 0) {
    reading.result = {renderers: ready, pageReact: true}
    activate(window)
    return reading.result
  }
  const inject = incumbent.inject
  const react = await findPageReact()
  if (reading.result !== undefined) return reading.result
  if (!isFn(inject) || react === undefined) {
    reading.result = {renderers: 0, pageReact: react !== undefined}
    return reading.result
  }
  const devId = inject(pageRenderer(react))
  seedRoots(incumbent, devId, [...trackedRoots(), ...scannedRoots()])
  reading.current ??= devId
  reading.result = {renderers: 1, pageReact: true}
  activate(window)
  return reading.result
}

export function prepareDevtoolsHook(): DevtoolsHook {
  const incumbent = globalHook()
  if (incumbent === undefined) {
    const described = describeIncumbent(incumbent)
    installDevtoolsHook(window)
    const installed = globalHook()
    return {
      state: installed === undefined ? 'unknown' : 'devtools',
      read: noRenderers,
      report: () => ({
        incumbent: described,
        ...countRenderers(installed),
        readingOurs: false,
        roots: 0,
        interfaces: countInterfaces(installed),
        foreignAgent: false,
      }),
    }
  }
  if (foreignHook(incumbent)) {
    if (incumbent[AGENT_KEY] != null) return {state: 'conflict', read: noRenderers, report: plainReport(incumbent)}
    const joining: {current: unknown; result: ReadResult | undefined} = {current: undefined, result: undefined}
    const foreignDescribed = describeIncumbent(incumbent)
    return {
      state: 'joined',
      read: () => useForeignHook(incumbent, joining),
      report: () => ({
        incumbent: foreignDescribed,
        ...countRenderers(incumbent),
        readingOurs: false,
        roots: countRoots(incumbent, joining.current),
        interfaces: countInterfaces(incumbent),
        foreignAgent: incumbent[AGENT_KEY] != null,
      }),
    }
  }
  const described = describeIncumbent(incumbent)
  const dev = freshDevtoolsHook()
  if (dev === undefined) return {state: 'unknown', read: noRenderers, report: plainReport(incumbent)}
  const reading: {current: unknown; result: ReadResult | undefined} = {current: undefined, result: undefined}
  copyMembers(incumbent, dev)
  forwardCommits(dev, reading)
  return {
    state: 'upgraded',
    read: () => readPageRenderers(incumbent, dev, reading),
    report: () => ({
      incumbent: described,
      ...countRenderers(incumbent),
      readingOurs: readingOurReact(incumbent),
      roots: countRoots(dev, reading.current),
      interfaces: countInterfaces(dev),
      foreignAgent: false,
    }),
  }
}
