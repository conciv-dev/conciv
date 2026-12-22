import {Log} from '@conciv/backend-plugin-api/effect'
import {Effect} from 'effect'
import {digest} from '../identity/stamp-machine.js'
import {edgeModels, type Ballot, type Edge} from '../model/edge.js'
import type {AnyNode} from '../model/nodes.js'
import type {Model, Ref} from '../model/ref.js'
import type {Tree} from '../model/tree.js'
import type {Matcher} from '../services/pair.js'
import type {Refusal} from '../services/solver.js'
import {readChildren, readLabel, readPlacement} from './placement.js'
import {readVoted} from './solver.js'

const MIN_HEIGHT = 2

const MIN_DICE = 1 / 2

const LEAF_HEIGHT = 1

const ISOMORPHIC = 1

const NOTHING = 0

const BOTH_SIDES = 2

type Shaped = {
  readonly ref: Ref
  readonly label: string
  readonly shape: string
  readonly height: number
  readonly below: readonly string[]
}

const readShapes = (tree: Tree<AnyNode>, model: Model): ReadonlyMap<string, Shaped> => {
  const keyed = new Map<AnyNode, string>(Object.entries(tree.byKey).map(([key, node]) => [node, key]))
  const shapes = new Map<string, Shaped>()
  const grow = (node: AnyNode): Shaped | null => {
    const key = keyed.get(node)
    if (key === undefined) return null
    const label = readLabel(node)
    const family = readPlacement(node)?.family ?? ''
    const children = readChildren(node).flatMap((child) => {
      const grown = grow(child)
      return grown === null ? [] : [grown]
    })
    const shaped: Shaped = {
      ref: {model, key},
      label,
      shape: digest([label, family, ...children.map((child) => child.shape)]),
      height: children.reduce((tallest, child) => Math.max(tallest, child.height + LEAF_HEIGHT), LEAF_HEIGHT),
      below: children.flatMap((child) => [child.ref.key, ...child.below]),
    }
    shapes.set(key, shaped)
    return shaped
  }
  grow(tree.root)
  return shapes
}

const byShape = (shapes: ReadonlyMap<string, Shaped>): ReadonlyMap<string, readonly Shaped[]> => {
  const grouped = new Map<string, Shaped[]>()
  for (const one of shapes.values()) {
    const held = grouped.get(one.shape)
    if (held === undefined) grouped.set(one.shape, [one])
    else held.push(one)
  }
  return grouped
}

const tallestFirst = (shapes: readonly Shaped[]): readonly Shaped[] =>
  shapes.toSorted((one, other) => other.height - one.height || (one.ref.key < other.ref.key ? -1 : 1))

const measureDiceBelow = (input: {
  readonly one: Shaped
  readonly other: Shaped
  readonly mapped: ReadonlyMap<string, string>
}): number => {
  const over = input.one.below.length + input.other.below.length
  if (over === NOTHING) return NOTHING
  const under = new Set(input.other.below)
  const shared = input.one.below.filter((key) => {
    const to = input.mapped.get(key)
    return to !== undefined && under.has(to)
  }).length
  return (BOTH_SIDES * shared) / over
}

const descended = (shapes: ReadonlyMap<string, Shaped>, of: Shaped): readonly Shaped[] =>
  of.below.flatMap((key) => {
    const found = shapes.get(key)
    return found === undefined ? [] : [found]
  })

type Chosen = {readonly one: Shaped; readonly other: Shaped; readonly score: number; readonly tried: readonly Ballot[]}

const descend = (input: {
  readonly one: Shaped
  readonly other: Shaped
  readonly left: ReadonlyMap<string, Shaped>
  readonly right: ReadonlyMap<string, Shaped>
}): readonly Chosen[] => {
  const under = descended(input.right, input.other)
  return descended(input.left, input.one).flatMap((child): readonly Chosen[] => {
    const twin = under.find((candidate) => candidate.shape === child.shape)
    return twin === undefined
      ? []
      : [
          {
            one: child,
            other: twin,
            score: ISOMORPHIC,
            tried: [{candidate: twin.ref, score: {total: ISOMORPHIC, terms: {shape: ISOMORPHIC}}, chosen: true}],
          },
        ]
  })
}

