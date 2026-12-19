import type {AnyNode} from '../model/nodes.js'
import type {Ref} from '../model/ref.js'
import type {Tree} from '../model/tree.js'
import {hasArea, readModel, readPlacement, type Placement} from './placement.js'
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

export const readSide = (tree: Tree<AnyNode>): readonly Sided[] => {
  const {descendants} = readLineage(tree)
  return Object.entries(tree.byKey).flatMap(([key, node]) => {
    const placement = readPlacement(node)
    const model = readModel(node)
    if (placement === null || model === null || !hasArea(placement)) return []
    const text = normaliseText(placement.text)
    return [
      {
        ref: {model, key},
        node,
        placement,
        text,
        words: readBigrams(text),
        named: readBigrams(normaliseText(placement.name)),
        extent: descendants.get(key) ?? 0,
      },
    ]
  })
}

export const address = (ref: Ref): string => `${ref.model}:${ref.key}`
