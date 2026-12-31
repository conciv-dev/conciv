export * as reactBridge from './react.js'
import {from} from 'solid-js'
import {isElement} from './elements.js'
import type {RefAdder} from './snapshot.js'
import type {BaseContext} from '@conciv/frontend-plugin-api'
import type {Owner, RawFrame, SourceLoc} from '@conciv/frontend-plugin-api/page'
import {formatOwnerStack, getParentStack, hasDebugStack, parseStack} from 'bippy/source'
import type {HookNode, InspectResult, TreeNode, TreeResult} from './page-introspect-types.js'
import type {SolidComponentInfo, SolidIntrospector, SolidLocateResult} from './solid/types.js'
import {
  _fiberRoots,
  getDisplayName,
  getFiberFromHostInstance,
  getFiberId,
  getFiberStack,
  getLatestFiber,
  getNearestHostFiber,
  getRDTHook,
  getTimings,
  HostRootTag,
  instrument,
  isCompositeFiber,
  traverseFiber,
  traverseRenderedFibers,
} from 'bippy'

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- bippy fibers are untyped internals
type Fiber = any

type Renderer = {
  overrideProps?: (fiber: Fiber, path: (string | number)[], value: unknown) => void
  overrideHookState?: (fiber: Fiber, id: number, path: (string | number)[], value: unknown) => void
  overrideContext?: (fiber: Fiber, contextType: unknown, path: (string | number)[], value: unknown) => void
}

function getRenderer(): Renderer | null {
  const renderers = (getRDTHook() as {renderers?: Map<number, Renderer>} | undefined)?.renderers
  if (!renderers || renderers.size === 0) return null
  const found = [...renderers.values()]
  return found.find((renderer) => typeof renderer.overrideProps === 'function') ?? found.at(-1) ?? null
}

function readHooks(fiber: Fiber): HookNode[] {
  const types: string[] = Array.isArray(fiber._debugHookTypes) ? fiber._debugHookTypes : []
  const out: HookNode[] = []
  let node = fiber.memoizedState
  let i = 0
  while (node && i < 100) {
    out.push({id: i, name: types[i] ?? 'hook', value: node.memoizedState, editable: !!node.queue})
    node = node.next
    i++
  }
  return out
}

const raf = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => r()))

async function fiberForEl(el: Element, tries = 20): Promise<Fiber | null> {
  for (let i = 0; i < tries; i++) {
    const f = getFiberFromHostInstance(el)
    if (f) return f
    await raf()
  }
  return null
}

function compositeNames(fiber: Fiber): string[] {
  return getFiberStack(fiber)
    .filter((f: Fiber) => isCompositeFiber(f))
    .map((f: Fiber) => getDisplayName(f) || '?')
}

async function rawFrames(fiber: Fiber): Promise<RawFrame[]> {
  const stack = hasDebugStack(fiber) ? fiber._debugStack.stack : undefined
  const frames = stack ? parseStack(formatOwnerStack(stack)) : await getParentStack(fiber)
  return frames.map((fr) => ({
    ...(fr.fileName === undefined ? {} : {fileName: fr.fileName}),
    ...(fr.lineNumber === undefined ? {} : {line: fr.lineNumber}),
    ...(fr.columnNumber === undefined ? {} : {column: fr.columnNumber}),
    ...(fr.functionName === undefined ? {} : {fn: fr.functionName}),
  }))
}

export async function framesForElement(el: Element, log: BaseContext['log']): Promise<RawFrame[]> {
  const fiber = getFiberFromHostInstance(el)
  if (!fiber) return []
  return rawFrames(fiber).catch((error: unknown) => {
    log.warn({message: 'react source frames unavailable', action: 'page', cause: error})
    return []
  })
}

function findHostElement(composite: Fiber): Element | null {
  const host = getNearestHostFiber(composite)
  return isElement(host?.stateNode) ? host.stateNode : null
}

function describeOwner(f: Fiber, addRef: RefAdder): Owner {
  const el = findHostElement(f)
  return {component: getDisplayName(f) || '?', ref: el ? addRef(el) : ''}
}

