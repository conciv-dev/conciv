import {COVER_ANCHOR, COVER_JOINED, type Edge, type EdgeRelation, type Score} from '../model/edge.js'
import {seenAt, type Band} from '../model/mapping.js'
import type {AnyNode} from '../model/nodes.js'
import type {Ref} from '../model/ref.js'
import type {Tree} from '../model/tree.js'
import type {Absorbs, CostMatrix, Differs, Inverts, Pairings, Refusal, RefusalPrice} from '../services/solver.js'
import {readChildren, readPlacement} from './placement.js'
import {sitsUnder, type Lineage} from './settled.js'
import {readConfidence, readEdgeKind, readMargin, readSeparation, readVoted} from './solver.js'
import {normaliseText} from './text.js'
import type {Nesting} from './wrappers.js'

export type Carry = {readonly node: Ref; readonly partner: Ref}

export type Carries =
  | {readonly carried: 'unseated'}
  | {readonly carried: 'joined'; readonly relation: EdgeRelation}
  | {readonly carried: 'refused'; readonly reason: string}

const carries = (answer: Carries): boolean => answer.carried !== 'refused'

export type Carriable = (carry: Carry) => Carries

export type CarriableWith = (also: readonly Edge[]) => Carriable

export type CoverInput = {
  readonly solved: Pairings
  readonly units?: ReadonlyMap<string, string>
  readonly costs: CostMatrix
  readonly refuse: RefusalPrice
  readonly carriable?: CarriableWith
  readonly absorbs?: Absorbs
  readonly band?: Band
}

const NOTHING = 0

type Scored = {readonly partner: Ref; readonly score: Score}

type Join = {readonly anchor: Edge; readonly chosen: Scored; readonly id: string}

const readBest = (scored: readonly Scored[]): Scored | null => {
  const [best] = scored.toSorted(
    (one, other) => other.score.total - one.score.total || (one.partner.key < other.partner.key ? -1 : 1),
  )
  return best ?? null
}

const readSecond = (input: {
  readonly scored: readonly Scored[]
  readonly chosen: Ref
  readonly differs: Differs
}): number => {
  const [second = NOTHING] = input.scored
    .filter((one) => input.differs(one.partner, input.chosen))
    .map((one) => one.score.total)
    .toSorted((one, other) => other - one)
  return second
}

const joinedEdge = (input: {
  readonly join: Join
  readonly left: Ref
  readonly right: Ref
  readonly relation: EdgeRelation
  readonly carried: Ref
  readonly tried: Refusal['tried'] | undefined
  readonly scored: readonly Scored[]
  readonly differs: Differs
}): Edge => ({
  kind: input.join.anchor.kind,
  left: input.left,
  right: input.right,
  relation: input.relation,
  reason: {by: 'carried', from: input.carried},
  confidence: readConfidence(input.join.chosen.score.total),
  eccentricity:
    input.tried === undefined
      ? undefined
      : readSeparation({
          ballots: input.tried,
          right: input.right,
          total: input.join.chosen.score.total,
          differs: input.differs,
        }).eccentricity,
  margin: readMargin({
    best: input.join.chosen.score.total,
    second: readSecond({scored: input.scored, chosen: input.join.chosen.partner, differs: input.differs}),
  }),
  moved: null,
  cover: {id: input.join.id, level: COVER_JOINED},
})

const anchored = (edge: Edge, relation: EdgeRelation, id: string): Edge => ({
  ...edge,
  relation,
  cover: {id, level: COVER_ANCHOR},
})

const sits = (edge: Edge) => `${seenAt(edge.left)}|${seenAt(edge.right)}`

const readJoin = (input: {
  readonly scored: readonly Scored[]
  readonly price: number
  readonly held: ReadonlyMap<string, Edge>
  readonly covers: ReadonlyMap<string, Edge>
}): Join | null => {
  const chosen = readBest(input.scored)
  if (chosen === null || chosen.score.total <= input.price) return null
  const anchor = input.held.get(seenAt(chosen.partner))
  if (anchor === undefined) return null
  const id = seenAt(chosen.partner)
  const standing = input.covers.get(sits(anchor)) ?? anchor
  return standing.cover !== undefined && standing.cover.id !== id ? null : {anchor, chosen, id}
}

