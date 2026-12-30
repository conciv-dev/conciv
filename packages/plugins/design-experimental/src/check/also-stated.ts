import type {Tree} from '../model/tree.js'
import {SOLVED_KIND} from '../model/edge.js'
import type {FomNode} from '../model/nodes.js'
import type {Mapping} from '../model/mapping.js'
import type {Expressible} from '../tools/expressible.js'

export type OtherFrame = {
  readonly tree: Tree<FomNode> | null
  readonly mapping: Mapping | null
}

const saidAt = (tree: Tree<FomNode> | null, key: string): string | null => {
  const said = tree?.byKey[key]?.text?.content?.trim() ?? ''
  return said === '' ? null : said
}

export const wordsOtherFramesState = (frames: readonly OtherFrame[]): ReadonlyMap<string, readonly string[]> => {
  const held = new Map<string, string[]>()
  for (const frame of frames)
    for (const edge of frame.mapping?.edges ?? []) {
      if (edge.kind !== SOLVED_KIND) continue
      const said = saidAt(frame.tree, edge.left.key)
      if (said === null) continue
      const words = held.get(edge.right.key)
      if (words === undefined) held.set(edge.right.key, [said])
      else if (!words.includes(said)) words.push(said)
    }
  return held
}

export const alsoSaying = (read: Expressible, stated: ReadonlyMap<string, readonly string[]>): Expressible => ({
  ...read,
  hints: read.hints.map((hint) =>
    hint.kind === 'text' ? {...hint, otherwise: stated.get(hint.target.key) ?? hint.otherwise} : hint,
  ),
})
