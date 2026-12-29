import type {Owner as OwnerRef, RawFrame, SourceLoc} from '@conciv/frontend-plugin-api/page'
import {isElement} from '../elements.js'
import type {InspectResult, Rect, TreeNode} from '../page-introspect-types.js'
import type {RefAdder} from '../snapshot.js'
import type {
  SolidComponentInfo,
  SolidFindResult,
  SolidIntrospector,
  SolidLocateResult,
  SolidOverrideResult,
  SolidOverrideTarget,
  SolidTreeResult,
} from './types.js'

const MAX_DEPTH = 4
const MAX_NODES = 120
const MAX_TRAIL = 12
const MAX_MATCHES = 20
const MAX_CLIMB = 200
const MAX_DESCENT = 500

const COMPONENT_LABEL = /^</

const NO_GETTERS = 'this Solid build serves no DEV owner getters, so its tree cannot be read'
const NO_OWNERS = 'no owners seen yet: Solid creates none until the page updates'

type SolidOwner = Readonly<Record<string, unknown>>
type ReadOwner = (owner: SolidOwner) => unknown
type WriteSignal = (signal: SolidOwner, value: unknown) => void

type DevSurface = {
  readonly children: ReadOwner | null
  readonly parent: ReadOwner | null
  readonly signals: ReadOwner | null
  readonly write: WriteSignal | null
  readonly ownerPath: ReadOwner | null
}

type SignalSlot = {readonly key: string; readonly node: SolidOwner}

type TreeWalk = {
  readonly dev: DevSurface
  readonly root: Element
  readonly addRef: RefAdder
  readonly nodes: TreeNode[]
  readonly counters: {count: number; truncated: number}
}

const isOwner = (value: unknown): value is SolidOwner => typeof value === 'object' && value !== null

const isReadOwner = (value: unknown): value is ReadOwner => typeof value === 'function'

const isWriteSignal = (value: unknown): value is WriteSignal => typeof value === 'function'

function readNamespace(mod: unknown, key: string): SolidOwner | null {
  if (!isOwner(mod)) return null
  const value = mod[key]
  return isOwner(value) ? value : null
}

function readOwnerGetter(source: SolidOwner | null, key: string): ReadOwner | null {
  const value = source?.[key]
  return isReadOwner(value) ? value : null
}

function devSurface(mod: unknown): DevSurface {
  const dev = readNamespace(mod, 'DEV')
  const observe = readNamespace(mod, 'OBSERVE')
  const write = dev?.['setSignal']
  return {
    children: readOwnerGetter(dev, 'getChildren'),
    parent: readOwnerGetter(dev, 'getParent'),
    signals: readOwnerGetter(dev, 'getSignals'),
    write: isWriteSignal(write) ? write : null,
    ownerPath: readOwnerGetter(observe, 'ownerPath'),
  }
}

function ownerName(owner: SolidOwner): string | null {
  const name = owner['_name']
  return typeof name === 'string' && name.length > 0 ? name : null
}

const isComponent = (owner: SolidOwner): boolean => COMPONENT_LABEL.test(ownerName(owner) ?? '')

function ownerElement(owner: SolidOwner): Element | null {
  const element = owner['_devElement']
  return isElement(element) ? element : null
}

function componentProps(owner: SolidOwner): unknown {
  const record = owner['_component']
  return isOwner(record) ? record['props'] : null
}

function parseLoc(value: unknown): SourceLoc | null {
  if (typeof value !== 'string') return null
  const parts = value.split(':')
  const column = Number(parts.pop())
  const line = Number(parts.pop())
  const file = parts.join(':')
  return file.length > 0 && Number.isFinite(line) && Number.isFinite(column) ? {file, line, column} : null
}

function childOwners(dev: DevSurface, owner: SolidOwner): SolidOwner[] {
  const children = dev.children?.(owner)
  return Array.isArray(children) ? children.filter(isOwner) : []
}

function parentOwner(dev: DevSurface, owner: SolidOwner): SolidOwner | null {
  const parent = dev.parent?.(owner)
  return isOwner(parent) ? parent : null
}