const scoredAgainst = (input: {
  readonly node: Ref
  readonly lefts: boolean
  readonly among: (partner: Ref) => boolean
  readonly costs: CostMatrix
}): readonly Scored[] =>
  input.costs.of(input.node).flatMap((partner): readonly Scored[] => {
    const score = input.lefts ? input.costs.at(partner, input.node) : input.costs.at(input.node, partner)
    return score === null || !input.among(partner) ? [] : [{partner, score}]
  })

type Leftover = {readonly left: (node: Ref) => boolean; readonly right: (node: Ref) => boolean}

const readMutual = (input: {
  readonly refusal: Refusal
  readonly costs: CostMatrix
  readonly refuse: RefusalPrice
  readonly leftover: Leftover
  readonly band: Band | undefined
}): Edge | null => {
  const {refusal, costs, refuse, leftover} = input
  const chosen = readBest(scoredAgainst({node: refusal.node, lefts: false, among: leftover.right, costs}))
  if (chosen === null || chosen.score.total <= Math.max(refuse(refusal.node), refuse(chosen.partner))) return null
  const back = readBest(scoredAgainst({node: chosen.partner, lefts: true, among: leftover.left, costs}))
  const kind = readEdgeKind(refusal.node.model, chosen.partner.model)
  if (back === null || seenAt(back.partner) !== seenAt(refusal.node) || kind === null) return null
  const ballots = refusal.tried.map((ballot) => ({
    ...ballot,
    chosen: seenAt(ballot.candidate) === seenAt(chosen.partner),
  }))
  const voted = readVoted({
    kind,
    left: refusal.node,
    right: chosen.partner,
    total: chosen.score.total,
    ballots,
    differs: costs.differs,
  })
  if (input.band !== undefined && voted.margin < input.band.margin) return null
  return {...voted, reason: {by: 'residue', ballots}}
}

type Carried = {readonly at: string; readonly cover: Edge; readonly joined: Edge}

type JoinInput = {
  readonly leftover: Ref
  readonly lefts: boolean
  readonly unit?: string | undefined
  readonly tried?: Refusal['tried']
  readonly costs: CostMatrix
  readonly refuse: RefusalPrice
  readonly seated: {readonly held: ReadonlyMap<string, Edge>; readonly covers: ReadonlyMap<string, Edge>}
  readonly carriable: Carriable | null
}

const outbidByUnpairedDesign = (input: JoinInput, join: Join): boolean => {
  const {leftover, costs, seated} = input
  if (!input.lefts || input.unit === join.anchor.right.key) return false
  const stronger = (partner: Ref) =>
    !seated.held.has(seenAt(partner)) && (costs.at(partner, leftover)?.total ?? NOTHING) > join.chosen.score.total
  return costs.of(leftover).some(stronger)
}

const coverJoin = (input: JoinInput): Carried | null => {
  const {leftover, lefts, costs, refuse, seated, carriable} = input
  const seats = (partner: Ref) =>
    seated.held.has(seenAt(partner)) && (carriable === null || carries(carriable({node: leftover, partner})))
  const scored = scoredAgainst({node: leftover, lefts, among: seats, costs})
  const join = readJoin({scored, price: refuse(leftover), held: seated.held, covers: seated.covers})
  if (join === null || outbidByUnpairedDesign(input, join)) return null
  const relation: EdgeRelation = lefts ? 'contains' : 'part-of'
  const answer = carriable?.({node: leftover, partner: join.chosen.partner})
  const ends = lefts
    ? {left: join.chosen.partner, right: leftover, carried: join.anchor.right}
    : {left: leftover, right: join.chosen.partner, carried: join.anchor.left}
  return {
    at: sits(join.anchor),
    cover: anchored(join.anchor, relation, join.id),
    joined: joinedEdge({
      join,
      ...ends,
      relation: answer?.carried === 'joined' ? answer.relation : relation,
      tried: input.tried,
      scored,
      differs: costs.differs,
    }),
  }
}

