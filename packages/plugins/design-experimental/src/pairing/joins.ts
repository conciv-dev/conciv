import {Log} from '@conciv/backend-plugin-api/effect'
import {Effect} from 'effect'
import {edgeModels, type Edge, type EdgeKind, type EdgeReason} from '../model/edge.js'
import {reviveMapping, type Mapping} from '../model/mapping.js'
import type {Ref} from '../model/ref.js'
import type {DesignError} from '../errors/errors.js'
import type {Answer} from '../model/tree.js'
import type {Matcher, PairInput} from '../services/pair.js'
import type {Refusal} from '../services/solver.js'
import {readLabel} from './placement.js'
import {readSide} from './sides.js'
import {normaliseText} from './text.js'

const CERTAIN = 1

const ALONE = 1

const certainEdge = (input: {
  readonly kind: EdgeKind
  readonly left: Ref
  readonly right: Ref
  readonly relation: Edge['relation']
  readonly reason: EdgeReason
}): Edge => ({
  kind: input.kind,
  left: input.left,
  right: input.right,
  relation: input.relation,
  reason: input.reason,
  confidence: CERTAIN,
  margin: CERTAIN,
  pinned: false,
  moved: null,
})

const settle = (input: {
  readonly pairs: PairInput
  readonly edges: readonly Edge[]
  readonly refused: readonly Refusal[]
}): Effect.Effect<Answer<Mapping>, DesignError> =>
  Effect.map(
    input.pairs.pairing.stabiliser({
      kind: input.pairs.kind,
      fresh: input.edges,
      refused: input.refused,
      previous: input.pairs.previous,
      band: input.pairs.band,
      revision: input.pairs.revision,
    }),
    (mapping): Answer<Mapping> => ({value: mapping, complete: true, pending: []}),
  )

export const undecided = (input: PairInput, why: string): Effect.Effect<Answer<Mapping>, DesignError> =>
  Effect.gen(function* answer() {
    const left = readSide(input.left)
    yield* Log.warn('design pairing has no strategy for this edge kind and decided nothing', {
      kind: input.kind,
      why,
      leftNodes: left.length,
    })
    return {
      value: reviveMapping({
        edges: [],
        standings: [],
        revision: input.revision,
        fingerprints: null,
      }),
      complete: false,
      pending: left.map((one) => one.ref),
    }
  })

export const joinPairing: Matcher = (input) =>
  Effect.gen(function* join() {
    const [leftModel, rightModel] = edgeModels(input.kind)
    const right = new Set(Object.keys(input.right.byKey))
    const keys = Object.keys(input.left.byKey)
    const shared = keys.filter((key) => right.has(key))
    const edges = shared.map((key) =>
      certainEdge({
        kind: input.kind,
        left: {model: leftModel, key},
        right: {model: rightModel, key},
        relation: 'equivalent',
        reason: {by: 'cascade'},
      }),
    )
    const refused = keys
      .filter((key) => !right.has(key))
      .map((key): Refusal => ({node: {model: leftModel, key}, tried: []}))
    yield* Log.debug('design pairing joined two readings of the same element', {
      kind: input.kind,
      joined: edges.length,
      unjoined: refused.length,
    })
    return yield* settle({pairs: input, edges, refused})
  })

export const namePairing: Matcher = (input) =>
  Effect.gen(function* byName() {
    const [, rightModel] = edgeModels(input.kind)
    const named = new Map<string, readonly string[]>()
    for (const one of readSide(input.right)) {
      const term = normaliseText(readLabel(one.node))
      if (term === '') continue
      named.set(term, [...(named.get(term) ?? []), one.ref.key])
    }
    const edges: Edge[] = []
    const refused: Refusal[] = []
    for (const one of readSide(input.left)) {
      const term = normaliseText(readLabel(one.node))
      const found = named.get(term) ?? []
      const [only] = found
      if (term === '' || only === undefined || found.length !== ALONE) refused.push({node: one.ref, tried: []})
      else
        edges.push(
          certainEdge({
            kind: input.kind,
            left: one.ref,
            right: {model: rightModel, key: only},
            relation: 'equivalent',
            reason: {by: 'name', term},
          }),
        )
    }
    yield* Log.debug('design pairing matched components by the name they carry', {
      kind: input.kind,
      named: edges.length,
      unnamed: refused.length,
    })
    return yield* settle({pairs: input, edges, refused})
  })

export const carriedPairing: Matcher = (input) =>
  Effect.gen(function* carry() {
    const [leftModel, rightModel] = edgeModels(input.kind)
    const spine = input.seeds.filter(
      (seed) =>
        seed.left.model === leftModel &&
        seed.right.model === rightModel &&
        (seed.why.by === 'stamp' || seed.why.by === 'cascade'),
    )
    if (spine.length === 0)
      return yield* undecided(input, 'the identity spine carried no stamped edge of this kind into pairing')
    const edges = spine.map((seed) =>
      certainEdge({
        kind: input.kind,
        left: seed.left,
        right: seed.right,
        relation: input.kind === 'com-src' ? 'related' : 'equivalent',
        reason: seed.why,
      }),
    )
    yield* Log.debug('design pairing carried the identity spine instead of scoring it', {
      kind: input.kind,
      carried: edges.length,
    })
    return yield* settle({pairs: input, edges, refused: []})
  })