function rootOwners(dev: DevSurface, buffered: readonly unknown[]): SolidOwner[] {
  const roots = new Set<SolidOwner>()
  for (const owner of buffered) {
    if (!isOwner(owner)) continue
    let top = owner
    for (let hops = 0; hops < MAX_CLIMB; hops++) {
      const parent = parentOwner(dev, top)
      if (parent === null) break
      top = parent
    }
    roots.add(top)
  }
  return [...roots]
}

function allOwners(dev: DevSurface, buffered: readonly unknown[]): SolidOwner[] {
  const seen = new Set<SolidOwner>()
  const found: SolidOwner[] = []
  const visit = (owner: SolidOwner): void => {
    if (seen.has(owner)) return
    seen.add(owner)
    found.push(owner)
    for (const child of childOwners(dev, owner)) visit(child)
  }
  for (const root of rootOwners(dev, buffered)) visit(root)
  for (const owner of buffered) if (isOwner(owner)) visit(owner)
  return found
}

function elementOwners(owners: readonly SolidOwner[]): Map<Element, SolidOwner> {
  const map = new Map<Element, SolidOwner>()
  for (const owner of owners) {
    const element = ownerElement(owner)
    if (element !== null && !map.has(element)) map.set(element, owner)
  }
  return map
}

function ownerForElement(map: ReadonlyMap<Element, SolidOwner>, element: Element): SolidOwner | null {
  for (let node: Element | null = element; node !== null; node = node.parentElement) {
    const owner = map.get(node)
    if (owner !== undefined) return owner
  }
  return null
}

function componentFor(dev: DevSurface, owner: SolidOwner): SolidOwner | null {
  let node: SolidOwner | null = owner
  for (let hops = 0; node !== null && hops < MAX_CLIMB; hops++) {
    if (isComponent(node)) return node
    node = parentOwner(dev, node)
  }
  return null
}

function elementUnder(dev: DevSurface, owner: SolidOwner): Element | null {
  const queue: SolidOwner[] = [owner]
  for (let seen = 0; seen < MAX_DESCENT; seen++) {
    const next = queue.shift()
    if (next === undefined) return null
    const element = ownerElement(next)
    if (element !== null) return element
    queue.push(...childOwners(dev, next))
  }
  return null
}

const readElement = (dev: DevSurface, owner: SolidOwner): Element | null =>
  ownerElement(owner) ?? elementUnder(dev, owner)

function holdsElementIn(dev: DevSurface, owner: SolidOwner, root: Element): boolean {
  const queue: SolidOwner[] = [owner]
  for (let seen = 0; seen < MAX_DESCENT; seen++) {
    const next = queue.shift()
    if (next === undefined) return false
    const element = ownerElement(next)
    if (element !== null && root.contains(element)) return true
    queue.push(...childOwners(dev, next))
  }
  return false
}

function nearestLoc(dev: DevSurface, owner: SolidOwner): SourceLoc | null {
  let node: SolidOwner | null = owner
  for (let hops = 0; node !== null && hops < MAX_CLIMB; hops++) {
    const loc = parseLoc(node['_loc'])
    if (loc !== null) return loc
    node = parentOwner(dev, node)
  }
  return null
}

function componentTrail(dev: DevSurface, owner: SolidOwner, addRef: RefAdder): OwnerRef[] {
  const trail: OwnerRef[] = []
  let node: SolidOwner | null = owner
  for (let hops = 0; node !== null && trail.length < MAX_TRAIL && hops < MAX_CLIMB; hops++) {
    const name = isComponent(node) ? ownerName(node) : null
    if (name !== null) {
      const element = readElement(dev, node)
      trail.push({component: name, ref: element === null ? '' : addRef(element)})
    }
    node = parentOwner(dev, node)
  }
  return trail
}

function locatedFrames(dev: DevSurface, owner: SolidOwner): RawFrame[] {
  const frames: RawFrame[] = []
  let node: SolidOwner | null = owner
  for (let hops = 0; node !== null && frames.length < MAX_TRAIL && hops < MAX_CLIMB; hops++) {
    const loc = parseLoc(node['_loc'])
    const name = ownerName(node)
    if (loc !== null) {
      frames.push({fileName: loc.file, line: loc.line, column: loc.column, ...(name === null ? {} : {fn: name})})
    }
    node = parentOwner(dev, node)
  }
  return frames
}