const matchTopDown = (input: {
  readonly left: ReadonlyMap<string, Shaped>
  readonly right: ReadonlyMap<string, Shaped>
}): readonly Chosen[] => {
  const over = byShape(input.right)
  const taken = new Set<string>()
  const chosen: Chosen[] = []
  for (const one of tallestFirst([...input.left.values()])) {
    if (one.height < MIN_HEIGHT || taken.has(one.ref.key)) continue
    const candidates = (over.get(one.shape) ?? []).filter((other) => !taken.has(other.ref.key))
    const [other] = tallestFirst(candidates)
    if (other === undefined) continue
    const tried = candidates.map((candidate): Ballot => ({
      candidate: candidate.ref,
      score: {total: ISOMORPHIC, terms: {shape: ISOMORPHIC}},
      chosen: candidate.ref.key === other.ref.key,
    }))
    const pairs = [
      {one, other, score: ISOMORPHIC, tried},
      ...descend({one, other, left: input.left, right: input.right}),
    ]
    for (const pair of pairs) {
      if (taken.has(pair.one.ref.key) || taken.has(pair.other.ref.key)) continue
      taken.add(pair.one.ref.key)
      taken.add(pair.other.ref.key)
      chosen.push(pair)
    }
  }
  return chosen
}

const diceBest = (input: {
  readonly one: Shaped
  readonly against: readonly Shaped[]
  readonly mapped: ReadonlyMap<string, string>
}): Chosen | null => {
  const scored = input.against.map((other) => ({
    other,
    score: measureDiceBelow({one: input.one, other, mapped: input.mapped}),
  }))
  const [top] = scored.toSorted((one, other) => other.score - one.score)
  if (top === undefined || top.score < MIN_DICE) return null
  return {
    one: input.one,
    other: top.other,
    score: top.score,
    tried: scored.map((candidate) => ({
      candidate: candidate.other.ref,
      score: {total: candidate.score, terms: {dice: candidate.score}},
      chosen: candidate.other.ref.key === top.other.ref.key,
    })),
  }
}

const matchBottomUp = (input: {
  readonly left: ReadonlyMap<string, Shaped>
  readonly right: ReadonlyMap<string, Shaped>
  readonly already: readonly Chosen[]
}): readonly Chosen[] => {
  const mapped = new Map(input.already.map((pair) => [pair.one.ref.key, pair.other.ref.key]))
  const taken = new Set([...mapped.keys(), ...mapped.values()])
  const over = tallestFirst([...input.right.values()])
  const chosen: Chosen[] = []
  for (const one of tallestFirst([...input.left.values()])) {
    if (taken.has(one.ref.key)) continue
    const against = over.filter((other) => !taken.has(other.ref.key) && other.label === one.label)
    const won = diceBest({one, against, mapped})
    if (won === null) continue
    taken.add(won.one.ref.key)
    taken.add(won.other.ref.key)
    mapped.set(won.one.ref.key, won.other.ref.key)
    chosen.push(won)
  }
  return chosen
}

const readEdge = (input: {readonly pair: Chosen; readonly kind: Edge['kind']}): Edge =>
  readVoted({
    kind: input.kind,
    left: input.pair.one.ref,
    right: input.pair.other.ref,
    total: input.pair.score,
    ballots: input.pair.tried,
  })

export const treePairing: Matcher = (input) =>
  Effect.gen(function* match() {
    const [leftModel, rightModel] = edgeModels(input.kind)
    const left = readShapes(input.left, leftModel)
    const right = readShapes(input.right, rightModel)
    const anchors = matchTopDown({left, right})
    const grown = matchBottomUp({left, right, already: anchors})
    const pairs = [...anchors, ...grown]
    const edges = pairs.map((pair) => readEdge({pair, kind: input.kind}))
    const held = new Set(pairs.map((pair) => pair.one.ref.key))
    const refused = [...left.values()]
      .filter((one) => !held.has(one.ref.key))
      .map((one): Refusal => ({node: one.ref, tried: [], unseparated: null}))
    yield* Log.debug('design pairing matched two trees by shape and then by what settled below', {
      kind: input.kind,
      isomorphic: anchors.length,
      byDice: grown.length,
      unmatched: refused.length,
    })
    const mapping = yield* input.pairing.stabiliser({
      kind: input.kind,
      fresh: edges,
      refused,
      previous: input.previous,
      band: input.band,
      revision: input.revision,
    })
    return {value: mapping, complete: true, pending: []}
  })
