import {COVER_ANCHOR, COVER_JOINED, type Ballot, type Edge, type EdgeRelation, type Score} from '../model/edge.js'
import {seenAt} from '../model/mapping.js'
import type {Ref} from '../model/ref.js'
import type {CostMatrix, Pairings, Refusal, RefusalPrice} from '../services/solver.js'
import {readConfidence, readMargin} from './solver.js'

export type CoverInput = {
  readonly solved: Pairings
  readonly costs: CostMatrix
  readonly refuse: RefusalPrice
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

const ballotsFor = (scored: readonly Scored[], chosen: Ref): Ballot[] =>
  scored.map((one) => ({candidate: one.partner, score: one.score, won: seenAt(one.partner) === seenAt(chosen)}))

const readSecond = (scored: readonly Scored[], chosen: Ref): number => {
  const [second = NOTHING] = scored
    .filter((one) => seenAt(one.partner) !== seenAt(chosen))
    .map((one) => one.score.total)
    .toSorted((one, other) => other - one)
  return second
}

const joinedEdge = (input: {
  readonly join: Join
  readonly left: Ref
  readonly right: Ref
  readonly relation: EdgeRelation
  readonly scored: readonly Scored[]
}): Edge => ({
  kind: input.join.anchor.kind,
  left: input.left,
  right: input.right,
  relation: input.relation,
  reason: {by: 'vote', ballots: ballotsFor(input.scored, input.join.chosen.partner)},
  confidence: readConfidence(input.join.chosen.score.total),
  margin: readMargin({
    best: input.join.chosen.score.total,
    second: readSecond(input.scored, input.join.chosen.partner),
  }),
  pinned: false,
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

export const coverResidue = (input: CoverInput): Pairings => {
  const {solved, costs, refuse} = input
  const byLeft = new Map<string, Edge>()
  const byRight = new Map<string, Edge>()
  for (const edge of solved.edges) {
    if (!byLeft.has(seenAt(edge.left))) byLeft.set(seenAt(edge.left), edge)
    if (!byRight.has(seenAt(edge.right))) byRight.set(seenAt(edge.right), edge)
  }
  const covers = new Map<string, Edge>()
  const joined: Edge[] = []
  const scoredAgainst = (node: Ref, lefts: boolean): readonly Scored[] =>
    costs.of(node).flatMap((partner): readonly Scored[] => {
      const score = lefts ? costs.at(partner, node) : costs.at(node, partner)
      const held = lefts ? byLeft : byRight
      return score === null || !held.has(seenAt(partner)) ? [] : [{partner, score}]
    })
  for (const right of costs.right) {
    if (byRight.has(seenAt(right))) continue
    const scored = scoredAgainst(right, true)
    const join = readJoin({scored, price: refuse(right), held: byLeft, covers})
    if (join === null) continue
    covers.set(sits(join.anchor), anchored(join.anchor, 'contains', join.id))
    joined.push(joinedEdge({join, left: join.chosen.partner, right, relation: 'contains', scored}))
  }
  const refused: Refusal[] = []
  for (const refusal of solved.refused) {
    const scored = scoredAgainst(refusal.node, false)
    const join = readJoin({scored, price: refuse(refusal.node), held: byRight, covers})
    if (join === null) {
      refused.push(refusal)
      continue
    }
    covers.set(sits(join.anchor), anchored(join.anchor, 'part-of', join.id))
    joined.push(joinedEdge({join, left: refusal.node, right: join.chosen.partner, relation: 'part-of', scored}))
  }
  return {edges: [...solved.edges.map((edge) => covers.get(sits(edge)) ?? edge), ...joined], refused}
}

export const edgeCoverStage = {
  name: 'minimum-weight-edge-cover',
  does: 'completes the optimal one-to-one assignment into an edge cover, so a node the assignment left over joins the pair its best candidate already decided instead of going unpaired, and says per row whether it contains that partner or is part of it',
  cites:
    'Padó and Lapata, Optimal Constituent Alignment with Edge Covers for Semantic Projection, ACL 2006:1161-1168; DeNero and Klein, The Complexity of Phrase Alignment Problems, ACL 2008:25-28',
  use: coverResidue,
}