function ownerChain(fiber: Fiber, addRef: RefAdder, limit = 12): Owner[] {
  return getFiberStack(fiber)
    .filter((f: Fiber) => isCompositeFiber(f))
    .slice(0, limit)
    .map((f: Fiber) => describeOwner(f, addRef))
}

export async function locate(el: Element, addRef: RefAdder): Promise<SolidLocateResult | null> {
  const fiber = await fiberForEl(el)
  if (!fiber) return null
  const names = compositeNames(fiber)
  const frames = await rawFrames(fiber)
  const owners = ownerChain(fiber, addRef)
  const source = sourceFromAttr(el)

  return {
    component: frames[0]?.fn ?? names[0] ?? null,
    stack: names,
    frames,
    owners,
    exact: true,
    ...(source ? {source} : {}),
  }
}

export function componentHostAt(el: Element): Element | null {
  const fiber = getFiberFromHostInstance(el)
  const composite = fiber ? composedFiber(fiber) : undefined
  if (!composite) return null
  return findHostElement(composite) ?? el
}

export function describe(host: Element): SolidComponentInfo {
  const fiber = getFiberFromHostInstance(host)
  const composite = fiber ? composedFiber(fiber) : undefined
  const source = sourceFromAttr(host)
  return {component: (composite && getDisplayName(composite)) || '?', file: source ? source.file : null, exact: true}
}

function classState(composite: Fiber): unknown {
  const inst = composite.stateNode
  return inst && typeof inst.setState === 'function' ? (inst.state ?? null) : null
}

const isClassComponent = (composite: Fiber): boolean =>
  Boolean(composite.stateNode) && typeof composite.stateNode.setState === 'function'

function measureRect(el: Element | null): {x: number; y: number; w: number; h: number} | null {
  const r = el?.getBoundingClientRect()
  return r ? {x: r.x, y: r.y, w: r.width, h: r.height} : null
}

async function inspect(el: Element): Promise<InspectResult | null> {
  const found = await fiberForEl(el)
  if (!found) return null
  const composite = composedFiber(getLatestFiber(found))
  if (!composite) return null
  return {
    component: getDisplayName(composite) || null,
    props: composite.memoizedProps,
    state: classState(composite),
    hooks: isClassComponent(composite) ? [] : readHooks(composite),
    rect: measureRect(findHostElement(composite)),
  }
}

type OverrideTarget = 'props' | 'state' | 'hooks' | 'context'
type OverrideResult = {ok: true} | {error: string}

function copyWithSet(obj: unknown, path: (string | number)[], value: unknown): unknown {
  if (path.length === 0) return value
  const [head, ...rest] = path
  const base = (Array.isArray(obj) ? [...obj] : {...(obj as object)}) as Record<string | number, unknown>
  base[head as string] = copyWithSet(base[head as string], rest, value)
  return base
}

function setInPlace(obj: Record<string, unknown>, path: (string | number)[], value: unknown): void {
  let cur: Record<string, unknown> = obj
  for (let i = 0; i < path.length - 1; i++) cur = cur[path[i] as string] as Record<string, unknown>
  cur[path[path.length - 1] as string] = value
}

function composedFiber(fiber: Fiber): Fiber | undefined {
  return isCompositeFiber(fiber) ? fiber : getFiberStack(fiber).find((f: Fiber) => isCompositeFiber(f))
}

const REACT_PROVIDER = Symbol.for('react.provider')
const REACT_CONTEXT = Symbol.for('react.context')

function isProviderFiber(f: Fiber): boolean {
  const t = f.type
  if (!t || typeof t !== 'object') return false
  return t.$$typeof === REACT_PROVIDER || t.$$typeof === REACT_CONTEXT || Boolean(t._context)
}

function findProvider(fiber: Fiber): Fiber | null {
  const parent = fiber.return
  if (!parent) return null
  return isProviderFiber(parent) ? parent : findProvider(parent)
}

function overridePropsOn(composite: Fiber, path: (string | number)[], value: unknown): OverrideResult {
  const inst = composite.stateNode
  if (isClassComponent(composite)) {
    composite.pendingProps = copyWithSet(inst.props, path, value)
    inst.forceUpdate()
    return {ok: true}
  }
  const renderer = getRenderer()
  if (!renderer?.overrideProps) return {error: 'React build does not support prop overrides (dev build required)'}
  renderer.overrideProps(composite, path, value)
  return {ok: true}
}

