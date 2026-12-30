import {Effect} from 'effect'
import type {Ref} from '../model/ref.js'
import {address, readSide} from './sides.js'
import type {Answer, Tree} from '../model/tree.js'
import {readLabel, readModel} from './placement.js'
import type {DesignError} from '../errors/errors.js'
import {Log} from '@conciv/backend-plugin-api/effect'
import type {Matcher, PairInput} from '../model/pairing.js'
import type {AnyNode, Props, Tolerances} from '../model/nodes.js'
import {measureDice, normaliseText, readBigrams} from './text.js'
import {NOTHING_INVERTS, readDiffers, readLineage} from './settled.js'
import type {CostMatrix, Pairings, Refusal, RefusalPrice} from '../services/solver.js'
import {type Band, type BandTest, type Mapping, reviveMapping, type Unseparated} from '../model/mapping.js'
import {type Ballot, type Edge, type EdgeKind, edgeModels, type EdgeReason, type Score} from '../model/edge.js'

const CERTAIN = 1

const ALONE = 1

const NOTHING_LEFT = 0

const NOTHING_PENDING: readonly Ref[] = []

const NO_CANDIDATES: readonly Ref[] = []

const NO_SCORE = 0

const PAIR_ENDS = 2

const NAME_WEIGHT = 1

const FILE_WEIGHT = 1 / 2

const PROPS_WEIGHT = 1 / 4

const AT_POSITION = /:\d+:\d+$/u

const EXTENSION = /\.[^./]*$/u

const INDEX = 'index'

const NOTHING_SOURCED = {file: '', props: ''}

const NOTHING_NAMED = 'neither side of this pair carries a name to score'

const NAMING_KIND: EdgeKind = 'fom-src'

const NOT_THE_NAMING_SLOT = 'the scored naming matcher reads a design layer against a source component and nothing else'

const UNNAMED: ReadonlySet<string> | null = null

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
  moved: null,
})