const absorbedInto = (input: {
  readonly leftover: Ref
  readonly onto: Ref | null
  readonly seated: {readonly held: ReadonlyMap<string, Edge>; readonly covers: ReadonlyMap<string, Edge>}
}): Carried | null => {
  const {leftover, onto, seated} = input
  if (onto === null) return null
  const anchor = seated.held.get(seenAt(onto))
  if (anchor === undefined) return null
  const id = seenAt(onto)
  const standing = seated.covers.get(sits(anchor)) ?? anchor
  if (standing.cover !== undefined && standing.cover.id !== id) return null
  return {
    at: sits(anchor),
    cover: anchored(anchor, 'part-of', id),
    joined: {
      kind: anchor.kind,
      left: leftover,
      right: onto,
      relation: 'part-of',
      reason: {by: 'carried', from: anchor.left},
      confidence: anchor.confidence,
      margin: NOTHING,
      moved: null,
      cover: {id, level: COVER_JOINED},
    },
  }
}

const readSeats = (
  edges: readonly Edge[],
): {readonly byLeft: Map<string, Edge>; readonly byRight: Map<string, Edge>} => {
  const byLeft = new Map<string, Edge>()
  const byRight = new Map<string, Edge>()
  for (const edge of edges) {
    if (!byLeft.has(seenAt(edge.left))) byLeft.set(seenAt(edge.left), edge)
    if (!byRight.has(seenAt(edge.right))) byRight.set(seenAt(edge.right), edge)
  }
  return {byLeft, byRight}
}

const mutualResidue = (input: CoverInput & {readonly byRight: ReadonlyMap<string, Edge>}): readonly Edge[] => {
  const refusedAt = new Set(input.solved.refused.map((refusal) => seenAt(refusal.node)))
  const leftover: Leftover = {
    left: (node) => refusedAt.has(seenAt(node)),
    right: (node) => !input.byRight.has(seenAt(node)),
  }
  return input.solved.refused.flatMap((refusal): readonly Edge[] => {
    const edge = readMutual({refusal, costs: input.costs, refuse: input.refuse, leftover, band: input.band})
    return edge === null ? [] : [edge]
  })
}

export const coverResidue = (input: CoverInput): Pairings => {
  const {solved, costs, refuse} = input
  const {byLeft, byRight} = readSeats(solved.edges)
  const paired = mutualResidue({...input, byRight})
  const carriable = input.carriable === undefined ? null : input.carriable(paired)
  for (const edge of paired) {
    byLeft.set(seenAt(edge.left), edge)
    byRight.set(seenAt(edge.right), edge)
  }
  const covers = new Map<string, Edge>()
  const joined: Edge[] = []
  const take = (made: Carried | null) => {
    if (made === null) return false
    covers.set(made.at, made.cover)
    joined.push(made.joined)
    return true
  }
  for (const right of costs.right) {
    if (byRight.has(seenAt(right))) continue
    const unit = input.units?.get(right.key)
    const seated = {held: byLeft, covers}
    take(coverJoin({leftover: right, lefts: true, unit, costs, refuse, seated, carriable}))
  }
  const refused: Refusal[] = []
  for (const refusal of solved.refused) {
    if (byLeft.has(seenAt(refusal.node))) continue
    const seated = {held: byRight, covers}
    const joinedIn =
      take(coverJoin({leftover: refusal.node, lefts: false, tried: refusal.tried, costs, refuse, seated, carriable})) ||
      take(absorbedInto({leftover: refusal.node, onto: input.absorbs?.(refusal.node) ?? null, seated}))
    if (!joinedIn) refused.push(refusal)
  }
  return {
    edges: [...[...solved.edges, ...paired].map((edge) => covers.get(sits(edge)) ?? edge), ...joined],
    refused,
  }
}

const NOTHING_STATED = ''

const APART = ' '

export type Unbuilt = {readonly node: Ref; readonly states: string}

const readText = (node: AnyNode): string => readPlacement(node)?.text ?? NOTHING_STATED

const textUnder = (node: AnyNode): string =>
  [readText(node), ...readChildren(node).map(textUnder)].filter((said) => said !== NOTHING_STATED).join(APART)

const statedUnder = (tree: Tree<AnyNode>): ReadonlyMap<string, string> =>
  new Map(Object.entries(tree.byKey).map(([key, node]) => [key, normaliseText(textUnder(node))]))

export const unbuiltLeftovers = (input: {
  readonly refused: readonly Refusal[]
  readonly left: Tree<AnyNode>
  readonly right: Tree<AnyNode>
}): readonly Unbuilt[] => {
  const stated = statedUnder(input.left)
  const rendered = normaliseText(textUnder(input.right.root))
  return input.refused.flatMap((refusal): readonly Unbuilt[] => {
    const states = stated.get(refusal.node.key) ?? NOTHING_STATED
    if (states === NOTHING_STATED || rendered.includes(states)) return []
    return [{node: refusal.node, states}]
  })
}