function overrideStateOn(composite: Fiber, path: (string | number)[], value: unknown): OverrideResult {
  if (!isClassComponent(composite))
    return {error: 'state override targets class components; function-component state is a hook; use target=hooks'}
  const inst = composite.stateNode
  if (path.length === 0) inst.state = value
  else setInPlace(inst.state, path, value)
  inst.forceUpdate()
  return {ok: true}
}

function overrideHooksOn(composite: Fiber, path: (string | number)[], value: unknown, hookId?: number): OverrideResult {
  if (hookId === undefined) return {error: 'hooks override requires hookId (from inspect → hooks[].id)'}
  const renderer = getRenderer()
  if (!renderer?.overrideHookState) return {error: 'React build does not support hook overrides (dev build required)'}
  renderer.overrideHookState(composite, hookId, path, value)
  return {ok: true}
}

function overrideContextOn(composite: Fiber, path: (string | number)[], value: unknown): OverrideResult {
  const provider = findProvider(composite)
  if (!provider) return {error: 'no context Provider found above this component'}
  const renderer = getRenderer()
  if (!renderer?.overrideProps) return {error: 'React build does not support overrides (dev build required)'}
  renderer.overrideProps(provider, ['value', ...path], value)
  return {ok: true}
}

async function override(
  el: Element,
  target: OverrideTarget,
  path: (string | number)[],
  value: unknown,
  hookId?: number,
): Promise<OverrideResult> {
  const found = await fiberForEl(el)
  if (!found) return {error: 'no React fiber for element'}
  const composite = composedFiber(getLatestFiber(found))
  if (!composite) return {error: 'no composite component for element'}
  if (target === 'props') return overridePropsOn(composite, path, value)
  if (target === 'state') return overrideStateOn(composite, path, value)
  if (target === 'hooks') return overrideHooksOn(composite, path, value, hookId)
  return overrideContextOn(composite, path, value)
}

async function tree(
  root: Element,
  addRef: RefAdder,
  opts: {maxDepth?: number; maxNodes?: number} = {},
): Promise<TreeResult> {
  const maxDepth = opts.maxDepth ?? 4
  const maxNodes = opts.maxNodes ?? 120
  const rootFiber = await fiberForEl(root)
  if (!rootFiber) return {nodes: [], truncated: 0}
  const out: TreeNode[] = []
  const byFiber = new Map<Fiber, TreeNode>()
  const depthByFiber = new Map<Fiber, number>()
  const counters = {count: 0, truncated: 0}
  traverseFiber(rootFiber, (node: Fiber) => {
    if (!isCompositeFiber(node)) return false
    const depth = compositeDepth(depthByFiber, node)
    depthByFiber.set(node, depth)
    if (depth > maxDepth || counters.count >= maxNodes) {
      counters.truncated++
      recordTruncation(byFiber, node)
      return false
    }
    counters.count++
    const tn = treeNodeFor(node, addRef)
    byFiber.set(node, tn)
    attachTreeNode(byFiber, out, node, tn)
    return false
  })
  return {nodes: out, truncated: counters.truncated}
}

function nearestCompositeAncestor(f: Fiber): Fiber | null {
  if (!f) return null
  return isCompositeFiber(f) ? f : nearestCompositeAncestor(f.return)
}

function compositeDepth(depthByFiber: Map<Fiber, number>, node: Fiber): number {
  const comp = nearestCompositeAncestor(node.return)
  return comp ? (depthByFiber.get(comp) ?? 0) + 1 : 0
}

function nearestRecordedAncestor(byFiber: Map<Fiber, TreeNode>, f: Fiber): TreeNode | undefined {
  if (!f) return undefined
  return byFiber.has(f) ? byFiber.get(f) : nearestRecordedAncestor(byFiber, f.return)
}

function recordTruncation(byFiber: Map<Fiber, TreeNode>, node: Fiber): void {
  const anc = nearestRecordedAncestor(byFiber, node.return)
  if (anc) anc.truncated = (anc.truncated ?? 0) + 1
}

