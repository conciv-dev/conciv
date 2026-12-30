import {Effect} from 'effect'
import type {Tree} from '../model/tree.js'
import type {AnyNode} from '../model/nodes.js'
import type {Model, Ref} from '../model/ref.js'
import type {Matcher} from '../model/pairing.js'
import {digest} from '../identity/stamp-machine.js'
import {readContests, readVoted} from './solver.js'
import {Log} from '@conciv/backend-plugin-api/effect'
import type {Differs, Refusal} from '../services/solver.js'
import {type Ballot, type Edge, edgeModels} from '../model/edge.js'
import {readChildren, readLabel, readPlacement} from './placement.js'
import {NOTHING_INVERTS, readDiffers, readLineage} from './settled.js'

const MIN_HEIGHT = 2

const MIN_DICE = 1 / 2

const LEAF_HEIGHT = 1

const ISOMORPHIC = 1

const NOTHING = 0

const BOTH_SIDES = 2

const CLAIMED_SHOWN = 5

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

type Contested = {readonly node: Ref; readonly tried: readonly Ballot[]}

const shapeBallots = (candidates: readonly Shaped[], chosen: Ref | null): readonly Ballot[] =>
  candidates.map((candidate): Ballot => ({
    candidate: candidate.ref,
    score: {total: ISOMORPHIC, terms: {shape: ISOMORPHIC}},
    chosen: chosen !== null && candidate.ref.key === chosen.key,
  }))

const descend = (input: {
  readonly one: Shaped
  readonly other: Shaped
  readonly left: ReadonlyMap<string, Shaped>
  readonly right: ReadonlyMap<string, Shaped>
}): readonly Chosen[] => {
  const under = descended(input.right, input.other)
  return descended(input.left, input.one).flatMap((child, at): readonly Chosen[] => {
    const twin = under[at]
    if (twin === undefined || twin.shape !== child.shape) return []
    return [{one: child, other: twin, score: ISOMORPHIC, tried: shapeBallots([twin], twin.ref)}]
  })
}

type TopDown = {readonly chosen: readonly Chosen[]; readonly contested: readonly Contested[]}

const seatPairs = (pairs: readonly Chosen[], taken: Set<string>): TopDown => {
  const chosen: Chosen[] = []
  const contested: Contested[] = []
  for (const pair of pairs) {
    if (taken.has(pair.one.ref.key)) continue
    if (taken.has(pair.other.ref.key)) {
      contested.push({node: pair.one.ref, tried: shapeBallots([pair.other], null)})
      continue
    }
    taken.add(pair.one.ref.key)
    taken.add(pair.other.ref.key)
    chosen.push(pair)
  }
  return {chosen, contested}
}

const matchTopDown = (input: {
  readonly left: ReadonlyMap<string, Shaped>
  readonly right: ReadonlyMap<string, Shaped>
}): TopDown => {
  const over = byShape(input.right)
  const taken = new Set<string>()
  const chosen: Chosen[] = []
  const contested: Contested[] = []
  for (const one of tallestFirst([...input.left.values()])) {
    if (one.height < MIN_HEIGHT || taken.has(one.ref.key)) continue
    const sameShape = over.get(one.shape) ?? []
    const candidates = sameShape.filter((other) => !taken.has(other.ref.key))
    const [other] = tallestFirst(candidates)
    if (other === undefined) {
      if (sameShape.length > NOTHING) contested.push({node: one.ref, tried: shapeBallots(sameShape, null)})
      continue
    }
    const pairs = [
      {one, other, score: ISOMORPHIC, tried: shapeBallots(candidates, other.ref)},
      ...descend({one, other, left: input.left, right: input.right}),
    ]
    const seated = seatPairs(pairs, taken)
    chosen.push(...seated.chosen)
    contested.push(...seated.contested)
  }
  return {chosen, contested}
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

const readEdge = (input: {readonly pair: Chosen; readonly kind: Edge['kind']; readonly differs: Differs}): Edge =>
  readVoted({
    kind: input.kind,
    left: input.pair.one.ref,
    right: input.pair.other.ref,
    total: input.pair.score,
    ballots: input.pair.tried,
    differs: input.differs,
  })

export const treePairing: Matcher = (input) =>
  Effect.gen(function* match() {
    const [leftModel, rightModel] = edgeModels(input.kind)
    const left = readShapes(input.left, leftModel)
    const right = readShapes(input.right, rightModel)
    const {chosen: anchors, contested} = matchTopDown({left, right})
    const grown = matchBottomUp({left, right, already: anchors})
    const pairs = [...anchors, ...grown]
    const differs = readDiffers(readLineage(input.right))
    const edges = pairs.map((pair) => readEdge({pair, kind: input.kind, differs}))
    const held = new Set(pairs.map((pair) => pair.one.ref.key))
    const claimedAway = new Map(contested.map((one): [string, readonly Ballot[]] => [one.node.key, one.tried]))
    const refused = [...left.values()]
      .filter((one) => !held.has(one.ref.key))
      .map((one): Refusal => {
        const tried = claimedAway.get(one.ref.key) ?? []
        return {node: one.ref, tried, unseparated: null, why: tried.length > NOTHING ? 'unjoined' : 'unscored'}
      })
      .map(readContests(edges))
    const claimed = refused.filter((refusal) => refusal.tried.length > NOTHING)
    yield* Log.debug('design pairing matched two trees by shape and then by what settled below', {
      kind: input.kind,
      isomorphic: anchors.length,
      byDice: grown.length,
      unmatched: refused.length,
    })
    if (claimed.length > NOTHING)
      yield* Log.info('design pairing left a design node unmatched because every node of its shape was already taken', {
        kind: input.kind,
        claimed: claimed.length,
        unmatched: refused.length,
        examples: claimed.slice(NOTHING, CLAIMED_SHOWN).map((refusal) => refusal.node.key),
      })
    const mapping = yield* input.pairing.stabiliser({
      kind: input.kind,
      fresh: edges,
      refused,
      previous: input.previous,
      band: input.band,
      revision: input.revision,
      inverts: NOTHING_INVERTS,
    })
    return {value: mapping, complete: true, pending: []}
  })
