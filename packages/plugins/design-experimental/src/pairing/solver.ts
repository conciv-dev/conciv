import {Clock, Effect} from 'effect'
import type {Answer} from '../model/tree.js'
import type {Model, Ref} from '../model/ref.js'
import {linearSumAssignment} from 'linear-sum-assignment'
import type {CostMatrix, Differs, Pairings, Refusal, RefusalPrice, Solver} from '../services/solver.js'
import {
  type Ballot,
  type Edge,
  type EdgeKind,
  EdgeKindSchema,
  edgeModels,
  type Score,
  type Separation,
} from '../model/edge.js'

const UNASSIGNED = -1

const CERTAINTY = 1

const NOTHING = 0

const NOTHING_TRIED: readonly Ballot[] = []

export const readConfidence = (total: number): number => CERTAINTY - Math.exp(-Math.max(0, total))

export const readMargin = (input: {readonly best: number; readonly second: number}): number =>
  input.best <= NOTHING ? NOTHING : CERTAINTY - input.second / input.best

export const readEdgeKind = (left: Model, right: Model): EdgeKind | null =>
  EdgeKindSchema.options.find((kind) => edgeModels(kind).join('-') === `${left}-${right}`) ?? null

const address = (node: Ref) => `${node.model}:${node.key}`

type Column = {readonly column: number; readonly node: Ref}

type Candidate = Column & {readonly score: Score}

type Seat = {readonly node: Ref; readonly candidates: readonly Candidate[]}

type Block = {readonly seats: readonly Seat[]; readonly columns: readonly Column[]}

const readSeats = (costs: CostMatrix): readonly Seat[] => {
  const readColumn = new Map(costs.right.map((right, column) => [address(right), column]))
  return costs.left.map((node) => ({
    node,
    candidates: costs.of(node).flatMap((right): readonly Candidate[] => {
      const column = readColumn.get(address(right))
      const score = column === undefined ? null : costs.at(node, right)
      if (column === undefined || score === null) return []
      return [{column, node: right, score}]
    }),
  }))
}

const readRoot = (parent: number[], of: number): number => {
  let root = of
  while (parent[root] !== root) root = parent[root] ?? root
  return root
}

const joinSeats = (seats: readonly Seat[], width: number): number[] => {
  const parent = Array.from({length: seats.length + width}, (unused, at) => at)
  for (const [row, seat] of seats.entries())
    for (const candidate of seat.candidates) {
      const root = readRoot(parent, row)
      const other = readRoot(parent, seats.length + candidate.column)
      if (root !== other) parent[other] = root
    }
  return parent
}

const readBlocks = (seats: readonly Seat[], width: number): readonly Block[] => {
  const parent = joinSeats(seats, width)
  const grouped = new Map<number, {seats: Seat[]; columns: Column[]}>()
  const groupAt = (root: number): {seats: Seat[]; columns: Column[]} => {
    const found = grouped.get(root)
    if (found !== undefined) return found
    const made: {seats: Seat[]; columns: Column[]} = {seats: [], columns: []}
    grouped.set(root, made)
    return made
  }
  for (const [row, seat] of seats.entries()) groupAt(readRoot(parent, row)).seats.push(seat)
  const taken = new Set<number>()
  for (const seat of seats)
    for (const candidate of seat.candidates)
      if (!taken.has(candidate.column)) {
        taken.add(candidate.column)
        groupAt(readRoot(parent, seats.length + candidate.column)).columns.push(candidate)
      }
  return [...grouped.values()]
}

const readBallots = (candidates: readonly Candidate[], chosen: Ref | null): Ballot[] =>
  candidates.map((candidate) => ({
    candidate: candidate.node,
    score: candidate.score,
    chosen: chosen !== null && address(candidate.node) === address(chosen),
  }))

type BlockInput = {
  readonly block: Block
  readonly refuse: RefusalPrice
  readonly blocked: number
}