function treeNodeFor(node: Fiber, addRef: RefAdder): TreeNode {
  const el = findHostElement(node)
  return {component: getDisplayName(node) || '?', ref: el ? addRef(el) : '', children: []}
}

function attachTreeNode(byFiber: Map<Fiber, TreeNode>, out: TreeNode[], node: Fiber, tn: TreeNode): void {
  const parentNode = nearestRecordedAncestor(byFiber, node.return)
  if (parentNode) parentNode.children.push(tn)
  else out.push(tn)
}

function knownRootFibers(): Fiber[] {
  const roots: Fiber[] = []
  try {
    for (const r of _fiberRoots as Iterable<{current?: Fiber}>) if (r?.current) roots.push(r.current)
  } catch {}
  return roots
}

const isReactDomKey = (k: string): boolean => k.startsWith('__reactFiber') || k.startsWith('__reactContainer')

function scannedRootFibers(): Fiber[] {
  const roots: Fiber[] = []
  for (const el of Array.from(document.querySelectorAll('*'))) {
    const key = Object.keys(el).find(isReactDomKey)
    if (!key) continue
    const fiber = (el as unknown as Record<string, Fiber>)[key]
    const root = getLatestFiber(getFiberStack(fiber).at(-1)?.return ?? fiber)
    if (!roots.includes(root)) roots.push(root)
  }
  return roots
}

function reactRootFibers(): Fiber[] {
  const roots = knownRootFibers()
  return roots.length > 0 ? roots : scannedRootFibers()
}

export function rootFibers(): Fiber[] {
  return reactRootFibers()
}

function isRenderedRoot(root: Fiber): boolean {
  const state = root?.current?.memoizedState
  return state?.element != null && state.isDehydrated !== true
}

function nextRenderedRoots(roots: ReadonlySet<Fiber>, root: Fiber): ReadonlySet<Fiber> {
  const rendered = isRenderedRoot(root)
  if (roots.has(root) === rendered) return roots
  const next = new Set(roots)
  if (rendered) next.add(root)
  else next.delete(root)
  return next
}

function renderedKnownRoots(): ReadonlySet<Fiber> {
  try {
    return new Set(Array.from(_fiberRoots as Iterable<Fiber>).filter(isRenderedRoot))
  } catch {
    return new Set()
  }
}

export function followRootFibers(log: BaseContext['log']): () => Fiber[] {
  const hook = {ok: false}
  const roots = from<ReadonlySet<Fiber>>((set) => {
    const subscribed = subscribeCommits(log, (root) => {
      const current = roots()
      const next = nextRenderedRoots(current, root)
      if (next !== current) set(next)
    })
    hook.ok = subscribed.ok
    return subscribed.unsubscribe
  }, renderedKnownRoots())
  if (!hook.ok) return rootFibers
  return () => {
    const found = new Map<unknown, Fiber>()
    for (const root of roots()) found.set(root, root.current)
    for (const fiber of scannedRootFibers()) found.set(Reflect.get(fiber, 'stateNode') ?? fiber, fiber)
    return Array.from(found.values())
  }
}

type Found<T> = {readonly fiber: Fiber; readonly value: T}

function firstMatch<T>(roots: ReadonlySet<Fiber>, match: (fiber: Fiber) => T | null): Found<T> | null {
  for (const root of roots) {
    const found: {current: Found<T> | null} = {current: null}
    traverseFiber(root.current, (fiber: Fiber) => {
      const value = match(fiber)
      if (value !== null) found.current = {fiber, value}
      return value !== null
    })
    if (found.current) return found.current
  }
  return null
}

function renderedMatch<T>(root: Fiber, match: (fiber: Fiber) => T | null): Found<T> | null {
  const found: {current: Found<T> | null} = {current: null}
  traverseRenderedFibers(root, (fiber: Fiber, phase) => {
    if (found.current !== null || phase === 'unmount') return
    const value = match(fiber)
    if (value !== null) found.current = {fiber, value}
  })
  return found.current
}

function mountedRoot(fiber: Fiber): Fiber | null {
  if (!fiber) return null
  if (fiber.tag === HostRootTag) return fiber.stateNode ?? null
  return mountedRoot(fiber.return)
}

