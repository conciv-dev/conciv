import {isElement} from '../elements.js'
import type {RefAdder} from '../snapshot.js'
import type {InspectResult, Rect, TreeNode} from '../page-introspect-types.js'
import type {SolidOverrideResult, SolidOverrideTarget, SolidTreeResult} from './types.js'
import type {SolidComponentInfo, SolidFindResult, SolidIntrospector, SolidLocateResult} from './types.js'

const REFRESH_PREFIX = '[solid-refresh]'
const UNNAMED = '?'
const MAX_DEPTH = 4
const MAX_NODES = 120
const FIND_LIMIT = 20
const TRAIL_LIMIT = 12
const NO_OWNERS = 'no owners seen yet'
const NOTHING_IN_ROOT = 'no Solid component owns an element inside this root'

type Owner = Record<string, unknown>

type SignalEntry = {name: string | null; value: unknown; editable: boolean}

type Attribution = {node: Node | null; elements: readonly Element[]; coarse: boolean}

type Graph = {
  components: readonly Owner[]
  ownerOfNode: ReadonlyMap<Node, Owner>
  attributed: ReadonlyMap<Owner, Attribution>
  hiddenAt: ReadonlySet<Node>
  seen: number
}

type Placed = {node: Node; component: Owner}

const isOwner = (value: unknown): value is Owner => typeof value === 'object' && value !== null && !Array.isArray(value)

const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && 'nodeType' in value && typeof value.nodeType === 'number'

const isComponent = (owner: Owner): boolean => typeof owner.component === 'function'

const isWriter = (value: unknown): value is (node: unknown, value: unknown) => unknown => typeof value === 'function'

function readWriteSignal(mod: unknown): ((node: unknown, value: unknown) => unknown) | null {
  if (!isOwner(mod)) return null
  const dev = mod.DEV
  if (!isOwner(dev)) return null
  return isWriter(dev.writeSignal) ? dev.writeSignal : null
}

function strippedName(name: string): string {
  return name.startsWith(REFRESH_PREFIX) ? name.slice(REFRESH_PREFIX.length) : name
}

function componentName(owner: Owner): string {
  const own = typeof owner.name === 'string' ? owner.name : ''
  const comp = owner.component
  const fromFunction = typeof comp === 'function' && typeof comp.name === 'string' ? comp.name : ''
  const name = own === '' ? fromFunction : own
  return name === '' ? UNNAMED : strippedName(name)
}

function readOwned(owner: Owner): Owner[] {
  const owned = owner.owned
  return Array.isArray(owned) ? owned.filter(isOwner) : []
}

function ownerDepth(owner: Owner): number {
  const up = owner.owner
  return isOwner(up) ? ownerDepth(up) + 1 : 0
}

function walkOwned(owner: Owner, seen: Set<Owner>): void {
  if (seen.has(owner)) return
  seen.add(owner)
  for (const child of readOwned(owner)) walkOwned(child, seen)
}

function collectOwners(buffer: readonly unknown[]): Owner[] {
  const seen = new Set<Owner>()
  for (const raw of buffer) {
    let node: unknown = raw
    while (isOwner(node)) {
      walkOwned(node, seen)
      node = node.owner
    }
  }
  return [...seen]
}

type ValueNodes = {nodes: Node[]; deferred: boolean}

function valueNodes(value: unknown): ValueNodes {
  if (isNode(value)) return {nodes: [value], deferred: false}
  if (typeof value === 'function') return {nodes: [], deferred: true}
  if (!Array.isArray(value)) return {nodes: [], deferred: false}
  const parts = value.map(valueNodes)
  return {nodes: parts.flatMap((part) => part.nodes), deferred: parts.some((part) => part.deferred)}
}

function nearestFrom<T>(owner: Owner, map: ReadonlyMap<Owner, T>): T | null {
  const own = map.get(owner)
  if (own !== undefined) return own
  const up = owner.owner
  return isOwner(up) ? nearestFrom(up, map) : null
}

function nearestComponent(owner: Owner): Owner | null {
  if (isComponent(owner)) return owner
  const up = owner.owner
  return isOwner(up) ? nearestComponent(up) : null
}

