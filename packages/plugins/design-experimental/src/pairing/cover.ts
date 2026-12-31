import {normaliseText} from './text.js'
import type {Ref} from '../model/ref.js'
import type {Tree} from '../model/tree.js'
import type {Nesting} from './wrappers.js'
import type {AnyNode} from '../model/nodes.js'
import {type Band, seenAt} from '../model/mapping.js'
import {readChildren, readPlacement} from './placement.js'
import {type Lineage, readInverts, sitsUnder} from './settled.js'
import {readConfidence, readEdgeKind, readMargin, readRivalry, readSeparation, readVoted} from './solver.js'
import type {Absorbs, CostMatrix, Differs, Inverts, Pairings, Refusal, RefusalPrice} from '../services/solver.js'
import {
  anchorsItsPair,
  COVER_ANCHOR,
  COVER_JOINED,
  type Edge,
  type EdgeRelation,
  type Score,
  type Separation,
} from '../model/edge.js'

export type Carry = {readonly node: Ref; readonly partner: Ref}

export type Carries =
  | {readonly carried: 'unseated'}
  | {readonly carried: 'joined'; readonly relation: EdgeRelation}
  | {readonly carried: 'refused'; readonly reason: string}

const carries = (answer: Carries): boolean => answer.carried !== 'refused'

export type Carriable = (carry: Carry) => Carries

export type CarriableWith = (also: readonly Edge[]) => Carriable

export type ExpandsIntoOne = (node: Ref) => boolean

export type CoverInput = {
  readonly solved: Pairings
  readonly units?: ReadonlyMap<string, string>
  readonly expandsIntoOne?: ExpandsIntoOne
  readonly costs: CostMatrix
  readonly refuse: RefusalPrice
  readonly carriable?: CarriableWith
  readonly under?: (node: Ref) => number
  readonly encloses?: (over: Ref, node: Ref) => boolean
  readonly above?: (over: Ref, node: Ref) => boolean
  readonly absorbs?: Absorbs
  readonly parentSupport?: (edges: readonly Edge[]) => (left: Ref, right: Ref) => number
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
}): {readonly second: number; readonly separation: Separation} => {
  const [second] = input.scored
    .filter((one) => input.differs(one.partner, input.chosen))
    .map((one) => one.score.total)
    .toSorted((one, other) => other - one)
  const kin = input.scored.some(
    (one) => one.partner.key !== input.chosen.key && !input.differs(one.partner, input.chosen),
  )
  return second === undefined
    ? {second: NOTHING, separation: readRivalry({rivalled: false, kin})}
    : {second, separation: readRivalry({rivalled: true, kin})}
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
}): Edge => {
  const against = readSecond({scored: input.scored, chosen: input.join.chosen.partner, differs: input.differs})
  return {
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
    margin: readMargin({best: input.join.chosen.score.total, second: against.second}),
    separation: against.separation,
    moved: null,
    cover: {id: input.join.id, level: COVER_JOINED},
  }
}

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

type Leftover = {
  readonly left: (node: Ref) => boolean
  readonly right: (node: Ref) => boolean
  readonly keeps: (carry: Carry) => boolean
  readonly encloses: (over: Ref, node: Ref) => boolean
  readonly above: (over: Ref, node: Ref) => boolean
}

type Mutual = {readonly edge: Edge; readonly shortfall: number}

const contestedShortfall = (input: {
  readonly shortfall: number
  readonly total: number
  readonly ballots: Refusal['tried']
  readonly free: (node: Ref) => boolean
  readonly contenders: readonly Scored[]
  readonly back: Scored
}) =>
  input.shortfall >= NOTHING &&
  (input.ballots.some(
    (ballot) => !ballot.chosen && input.free(ballot.candidate) && ballot.score.total >= input.total,
  ) ||
    input.contenders.some((other) => other !== input.back && other.score.total >= input.total))

