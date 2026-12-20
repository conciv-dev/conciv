import type {AnyNode} from '../model/nodes.js'
import type {Ref} from '../model/ref.js'
import type {Tree} from '../model/tree.js'
import {hasArea, readLabel, readModel, readPlacement, type Placement} from './placement.js'
import {readLineage} from './settled.js'
import {normaliseText, readBigrams} from './text.js'

export type Sided = {
  readonly ref: Ref
  readonly node: AnyNode
  readonly placement: Placement
  readonly text: string
  readonly words: ReadonlySet<string>
  readonly named: ReadonlySet<string>
  readonly extent: number
}

export type AnySided = Omit<Sided, 'placement'> & {readonly placement: Placement | null}

export const readSide = (tree: Tree<AnyNode>): readonly AnySided[] => {
  const {descendants} = readLineage(tree)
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
        extent: descendants.get(key) ?? 0,
      },
    ]
  })
}

const isPlaced = (one: AnySided): one is Sided => one.placement !== null && hasArea(one.placement)

export const readPlaced = (tree: Tree<AnyNode>): readonly Sided[] => readSide(tree).filter(isPlaced)

export const address = (ref: Ref): string => `${ref.model}:${ref.key}`