function componentTrail(component: Owner): Owner[] {
  const up = component.owner
  const above = isOwner(up) ? nearestComponent(up) : null
  return above === null ? [component] : [component, ...componentTrail(above)]
}

type GraphMaps = {
  ownerOfNode: Map<Node, Owner>
  nodeOfOwner: Map<Owner, Node>
  elementsOfOwner: Map<Owner, Element[]>
}

function claimNode(ownerOfNode: Map<Node, Owner>, node: Node, owner: Owner): void {
  const held = ownerOfNode.get(node)
  if (held === undefined || ownerDepth(held) < ownerDepth(owner)) ownerOfNode.set(node, owner)
}

function indexOwner(owner: Owner, maps: GraphMaps): void {
  const found = valueNodes(owner.value)
  const first = found.nodes[0]
  if (first !== undefined) maps.nodeOfOwner.set(owner, first)
  const elements = found.nodes.filter(isElement)
  if (elements.length > 0) maps.elementsOfOwner.set(owner, elements)
  for (const node of found.nodes) claimNode(maps.ownerOfNode, node, owner)
}

function scopeOwners(component: Owner): Owner[] {
  const scope = [component]
  const queue = readOwned(component)
  while (queue.length > 0) {
    const owner = queue.shift()
    if (owner === undefined || isComponent(owner)) continue
    scope.push(owner)
    queue.push(...readOwned(owner))
  }
  return scope
}

function firstInScope<T>(scope: readonly Owner[], map: ReadonlyMap<Owner, T>): T | null {
  for (const owner of scope) {
    const found = map.get(owner)
    if (found !== undefined) return found
  }
  return null
}

function attribute(component: Owner, maps: GraphMaps): Attribution {
  const scope = scopeOwners(component)
  const node = firstInScope(scope, maps.nodeOfOwner)
  if (node !== null) return {node, elements: firstInScope(scope, maps.elementsOfOwner) ?? [], coarse: false}
  const up = component.owner
  if (!isOwner(up)) return {node: null, elements: [], coarse: true}
  return {node: nearestFrom(up, maps.nodeOfOwner), elements: nearestFrom(up, maps.elementsOfOwner) ?? [], coarse: true}
}

function hiddenNodes(attributed: ReadonlyMap<Owner, Attribution>): Set<Node> {
  const hidden = new Set<Node>()
  for (const found of attributed.values()) if (found.coarse && found.node !== null) hidden.add(found.node)
  return hidden
}

function buildGraph(buffer: readonly unknown[]): Graph {
  const owners = collectOwners(buffer)
  const maps: GraphMaps = {ownerOfNode: new Map(), nodeOfOwner: new Map(), elementsOfOwner: new Map()}
  for (const owner of owners) indexOwner(owner, maps)
  const components = owners.filter(isComponent)
  const attributed = new Map<Owner, Attribution>()
  for (const component of components) attributed.set(component, attribute(component, maps))
  return {components, ownerOfNode: maps.ownerOfNode, attributed, hiddenAt: hiddenNodes(attributed), seen: owners.length}
}

function placeElement(graph: Graph, el: Element): Placed | null {
  const owner = graph.ownerOfNode.get(el)
  const component = owner === undefined ? null : nearestComponent(owner)
  if (component !== null) return {node: el, component}
  const up = el.parentElement
  return up === null ? null : placeElement(graph, up)
}

const isExact = (graph: Graph, placed: Placed, el: Element): boolean =>
  placed.node === el || !graph.hiddenAt.has(placed.node)

const attributedElements = (graph: Graph, component: Owner): readonly Element[] =>
  graph.attributed.get(component)?.elements ?? []

const attributedElement = (graph: Graph, component: Owner): Element | null =>
  attributedElements(graph, component)[0] ?? null

function addOwnerRef(graph: Graph, component: Owner, addRef: RefAdder): string {
  const element = attributedElement(graph, component)
  return element === null ? '' : addRef(element)
}