const buildMatrix = (input: BlockInput): Float64Array[] => {
  const {block, refuse, blocked} = input
  const rows = block.seats.length
  const columns = block.columns.length
  const localColumn = new Map(block.columns.map((taken, at) => [taken.column, at]))
  const matrix = Array.from({length: rows + columns}, () => new Float64Array(rows + columns).fill(blocked))
  for (const [row, seat] of block.seats.entries()) {
    const cells = matrix[row]
    if (cells === undefined) continue
    for (const candidate of seat.candidates) {
      const at = localColumn.get(candidate.column)
      if (at !== undefined) cells[at] = -candidate.score.total
    }
    cells[columns + row] = -refuse(seat.node)
  }
  for (const [column, taken] of block.columns.entries()) {
    const cells = matrix[rows + column]
    if (cells === undefined) continue
    cells[column] = -refuse(taken.node)
    for (let row = 0; row < rows; row += 1) cells[columns + row] = 0
  }
  return matrix
}

const readBlocked = (input: {
  readonly costs: CostMatrix
  readonly seats: readonly Seat[]
  readonly refuse: RefusalPrice
}): number => {
  const worst = [...input.costs.left, ...input.costs.right]
    .map(input.refuse)
    .reduce((most, price) => Math.max(most, Math.abs(price)), NOTHING)
  const loudest = input.seats.reduce(
    (most, seat) =>
      seat.candidates.reduce((inner, candidate) => Math.max(inner, Math.abs(candidate.score.total)), most),
    NOTHING,
  )
  return worst + worst + loudest + CERTAINTY
}

type Contest = {
  readonly ballots: readonly Ballot[]
  readonly right: Ref
  readonly total: number
  readonly differs: Differs
}

export const readRivalry = (input: {readonly rivalled: boolean; readonly kin: boolean}): Separation =>
  input.rivalled ? 'rivalled' : input.kin ? 'ambiguous' : 'unobserved'

export const readSeparation = (input: Contest) => {
  let runnerUp: number | undefined
  let kin = false
  let count = NOTHING
  let mean = NOTHING
  let squaredDeviations = NOTHING
  for (const {candidate, score, chosen} of input.ballots) {
    count += 1
    const delta = score.total - mean
    mean += delta / count
    squaredDeviations += delta * (score.total - mean)
    if (chosen) continue
    if (!input.differs(candidate, input.right)) kin = kin || candidate.key !== input.right.key
    else if (runnerUp === undefined || score.total > runnerUp) runnerUp = score.total
  }
  const second = runnerUp ?? NOTHING
  const spread = count === NOTHING ? NOTHING : Math.sqrt(squaredDeviations / count)
  return {
    margin: readMargin({best: input.total, second}),
    eccentricity: spread > NOTHING ? (input.total - second) / spread : NOTHING,
    separation: readRivalry({rivalled: runnerUp !== undefined, kin}),
  }
}

export const bestBallot = (tried: readonly Ballot[]) =>
  tried.reduce<Ballot | undefined>(
    (best, ballot) => (best === undefined || ballot.score.total > best.score.total ? ballot : best),
    undefined,
  )

export const readContests = (
  edges: readonly Edge[],
  separation?: {readonly differs: Differs; readonly margin: number},
) => {
  const held = new Map<string, Edge>()
  for (const edge of edges) {
    const key = address(edge.right)
    if (!held.has(key)) held.set(key, edge)
  }
  return (refusal: Refusal): Refusal => {
    if (!['unjoined', 'contested', 'priced-out'].includes(refusal.why)) return refusal
    const best = bestBallot(refusal.tried)
    if (best === undefined) return refusal
    const top = best.score.total
    const rivals = refusal.tried.filter((ballot) => ballot.score.total === top)
    if (!rivals.some(({candidate}) => held.has(address(candidate)))) return refusal
    if (separation !== undefined && rivals.length === 1) {
      const next = bestBallot(refusal.tried.filter(({candidate}) => separation.differs(candidate, best.candidate)))
      if (next !== undefined && readMargin({best: top, second: next.score.total}) < separation.margin) rivals.push(next)
    }
    const contestedBy = rivals.flatMap(({candidate}) => {
      const edge = held.get(address(candidate))
      return edge === undefined ? [] : [{candidateKey: candidate.key, leftKey: edge.left.key, reason: edge.reason.by}]
    })
    return {...refusal, why: 'contested', contestedBy}
  }
}

