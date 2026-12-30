import {Effect} from 'effect'
import type {Ref} from '../model/ref.js'
import type {Answer} from '../model/tree.js'
import type {Ballot, Edge, EdgeKind} from '../model/edge.js'
import {readEdgeKind, readUnassigned, readVoted, refusedEveryLeft} from './solver.js'
import type {CostMatrix, Differs, Pairings, Refusal, RefusalPrice, Solver} from '../services/solver.js'

const address = (node: Ref) => `${node.model}:${node.key}`

type Offer = {readonly left: Ref; readonly right: Ref; readonly total: number}

type Asked = {readonly offers: readonly Offer[]; readonly ballots: ReadonlyMap<string, readonly Ballot[]>}

const readOffers = (costs: CostMatrix): Asked => {
  const known = new Set(costs.right.map(address))
  const ballots = new Map<string, readonly Ballot[]>()
  const offers: Offer[] = []
  for (const left of costs.left) {
    const tried = costs.of(left).flatMap((right): readonly Ballot[] => {
      const score = known.has(address(right)) ? costs.at(left, right) : null
      if (score === null) return []
      offers.push({left, right, total: score.total})
      return [{candidate: right, score, chosen: false}]
    })
    ballots.set(address(left), tried)
  }
  return {offers, ballots}
}

const nearestFirst = (offers: readonly Offer[]): readonly Offer[] =>
  offers.toSorted(
    (one, other) =>
      other.total - one.total ||
      (address(one.left) < address(other.left) ? -1 : 1) ||
      (address(one.right) < address(other.right) ? -1 : 1),
  )

const takeGreedily = (input: {
  readonly offers: readonly Offer[]
  readonly refuse: RefusalPrice
}): ReadonlyMap<string, Offer> => {
  const takenLeft = new Set<string>()
  const takenRight = new Set<string>()
  const chosen = new Map<string, Offer>()
  for (const offer of nearestFirst(input.offers)) {
    const free = !takenLeft.has(address(offer.left)) && !takenRight.has(address(offer.right))
    if (!free || offer.total <= input.refuse(offer.left)) continue
    takenLeft.add(address(offer.left))
    takenRight.add(address(offer.right))
    chosen.set(address(offer.left), offer)
  }
  return chosen
}

const readEdge = (input: {
  readonly kind: EdgeKind
  readonly left: Ref
  readonly won: Offer
  readonly tried: readonly Ballot[]
  readonly differs: Differs
}): Edge =>
  readVoted({
    kind: input.kind,
    left: input.left,
    right: input.won.right,
    total: input.won.total,
    ballots: input.tried.map((ballot) => ({
      ...ballot,
      chosen: address(ballot.candidate) === address(input.won.right),
    })),
    differs: input.differs,
  })

const readPairings = (input: {readonly costs: CostMatrix; readonly kind: EdgeKind; readonly refuse: RefusalPrice}) => {
  const asked = readOffers(input.costs)
  const chosen = takeGreedily({offers: asked.offers, refuse: input.refuse})
  const edges: Edge[] = []
  const unassigned: Pick<Refusal, 'node' | 'tried'>[] = []
  for (const left of input.costs.left) {
    const tried = asked.ballots.get(address(left)) ?? []
    const won = chosen.get(address(left))
    if (won === undefined) unassigned.push({node: left, tried})
    else edges.push(readEdge({kind: input.kind, left, won, tried, differs: input.costs.differs}))
  }
  return {edges, refused: readUnassigned({edges, unassigned, differs: input.costs.differs})} satisfies Pairings
}

export const greedySolver: Solver = (input) =>
  Effect.sync((): Answer<Pairings> => {
    const {costs} = input
    const [anyLeft] = costs.left
    const [anyRight] = costs.right
    const nothing: Pairings = {edges: [], refused: []}
    if (anyLeft === undefined) return {value: nothing, complete: true, pending: []}
    if (anyRight === undefined) return {value: refusedEveryLeft(costs), complete: true, pending: []}
    const kind = readEdgeKind(anyLeft.model, anyRight.model)
    if (kind === null) return {value: nothing, complete: true, pending: []}
    return {value: readPairings({costs, kind, refuse: input.refuse}), complete: true, pending: []}
  })