function measure(element: Element | null): Rect | null {
  if (element === null) return null
  const rect = element.getBoundingClientRect()
  return {x: rect.x, y: rect.y, w: rect.width, h: rect.height}
}

function scopeEntries(component: Owner): Owner[] {
  return scopeOwners(component).flatMap((owner) => {
    const source = owner.sourceMap
    return Array.isArray(source) ? source.filter(isOwner) : []
  })
}

function readSignals(component: Owner): SignalEntry[] {
  return scopeEntries(component).map((entry) => ({
    name: typeof entry.name === 'string' ? entry.name : null,
    value: entry.value,
    editable: 'observers' in entry,
  }))
}

function readProps(owner: Owner): Record<string, unknown> | null {
  const props = owner.props
  if (!isOwner(props)) return null
  return Object.fromEntries(Object.keys(props).map((key) => [key, props[key]]))
}

function copyWithSet(target: unknown, path: readonly (string | number)[], value: unknown): unknown {
  const [head, ...rest] = path
  if (head === undefined) return value
  if (Array.isArray(target)) {
    const copy = [...target]
    copy[Number(head)] = copyWithSet(copy[Number(head)], rest, value)
    return copy
  }
  if (!isOwner(target)) return value
  return {...target, [head]: copyWithSet(target[head], rest, value)}
}

type Counters = {count: number; truncated: number}

function treeNodeFor(graph: Graph, owner: Owner, addRef: RefAdder): TreeNode {
  return {component: componentName(owner), ref: addOwnerRef(graph, owner, addRef), children: []}
}

function buildNode(
  graph: Graph,
  owner: Owner,
  children: ReadonlyMap<Owner, Owner[]>,
  depth: number,
  counters: Counters,
  addRef: RefAdder,
): TreeNode | null {
  if (depth > MAX_DEPTH || counters.count >= MAX_NODES) {
    counters.truncated++
    return null
  }
  counters.count++
  const node = treeNodeFor(graph, owner, addRef)
  for (const child of children.get(owner) ?? []) {
    const built = buildNode(graph, child, children, depth + 1, counters, addRef)
    if (built === null) node.truncated = (node.truncated ?? 0) + 1
    else node.children.push(built)
  }
  return node
}

function keptComponents(graph: Graph, root: Element): Owner[] {
  const kept = new Set<Owner>()
  for (const component of graph.components) {
    if (attributedElements(graph, component).some((element) => root.contains(element))) kept.add(component)
  }
  for (const ancestor of elementlessAncestors(graph, kept)) kept.add(ancestor)
  return graph.components.filter((component) => kept.has(component))
}

function elementlessAncestors(graph: Graph, kept: ReadonlySet<Owner>): Owner[] {
  return Array.from(kept).flatMap((component) =>
    componentTrail(component)
      .slice(1)
      .filter((ancestor) => attributedElement(graph, ancestor) === null),
  )
}

function childrenByParent(kept: readonly Owner[]): {children: Map<Owner, Owner[]>; roots: Owner[]} {
  const inside = new Set(kept)
  const children = new Map<Owner, Owner[]>()
  const roots: Owner[] = []
  for (const owner of kept) {
    const up = owner.owner
    const parent = isOwner(up) ? nearestKept(up, inside) : null
    if (parent === null) roots.push(owner)
    else {
      const held = children.get(parent)
      if (held === undefined) children.set(parent, [owner])
      else held.push(owner)
    }
  }
  return {children, roots}
}

function nearestKept(owner: Owner, inside: ReadonlySet<Owner>): Owner | null {
  if (inside.has(owner)) return owner
  const up = owner.owner
  return isOwner(up) ? nearestKept(up, inside) : null
}

function overrideSignal(
  write: (node: unknown, value: unknown) => unknown,
  owner: Owner,
  path: readonly (string | number)[],
  value: unknown,
): SolidOverrideResult {
  const entries = scopeEntries(owner)
  const [head, ...rest] = path
  const index = typeof head === 'number' ? head : Number(head)
  if (!Number.isInteger(index)) return {error: 'a state override starts its path with the index inspect gave the value'}
  const entry = entries[index]
  if (entry === undefined)
    return {error: `this component has ${entries.length} reactive values, so index ${index} is out of range`}
  if (!('observers' in entry)) return {error: 'that value is a store, and Solid 1 exposes no store write through DEV'}
  write(entry, rest.length === 0 ? value : copyWithSet(entry.value, rest, value))
  return {ok: true}
}