const ONLY_CHILD = 1

const wrapsOnlyIt = (input: {readonly nesting: Nesting; readonly wrapper: string; readonly held: string}): boolean =>
  input.nesting.wraps.has(input.wrapper) &&
  input.nesting.children.get(input.wrapper) === ONLY_CHILD &&
  input.nesting.parents.get(input.held) === input.wrapper

export const readCarriable = (input: {
  readonly edges: readonly Edge[]
  readonly lineage: {readonly left: Lineage; readonly right: Lineage}
  readonly wrapping: Nesting
  readonly inverts: Inverts
}): Carriable => {
  const leftAt = new Map<string, Ref>()
  const rightAt = new Map<string, Ref>()
  for (const edge of input.edges) {
    if (!leftAt.has(seenAt(edge.right))) leftAt.set(seenAt(edge.right), edge.left)
    if (!rightAt.has(seenAt(edge.left))) rightAt.set(seenAt(edge.left), edge.right)
  }
  return (carry) => {
    const inverted = input.inverts({left: carry.node.key, right: carry.partner.key})
    if (inverted !== null) return {carried: 'refused', reason: inverted}
    const seatedLeft = leftAt.get(seenAt(carry.partner))
    const over = seatedLeft ?? rightAt.get(seenAt(carry.partner))
    if (over === undefined) return {carried: 'unseated'}
    const refused = {
      carried: 'refused',
      reason: `${carry.node.key} is no part of ${over.key}, which ${carry.partner.key} is already paired to`,
    } as const
    if (seatedLeft === undefined)
      return sitsUnder({lineage: input.lineage.right, key: carry.node.key, over: over.key})
        ? {carried: 'joined', relation: 'contains'}
        : refused
    if (sitsUnder({lineage: input.lineage.left, key: carry.node.key, over: over.key}))
      return {carried: 'joined', relation: 'part-of'}
    if (wrapsOnlyIt({nesting: input.wrapping, wrapper: carry.node.key, held: over.key}))
      return {carried: 'joined', relation: 'contains'}
    return refused
  }
}

export type Uncarried = {readonly count: number; readonly examples: readonly string[]}

const UNCARRIED_SHOWN = 5

export const countUncarried = (input: {
  readonly leftovers: readonly Ref[]
  readonly costs: CostMatrix
  readonly carriable: Carriable
}): Uncarried => {
  const examples: string[] = []
  let count = NOTHING
  for (const node of input.leftovers)
    for (const partner of input.costs.of(node)) {
      const answer = input.carriable({node, partner})
      if (answer.carried !== 'refused') continue
      count += 1
      if (examples.length < UNCARRIED_SHOWN) examples.push(answer.reason)
    }
  return {count, examples}
}

export const carriableCosts = (input: {readonly costs: CostMatrix; readonly carriable: Carriable}): CostMatrix => ({
  ...input.costs,
  of: (node) => input.costs.of(node).filter((partner) => carries(input.carriable({node, partner}))),
})

export const edgeCoverStage = {
  name: 'minimum-weight-edge-cover',
  does: 'completes the optimal one-to-one assignment into an edge cover: two nodes the assignment left over pair with each other when each is the other best remaining candidate, the score beats both refusal prices and the pair separates from the nearest candidate on another page object, since a last remaining candidate is separated no better than it was before its rivals were taken, and a node still left over joins the pair its best candidate already decided instead of going unpaired, saying per row whether it contains that partner or is part of it; a design node the assignment refused for inverting ancestry and whose best candidate no longer reaches a pair is absorbed onto the partner its own parent settled on, which is a structural answer and carries the confidence of the pair it was carried by and a margin of nothing, because no candidate separated it',
  cites:
    'Padó and Lapata, Optimal Constituent Alignment with Edge Covers for Semantic Projection, ACL 2006:1161-1168; DeNero and Klein, The Complexity of Phrase Alignment Problems, ACL 2008:25-28; Molnar, A Heuristic Process for GUI Widget Matching, arXiv:1702.06968 (2017), the singleton heuristic counting matched widgets when it establishes uniqueness',
  use: coverResidue,
}