function stillMatches<T>(roots: ReadonlySet<Fiber>, found: Found<T>, match: (fiber: Fiber) => T | null): boolean {
  const root = mountedRoot(found.fiber) ?? mountedRoot(found.fiber.alternate)
  return root !== null && roots.has(root) && match(getLatestFiber(found.fiber)) === found.value
}

function startingRoots(): ReadonlySet<Fiber> {
  const known = renderedKnownRoots()
  if (known.size > 0) return known
  return new Set(
    scannedRootFibers()
      .map((fiber) => fiber.stateNode)
      .filter(isRenderedRoot),
  )
}

export function watchFibers<T>(
  log: BaseContext['log'],
  match: (fiber: Fiber) => T | null,
  onValue: (value: T | null) => void,
): () => void {
  let roots = startingRoots()
  let found: Found<T> | null = null
  const deliver = (value: T | null) => {
    try {
      onValue(value)
    } catch (error) {
      log.error({message: 'a react tree watcher threw on the value it was given', action: 'page', error})
    }
  }
  const rewalk = () => {
    found = firstMatch(roots, match)
    deliver(found?.value ?? null)
  }
  const subscribed = subscribeCommits(log, (root) => {
    const next = nextRenderedRoots(roots, root)
    const moved = next !== roots
    roots = next
    if (moved || (found !== null && !stillMatches(next, found, match))) return rewalk()
    if (found !== null || !next.has(root)) return
    found = renderedMatch(root, match)
    if (found) deliver(found.value)
  })
  try {
    rewalk()
  } catch (error) {
    subscribed.unsubscribe()
    throw error
  }
  return subscribed.unsubscribe
}

const isNamedComposite = (node: Fiber, name: string): boolean => isCompositeFiber(node) && getDisplayName(node) === name

function elementByName(name: string, accepts: (el: Element) => boolean): Element | null {
  const found = {el: null as Element | null}
  for (const root of reactRootFibers()) {
    traverseFiber(root, (node: Fiber) => {
      if (found.el || !isNamedComposite(node, name)) return false
      const el = findHostElement(node)
      found.el = el && accepts(el) ? el : null
      return false
    })
    if (found.el) break
  }
  return found.el
}

function find(
  name: string,
  addRef: RefAdder,
  accepts: (el: Element) => boolean,
  limit = 20,
): {matches: {ref: string; component: string}[]; total: number} {
  const matches: {ref: string; component: string}[] = []
  const counter = {total: 0}
  for (const root of reactRootFibers()) {
    traverseFiber(root, (node: Fiber) => {
      const el = isNamedComposite(node, name) ? findHostElement(node) : null
      if (!el || !accepts(el)) return false
      counter.total++
      if (matches.length < limit) matches.push({ref: addRef(el), component: name})
      return false
    })
  }
  return {matches, total: counter.total}
}

export const reactIntrospector: SolidIntrospector = {
  tree,
  locate,
  inspect,
  override,
  find,
  describe,
  elementByName,
  reading: () => reactIntrospector,
}

type Stat = {component: string; renders: number; lastReason: string; changedProps: string[]; selfTimeMaxMs: number}

export type TrackReport = {
  tracking: boolean
  tracked: number

  timingsAvailable: boolean
  components: Array<{
    component: string
    renders: number
    lastReason: string
    changedProps?: string[]
    selfTimeMaxMs?: number
  }>
  note?: string
}

export type Tracker = {
  start: () => void
  report: (opts?: {name?: string; limit?: number}) => TrackReport
  stop: () => TrackReport
  dispose: () => void
}

const isRecordPair = (prev: unknown, next: unknown): boolean =>
  Boolean(prev) && Boolean(next) && typeof next === 'object' && typeof prev === 'object'

function changedProps(fiber: Fiber): string[] {
  const next = fiber.memoizedProps
  const prev = fiber.alternate?.memoizedProps
  if (!isRecordPair(prev, next)) return []
  return [...new Set([...Object.keys(prev), ...Object.keys(next)])].filter((k) => prev[k] !== next[k])
}