export function makeV1Introspector(mod: unknown, owners: () => readonly unknown[]): SolidIntrospector {
  return introspectorOverGraph(mod, () => buildGraph(owners()))
}

function introspectorOverGraph(mod: unknown, graphNow: () => Graph): SolidIntrospector {
  const write = readWriteSignal(mod)

  const locateNow = (el: Element, addRef: RefAdder): SolidLocateResult | null => {
    const graph = graphNow()
    const placed = placeElement(graph, el)
    if (placed === null) return null
    const trail = componentTrail(placed.component).slice(0, TRAIL_LIMIT)
    return {
      component: componentName(placed.component),
      stack: trail.map(componentName),
      frames: [],
      owners: trail.map((owner) => ({component: componentName(owner), ref: addOwnerRef(graph, owner, addRef)})),
      exact: isExact(graph, placed, el),
    }
  }

  const matching = (graph: Graph, name: string, accepts: (el: Element) => boolean): Element[] =>
    graph.components
      .filter((owner) => componentName(owner) === name)
      .map((owner) => attributedElement(graph, owner))
      .filter((element) => element !== null)
      .filter(accepts)

  return {
    tree: async (root, addRef) => {
      const graph = graphNow()
      if (graph.seen === 0) return {nodes: [], truncated: 0, reason: NO_OWNERS}
      const kept = keptComponents(graph, root)
      if (kept.length === 0) return {nodes: [], truncated: 0, reason: NOTHING_IN_ROOT}
      const {children, roots} = childrenByParent(kept)
      const counters: Counters = {count: 0, truncated: 0}
      const nodes = roots
        .map((owner) => buildNode(graph, owner, children, 0, counters, addRef))
        .filter((node) => node !== null)
      const result: SolidTreeResult = {nodes, truncated: counters.truncated}
      return result
    },
    locate: async (el, addRef) => locateNow(el, addRef),
    inspect: async (el) => {
      const graph = graphNow()
      const placed = placeElement(graph, el)
      if (placed === null) return null
      const result: InspectResult = {
        component: componentName(placed.component),
        props: readProps(placed.component),
        state: readSignals(placed.component),
        hooks: [],
        rect: measure(attributedElement(graph, placed.component)),
      }
      return result
    },
    override: async (el, target: SolidOverrideTarget, path, value) => {
      const placed = placeElement(graphNow(), el)
      if (placed === null) return {error: 'no Solid component owns this element'}
      if (target === 'props')
        return {error: 'Solid props are getters onto their source; write that source with target=state'}
      if (target === 'hooks') return {error: 'Solid has no hooks; its reactive values are target=state'}
      if (target === 'context') return {error: 'Solid 1 exposes no context write through DEV'}
      if (write === null) return {error: 'the host Solid build exposes no DEV.writeSignal'}
      return overrideSignal(write, placed.component, path, value)
    },
    find: (name, addRef, accepts) => {
      const found = matching(graphNow(), name, accepts)
      const result: SolidFindResult = {
        matches: found.slice(0, FIND_LIMIT).map((element) => ({ref: addRef(element), component: name})),
        total: found.length,
      }
      return result
    },
    describe: (host) => {
      const graph = graphNow()
      const placed = placeElement(graph, host)
      const info: SolidComponentInfo = {
        component: placed === null ? UNNAMED : componentName(placed.component),
        file: null,
        exact: placed !== null && isExact(graph, placed, host),
      }
      return info
    },
    elementByName: (name, accepts) => matching(graphNow(), name, accepts)[0] ?? null,
    reading: () => {
      const held: {graph: Graph | null} = {graph: null}
      return introspectorOverGraph(mod, () => (held.graph ??= graphNow()))
    },
  }
}
