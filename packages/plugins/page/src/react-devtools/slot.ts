import {instrument} from 'bippy'
import type {ReactFiber} from '@conciv/frontend-plugin-api/page'
import backendSource from '../../dist/devtools/backend.iife.js?raw'
import {findPageReact, type PageReact} from './page-react.js'
import {BACKEND_UNAVAILABLE, planFor, type HookPlan, type HookSlot, type SlotCounts} from './slot-machine.js'

const HOOK_KEY = '__REACT_DEVTOOLS_GLOBAL_HOOK__'

const AGENT_KEY = 'reactDevtoolsAgent'

const BACKEND_GLOBAL = 'concivReactDevtoolsBackend'

const BACKEND_MISSING: HookPlan = {action: 'decline', because: BACKEND_UNAVAILABLE}

const SOURCE_KEY = '_instrumentationSource'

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

export type Reader = 'hook' | 'page-react' | 'none'

export type Reading = {
  readonly renderers: number
  readonly through: Reader
  readonly roots: number
  stop(): void
}

export type Negotiation = {
  readonly slot: HookSlot
  readonly plan: HookPlan
  read(rootFibers: readonly ReactFiber[]): Promise<Reading>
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

function readCounts(hook: object | undefined): SlotCounts {
  const renderers = readRenderers(hook)
  const interfaces = member(hook, 'rendererInterfaces')
  return {
    renderers: renderers.length,
    readable: renderers.filter(isReadable).length,
    interfaces: interfaces instanceof Map ? interfaces.size : 0,
  }
}

function observeSlot(): HookSlot {
  const hook = pageHook()
  if (hook === undefined) return {kind: 'absent'}
  const counts = readCounts(hook)
  if (callable(hook, 'sub') !== undefined && member(hook, 'rendererInterfaces') !== undefined)
    return {kind: 'devtools', agent: member(hook, AGENT_KEY) != null, ...counts}
  const source = member(hook, SOURCE_KEY)
  if (typeof source === 'string') return {kind: 'instrumented', source, ...counts}
  if (member(hook, 'renderers') instanceof Map && callable(hook, 'inject') !== undefined)
    return {kind: 'refresh-stub', ...counts}
  return {kind: 'unrecognised', ...counts}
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

function installBackend(): Backend | undefined {
  const installed = readBackend()
  if (installed !== undefined) return installed
  const script = document.createElement('script')
  script.textContent = backendSource
  document.head.append(script)
  script.remove()
  return readBackend()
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
  return {renderers: 0, through: 'none', roots: 0, stop: () => {}}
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
    renderers: ids.length,
    through,
    roots: Math.max(...seeded),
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

export function negotiate(): Negotiation {
  const slot = observeSlot()
  const backend = installBackend()
  const plan = backend === undefined ? BACKEND_MISSING : planFor(slot)
  const incumbent = pageHook()

  if (backend === undefined || plan.action === 'decline') return {slot, plan, read: async () => idle()}

  if (plan.action === 'join' && incumbent !== undefined) {
    return {
      slot,
      plan,
      read: async (roots) => {
        if (slot.kind === 'devtools' && slot.interfaces > 0)
          return {renderers: slot.interfaces, through: 'hook', roots: 0, stop: startAgent(backend)}
        return readThroughRenderers(backend, incumbent, incumbent, roots, false)
      },
    }
  }

  if (plan.action === 'install') {
    const installed = backendHook(backend, window)
    if (installed === undefined) return {slot, plan, read: async () => idle()}
    return {slot, plan, read: async (roots) => readThroughRenderers(backend, pageHook(), installed, roots, false)}
  }

  const upgraded = backendHook(backend, {})
  if (upgraded === undefined || incumbent === undefined) return {slot, plan, read: async () => idle()}
  copyMembers(incumbent, upgraded)
  return {slot, plan, read: async (roots) => readThroughRenderers(backend, incumbent, upgraded, roots, true)}
}