function freshStat(fiber: Fiber): Stat {
  return {component: getDisplayName(fiber) || '?', renders: 0, lastReason: '', changedProps: [], selfTimeMaxMs: 0}
}

const renderReason = (mount: boolean, cp: string[]): string =>
  mount ? 'mount' : cp.length > 0 ? 'props' : 'state/hooks/parent'

function bumpSelfTime(cur: Stat, fiber: Fiber): void {
  const timings = getTimings(fiber)
  const self = typeof timings?.selfTime === 'number' ? timings.selfTime : 0
  if (self > cur.selfTimeMaxMs) cur.selfTimeMaxMs = self
}

function recordRender(stats: Map<number, Stat>, fiber: Fiber): void {
  const cur = stats.get(getFiberId(fiber)) ?? freshStat(fiber)
  cur.renders += 1
  const mount = !fiber.alternate
  const cp = mount ? [] : changedProps(fiber)
  cur.changedProps = cp
  cur.lastReason = renderReason(mount, cp)
  bumpSelfTime(cur, fiber)
  stats.set(getFiberId(fiber), cur)
}

function matchesName(stat: Stat, name: string | undefined): boolean {
  return name === undefined || name === '' || stat.component.toLowerCase().includes(name.toLowerCase())
}

function buildReport(stats: Map<number, Stat>, tracking: boolean, opts: {name?: string; limit?: number}): TrackReport {
  const all = [...stats.values()]
  const timingsAvailable = all.some((s) => s.selfTimeMaxMs > 0)
  const ranked = all
    .filter((s) => matchesName(s, opts.name))
    .toSorted((a, b) => b.renders - a.renders)
    .slice(0, opts.limit ?? 15)
  const components = ranked.map((s) => ({
    component: s.component,
    renders: s.renders,
    lastReason: s.lastReason,
    ...(s.changedProps.length > 0 ? {changedProps: s.changedProps} : {}),
    ...(timingsAvailable ? {selfTimeMaxMs: Number(s.selfTimeMaxMs.toFixed(2))} : {}),
  }))
  return {
    tracking,
    tracked: all.length,
    timingsAvailable,
    components,
    ...(timingsAvailable ? {} : {note: 'render durations need a profiling build (react-dom/profiling or <Profiler>)'}),
  }
}

export function makeTracker(log: BaseContext['log']): Tracker {
  const tracker = {tracking: false, stats: new Map<number, Stat>()}
  const subscribed = subscribeCommits(log, (root) => {
    if (!tracker.tracking) return
    traverseRenderedFibers(root, (fiber: Fiber) => {
      if (isCompositeFiber(fiber)) recordRender(tracker.stats, fiber)
    })
  })
  const report = (opts: {name?: string; limit?: number} = {}): TrackReport =>
    subscribed.ok
      ? buildReport(tracker.stats, tracker.tracking, opts)
      : {tracking: false, tracked: 0, timingsAvailable: false, components: [], note: TRACKING_UNAVAILABLE}
  return {
    start: () => {
      tracker.stats.clear()
      tracker.tracking = true
    },
    report,
    stop: () => {
      const r = report()
      tracker.tracking = false
      return {...r, tracking: false}
    },
    dispose: subscribed.unsubscribe,
  }
}

const TRACKING_UNAVAILABLE = 'render tracking is unavailable: this page does not let conciv hook into React'

function subscribeCommits(
  log: BaseContext['log'],
  onCommit: (root: Fiber) => void,
): {ok: boolean; unsubscribe: () => void} {
  try {
    return {
      ok: true,
      unsubscribe: instrument({onCommitFiberRoot: (_rendererID: number, root: Fiber) => onCommit(root)}),
    }
  } catch (error) {
    log.warn({message: 'react render tracking unavailable', action: 'page', cause: error})
    return {ok: false, unsubscribe: () => {}}
  }
}

export function sourceFromAttr(el: Element): SourceLoc | null {
  const raw = el.closest('[data-tsd-source]')?.getAttribute('data-tsd-source')
  if (!raw) return null
  const parts = raw.split(':')
  const column = Number(parts.pop())
  const line = Number(parts.pop())
  const file = parts.join(':')
  return file && Number.isFinite(line) && Number.isFinite(column) ? {file, line, column} : null
}