function ownerStack(dev: DevSurface, owner: SolidOwner): string[] {
  const path = dev.ownerPath?.(owner)
  if (!Array.isArray(path)) return []
  return path.filter((name): name is string => typeof name === 'string').toReversed()
}

function freeSlotKey(taken: ReadonlySet<string>, from: number): string {
  let at = from
  while (taken.has(`#${at}`)) at++
  return `#${at}`
}

function signalSlots(dev: DevSurface, owner: SolidOwner): SignalSlot[] {
  const signals = dev.signals?.(owner)
  if (!Array.isArray(signals)) return []
  const taken = new Set<string>()
  const slots: SignalSlot[] = []
  for (const signal of signals) {
    if (!isOwner(signal)) continue
    const name = ownerName(signal)
    const key = name !== null && !taken.has(name) ? name : freeSlotKey(taken, slots.length)
    taken.add(key)
    slots.push({key, node: signal})
  }
  return slots
}

function measureRect(element: Element | null): Rect | null {
  const rect = element?.getBoundingClientRect()
  return rect === undefined ? null : {x: rect.x, y: rect.y, w: rect.width, h: rect.height}
}

function matchesName(owner: SolidOwner, name: string): boolean {
  const label = ownerName(owner)
  if (label === null || !isComponent(owner)) return false
  return label === name || label === `<${name}>`
}

function walkOwners(walk: TreeWalk, owner: SolidOwner, parent: TreeNode | null, depth: number): void {
  const descend = (into: TreeNode | null, at: number): void => {
    for (const child of childOwners(walk.dev, owner)) walkOwners(walk, child, into, at)
  }
  if (!isComponent(owner)) return descend(parent, depth)
  if (depth > MAX_DEPTH || walk.counters.count >= MAX_NODES) {
    walk.counters.truncated++
    if (parent !== null) parent.truncated = (parent.truncated ?? 0) + 1
    return
  }
  const element = readElement(walk.dev, owner)
  const inside = element === null ? holdsElementIn(walk.dev, owner, walk.root) : walk.root.contains(element)
  if (!inside) return descend(parent, depth)
  walk.counters.count++
  const node: TreeNode = {
    component: ownerName(owner) ?? '?',
    ref: element === null ? '' : walk.addRef(element),
    children: [],
  }
  if (parent === null) walk.nodes.push(node)
  else parent.children.push(node)
  descend(node, depth + 1)
}

function slotKey(path: readonly (string | number)[], slots: readonly SignalSlot[]): string | null {
  const [first] = path
  if (first !== undefined) return String(first)
  const [only] = slots
  return slots.length === 1 && only !== undefined ? only.key : null
}

const slotNames = (slots: readonly SignalSlot[]): string => slots.map((slot) => slot.key).join(', ')

export function makeV2Introspector(mod: unknown, owners: () => readonly unknown[]): SolidIntrospector {
  const dev = devSurface(mod)
  return introspectorOverOwners(dev, {
    reachable: () => allOwners(dev, owners()),
    roots: () => rootOwners(dev, owners()),
  })
}

type OwnerReaders = {readonly reachable: () => SolidOwner[]; readonly roots: () => SolidOwner[]}

function holdOneReading(readers: OwnerReaders): OwnerReaders {
  const held: {reachable: SolidOwner[] | null; roots: SolidOwner[] | null} = {reachable: null, roots: null}
  return {
    reachable: () => (held.reachable ??= readers.reachable()),
    roots: () => (held.roots ??= readers.roots()),
  }
}

