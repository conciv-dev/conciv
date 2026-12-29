import {instrument} from 'bippy'
import * as ourReact from 'react'
import type {ReactFiber} from '@conciv/frontend-plugin-api/page'
import type {HookSlot, Observed, PanelAction, Reader, ReadingFacts, RendererCounts} from './panel-machine.js'

const HOOK_KEY = '__REACT_DEVTOOLS_GLOBAL_HOOK__'

const AGENT_KEY = 'reactDevtoolsAgent'

const BACKEND_GLOBAL = 'concivReactDevtoolsBackend'

const SOURCE_KEY = '_instrumentationSource'

const CLIENT_INTERNALS = '__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE'

const SCRIPT_LIKE: readonly string[] = ['script', 'fetch', 'link', 'xmlhttprequest']

const REACT_MODULE = /\/deps\/react\.js(\?|$)/

const OUR_INTERNALS: unknown = Reflect.get(ourReact, CLIENT_INTERNALS)

const COPIED: readonly string[] = [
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

type Call = (...args: readonly unknown[]) => unknown

type DevtoolsWall = {
  listen(onMessage: (data: unknown) => void): () => void
  send(event: string, payload: unknown, transferable?: readonly Transferable[]): void
}

type Backend = {
  initialize(target: object): void
  start(wall: DevtoolsWall): () => void
}

export type PageReact = {readonly internals: object; readonly version: string}

export type ResourceEntry = {
  readonly entryType: string
  readonly name: string
  readonly initiatorType?: string
}

export type Reading = {
  readonly facts: ReadingFacts
  stop(): void
}

function member(holder: unknown, name: string): unknown {
  return typeof holder === 'object' && holder !== null ? Reflect.get(holder, name) : undefined
}

function callable(holder: unknown, name: string): Call | undefined {
  const value = member(holder, name)
  return typeof value === 'function' ? (...args) => Reflect.apply(value, holder, args) : undefined
}

function hookObject(holder: object): object | undefined {
  const hook = member(holder, HOOK_KEY)
  return typeof hook === 'object' && hook !== null ? hook : undefined
}

function pageHook(): object | undefined {
  return hookObject(globalThis)
}

function isReadable(renderer: unknown): boolean {
  return (
    typeof renderer === 'object' &&
    renderer !== null &&
    (member(renderer, 'currentDispatcherRef') != null ||
      member(renderer, 'findFiberByHostInstance') !== undefined ||
      member(renderer, 'getCurrentComponentInfo') !== undefined)
  )
}

function readRenderers(hook: object | undefined): readonly unknown[] {
  const renderers = member(hook, 'renderers')
  return renderers instanceof Map ? [...renderers.values()] : []
}

function readCounts(hook: object | undefined): RendererCounts {
  const renderers = readRenderers(hook)
  return {registered: renderers.length, readable: renderers.filter(isReadable).length}
}

function interfaceCount(hook: object | undefined): number {
  const interfaces = member(hook, 'rendererInterfaces')
  return interfaces instanceof Map ? interfaces.size : 0
}

function readSlot(hook: object): HookSlot {
  if (callable(hook, 'sub') !== undefined && member(hook, 'rendererInterfaces') !== undefined)
    return {kind: 'devtools', agent: member(hook, AGENT_KEY) != null, interfaces: interfaceCount(hook)}
  const source = member(hook, SOURCE_KEY)
  if (typeof source === 'string') return {kind: 'instrumented', source}
  if (member(hook, 'renderers') instanceof Map && callable(hook, 'inject') !== undefined) return {kind: 'refresh-stub'}
  return {kind: 'unrecognised'}
}

export function observeSlot(): Observed {
  const hook = pageHook()
  if (hook === undefined) return {slot: {kind: 'absent'}, counts: {registered: 0, readable: 0}}
  return {slot: readSlot(hook), counts: readCounts(hook)}
}

function readBackend(): Backend | undefined {
  const api = Reflect.get(globalThis, BACKEND_GLOBAL)
  const initialize = callable(api, 'initialize')
  const createRelay = callable(api, 'createBridge')
  const activate = callable(api, 'activate')
  if (initialize === undefined || createRelay === undefined || activate === undefined) return undefined
  return {
    initialize: (target) => void initialize(target),
    start: (wall) => {
      const relay = createRelay(window, wall)
      // oxlint-disable-next-line conciv/banned-vocabulary -- react-devtools-inline names this option itself
      activate(window, {bridge: relay})
      const shutdown = callable(relay, 'shutdown')
      return () => void shutdown?.()
    },
  }
}

export async function installBackend(): Promise<boolean> {
  if (readBackend() !== undefined) return true
  const {default: source} = await import('../../dist/devtools/backend.iife.js?raw')
  const script = document.createElement('script')
  script.textContent = source
  document.head.append(script)
  script.remove()
  return readBackend() !== undefined
}

function backendHook(backend: Backend, target: object): object | undefined {
  backend.initialize(target)
  return hookObject(target)
}

function copyMembers(incumbent: object, devtools: object): void {
  for (const name of COPIED) {
    const value = member(devtools, name)
    if (value !== undefined) Reflect.set(incumbent, name, value)
  }
}

function forwardCommits(devtools: object, rendererId: unknown): () => void {
  const onCommitFiberRoot = callable(devtools, 'onCommitFiberRoot')
  const onPostCommitFiberRoot = callable(devtools, 'onPostCommitFiberRoot')
  const onCommitFiberUnmount = callable(devtools, 'onCommitFiberUnmount')
  return instrument({
    name: 'conciv-react-devtools',
    onCommitFiberRoot: (_renderer, root, priority) => onCommitFiberRoot?.(rendererId, root, priority),
    onPostCommitFiberRoot: (_renderer, root) => onPostCommitFiberRoot?.(rendererId, root),
    onCommitFiberUnmount: (_renderer, fiber) => onCommitFiberUnmount?.(rendererId, fiber),
  })
}

function fiberRoots(rootFibers: readonly ReactFiber[]): readonly unknown[] {
  return rootFibers.map((fiber) => Reflect.get(fiber, 'stateNode')).filter((root) => member(root, 'current') != null)
}

function seedRoots(devtools: object, rendererId: unknown, roots: readonly unknown[]): number {
  const known = callable(devtools, 'getFiberRoots')?.(rendererId)
  if (!(known instanceof Set)) return 0
  for (const root of roots) known.add(root)
  return known.size
}

function pageRenderer(react: PageReact): object {
  return {
    bundleType: 1,
    version: react.version,
    reconcilerVersion: react.version,
    rendererPackageName: 'react-dom',
    currentDispatcherRef: react.internals,
  }
}

function readableRenderers(hook: object | undefined): readonly unknown[] {
  const seen = new Set<unknown>()
  return readRenderers(hook)
    .filter(isReadable)
    .filter((renderer) => {
      const identity = member(renderer, 'currentDispatcherRef') ?? renderer
      if (seen.has(identity)) return false
      seen.add(identity)
      return true
    })
}

function idle(): Reading {
  return {facts: {renderers: 0, through: 'none', roots: 0}, stop: () => {}}
}

function pageWall(): DevtoolsWall {
  return {
    listen(onMessage) {
      const onMessageEvent = (event: MessageEvent) => onMessage(event.data)
      window.addEventListener('message', onMessageEvent)
      return () => window.removeEventListener('message', onMessageEvent)
    },
    send(event, payload, transferable) {
      window.postMessage({event, payload}, location.origin, transferable === undefined ? [] : [...transferable])
    },
  }
}

function startAgent(backend: Backend): () => void {
  return backend.start(pageWall())
}

function injectInto(
  backend: Backend,
  target: object,
  renderers: readonly unknown[],
  roots: readonly unknown[],
  through: Reader,
  forward: boolean,
): Reading {
  const inject = callable(target, 'inject')
  if (inject === undefined || renderers.length === 0) return idle()
  const ids = renderers.map((renderer) => inject(renderer))
  const seeded = ids.map((id) => seedRoots(target, id, roots))
  const stopForwarding = forward ? forwardCommits(target, ids[0]) : () => {}
  const stopAgent = startAgent(backend)
  return {
    facts: {renderers: ids.length, through, roots: Math.max(...seeded)},
    stop: () => {
      stopForwarding()
      stopAgent()
    },
  }
}

async function readThroughRenderers(
  backend: Backend,
  incumbent: object | undefined,
  target: object,
  rootFibers: readonly ReactFiber[],
  forward: boolean,
): Promise<Reading> {
  const roots = fiberRoots(rootFibers)
  const known = readableRenderers(incumbent)
  if (known.length > 0) return injectInto(backend, target, known, roots, 'hook', forward)
  const react = await findPageReact()
  if (react === undefined) return idle()
  return injectInto(backend, target, [pageRenderer(react)], roots, 'page-react', forward)
}

export async function read(action: PanelAction, rootFibers: readonly ReactFiber[]): Promise<Reading> {
  const backend = readBackend()
  if (backend === undefined) return idle()
  const incumbent = pageHook()

  if (action === 'agent')
    return {
      facts: {renderers: interfaceCount(incumbent), through: 'hook', roots: 0},
      stop: startAgent(backend),
    }

  if (action === 'join')
    return incumbent === undefined ? idle() : readThroughRenderers(backend, incumbent, incumbent, rootFibers, false)

  if (action === 'install') {
    const installed = backendHook(backend, window)
    return installed === undefined ? idle() : readThroughRenderers(backend, pageHook(), installed, rootFibers, false)
  }

  const upgraded = backendHook(backend, {})
  if (upgraded === undefined || incumbent === undefined) return idle()
  copyMembers(incumbent, upgraded)
  return readThroughRenderers(backend, incumbent, upgraded, rootFibers, true)
}

function servedByThisOrigin(url: string): boolean {
  try {
    return new URL(url, location.href).origin === location.origin
  } catch {
    return false
  }
}

export function reactModuleUrl(entries: readonly ResourceEntry[]): string | undefined {
  return entries
    .filter((entry) => entry.entryType === 'resource')
    .filter((entry) => SCRIPT_LIKE.includes(entry.initiatorType ?? '') && servedByThisOrigin(entry.name))
    .map((entry) => entry.name)
    .filter((name) => REACT_MODULE.test(name))
    .at(-1)
}

export function pageReactFrom(loaded: unknown): PageReact | undefined {
  const exported = member(loaded, CLIENT_INTERNALS) === undefined ? member(loaded, 'default') : loaded
  const internals = member(exported, CLIENT_INTERNALS)
  const version = member(exported, 'version')
  if (typeof internals !== 'object' || internals === null) return undefined
  if (internals === OUR_INTERNALS || typeof version !== 'string') return undefined
  return {internals, version}
}

async function findPageReact(): Promise<PageReact | undefined> {
  const url = reactModuleUrl(performance.getEntriesByType('resource'))
  if (url === undefined || !servedByThisOrigin(url)) return undefined
  return pageReactFrom(await import(/* webpackIgnore: true */ /* @vite-ignore */ url))
}
