import type {PlacedStamp} from '../identity/trees.js'
import type {Appearance} from '../model/appearance.js'
import type {CssomNode, DomNode, FomNode, SrcNode} from '../model/nodes.js'
import type {Model} from '../model/ref.js'
import type {Box} from '../model/geometry.js'
import type {IntervalEdge} from '../page/intervals.js'
import type {Tree} from '../model/tree.js'

export const PAGE_OBSERVATION = 'w1280'

export const observationOfWidth = (width: number): string => `w${String(Math.round(width))}`

export type WidthInterval = {
  readonly width: number
  readonly from: number
  readonly to: number
  readonly fromEdge: IntervalEdge
  readonly toEdge: IntervalEdge
}

const WIDTH_LABEL = /^w(\d+)$/

export const intervalOfObservation = (observation: string): WidthInterval | null => {
  const named = WIDTH_LABEL.exec(observation)
  if (named === null) return null
  const width = Number.parseInt(named[1] ?? '', 10)
  return Number.isInteger(width) ? {width, from: width, to: width, fromEdge: 'range', toEdge: 'range'} : null
}

export type SeenNode = {
  readonly model: Model
  readonly key: string
  readonly parentKey: string | null
  readonly name: string | null
  readonly box: Box | null
  readonly text: string | null
  readonly fingerprint: string | null
  readonly appearance: string | null
  readonly unitKey: string | null
  readonly facts: Readonly<Record<string, unknown>> | null
}

type Parented<N> = {readonly children: readonly N[]}

const readParents = <N extends Parented<N>>(tree: Tree<N>): ReadonlyMap<N, string> => {
  const keyed = new Map<N, string>(Object.entries(tree.byKey).map(([key, node]): [N, string] => [node, key]))
  const parents = new Map<N, string>()
  for (const [node, key] of keyed) for (const child of node.children) parents.set(child, key)
  return parents
}

export type Units = ReadonlyMap<string, string>

export const seenDesign = (tree: Tree<FomNode>, units: Units): readonly SeenNode[] => {
  const parents = readParents(tree)
  return Object.entries(tree.byKey).map(([key, node]): SeenNode => ({
    model: 'fom',
    key,
    parentKey: parents.get(node) ?? null,
    name: node.name,
    box: node.box,
    text: node.text?.content ?? null,
    fingerprint: node.fingerprint,
    appearance: null,
    unitKey: units.get(key) ?? null,
    facts: {
      kind: node.kind,
      fills: node.fills,
      autoLayout: node.autoLayout,
      sizing: node.sizing,
      constraints: node.constraints,
      variables: node.variables,
      variants: node.variants,
    },
  }))
}

export const seenPage = (tree: Tree<DomNode>, appearance: Appearance, units: Units): readonly SeenNode[] => {
  const parents = readParents(tree)
  return Object.entries(tree.byKey).map(([key, node]): SeenNode => ({
    model: 'dom',
    key,
    parentKey: parents.get(node) ?? null,
    name: node.tag,
    box: node.box,
    text: node.text,
    fingerprint: node.fingerprint,
    appearance: appearance[key] ?? null,
    unitKey: units.get(key) ?? null,
    facts: {role: node.role, label: node.label, marks: node.marks},
  }))
}

const anchor = (model: Model, key: string): SeenNode => ({
  model,
  key,
  parentKey: null,
  name: null,
  box: null,
  text: null,
  fingerprint: null,
  appearance: null,
  unitKey: null,
  facts: null,
})

export const seenStyles = (tree: Tree<CssomNode>): readonly SeenNode[] =>
  Object.keys(tree.byKey).map((key) => anchor('cssom', key))

export const seenSource = (tree: Tree<SrcNode>): readonly SeenNode[] =>
  Object.keys(tree.byKey).map((key) => anchor('src', key))

export const seenComponents = (placed: readonly PlacedStamp[]): readonly SeenNode[] =>
  placed.map((one): SeenNode => ({
    ...anchor('com', one.instance),
    parentKey: one.stamp.parent,
    name: one.stamp.tag,
  }))

export const seenCodeComponents = (keys: readonly string[]): readonly SeenNode[] =>
  keys.map((key) => anchor('com', key))
