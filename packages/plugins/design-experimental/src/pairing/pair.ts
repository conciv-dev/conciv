import {Effect} from 'effect'
import type {DesignError} from '../errors/errors.js'
import {edgeModels, type EdgeKind} from '../model/edge.js'
import type {Dialect} from '../model/dialect.js'
import type {Band, Mapping} from '../model/mapping.js'
import type {AnyNode, Tolerances} from '../model/nodes.js'
import type {Ref} from '../model/ref.js'
import type {Seed} from '../model/seed.js'
import type {Answer, Deadline, Tree} from '../model/tree.js'
import type {Candidacy} from '../services/candidates.js'
import type {Scorer, Settled} from '../services/scorer.js'
import type {CostMatrix, RefusalPrice} from '../services/solver.js'
import type {Pairing} from '../services/pair.js'
import {NOTHING_SETTLED, readLineage, readSettled} from './settled.js'
import {address, readSide} from './sides.js'

export const CANDIDATES_KEPT = 8

export type PairInput = {
  readonly kind: EdgeKind
  readonly left: Tree<AnyNode>
  readonly right: Tree<AnyNode>
  readonly seeds: readonly Seed[]
  readonly previous: Mapping | null
  readonly pairing: Pairing
  readonly deadline: Deadline
  readonly rules: Tolerances
  readonly dialect: Dialect
  readonly band: Band
  readonly keep: number
}

const scoreCandidates = (input: {
  readonly leftRefs: readonly Ref[]
  readonly candidacy: Candidacy
  readonly scorer: Scorer
  readonly nodes: ReadonlyMap<string, AnyNode>
  readonly settled: Settled
  readonly seeds: readonly Seed[]
}): CostMatrix['at'] => {
  const scored = new Map<string, ReturnType<Scorer>>()
  for (const left of input.leftRefs) {
    const one = input.nodes.get(address(left))
    if (one === undefined) continue
    for (const right of input.candidacy.of(left)) {
      const other = input.nodes.get(address(right))
      if (other === undefined) continue
      scored.set(
        `${address(left)}|${address(right)}`,
        input.scorer({left: one, right: other, context: {parent: null, settled: input.settled, seeds: input.seeds}}),
      )
    }
  }
  return (left, right) => scored.get(`${address(left)}|${address(right)}`) ?? null
}

export const runPairing = (input: PairInput): Effect.Effect<Answer<Mapping>, DesignError> =>
  Effect.gen(function* run() {
    const [leftModel] = edgeModels(input.kind)
    const left = readSide(input.left)
    const right = readSide(input.right)
    const nodes = new Map<string, AnyNode>([...left, ...right].map((sided) => [address(sided.ref), sided.node]))
    const leftRefs = left.map((sided) => sided.ref)
    const rightRefs = right.map((sided) => sided.ref)
    const candidacy = yield* input.pairing.candidates({left: input.left, right: input.right, keep: input.keep})
    const scorer = yield* input.pairing.scorer({
      left: input.left,
      right: input.right,
      candidacy,
      rules: input.rules,
      dialect: input.dialect,
    })
    const refuse: RefusalPrice = (node) =>
      node.model === leftModel ? input.rules.asymmetry.missingCost : input.rules.asymmetry.extraCost
    const solve = (settled: Settled) =>
      input.pairing.solver({
        costs: {
          left: leftRefs,
          right: rightRefs,
          at: scoreCandidates({leftRefs, candidacy, scorer, nodes, settled, seeds: input.seeds}),
        },
        cardinality: 'one',
        refuse,
        deadline: input.deadline,
      })
    const blind = yield* solve(NOTHING_SETTLED)
    const lineage = {left: readLineage(input.left), right: readLineage(input.right)}
    const settled = readSettled({...lineage, edges: blind.value})
    const grounded = yield* solve(settled)
    const mapping = yield* input.pairing.stabiliser({
      fresh: grounded.value,
      previous: input.previous,
      band: input.band,
    })
    return {value: mapping, complete: blind.complete && grounded.complete, pending: grounded.pending}
  })
