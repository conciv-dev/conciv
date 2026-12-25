import type {Machine} from '../model/machine.js'
import type {ComNodeView, OverlayLayer, OverlayNode} from './overlay-rpc.js'

export type TreeReach = 'root' | 'child' | 'design' | 'element' | 'painted' | 'source'

export type TreeRow = {
  readonly id: string
  readonly drawn: string
  readonly layer: OverlayLayer
  readonly key: string
  readonly name: string | null
  readonly node: OverlayNode
  readonly reach: TreeReach
  readonly parent: string | null
  readonly depth: number
  readonly children: number
  readonly expanded: boolean
}

export type TreeIndex = {
  readonly byId: ReadonlyMap<string, OverlayNode>
  readonly kin: ReadonlyMap<string, readonly OverlayNode[]>
  readonly painted: ReadonlyMap<string, readonly OverlayNode[]>
  readonly designed: ReadonlyMap<string, readonly OverlayNode[]>
  readonly named: ReadonlyMap<string, readonly OverlayNode[]>
  readonly roots: readonly OverlayNode[]
}

export type TreeInput = {
  readonly index: TreeIndex
  readonly expanded: ReadonlySet<string>
}

export type TreeOutput = {
  readonly rows: readonly TreeRow[]
  readonly roots: Readonly<Record<OverlayLayer, number>>
}

const NONE = 0

const ONCE = 1

const ROOT_DEPTH = 0

const ROOT_ORDER: readonly OverlayLayer[] = ['com', 'fom', 'dom', 'src', 'cssom']

const readDrawnId = (input: {readonly layer: OverlayLayer; readonly key: string}): string =>
  `${input.layer}:${input.key}`

const treeRowId = (input: {readonly parent: string | null; readonly drawn: string}): string =>
  input.parent === null ? input.drawn : `${input.parent}/${input.drawn}`

type Reached = readonly [TreeReach, OverlayNode]

const filed = (into: Map<string, OverlayNode[]>, at: string | null, node: OverlayNode): void => {
  if (at === null) return
  const row = into.get(at)
  if (row === undefined) into.set(at, [node])
  else row.push(node)
}

const parentId = (node: OverlayNode): string | null =>
  node.parentKey === null ? null : readDrawnId({layer: node.layer, key: node.parentKey})

export const overlayTreeIndex: Machine<
  {readonly nodes: readonly OverlayNode[]; readonly layers: Readonly<Record<OverlayLayer, boolean>>},
  TreeIndex
> = (input) => {
  const shown = input.nodes.filter((node) => input.layers[node.layer])
  const byId = new Map<string, OverlayNode>()
  const kin = new Map<string, OverlayNode[]>()
  const painted = new Map<string, OverlayNode[]>()
  const designed = new Map<string, OverlayNode[]>()
  const named = new Map<string, OverlayNode[]>()
  for (const node of shown) byId.set(readDrawnId(node), node)
  for (const node of shown) {
    filed(kin, parentId(node), node)
    if (node.layer === 'cssom' && node.pairedTo !== null)
      filed(painted, readDrawnId({layer: 'dom', key: node.pairedTo}), node)
    if (node.layer === 'fom' && node.sourceKey !== null)
      filed(designed, readDrawnId({layer: 'src', key: node.sourceKey}), node)
    if (node.layer === 'fom' && node.componentKey !== null)
      filed(named, readDrawnId({layer: 'com', key: node.componentKey}), node)
  }
  const held: TreeIndex = {byId, kin, painted, designed, named, roots: []}
  const claimed = new Set(shown.flatMap((node) => treeKin(held, node).map(([, child]) => readDrawnId(child))))
  const unclaimed = shown.filter((node) => !claimed.has(readDrawnId(node)))
  return {...held, roots: ROOT_ORDER.flatMap((layer) => unclaimed.filter((node) => node.layer === layer))}
}

const oneAt = (input: {
  readonly index: TreeIndex
  readonly reach: TreeReach
  readonly layer: OverlayLayer
  readonly key: string | null
}): readonly Reached[] => {
  if (input.key === null) return []
  const node = input.index.byId.get(readDrawnId({layer: input.layer, key: input.key}))
  return node === undefined ? [] : [[input.reach, node]]
}

const allAt = (input: {
  readonly from: ReadonlyMap<string, readonly OverlayNode[]>
  readonly reach: TreeReach
  readonly id: string | null
}): readonly Reached[] =>
  input.id === null ? [] : (input.from.get(input.id) ?? []).map((node): Reached => [input.reach, node])