function introspectorOverOwners(dev: DevSurface, readers: OwnerReaders): SolidIntrospector {
  const reachable = readers.reachable
  const ownerAt = (element: Element): SolidOwner | null => ownerForElement(elementOwners(reachable()), element)
  const componentAt = (element: Element): SolidOwner | null => {
    const owner = ownerAt(element)
    return owner === null ? null : componentFor(dev, owner)
  }

  const tree = async (root: Element, addRef: RefAdder): Promise<SolidTreeResult> => {
    if (dev.children === null || dev.parent === null) return {nodes: [], truncated: 0, reason: NO_GETTERS}
    const roots = readers.roots()
    if (roots.length === 0) return {nodes: [], truncated: 0, reason: NO_OWNERS}
    const walk: TreeWalk = {dev, root, addRef, nodes: [], counters: {count: 0, truncated: 0}}
    for (const owner of roots) walkOwners(walk, owner, null, 0)
    return {nodes: walk.nodes, truncated: walk.counters.truncated}
  }

  const locate = async (element: Element, addRef: RefAdder): Promise<SolidLocateResult | null> => {
    const owner = ownerAt(element)
    if (owner === null) return null
    const component = componentFor(dev, owner)
    const source = nearestLoc(dev, owner)
    return {
      component: component === null ? null : ownerName(component),
      stack: ownerStack(dev, owner),
      frames: locatedFrames(dev, owner),
      owners: componentTrail(dev, owner, addRef),
      exact: true,
      ...(source === null ? {} : {source}),
    }
  }

  const inspect = async (element: Element): Promise<InspectResult | null> => {
    const component = componentAt(element)
    if (component === null) return null
    const slots = signalSlots(dev, component)
    return {
      component: ownerName(component),
      props: componentProps(component),
      state: Object.fromEntries(slots.map((slot) => [slot.key, slot.node['_value']])),
      hooks: [],
      rect: measureRect(readElement(dev, component)),
    }
  }

  const override = async (
    element: Element,
    target: SolidOverrideTarget,
    path: (string | number)[],
    value: unknown,
  ): Promise<SolidOverrideResult> => {
    if (target !== 'state') return {error: `a Solid write reaches a signal through target=state, never ${target}`}
    const write = dev.write
    if (write === null) return {error: 'this Solid build serves no DEV.setSignal, so no value can be written'}
    if (path.length > 1) return {error: 'a Solid write takes one signal name from inspect state, not a nested path'}
    const component = componentAt(element)
    if (component === null) return {error: 'no Solid component owns this element'}
    const owned = ownerName(component) ?? 'this component'
    const slots = signalSlots(dev, component)
    if (slots.length === 0) return {error: `${owned} holds no signals of its own`}
    const key = slotKey(path, slots)
    if (key === null) return {error: `name the signal to write: ${slotNames(slots)}`}
    const slot = slots.find((candidate) => candidate.key === key)
    if (slot === undefined) return {error: `${owned} holds no signal ${key}: ${slotNames(slots)}`}
    write(slot.node, value)
    return {ok: true}
  }

  const find = (name: string, addRef: RefAdder, accepts: (el: Element) => boolean): SolidFindResult => {
    const matches: {ref: string; component: string}[] = []
    let total = 0
    for (const owner of reachable()) {
      if (!matchesName(owner, name)) continue
      const element = readElement(dev, owner)
      if (element === null || !accepts(element)) continue
      total++
      if (matches.length < MAX_MATCHES) matches.push({ref: addRef(element), component: ownerName(owner) ?? name})
    }
    return {matches, total}
  }

  const describe = (host: Element): SolidComponentInfo => {
    const owner = ownerAt(host)
    const component = owner === null ? null : componentFor(dev, owner)
    const loc = owner?.['_loc']
    return {
      component: (component === null ? null : ownerName(component)) ?? '?',
      file: typeof loc === 'string' && loc.length > 0 ? loc : null,
      exact: owner !== null,
    }
  }

  const elementByName = (name: string, accepts: (el: Element) => boolean): Element | null => {
    for (const owner of reachable()) {
      if (!matchesName(owner, name)) continue
      const element = readElement(dev, owner)
      if (element !== null && accepts(element)) return element
    }
    return null
  }

  return {
    tree,
    locate,
    inspect,
    override,
    find,
    describe,
    elementByName,
    reading: () => introspectorOverOwners(dev, holdOneReading(readers)),
  }
}