const settle = (input: {
  readonly pairs: PairInput
  readonly edges: readonly Edge[]
  readonly refused: readonly Refusal[]
  readonly pending?: readonly Ref[]
}): Effect.Effect<Answer<Mapping>, DesignError> =>
  Effect.map(
    input.pairs.pairing.stabiliser({
      kind: input.pairs.kind,
      fresh: input.edges,
      refused: input.refused,
      previous: input.pairs.previous,
      band: input.pairs.band,
      revision: input.pairs.revision,
      inverts: NOTHING_INVERTS,
    }),
    (mapping): Answer<Mapping> => {
      const pending = input.pending ?? NOTHING_PENDING
      return {value: mapping, complete: pending.length === NOTHING_LEFT, pending}
    },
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
      .map((key): Refusal => ({node: {model: leftModel, key}, tried: [], unseparated: null, why: 'unscored'}))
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
      if (term === '' || only === undefined || found.length !== ALONE)
        refused.push({node: one.ref, tried: [], unseparated: null, why: 'unscored'})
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

const readStem = (site: string): string => {
  const parts = site.replace(AT_POSITION, '').split('/')
  const file = (parts.at(-1) ?? '').replace(EXTENSION, '')
  return file === INDEX ? (parts.at(-2) ?? file) : file
}

const readPropWords = (shapes: Props): string => shapes.flatMap((shape) => [shape.name, ...shape.values]).join(' ')

const readSourced = (node: AnyNode): {readonly file: string; readonly props: string} =>
  'component' in node ? {file: readStem(node.site), props: readPropWords(node.props)} : NOTHING_SOURCED

type Termed = {
  readonly ref: Ref
  readonly label: ReadonlySet<string> | null
  readonly file: ReadonlySet<string>
  readonly props: ReadonlySet<string>
}

const namesNothing = (node: AnyNode): boolean => 'component' in node && node.component === null

const mintedDocument = (tree: Tree<AnyNode>): string | null => (readModel(tree.root) === 'src' ? tree.root.key : null)

const readTermed = (tree: Tree<AnyNode>): readonly Termed[] => {
  const document = mintedDocument(tree)
  return readSide(tree)
    .filter((one) => one.ref.key !== document)
    .map((one): Termed => {
      const sourced = readSourced(one.node)
      return {
        ref: one.ref,
        label: namesNothing(one.node) ? UNNAMED : one.named,
        file: readBigrams(normaliseText(sourced.file)),
        props: readBigrams(normaliseText(sourced.props)),
      }
    })
}

const measureNamed = (left: ReadonlySet<string> | null, right: ReadonlySet<string> | null): number =>
  left === null || right === null ? NO_SCORE : measureDice(left, right)

const scoreTerms = (left: Termed, right: Termed): Score => {
  const terms = {
    name: NAME_WEIGHT * measureNamed(left.label, right.label),
    file: FILE_WEIGHT * measureNamed(left.label, right.file),
    props: PROPS_WEIGHT * measureNamed(left.label, right.props),
  }
  return {total: Object.values(terms).reduce((sum, value) => sum + value, NO_SCORE), terms}
}

const pairedAt = (left: Ref, right: Ref): string => `${address(left)}|${address(right)}`

const scoreEvery = (input: {
  readonly left: readonly Termed[]
  readonly right: readonly Termed[]
}): ReadonlyMap<string, Score> => {
  const scored = new Map<string, Score>()
  for (const one of input.left)
    for (const other of input.right) scored.set(pairedAt(one.ref, other.ref), scoreTerms(one, other))
  return scored
}

const totalAt = (scored: ReadonlyMap<string, Score>, left: Ref, right: Ref): number =>
  scored.get(pairedAt(left, right))?.total ?? NO_SCORE

const keepPromising = (input: {
  readonly left: readonly Termed[]
  readonly right: readonly Termed[]
  readonly scored: ReadonlyMap<string, Score>
  readonly keep: number
}): ReadonlyMap<string, readonly Ref[]> =>
  new Map(
    input.left.map((one): [string, readonly Ref[]] => [
      address(one.ref),
      input.right
        .filter((other) => totalAt(input.scored, one.ref, other.ref) > NO_SCORE)
        .toSorted(
          (first, second) =>
            totalAt(input.scored, one.ref, second.ref) - totalAt(input.scored, one.ref, first.ref) ||
            (first.ref.key < second.ref.key ? -1 : 1),
        )
        .slice(NOTHING_LEFT, input.keep)
        .map((other) => other.ref),
    ]),
  )

const meanTotal = (input: {
  readonly against: readonly Termed[]
  readonly total: (other: Termed) => number
  readonly lenience: number
}): number => {
  if (input.against.length === NOTHING_LEFT) return NO_SCORE
  const total = input.against.reduce((sum, other) => sum + input.total(other), NO_SCORE)
  return total / input.against.length / input.lenience
}

const termedRefusal = (input: {
  readonly left: readonly Termed[]
  readonly right: readonly Termed[]
  readonly scored: ReadonlyMap<string, Score>
  readonly rules: Tolerances
}): RefusalPrice => {
  const prices = new Map<string, number>()
  for (const one of input.left)
    prices.set(
      address(one.ref),
      meanTotal({
        against: input.right,
        total: (other) => totalAt(input.scored, one.ref, other.ref),
        lenience: PAIR_ENDS * input.rules.asymmetry.missingCost,
      }),
    )
  for (const other of input.right)
    prices.set(
      address(other.ref),
      meanTotal({
        against: input.left,
        total: (one) => totalAt(input.scored, one.ref, other.ref),
        lenience: PAIR_ENDS * input.rules.asymmetry.extraCost,
      }),
    )
  return (node) => prices.get(address(node)) ?? NO_SCORE
}

const readTried = (edge: Edge): readonly Ballot[] =>
  edge.reason.by === 'vote' || edge.reason.by === 'residue' ? edge.reason.ballots : []

const readUnseparated = (edge: Edge, band: Band): Unseparated | null => {
  const failed: BandTest[] = []
  if (edge.confidence < band.confidence) failed.push('confidence')
  if (edge.margin < band.margin) failed.push('margin')
  const [first] = failed
  return first === undefined ? null : {failed, confidence: edge.confidence, margin: edge.margin}
}

type Banded = {readonly edge: Edge; readonly unseparated: Unseparated | null}

const keepSeparated = (input: {readonly solved: Pairings; readonly band: Band}): Pairings => {
  const banded = input.solved.edges.map((edge): Banded => ({edge, unseparated: readUnseparated(edge, input.band)}))
  return {
    edges: banded.flatMap((one) => (one.unseparated === null ? [one.edge] : [])),
    refused: [
      ...input.solved.refused,
      ...banded.flatMap((one): readonly Refusal[] =>
        one.unseparated === null
          ? []
          : [
              {
                node: one.edge.left,
                tried: readTried(one.edge),
                eccentricity: one.edge.eccentricity,
                unseparated: one.unseparated,
                why: 'unseparated',
              },
            ],
      ),
    ],
  }
}

type Scoring = {
  readonly edges: readonly Edge[]
  readonly refused: readonly Refusal[]
  readonly pending: readonly Ref[]
}

const NOTHING_SCORED: Scoring = {edges: [], refused: [], pending: NOTHING_PENDING}

const scoreNames = (input: {
  readonly pairs: PairInput
  readonly left: readonly Termed[]
  readonly right: readonly Termed[]
}): Effect.Effect<Scoring, DesignError> =>
  Effect.gen(function* byName() {
    const {pairs, left, right} = input
    const scored = scoreEvery({left, right})
    const promising = keepPromising({left, right, scored, keep: pairs.keep})
    const costs: CostMatrix = {
      left: left.map((one) => one.ref),
      right: right.map((one) => one.ref),
      of: (node) => promising.get(address(node)) ?? NO_CANDIDATES,
      at: (one, other) => scored.get(pairedAt(one, other)) ?? null,
      differs: readDiffers(readLineage(pairs.right)),
    }
    const solved = yield* pairs.pairing.solver({
      costs,
      refuse: termedRefusal({left, right, scored, rules: pairs.rules}),
      deadline: pairs.deadline,
    })
    const separated = keepSeparated({solved: solved.value, band: pairs.band})
    yield* Log.debug('design pairing scored the names two sides carry instead of demanding the same one', {
      kind: pairs.kind,
      leftNodes: left.length,
      rightNodes: right.length,
      scored: scored.size,
      paired: separated.edges.length,
      unseparated: separated.refused.flatMap((one) =>
        one.unseparated === null ? [] : [one.unseparated.failed.join('+')],
      ),
      refused: separated.refused.length,
    })
    return {edges: separated.edges, refused: separated.refused, pending: solved.pending}
  })

export const scoredPairing: Matcher = (input) =>
  Effect.gen(function* byScore() {
    if (input.kind !== NAMING_KIND) return yield* undecided(input, NOT_THE_NAMING_SLOT)
    const left = readTermed(input.left)
    const right = readTermed(input.right)
    if (left.length === NOTHING_LEFT || right.length === NOTHING_LEFT) return yield* undecided(input, NOTHING_NAMED)
    const scored = yield* scoreNames({pairs: input, left, right})
    return yield* settle({pairs: input, edges: scored.edges, refused: scored.refused, pending: scored.pending})
  })

const SOLVED_HOP: EdgeKind = 'fom-dom'

const INSTANCE_HOP: EdgeKind = 'com-dom'

const AUTHORED_HOP: EdgeKind = 'com-src'

const NOTHING_CARRIED =
  'no fom-dom partner reached a stamped component, and no layer carried a name to score against one'

type Projected = {
  readonly left: Ref
  readonly right: Ref
  readonly through: Ref
  readonly confidence: number
  readonly margin: number
}

const weakest = (along: readonly number[]): number => along.reduce((least, one) => Math.min(least, one), CERTAIN)

const projectedOnto = (carried: Mapping, authored: ReadonlySet<string>): readonly Projected[] => {
  const instanceAt = new Map<string, Edge>()
  const siteAt = new Map<string, Edge>()
  for (const edge of carried.edges) {
    if (edge.kind === INSTANCE_HOP) instanceAt.set(edge.right.key, edge)
    if (edge.kind === AUTHORED_HOP) siteAt.set(edge.left.key, edge)
  }
  const taken = new Set<string>()
  return carried.edges.flatMap((solved): readonly Projected[] => {
    if (solved.kind !== SOLVED_HOP) return []
    const instance = instanceAt.get(solved.right.key)
    const site = instance === undefined ? undefined : siteAt.get(instance.left.key)
    if (instance === undefined || site === undefined || !authored.has(site.right.key)) return []
    const at = pairedAt(solved.left, site.right)
    if (taken.has(at)) return []
    taken.add(at)
    return [
      {
        left: solved.left,
        right: site.right,
        through: solved.right,
        confidence: weakest([solved.confidence, instance.confidence, site.confidence]),
        margin: weakest([solved.margin, instance.margin, site.margin]),
      },
    ]
  })
}

const projectedEdge = (one: Projected): Edge => ({
  kind: NAMING_KIND,
  left: one.left,
  right: one.right,
  relation: 'related',
  reason: {by: 'carried', from: one.through},
  confidence: one.confidence,
  margin: one.margin,
  moved: null,
})

export const spinePairing: Matcher = (input) =>
  Effect.gen(function* alongSpine() {
    if (input.kind !== NAMING_KIND) return yield* undecided(input, NOT_THE_NAMING_SLOT)
    const authored = new Set(Object.keys(input.right.byKey))
    const projected = input.carried === null ? [] : projectedOnto(input.carried, authored)
    const carried = projected.map(projectedEdge)
    const named = new Set(carried.map((edge) => edge.left.key))
    const left = readTermed(input.left).filter((one) => !named.has(one.ref.key))
    const right = readTermed(input.right)
    const scored =
      left.length === NOTHING_LEFT || right.length === NOTHING_LEFT
        ? NOTHING_SCORED
        : yield* scoreNames({pairs: input, left, right})
    if (
      carried.length === NOTHING_LEFT &&
      scored.edges.length === NOTHING_LEFT &&
      scored.refused.length === NOTHING_LEFT
    )
      return yield* undecided(input, NOTHING_CARRIED)
    yield* Log.debug(
      'design pairing carried the stamped spine onto the source and scored only what it could not carry',
      {
        kind: input.kind,
        carried: carried.length,
        components: new Set(carried.map((edge) => edge.right.key)).size,
        unstamped: left.length,
        scored: scored.edges.length,
        weakestCarried: Math.min(CERTAIN, ...carried.map((edge) => edge.confidence)),
      },
    )
    return yield* settle({
      pairs: input,
      edges: [...carried, ...scored.edges],
      refused: scored.refused,
      pending: scored.pending,
    })
  })