const designing = (index: TreeIndex, node: ComNodeView): readonly Reached[] => {
  const stated = allAt({from: index.named, reach: 'design', id: readDrawnId(node)})
  if (stated.length > NONE) return stated
  return allAt({
    from: index.designed,
    reach: 'design',
    id: node.sourceKey === null ? null : readDrawnId({layer: 'src', key: node.sourceKey}),
  })
}

const treeKin = (index: TreeIndex, node: OverlayNode): readonly Reached[] => {
  const kin = allAt({from: index.kin, reach: 'child', id: readDrawnId(node)})
  if (node.layer === 'com')
    return [
      ...designing(index, node),
      ...oneAt({index, reach: 'element', layer: 'dom', key: node.drawnAt}),
      ...oneAt({index, reach: 'source', layer: 'src', key: node.sourceKey}),
      ...kin,
    ]
  if (node.layer === 'fom')
    return [
      ...oneAt({index, reach: 'element', layer: 'dom', key: node.drawnAt}),
      ...oneAt({index, reach: 'source', layer: 'src', key: node.sourceKey}),
      ...kin,
    ]
  if (node.layer === 'dom') return [...allAt({from: index.painted, reach: 'painted', id: readDrawnId(node)}), ...kin]
  return kin
}

const countRoots = (index: TreeIndex): Readonly<Record<OverlayLayer, number>> => {
  const counted = new Map<OverlayLayer, number>()
  for (const node of index.roots) counted.set(node.layer, (counted.get(node.layer) ?? NONE) + ONCE)
  return {
    fom: counted.get('fom') ?? NONE,
    dom: counted.get('dom') ?? NONE,
    cssom: counted.get('cssom') ?? NONE,
    com: counted.get('com') ?? NONE,
    src: counted.get('src') ?? NONE,
  }
}

const laid = (input: {
  readonly index: TreeIndex
  readonly expanded: ReadonlySet<string>
  readonly rows: TreeRow[]
  readonly of: Reached
  readonly parent: string | null
  readonly depth: number
  readonly above: ReadonlySet<string>
}): void => {
  const [reach, node] = input.of
  const drawn = readDrawnId(node)
  if (input.above.has(drawn)) return
  const id = treeRowId({parent: input.parent, drawn})
  const kin = treeKin(input.index, node).filter(([, child]) => !input.above.has(readDrawnId(child)))
  const open = input.expanded.has(id)
  input.rows.push({
    id,
    drawn,
    layer: node.layer,
    key: node.key,
    name: node.name,
    node,
    reach,
    parent: input.parent,
    depth: input.depth,
    children: kin.length,
    expanded: open && kin.length > NONE,
  })
  if (!open) return
  const above = new Set([...input.above, drawn])
  for (const child of kin)
    laid({
      index: input.index,
      expanded: input.expanded,
      rows: input.rows,
      of: child,
      parent: id,
      depth: input.depth + ONCE,
      above,
    })
}

export const overlayTreeRows: Machine<TreeInput, TreeOutput> = (input) => {
  const rows: TreeRow[] = []
  for (const node of input.index.roots)
    laid({
      index: input.index,
      expanded: input.expanded,
      rows,
      of: ['root', node],
      parent: null,
      depth: ROOT_DEPTH,
      above: new Set(),
    })
  return {rows, roots: countRoots(input.index)}
}

export const treeOpenedTo = (input: {
  readonly index: TreeIndex
  readonly expanded: ReadonlySet<string>
  readonly drawn: string
}): ReadonlySet<string> => {
  const found = overlayTreeRows({index: input.index, expanded: input.expanded}).rows.find(
    (row) => row.drawn === input.drawn,
  )
  if (found !== undefined) return input.expanded
  const walk = (of: Reached, parent: string | null, above: ReadonlySet<string>): readonly string[] | null => {
    const [, node] = of
    const drawn = readDrawnId(node)
    if (above.has(drawn)) return null
    const id = treeRowId({parent, drawn})
    if (drawn === input.drawn) return []
    const under = new Set([...above, drawn])
    for (const child of treeKin(input.index, node)) {
      const onward = walk(child, id, under)
      if (onward !== null) return [id, ...onward]
    }
    return null
  }
  for (const node of input.index.roots) {
    const path = walk(['root', node], null, new Set())
    if (path !== null) return new Set([...input.expanded, ...path])
  }
  return input.expanded
}