export const readUnassigned = (input: {
  readonly edges: readonly Edge[]
  readonly unassigned: readonly Pick<Refusal, 'node' | 'tried'>[]
  readonly differs: Differs
  readonly refuse?: RefusalPrice
}): readonly Refusal[] => {
  const explain = readContests(input.edges)
  return input.unassigned.map(({node, tried}): Refusal => {
    const best = bestBallot(tried)
    if (best === undefined) return {node, tried, unseparated: null, why: 'unscored'}
    const {eccentricity} = readSeparation({
      ballots: tried,
      right: best.candidate,
      total: best.score.total,
      differs: input.differs,
    })
    const refusal = explain({node, tried, eccentricity, unseparated: null, why: 'unjoined'})
    if (refusal.why !== 'unjoined' || input.refuse === undefined) return refusal
    const left = input.refuse(node)
    const right = input.refuse(best.candidate)
    const gain = best.score.total - (left + right)
    if (gain > NOTHING) return refusal
    return {
      ...refusal,
      why: 'priced-out',
      prices: {candidateKey: best.candidate.key, score: best.score.total, left, right, gain},
    }
  })
}

export const refusedEveryLeft = (costs: CostMatrix): Pairings => ({
  edges: [],
  refused: readUnassigned({
    edges: [],
    unassigned: costs.left.map((node) => ({node, tried: NOTHING_TRIED})),
    differs: costs.differs,
  }),
})

export const readVoted = (input: Contest & {readonly kind: EdgeKind; readonly left: Ref}): Edge => ({
  kind: input.kind,
  left: input.left,
  right: input.right,
  relation: 'equivalent',
  reason: {by: 'vote', ballots: [...input.ballots]},
  confidence: readConfidence(input.total),
  ...readSeparation(input),
  moved: null,
})

const readEdge = (input: {
  readonly seat: Seat
  readonly chosen: Candidate
  readonly kind: EdgeKind
  readonly differs: Differs
}): Edge =>
  readVoted({
    kind: input.kind,
    left: input.seat.node,
    right: input.chosen.node,
    total: input.chosen.score.total,
    ballots: readBallots(input.seat.candidates, input.chosen.node),
    differs: input.differs,
  })

const SMALLEST_EXPONENT = Math.log2(Number.MIN_VALUE)

const exactUnits = (cost: number) => {
  let value = cost
  let exponent = 0
  while (Number.isFinite(value) && !Number.isInteger(value)) {
    value *= 2
    exponent -= 1
  }
  return BigInt(value) << BigInt(exponent - SMALLEST_EXPONENT)
}

type Match = {readonly seat: Seat; readonly candidate: Candidate}

type Path = {readonly seat: Seat; readonly gain: bigint; readonly replacements: readonly Match[]}