const readMutual = (input: {
  readonly refusal: Refusal
  readonly costs: CostMatrix
  readonly refuse: RefusalPrice
  readonly leftover: Leftover
  readonly band: Band | undefined
}): Mutual | null => {
  const {refusal, costs, refuse, leftover} = input
  const takesInstead = (node: Ref, within: (other: Ref) => boolean) =>
    costs
      .of(node)
      .some(
        (other) => leftover.right(other) && within(other) && (costs.at(node, other)?.total ?? NOTHING) > refuse(other),
      )
  const wantedByAnAncestor = (partner: Ref) =>
    scoredAgainst({node: partner, lefts: true, among: leftover.left, costs}).some(
      (other) =>
        leftover.encloses(other.partner, refusal.node) &&
        other.score.total > refuse(partner) &&
        !takesInstead(other.partner, (over) => leftover.above(over, partner)),
    )
  const stepsDown = (partner: Ref) =>
    takesInstead(
      refusal.node,
      (under) => leftover.above(partner, under) && leftover.keeps({node: refusal.node, partner: under}),
    ) && wantedByAnAncestor(partner)
  const free = (partner: Ref) =>
    leftover.right(partner) && leftover.keeps({node: refusal.node, partner}) && !stepsDown(partner)
  const chosen = readBest(scoredAgainst({node: refusal.node, lefts: false, among: free, costs}))
  if (chosen === null || chosen.score.total <= refuse(chosen.partner)) return null
  const stepsAside = (over: Ref) =>
    leftover.encloses(over, refusal.node) && takesInstead(over, (other) => leftover.above(other, chosen.partner))
  const eligible = (node: Ref) =>
    leftover.left(node) &&
    !stepsAside(node) &&
    costs.of(node).some((candidate) => seenAt(candidate) === seenAt(chosen.partner))
  const contenders = scoredAgainst({node: chosen.partner, lefts: true, among: eligible, costs})
  const back = readBest(contenders)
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
  const shortfall = refuse(refusal.node) - chosen.score.total
  if (contestedShortfall({shortfall, total: chosen.score.total, ballots, free, contenders, back})) return null
  return {edge: {...voted, reason: {by: 'residue', ballots}}, shortfall}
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

const deepestFirst = (refused: readonly Refusal[], under: CoverInput['under']): readonly Refusal[] =>
  under === undefined
    ? refused
    : refused.toSorted((one, other) => under(other.node) - under(one.node) || (one.node.key < other.node.key ? -1 : 1))

const mutualResidue = (input: CoverInput & {readonly byRight: ReadonlyMap<string, Edge>}) => {
  const pending: Mutual[] = []
  const paired: Edge[] = []
  const refusedAt = new Set(input.solved.refused.map((refusal) => seenAt(refusal.node)))
  const decided = new Set<string>()
  const taken = new Set<string>()
  const order = deepestFirst(input.solved.refused, input.under)
  let keeps: Carriable | null = input.carriable?.(paired) ?? null
  const leftover: Leftover = {
    left: (node) => refusedAt.has(seenAt(node)) && !decided.has(seenAt(node)),
    right: (node) => !input.byRight.has(seenAt(node)) && !taken.has(seenAt(node)),
    keeps: (carry) => keeps === null || carries(keeps(carry)),
    encloses: (over, node) => input.encloses?.(over, node) ?? false,
    above: (over, node) => input.above?.(over, node) ?? false,
  }
  const round = (): number => {
    let settled = NOTHING
    for (const refusal of order) {
      if (decided.has(seenAt(refusal.node))) continue
      const pair = readMutual({refusal, costs: input.costs, refuse: input.refuse, leftover, band: input.band})
      if (pair === null) continue
      decided.add(seenAt(refusal.node))
      settled += 1
      if (pair.shortfall < NOTHING) {
        taken.add(seenAt(pair.edge.right))
        paired.push(pair.edge)
        keeps = input.carriable?.(paired) ?? null
      } else pending.push(pair)
    }
    return settled
  }
  let settled = round()
  while (settled > NOTHING) settled = round()
  return {paired, pending}
}

const seatWithParentSupport = (input: {
  readonly anchors: readonly Edge[]
  readonly pending: readonly Mutual[]
  readonly parentSupport: CoverInput['parentSupport']
  readonly edges: Edge[]
  readonly refused: readonly Refusal[]
}): Pairings => {
  const {anchors, pending, parentSupport, edges, refused} = input
  if (parentSupport === undefined || pending.length === NOTHING) return {edges, refused}
  const support = parentSupport(anchors)
  const held = readSeats(edges)
  const credits = new Map<string, number>()
  for (const {edge, shortfall} of pending) {
    if (held.byLeft.has(seenAt(edge.left)) || held.byRight.has(seenAt(edge.right))) continue
    const credit = support(edge.left, edge.right)
    if (credit <= shortfall) {
      credits.set(seenAt(edge.left), credit)
      continue
    }
    edges.push(edge)
    held.byLeft.set(seenAt(edge.left), edge)
    held.byRight.set(seenAt(edge.right), edge)
  }
  const remaining = refused.flatMap((entry) => {
    const key = seenAt(entry.node)
    if (held.byLeft.has(key)) return []
    const parentCredit = credits.get(key)
    if (parentCredit === undefined || entry.prices === undefined) return [entry]
    return [{...entry, prices: {...entry.prices, parentCredit}}]
  })
  return {edges, refused: remaining}
}

const ONE_PART = 1

const heldByItsOwnPart = (input: CoverInput): Pairings => {
  const {expandsIntoOne, encloses} = input
  if (expandsIntoOne === undefined || encloses === undefined) return input.solved
  const anchors: Edge[] = []
  const parts = new Map<string, Edge>()
  const refused = input.solved.refused.filter((refusal) => {
    if (!expandsIntoOne(refusal.node)) return true
    const inside = input.solved.edges.filter((edge) => encloses(refusal.node, edge.left))
    const [part] = inside
    if (part === undefined || inside.length !== ONE_PART) return true
    if (part.cover !== undefined || input.units?.get(part.right.key) !== undefined) return true
    const id = seenAt(part.right)
    anchors.push({
      kind: part.kind,
      left: refusal.node,
      right: part.right,
      relation: 'contains',
      reason: {by: 'carried', from: part.left},
      confidence: part.confidence,
      margin: part.margin,
      moved: null,
      cover: {id, level: COVER_ANCHOR},
    })
    parts.set(sits(part), {...part, relation: 'part-of', cover: {id, level: COVER_JOINED}})
    return false
  })
  return {edges: [...anchors, ...input.solved.edges.map((edge) => parts.get(sits(edge)) ?? edge)], refused}
}

export const coverResidue = (input: CoverInput): Pairings => {
  const solved = heldByItsOwnPart(input)
  const {costs, refuse} = input
  const {byLeft, byRight} = readSeats(solved.edges)
  const {paired, pending} = mutualResidue({...input, solved, byRight})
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
  const anchors = [...solved.edges, ...paired]
  const edges = [...anchors.map((edge) => covers.get(sits(edge)) ?? edge), ...joined]
  return seatWithParentSupport({anchors, pending, parentSupport: input.parentSupport, edges, refused})
}

const NOTHING_STATED = ''

const APART = ' '

export type Unbuilt = {readonly node: Ref; readonly states: string}

const textUnder = (node: AnyNode): readonly string[] => {
  const text = normaliseText(readPlacement(node)?.text ?? NOTHING_STATED)
  return [...(text === NOTHING_STATED ? [] : [text]), ...readChildren(node).flatMap(textUnder)]
}

export type Unwitnessed = {readonly edge: Edge; readonly states: string}

export const unwitnessedPairs = (input: {
  readonly edges: readonly Edge[]
  readonly left: Tree<AnyNode>
  readonly right: Tree<AnyNode>
}): readonly Unwitnessed[] => {
  const read = new Set<string>()
  return input.edges.flatMap((edge): readonly Unwitnessed[] => {
    if (edge.separation === undefined || edge.separation === 'rivalled' || !anchorsItsPair(edge)) return []
    if (read.has(seenAt(edge.left))) return []
    read.add(seenAt(edge.left))
    const node = input.left.byKey[edge.left.key]
    const seat = input.right.byKey[edge.right.key]
    if (node === undefined || seat === undefined) return []
    const states = textUnder(node)
    if (states.length === NOTHING || textUnder(seat).length > NOTHING) return []
    return [{edge, states: states.join(APART)}]
  })
}

export const unbuiltLeftovers = (input: {
  readonly refused: readonly Refusal[]
  readonly left: Tree<AnyNode>
  readonly right: Tree<AnyNode>
}): readonly Unbuilt[] => {
  const rendered = textUnder(input.right.root).join(APART)
  return input.refused.flatMap((refusal): readonly Unbuilt[] => {
    const node = input.left.byKey[refusal.node.key]
    if (node === undefined) return []
    const states = textUnder(node)
    if (states.length === NOTHING || states.some((text) => rendered.includes(text))) return []
    return [{node: refusal.node, states: states.join(APART)}]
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
  const reverse = readInverts({
    left: input.lineage.right,
    right: input.lineage.left,
    edges: input.edges.map(({left, right}) => ({left: right, right: left})),
  })
  const inversion = ({node, partner}: Carry, unseated: boolean) => {
    if (node.model !== 'fom') return null
    const left = node.key
    const right = partner.key
    return input.inverts({left, right}) ?? (unseated ? reverse({left: right, right: left}) : null)
  }
  return (carry) => {
    const seatedLeft = leftAt.get(seenAt(carry.partner))
    const over = seatedLeft ?? rightAt.get(seenAt(carry.partner))
    const inverted = inversion(carry, over === undefined)
    if (inverted !== null) return {carried: 'refused', reason: inverted}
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
  does: 'a design node that stands for a node of its own, and whose expansion is one part, holds the element that part took, with the part joined under it, so a node and its own expansion never bid against each other for one element. It then completes the assignment with mutual best matches that beat both refusal prices and separate from other page objects on the original ballots. It takes them in rounds, each round deciding against the page objects still free and the design nodes still unseated, so a node whose best candidate another node mutually won is asked again about what is left rather than carried onto that winner, and a design node whose own ancestor wants the same page object steps into it when that ancestor has a free page object above it to take instead, which keeps a design frame and the frame inside it on the two elements that draw them, and leaves that page object to the ancestor instead when the ancestor has nothing above it to take and the node itself has a free page object under it, so a frame root is not outbid for the element it draws by its own child. Leftovers can join an existing pair by containment. An inverted design node with no such join can share its parent’s partner at zero margin. A unique mutual winner still free on both sides can count a newly paired parent toward the design refusal price.',
  cites:
    'Padó and Lapata, Optimal Constituent Alignment with Edge Covers for Semantic Projection, ACL 2006:1161-1168; DeNero and Klein, The Complexity of Phrase Alignment Problems, ACL 2008:25-28; Molnar, A Heuristic Process for GUI Widget Matching, arXiv:1702.06968 (2017), the singleton heuristic counting matched widgets when it establishes uniqueness',
  use: coverResidue,
}
