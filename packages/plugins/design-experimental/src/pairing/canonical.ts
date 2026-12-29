import type {Edge, EdgeKind} from '../model/edge.js'
import {edgeModels} from '../model/edge.js'
import type {Box} from '../model/geometry.js'
import {edgeStanding, seenAt, standsAt, type StandingEntry} from '../model/mapping.js'
import type {AnyNode, DomNode, FomNode} from '../model/nodes.js'
import type {Tree} from '../model/tree.js'

export type AbsorbedUnit = {readonly unit: string; readonly member: string; readonly level: number}

export type Canonical = {readonly edges: readonly Edge[]; readonly standings: readonly StandingEntry[]}

const NOTHING_BELOW = 0

const DEEPER = 1

const FIRST_RUN = 1

const SVG_TAG = 'svg'

const RUN_TAGS: readonly string[] = ['span', 'b', 'i', 'em', 'strong', 'small', 'u', 's', 'sub', 'sup', 'mark', 'code']

const FILLER_TAG = 'div'

type Nested = {readonly key: string; readonly children: readonly Nested[]}

const absorbBelow = (unit: string, node: Nested, level: number): readonly AbsorbedUnit[] =>
  node.children.flatMap((child): readonly AbsorbedUnit[] => [
    {unit, member: child.key, level},
    ...absorbBelow(unit, child, level + DEEPER),
  ])

const runsOneLayer = (node: DomNode): boolean => node.children.length === NOTHING_BELOW && RUN_TAGS.includes(node.tag)

const readRuns = (children: readonly DomNode[]): readonly AbsorbedUnit[] => {
  const units: AbsorbedUnit[] = []
  let head: string | null = null
  for (const child of children) {
    if (!runsOneLayer(child)) {
      head = null
      continue
    }
    if (head === null) head = child.key
    else units.push({unit: head, member: child.key, level: DEEPER})
  }
  return units
}

const sameBox = (one: Box, other: Box): boolean =>
  one.x === other.x && one.y === other.y && one.w === other.w && one.h === other.h

const fillsWhatHoldsIt = (parent: DomNode, child: DomNode): boolean =>
  child.tag === FILLER_TAG &&
  child.children.length === NOTHING_BELOW &&
  child.text === null &&
  child.rendered === null &&
  child.marks.length === NOTHING_BELOW &&
  child.role === null &&
  child.label === null &&
  sameBox(child.box, parent.box)

const readFillers = (node: DomNode): readonly AbsorbedUnit[] =>
  node.children
    .filter((child) => fillsWhatHoldsIt(node, child))
    .map((child): AbsorbedUnit => ({unit: node.key, member: child.key, level: DEEPER}))

const readPageUnits = (node: DomNode): readonly AbsorbedUnit[] => {
  if (node.tag === SVG_TAG) return absorbBelow(node.key, node, DEEPER)
  return [...readRuns(node.children), ...readFillers(node), ...node.children.flatMap(readPageUnits)]
}

export const pageUnits = (tree: Tree<AnyNode>): readonly AbsorbedUnit[] =>
  'tag' in tree.root ? readPageUnits(tree.root) : []

const paintsNothing = (node: FomNode): boolean =>
  node.kind === 'group' && node.fills.length === NOTHING_BELOW && node.text === null

const readDesignUnits = (
  node: FomNode,
  under: {readonly unit: string; readonly level: number},
): readonly AbsorbedUnit[] => {
  if (node.kind === 'vector') return absorbBelow(node.key, node, DEEPER)
  return node.children.flatMap((child): readonly AbsorbedUnit[] => {
    if (!paintsNothing(child)) return readDesignUnits(child, {unit: child.key, level: NOTHING_BELOW})
    const below = {unit: under.unit, level: under.level + DEEPER}
    return [{unit: under.unit, member: child.key, level: below.level}, ...readDesignUnits(child, below)]
  })
}

export const designUnits = (tree: Tree<FomNode>): readonly AbsorbedUnit[] =>
  readDesignUnits(tree.root, {unit: tree.root.key, level: NOTHING_BELOW})

export const absorbedUnits = (kind: EdgeKind, units: readonly AbsorbedUnit[]): Canonical => {
  const [left, right] = edgeModels(kind)
  const edges: Edge[] = []
  const standings: StandingEntry[] = []
  const stood = new Set<string>()
  for (const unit of units) {
    const edge: Edge = {
      kind,
      left: {model: left, key: unit.member},
      right: {model: right, key: unit.unit},
      relation: 'part-of',
      reason: {by: 'declared'},
      confidence: 1,
      margin: 1,
      moved: null,
      cover: {id: seenAt({model: right, key: unit.unit}), level: unit.level},
    }
    const at = edgeStanding(edge)
    if (stood.has(standsAt(at))) continue
    stood.add(standsAt(at))
    edges.push(edge)
    standings.push({at, standing: {state: 'matched', edge, runs: FIRST_RUN}})
  }
  return {edges, standings}
}

export const unitKeys = (units: readonly AbsorbedUnit[]): ReadonlyMap<string, string> =>
  new Map(units.map((unit) => [unit.member, unit.unit]))
