import {scoreStated, type Agreement} from './spacing-scorer.js'
import {along, readSmallestGap} from '../hints/hint-reader.js'
import type {Declaration} from '../model/declaration.js'
import type {Axis, Box} from '../model/geometry.js'
import {edgeStanding, type Mapping} from '../model/mapping.js'
import type {CssomNode, DomNode, FomNode, Measured} from '../model/nodes.js'
import type {Spacing, Stated, StatedTree} from '../model/stated.js'
import type {Tree} from '../model/tree.js'

const NONE = 0

const NO_GAP = 0

const PAIRED: readonly string[] = ['matched', 'tentative']

const UNSTATED: Agreement = 'unstated'

type Parented<N> = {readonly children: readonly N[]}

const readKeys = <N>(tree: Tree<N>): ReadonlyMap<N, string> =>
  new Map(Object.entries(tree.byKey).map(([key, node]): [N, string] => [node, key]))

const readParents = <N extends Parented<N>>(tree: Tree<N>): ReadonlyMap<string, N> => {
  const keys = readKeys(tree)
  const held = new Map<string, N>()
  for (const node of Object.values(tree.byKey))
    for (const child of node.children) {
      const key = keys.get(child)
      if (key !== undefined) held.set(key, node)
    }
  return held
}

const paintsARegion = (declaration: Declaration): boolean => {
  const {property} = declaration
  if (property.startsWith('background')) return true
  if (property.startsWith('border')) return !property.includes('radius')
  return property === 'outline' || property === 'box-shadow'
}

const smallestGapBetween = (boxes: readonly Box[], axis: Axis): number | null =>
  readSmallestGap(boxes.map((box) => along(box, axis)))

const designGap = (node: FomNode, axis: Axis): number =>
  smallestGapBetween(
    node.children.map((child) => child.box),
    axis,
  ) ??
  node.autoLayout?.gap ??
  NO_GAP

const pageGap = (node: DomNode, axis: Axis): number =>
  smallestGapBetween(
    node.children.map((child) => child.box),
    axis,
  ) ?? NO_GAP

type Levels<N> = {readonly node: N; readonly parent: N; readonly axis: Axis; readonly parentAxis: Axis}

const designSpacing = (levels: Levels<FomNode>): Spacing => ({
  inside: designGap(levels.node, levels.axis),
  around: designGap(levels.parent, levels.parentAxis),
  contained: levels.node.fills.length !== NONE,
})

const pageSpacing = (levels: Levels<DomNode> & {readonly style: CssomNode | undefined}): Spacing => ({
  inside: pageGap(levels.node, levels.axis),
  around: pageGap(levels.parent, levels.parentAxis),
  contained: levels.style?.declarations.some(paintsARegion) ?? false,
})

export type StatedReading = {
  readonly design: Tree<FomNode>
  readonly page: Measured
  readonly mapping: Mapping
}

export const readStated = (reading: StatedReading): StatedTree => {
  const designParents = readParents(reading.design)
  const pageParents = readParents(reading.page.dom)
  const stated = reading.mapping.edges.flatMap((edge): readonly Stated[] => {
    if (edge.kind !== 'fom-dom') return []
    const standing = reading.mapping.at(edgeStanding(edge))
    if (standing === null || !PAIRED.includes(standing.state)) return []
    const node = reading.design.byKey[edge.left.key]
    const dom = reading.page.dom.byKey[edge.right.key]
    const axis = node?.autoLayout?.axis
    if (node === undefined || dom === undefined || axis === undefined) return []
    const designParent = designParents.get(edge.left.key)
    const pageParent = pageParents.get(edge.right.key)
    if (designParent === undefined || pageParent === undefined) return []
    const parentAxis = designParent.autoLayout?.axis ?? axis
    return [
      {
        design: edge.left,
        page: edge.right,
        channel: 'length',
        property: 'gap',
        spacing: {
          design: designSpacing({node, parent: designParent, axis, parentAxis}),
          page: pageSpacing({
            node: dom,
            parent: pageParent,
            axis,
            parentAxis,
            style: reading.page.cssom.byKey[edge.right.key],
          }),
        },
        separation: null,
      },
    ]
  })
  return {byPage: Object.fromEntries(stated.map((one) => [one.page.key, one]))}
}

export const readAgreements = (reading: StatedReading): Readonly<Record<string, Agreement>> =>
  Object.fromEntries(Object.entries(readStated(reading).byPage).map(([key, one]) => [key, scoreStated(one)]))

export const agreementAt = (input: {
  readonly agreements: Readonly<Record<string, Agreement>>
  readonly key: string
}): Agreement => input.agreements[input.key] ?? UNSTATED
