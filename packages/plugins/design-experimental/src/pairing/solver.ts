import {Effect} from 'effect'
import {linearSumAssignment} from 'linear-sum-assignment'
import {edgeModels, EdgeKindSchema, type Ballot, type Edge, type EdgeKind} from '../model/edge.js'
import type {Model, Ref} from '../model/ref.js'
import type {Answer} from '../model/tree.js'
import type {CostMatrix, RefusalPrice, Solver} from '../services/solver.js'

const UNASSIGNED = -1

const CERTAINTY = 1

export const readConfidence = (total: number): number => CERTAINTY - Math.exp(-Math.max(0, total))

export const readMargin = (input: {readonly best: number; readonly second: number}): number => {
  if (input.best <= 0) return 0
  return Math.max(0, CERTAINTY - Math.max(0, input.second) / input.best)
}

export const readEdgeKind = (left: Model, right: Model): EdgeKind | null =>
  EdgeKindSchema.options.find((kind) => edgeModels(kind).join('-') === `${left}-${right}`) ?? null

const readBallots = (input: {readonly costs: CostMatrix; readonly left: Ref; readonly chosen: Ref}): Ballot[] =>
  input.costs.right.flatMap((candidate) => {
    const score = input.costs.at(input.left, candidate)
    if (score === null) return []
    return [{candidate, score, won: candidate.key === input.chosen.key && candidate.model === input.chosen.model}]
  })

const buildMatrix = (input: {
  readonly costs: CostMatrix
  readonly refuse: RefusalPrice
  readonly blocked: number
}): Float64Array[] => {
  const {costs, refuse, blocked} = input
  const rows = costs.left.length
  const columns = costs.right.length
  const matrix = Array.from({length: rows + columns}, () => new Float64Array(rows + columns).fill(blocked))
  for (const [row, left] of costs.left.entries()) {
    const cells = matrix[row]
    if (cells === undefined) continue
    for (const [column, right] of costs.right.entries()) {
      const score = costs.at(left, right)
      if (score !== null) cells[column] = -score.total
    }
    cells[columns + row] = -refuse(left)
  }
  for (const [column, right] of costs.right.entries()) {
    const cells = matrix[rows + column]
    if (cells === undefined) continue
    cells[column] = -refuse(right)
    for (let row = 0; row < rows; row += 1) cells[columns + row] = 0
  }
  return matrix
}

const readBlocked = (input: {readonly costs: CostMatrix; readonly refuse: RefusalPrice}): number => {
  const worst = [...input.costs.left, ...input.costs.right]
    .map(input.refuse)
    .reduce((most, price) => Math.max(most, Math.abs(price)), 0)
  const loudest = input.costs.left.reduce(
    (most, left) =>
      input.costs.right.reduce((inner, right) => {
        const score = input.costs.at(left, right)
        return score === null ? inner : Math.max(inner, Math.abs(score.total))
      }, most),
    0,
  )
  return worst + worst + loudest + CERTAINTY
}

export const assignmentSolver: Solver = (input) =>
  Effect.sync((): Answer<readonly Edge[]> => {
    const {costs} = input
    const [anyLeft] = costs.left
    const [anyRight] = costs.right
    if (anyLeft === undefined || anyRight === undefined) return {value: [], complete: true, pending: []}
    const kind = readEdgeKind(anyLeft.model, anyRight.model)
    if (kind === null) return {value: [], complete: true, pending: []}
    const matrix = buildMatrix({costs, refuse: input.refuse, blocked: readBlocked({costs, refuse: input.refuse})})
    const assigned = linearSumAssignment(matrix, {maximaze: false}).rowAssignments
    const edges = costs.left.flatMap((left, row): readonly Edge[] => {
      const column = assigned[row] ?? UNASSIGNED
      const right = column >= 0 && column < costs.right.length ? costs.right[column] : undefined
      const score = right === undefined ? null : costs.at(left, right)
      if (right === undefined || score === null) return []
      const ballots = readBallots({costs, left, chosen: right})
      const [second = 0] = ballots
        .filter((ballot) => !ballot.won)
        .map((ballot) => ballot.score.total)
        .toSorted((first, next) => next - first)
      return [
        {
          kind,
          left,
          right,
          cardinality: 'one',
          reason: {by: 'vote', ballots},
          confidence: readConfidence(score.total),
          margin: readMargin({best: score.total, second}),
          pinned: false,
          moved: null,
        },
      ]
    })
    return {value: edges, complete: true, pending: []}
  })