const readAugmentingPath = (chosen: ReadonlyMap<Seat, Candidate>, input: BlockInput): readonly Match[] | null => {
  const held = new Map([...chosen].map(([seat, candidate]) => [candidate.column, {seat, candidate}]))
  const queue: Path[] = input.block.seats
    .filter((seat) => !chosen.has(seat))
    .map((seat) => ({seat, gain: -exactUnits(input.refuse(seat.node)), replacements: []}))
  const best = new Map(queue.map(({seat, gain}) => [seat, gain]))
  const extend = ({seat, gain, replacements}: Path) => {
    for (const candidate of seat.candidates) {
      if (candidate.score.total < input.refuse(seat.node) + input.refuse(candidate.node)) continue
      const owner = held.get(candidate.column)
      const before = owner?.candidate.score.total ?? input.refuse(candidate.node)
      const change = gain + exactUnits(candidate.score.total) - exactUnits(before)
      if (owner === undefined) {
        if (change === 0n) return [...replacements, {seat, candidate}]
        continue
      }
      const previous = best.get(owner.seat)
      if (previous !== undefined && change <= previous) continue
      if (replacements.some((match) => match.seat === owner.seat)) continue
      best.set(owner.seat, change)
      queue.push({seat: owner.seat, gain: change, replacements: [...replacements, {seat, candidate}]})
    }
    return null
  }
  for (const path of queue) {
    if (path.gain !== best.get(path.seat)) continue
    const matches = extend(path)
    if (matches !== null) return matches
  }
  return null
}

const assignMostPairs = (input: BlockInput) => {
  const {block} = input
  const {rowAssignments} = linearSumAssignment(buildMatrix(input), {maximaze: false})
  const chosen = new Map<Seat, Candidate>()
  for (const [row, seat] of block.seats.entries()) {
    const taken = block.columns[rowAssignments[row] ?? UNASSIGNED]
    const match = seat.candidates.find((candidate) => candidate.column === taken?.column)
    if (match !== undefined) chosen.set(seat, match)
  }
  while (chosen.size < Math.min(block.seats.length, block.columns.length)) {
    const path = readAugmentingPath(chosen, input)
    if (path === null) break
    for (const {seat, candidate} of path) chosen.set(seat, candidate)
  }
  return chosen
}

const solveBlock = (
  input: BlockInput & {
    readonly kind: EdgeKind
    readonly differs: Differs
  },
): Pairings => {
  const {block} = input
  const assigned = assignMostPairs(input)
  const edges: Edge[] = []
  const unassigned: Pick<Refusal, 'node' | 'tried'>[] = []
  for (const seat of block.seats) {
    const chosen = assigned.get(seat)
    if (chosen === undefined) unassigned.push({node: seat.node, tried: readBallots(seat.candidates, null)})
    else edges.push(readEdge({seat, chosen, kind: input.kind, differs: input.differs}))
  }
  return {edges, refused: readUnassigned({edges, unassigned, differs: input.differs, refuse: input.refuse})}
}

export const assignmentSolver: Solver = (input) =>
  Effect.gen(function* solve() {
    const {costs} = input
    const [anyLeft] = costs.left
    const [anyRight] = costs.right
    const nothing: Pairings = {edges: [], refused: []}
    if (anyLeft === undefined) return {value: nothing, complete: true, pending: []} satisfies Answer<Pairings>
    if (anyRight === undefined)
      return {value: refusedEveryLeft(costs), complete: true, pending: []} satisfies Answer<Pairings>
    const kind = readEdgeKind(anyLeft.model, anyRight.model)
    if (kind === null) return {value: nothing, complete: true, pending: []} satisfies Answer<Pairings>
    const seats = readSeats(costs)
    const blocked = readBlocked({costs, seats, refuse: input.refuse})
    const startedAt = yield* Clock.currentTimeMillis
    const edges: Edge[] = []
    const refused: Refusal[] = []
    const pending: Ref[] = []
    for (const block of readBlocks(seats, costs.right.length)) {
      const now = yield* Clock.currentTimeMillis
      if (now - startedAt >= input.deadline.ms) {
        pending.push(...block.seats.map((seat) => seat.node))
        continue
      }
      const solved = solveBlock({block, refuse: input.refuse, blocked, kind, differs: costs.differs})
      edges.push(...solved.edges)
      refused.push(...solved.refused)
    }
    return {value: {edges, refused}, complete: pending.length === NOTHING, pending} satisfies Answer<Pairings>
  })
