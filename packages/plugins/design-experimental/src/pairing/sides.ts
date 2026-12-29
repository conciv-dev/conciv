import type {AnyNode} from '../model/nodes.js'
import type {Ref} from '../model/ref.js'
import type {Tree} from '../model/tree.js'
import {hasArea, readChildren, readLabel, readModel, readPlacement, type Placement} from './placement.js'
import {readLineage} from './settled.js'
import {normaliseText, readBigrams} from './text.js'

export type Sided = {
  readonly ref: Ref
  readonly node: AnyNode
  readonly placement: Placement
  readonly text: string
  readonly words: ReadonlySet<string>
  readonly named: ReadonlySet<string>
  readonly extent: number | null
}

export type AnySided = Omit<Sided, 'placement'> & {readonly placement: Placement | null}

const STATES_NO_EXTENT = null

const DRAWS_ITS_OWN_INK = 'svg'

const drawsItsOwnInk = (node: AnyNode): boolean => 'tag' in node && node.tag === DRAWS_ITS_OWN_INK

const spentOnOneGraphic = (tree: Tree<AnyNode>): ReadonlySet<string> => {
  const keyed = new Map<AnyNode, string>(Object.entries(tree.byKey).map(([key, node]) => [node, key]))
  const spent = new Set<string>()
  const mark = (node: AnyNode): void => {
    const key = keyed.get(node)
    if (key === undefined || spent.has(key)) return
    spent.add(key)
    for (const child of readChildren(node)) mark(child)
  }
  for (const node of keyed.keys()) if (drawsItsOwnInk(node)) mark(node)
  return spent
}

export const readSide = (tree: Tree<AnyNode>): readonly AnySided[] => {
  const {descendants} = readLineage(tree)
  const graphic = spentOnOneGraphic(tree)
  return Object.entries(tree.byKey).flatMap(([key, node]) => {
    const model = readModel(node)
    if (model === null) return []
    const placement = readPlacement(node)
    const text = normaliseText(placement?.text ?? '')
    return [
      {
        ref: {model, key},
        node,
        placement,
        text,
        words: readBigrams(text),
        named: readBigrams(normaliseText(readLabel(node))),
        extent: graphic.has(key) ? STATES_NO_EXTENT : (descendants.get(key) ?? 0),
      },
    ]
  })
}

const isPlaced = (one: AnySided): one is Sided => one.placement !== null && hasArea(one.placement)

export const readPlaced = (tree: Tree<AnyNode>): readonly Sided[] => readSide(tree).filter(isPlaced)

export const address = (ref: Ref): string => `${ref.model}:${ref.key}`
