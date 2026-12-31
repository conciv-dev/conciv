import {Effect} from 'effect'
import type {Ref} from '../model/ref.js'
import type {Seed} from '../model/seed.js'
import type {Tree} from '../model/tree.js'
import {beyondChance} from './tolerances.js'
import type {Matcher} from '../model/pairing.js'
import {pageUnits, unitKeys} from './canonical.js'
import {bestBallot, readContests} from './solver.js'
import {Log} from '@conciv/backend-plugin-api/effect'
import type {Candidacy} from '../services/candidates.js'
import type {AnyNode, Tolerances} from '../model/nodes.js'
import type {Scorer, Settled} from '../services/scorer.js'
import {standsForANodeOfItsOwn} from '../model/inventory.js'
import {type Outscored, readOutscored} from '../check/outscored.js'
import {address, readPlaced, readSide, type Sided} from './sides.js'
import type {Band, Mapping, RefusedWhy, Standing} from '../model/mapping.js'
import type {Absorbs, CostMatrix, Pairings, Refusal, RefusalPrice} from '../services/solver.js'
import {anchorsItsPair, castBallots, COVER_JOINED, type Edge, type EdgeRelation} from '../model/edge.js'
import {explainedWrappers, keepExplained, parentCredit, readExplained, readNesting} from './wrappers.js'
import {
  NOTHING_SETTLED,
  readAstray,
  readDepth,
  readDiffers,
  readInverts,
  readLineage,
  readSettled,
  sitsUnder,
} from './settled.js'
import {
  carriableCosts,
  countUncarried,
  type CoverInput,
  readCarriable,
  unbuiltLeftovers,
  type Unwitnessed,
  unwitnessedPairs,
} from './cover.js'

const NO_EVIDENCE = 0

const ONE_PART = 1

const PAIR_ENDS = 2

const NOTHING_UNBUILT = 0

const UNBUILT_SHOWN = 5

const NOTHING_UNCARRIED = 0

const NOTHING_INVERTED = 0

const INVERTED_SHOWN = 5

const NOTHING_OUTSCORED = 0

const OUTSCORED_SHOWN = 5

const NOTHING_CROWDED = 0

const CROWDED_SHOWN = 5

const NOTHING_UNWITNESSED = 0

const UNWITNESSED_SHOWN = 5

const NO_SEPARATION = 0

const DOUBTED: EdgeRelation = 'related'

const NOTHING_ASTRAY = 0

const ASTRAY_SHOWN = 5

const NO_BALLOTS = 0

const NOTHING_UNJOINED = 0

const UNJOINED_SHOWN = 5

const ONE_GROUNDING = 1

const GROUNDINGS = 2

const SEATED_APART = ' '

const seatedOn = (solved: Pairings): string =>
  solved.edges
    .map((edge) => `${edge.left.key}|${edge.right.key}`)
    .toSorted()
    .join(SEATED_APART)

const refusedForStatingNoArea = (input: {
  readonly left: Tree<AnyNode>
  readonly placed: readonly Sided[]
}): readonly Refusal[] => {
  const contested = new Set(input.placed.map((one) => address(one.ref)))
  return readSide(input.left).flatMap((one): readonly Refusal[] =>
    contested.has(address(one.ref)) ? [] : [{node: one.ref, tried: [], unseparated: null, why: 'zero-area'}],
  )
}

const countStanding = (mapping: Mapping, state: Standing['state']) =>
  mapping.standings.filter((entry) => entry.standing.state === state).length

const countKept = (input: {readonly leftRefs: readonly Ref[]; readonly candidacy: Candidacy}) =>
  input.leftRefs.reduce((total, left) => total + input.candidacy.of(left).length, 0)

const scoreCandidates = (input: {
  readonly leftRefs: readonly Ref[]
  readonly candidacy: Candidacy
  readonly scorer: Scorer
  readonly nodes: ReadonlyMap<string, AnyNode>
  readonly settled: Settled
  readonly seeds: readonly Seed[]
  readonly above: ReadonlyMap<string, Ref>
  readonly claimed: ReadonlySet<string>
}): CostMatrix['at'] => {
  const scored = new Map<string, ReturnType<Scorer>>()
  for (const left of input.leftRefs) {
    const one = input.nodes.get(address(left))
    if (one === undefined) continue
    const parent = input.above.get(left.key) ?? null
    for (const right of input.candidacy.of(left)) {
      const other = input.nodes.get(address(right))
      if (other === undefined) continue
      scored.set(
        `${address(left)}|${address(right)}`,
        input.scorer({
          left: one,
          right: other,
          context: {parent, settled: input.settled, seeds: input.seeds, claimed: input.claimed},
        }),
      )
    }
  }
  return (left, right) => scored.get(`${address(left)}|${address(right)}`) ?? null
}

type Inverted = {readonly edge: Edge; readonly says: string}

type Crowded = {readonly edge: Edge; readonly margin: number}

type Outscoring = {readonly edge: Edge; readonly outscored: Outscored}

const outscoredPairs = (edges: readonly Edge[]): readonly Outscoring[] =>
  edges.flatMap((edge): readonly Outscoring[] => {
    const outscored = readOutscored(edge)
    return outscored === null ? [] : [{edge, outscored}]
  })

const sayOutscored = (one: Outscoring): string =>
  `${one.edge.left.key} pairs to ${one.edge.right.key}, which agrees with the box it states at ${one.outscored.seated.toFixed(3)} where ${one.outscored.candidate.key} agrees at ${one.outscored.fits.toFixed(3)}, and neither the words it draws nor the name it carries won it that seat`

const sayUnwitnessed = (one: Unwitnessed): string =>
  `${one.edge.left.key} pairs to ${one.edge.right.key} with nothing outside its own chain scored against it, and that element renders no text where the design node states: ${one.states}`

const sayCrowded = (one: Crowded): string =>
  `${one.edge.left.key} pairs to ${one.edge.right.key} at a margin of ${one.margin} over its nearest candidate from a different page object`

const refusedPair = (edge: Edge, why: RefusedWhy): Refusal => ({
  node: edge.left,
  eccentricity: edge.eccentricity,
  tried: castBallots(edge.reason).map((ballot) => ({...ballot, chosen: false})),
  unseparated: null,
  why,
})

const refusedCrowded = (one: Crowded): Refusal => ({
  ...refusedPair(one.edge, 'crowded'),
  unseparated: {failed: ['margin'], confidence: one.edge.confidence, margin: one.edge.margin},
})

const crowdedPairs = (input: {
  readonly edges: readonly Edge[]
  readonly apart: ReadonlySet<string>
  readonly band: Band
}): readonly Crowded[] =>
  input.edges.flatMap((edge): readonly Crowded[] =>
    input.apart.has(address(edge.left)) ||
    castBallots(edge.reason).length === NO_BALLOTS ||
    edge.margin >= input.band.margin
      ? []
      : [{edge, margin: edge.margin}],
  )

export const seatOfEachDesignNode = (edges: readonly Edge[]): Map<string, Ref> => {
  const seats = new Map<string, Ref>()
  for (const edge of edges) if (anchorsItsPair(edge) && !seats.has(edge.left.key)) seats.set(edge.left.key, edge.right)
  for (const edge of edges) if (!seats.has(edge.left.key)) seats.set(edge.left.key, edge.right)
  return seats
}

const readAbsorbs = (input: {
  readonly dropped: ReadonlySet<string>
  readonly parents: ReadonlyMap<string, string>
  readonly edges: readonly Edge[]
}): Absorbs => {
  const partnered = seatOfEachDesignNode(input.edges)
  return (node) => {
    if (!input.dropped.has(node.key)) return null
    const parent = input.parents.get(node.key)
    return parent === undefined ? null : (partnered.get(parent) ?? null)
  }
}

const logUnjoined = (input: {
  readonly kind: Edge['kind']
  readonly covered: Pairings
  readonly costs: CostMatrix
  readonly carried: CostMatrix
  readonly refuse: RefusalPrice
}): Effect.Effect<void> => {
  if (input.covered.refused.length === NOTHING_UNJOINED) return Effect.void
  const seats = new Set(input.covered.edges.map((edge) => address(edge.right)))
  const byReason: Partial<Record<RefusedWhy, number>> = {}
  const unjoined = input.covered.refused.map((refusal) => {
    byReason[refusal.why] = (byReason[refusal.why] ?? NOTHING_UNJOINED) + 1
    const carriable = input.carried.of(refusal.node)
    const seated = carriable.flatMap((partner) => {
      const score = input.costs.at(refusal.node, partner)
      return score === null || !seats.has(address(partner)) ? [] : [{key: partner.key, total: score.total}]
    })
    const [best] = seated.toSorted((one, other) => other.total - one.total)
    return {
      node: refusal.node.key,
      refusedWhy: refusal.why,
      price: input.refuse(refusal.node),
      offered: input.costs.of(refusal.node).length,
      carriable: carriable.length,
      seated: seated.length,
      best: best ?? null,
    }
  })
  return Log.info('design pairing left nodes outside the edge cover', {
    kind: input.kind,
    outsideCover: unjoined.length,
    byReason,
    withoutASeat: unjoined.filter((one) => one.best === null).length,
    examples: unjoined.slice(NOTHING_UNJOINED, UNJOINED_SHOWN),
  })
}

const readLeads = (solved: Pairings): ReadonlyMap<string, Ref> => {
  const leads = seatOfEachDesignNode(solved.edges)
  for (const refusal of solved.refused) {
    const best = bestBallot(refusal.tried)
    if (best !== undefined && !leads.has(refusal.node.key)) leads.set(refusal.node.key, best.candidate)
  }
  return leads
}

const readAbove = (input: {
  readonly parents: ReadonlyMap<string, string>
  readonly solved: Pairings
}): ReadonlyMap<string, Ref> => {
  const leads = readLeads(input.solved)
  const above = new Map<string, Ref>()
  for (const [key, parent] of input.parents) {
    const lead = leads.get(parent)
    if (lead !== undefined) above.set(key, lead)
  }
  return above
}

const NULL_PARTNERS = 64

const everyStride = (against: readonly Sided[]): readonly Sided[] => {
  const ordered = against.toSorted((one, other) => (address(one.ref) < address(other.ref) ? -1 : 1))
  const stride = Math.max(1, Math.ceil(ordered.length / NULL_PARTNERS))
  return ordered.filter((_, at) => at % stride === 0)
}

const meanAgainstAnyone = (input: {
  readonly side: readonly Sided[]
  readonly against: readonly Sided[]
  readonly beyondChance: number
  readonly hypotheses: number
  readonly score: (one: Sided, other: Sided) => number
}): ReadonlyMap<string, number> => {
  const partners = everyStride(input.against)
  const beyond = partners.length >= PAIR_ENDS * input.hypotheses ? input.beyondChance : NO_EVIDENCE
  return new Map(
    input.side.map((one): [string, number] => {
      if (partners.length === 0) return [address(one.ref), NO_EVIDENCE]
      const scores = partners.map((other) => input.score(one, other))
      const mean = scores.reduce((sum, score) => sum + score, NO_EVIDENCE) / partners.length
      const [, runnerUp = mean] = scores.toSorted((a, b) => b - a)
      return [address(one.ref), Math.min(mean, runnerUp) + beyond]
    }),
  )
}

const measuredRefusal = (input: {
  readonly left: readonly Sided[]
  readonly right: readonly Sided[]
  readonly scorer: Scorer
  readonly rules: Tolerances
  readonly keep: number
}): RefusalPrice => {
  const claimed = new Set<string>()
  const total = (one: Sided, other: Sided) =>
    input.scorer({
      left: one.node,
      right: other.node,
      context: {parent: null, settled: NOTHING_SETTLED, seeds: [], claimed},
    }).total
  const prices = new Map([
    ...meanAgainstAnyone({
      side: input.left,
      against: input.right,
      beyondChance: beyondChance(input.rules.asymmetry.missingCost),
      hypotheses: input.keep,
      score: (one, other) => total(one, other),
    }),
    ...meanAgainstAnyone({
      side: input.right,
      against: input.left,
      beyondChance: beyondChance(input.rules.asymmetry.extraCost),
      hypotheses: input.keep,
      score: (one, other) => total(other, one),
    }),
  ])
  return (node) => prices.get(address(node)) ?? NO_EVIDENCE
}

export const measuredPairing: Matcher = (input) =>
  Effect.gen(function* run() {
    const left = readPlaced(input.left)
    const right = readPlaced(input.right)
    const nodes = new Map<string, AnyNode>([...left, ...right].map((sided) => [address(sided.ref), sided.node]))
    const leftRefs = left.map((sided) => sided.ref)
    const rightRefs = right.map((sided) => sided.ref)
    const candidacy = yield* input.pairing.candidates({
      left: input.left,
      right: input.right,
      seeds: input.seeds,
      keep: input.keep,
      bin: input.rules.lengthPx,
    })
    const kept = countKept({leftRefs, candidacy})
    yield* Log.debug('design pairing listed its candidates', {
      kind: input.kind,
      leftNodes: left.length,
      rightNodes: right.length,
      candidatesKept: kept,
      candidatesDropped: candidacy.dropped,
    })
    const scorer = yield* input.pairing.scorer({
      left: input.left,
      right: input.right,
      candidacy,
      styles: input.styles,
      rules: input.rules,
      dialect: input.dialect,
      explained: input.explained === null ? [] : input.explained.edges,
    })
    yield* Log.debug('design pairing built its scorer', {scoredPairs: kept})
    const refuse = measuredRefusal({left, right, scorer, rules: input.rules, keep: input.keep})
    const lineage = {left: readLineage(input.left), right: readLineage(input.right)}
    const differs = readDiffers(lineage.right)
    const depthOfDesign = readDepth(lineage.left)
    const matrix = (settled: Settled, above: ReadonlyMap<string, Ref>, claimed: ReadonlySet<string>): CostMatrix => ({
      left: leftRefs,
      right: rightRefs,
      of: (node) => candidacy.of(node),
      at: scoreCandidates({leftRefs, candidacy, scorer, nodes, settled, seeds: input.seeds, above, claimed}),
      differs,
    })
    const pairedAt = (one: {readonly left: Ref; readonly right: Ref}) => `${address(one.left)}|${address(one.right)}`
    const declaredAt = new Set(
      input.seeds.flatMap((seed) => (seed.why.by === 'declared' ? [pairedAt(seed)] : [])),
    )
    const saysDeclared = (edge: Edge): Edge =>
      declaredAt.has(pairedAt(edge))
        ? {...edge, reason: {by: 'declared', ballots: [...castBallots(edge.reason)]}}
        : edge
    const declaring = (solved: Pairings): Pairings => ({...solved, edges: solved.edges.map(saysDeclared)})
    const solve = (settled: Settled, above: ReadonlyMap<string, Ref>, claimed: ReadonlySet<string>) =>
      input.pairing
        .solver({costs: matrix(settled, above, claimed), refuse, deadline: input.deadline})
        .pipe(Effect.map((answer) => ({...answer, value: declaring(answer.value)})))
    const blind = yield* solve(NOTHING_SETTLED, new Map(), new Set())
    yield* Log.debug('design pairing solved blind', {
      blindEdges: blind.value.edges.length,
      blindRefused: blind.value.refused.length,
      blindComplete: blind.complete,
    })
    const grounding = (solved: Pairings) => ({
      settled: readSettled({...lineage, ...solved}),
      above: readAbove({parents: lineage.left.parents, solved}),
      claimed: new Set(solved.edges.map((edge) => edge.right.key)),
    })
    let ground = grounding(blind.value)
    let grounded = yield* solve(ground.settled, ground.above, ground.claimed)
    let seated = seatedOn(blind.value)
    let groundings = ONE_GROUNDING
    while (groundings < GROUNDINGS && seatedOn(grounded.value) !== seated) {
      seated = seatedOn(grounded.value)
      ground = grounding(grounded.value)
      grounded = yield* solve(ground.settled, ground.above, ground.claimed)
      groundings += ONE_GROUNDING
    }
    const {settled, above, claimed} = ground
    yield* Log.debug('design pairing solved against what settled', {
      groundedEdges: grounded.value.edges.length,
      groundedRefused: grounded.value.refused.length,
      groundedComplete: grounded.complete,
      groundings,
    })
    const costs = matrix(settled, above, claimed)
    const inverts = readInverts({...lineage, edges: grounded.value.edges})
    const inverted = grounded.value.edges.flatMap((edge): readonly Inverted[] => {
      const says = inverts({left: edge.left.key, right: edge.right.key})
      return says === null ? [] : [{edge, says}]
    })
    const invertedAt = new Set(inverted.map((one) => address(one.edge.left)))
    const crowded = crowdedPairs({edges: grounded.value.edges, apart: invertedAt, band: input.band})
    const beaten = crowded.filter((one) => one.margin < NO_SEPARATION)
    const beatenAt = new Set(beaten.map((one) => address(one.edge.left)))
    const doubtedAt = new Set(crowded.flatMap((one) => (one.margin < NO_SEPARATION ? [] : [address(one.edge.left)])))
    const leftOut = (edge: Edge) =>
      invertedAt.has(address(edge.left)) || beatenAt.has(address(edge.left)) || doubtedAt.has(address(edge.left))
    const stood = grounded.value.edges.filter((edge) => !leftOut(edge))
    const astray = readAstray({...lineage, edges: stood})
    const astrayAt = new Set(astray.map((one) => address(one.edge.left)))
    const doubted = crowded.flatMap((one): readonly Crowded[] =>
      doubtedAt.has(address(one.edge.left)) ? [{...one, edge: {...one.edge, relation: DOUBTED}}] : [],
    )
    const outscored = outscoredPairs(stood.filter((edge) => !astrayAt.has(address(edge.left))))
    const outscoredAt = new Set(outscored.map((one) => address(one.edge.left)))
    const assigned: Pairings = {
      edges: stood.filter((edge) => !astrayAt.has(address(edge.left)) && !outscoredAt.has(address(edge.left))),
      refused: [
        ...grounded.value.refused,
        ...inverted.map((one) => refusedPair(one.edge, 'inverted')),
        ...beaten.map(refusedCrowded),
        ...astray.map((one) => refusedPair(one.edge, 'astray')),
        ...outscored.map((one) => refusedPair(one.edge, 'contested')),
      ],
    }
    if (outscored.length > NOTHING_OUTSCORED)
      yield* Log.info(
        'design refused a seat another candidate agrees with the stated box far better than the seated element does, where nothing the design node draws or is named carried the seat',
        {
          kind: input.kind,
          outscored: outscored.length,
          assigned: stood.length,
          examples: outscored.slice(NOTHING_OUTSCORED, OUTSCORED_SHOWN).map(sayOutscored),
        },
      )
    if (astray.length > NOTHING_ASTRAY)
      yield* Log.info(
        'design refused a pair because the page node it chose is no part of the page object its own parent settled on',
        {
          kind: input.kind,
          astray: astray.length,
          assigned: stood.length,
          examples: astray.slice(NOTHING_ASTRAY, ASTRAY_SHOWN).map((one) => one.says),
        },
      )
    if (crowded.length > NOTHING_CROWDED)
      yield* Log.info(
        'design read a pair its nearest candidate from a different page object did not separate from: it doubts the seat where nothing outscored it, and refuses it where a candidate on another page object did',
        {
          kind: input.kind,
          crowded: crowded.length,
          doubted: doubtedAt.size,
          refused: beaten.length,
          assigned: grounded.value.edges.length,
          separatedByMargin: input.band.margin,
          examples: crowded.slice(NOTHING_CROWDED, CROWDED_SHOWN).map(sayCrowded),
        },
      )
    if (inverted.length > NOTHING_INVERTED)
      yield* Log.info(
        'design left a pair out of its assignment because the design node would sit above its own parent partner',
        {
          kind: input.kind,
          inverted: inverted.length,
          assigned: grounded.value.edges.length,
          withoutBallots: inverted.filter((one) => castBallots(one.edge.reason).length === NO_BALLOTS).length,
          examples: inverted.slice(NOTHING_INVERTED, INVERTED_SHOWN).map((one) => one.says),
        },
      )
    const unbuilt = unbuiltLeftovers({refused: assigned.refused, left: input.left, right: input.right})
    const unbuiltAt = new Set(unbuilt.map((one) => address(one.node)))
    const standsOut = (refusal: {readonly node: Ref}) =>
      unbuiltAt.has(address(refusal.node)) ||
      beatenAt.has(address(refusal.node)) ||
      astrayAt.has(address(refusal.node)) ||
      outscoredAt.has(address(refusal.node))
    if (unbuilt.length > NOTHING_UNBUILT)
      yield* Log.info('design left a node out of the edge cover because none of its text appears on the page', {
        kind: input.kind,
        unbuilt: unbuilt.length,
        examples: unbuilt.slice(NOTHING_UNBUILT, UNBUILT_SHOWN).map((one) => `${one.node.key} states ${one.states}`),
      })
    const offered: Pairings = {
      edges: assigned.edges,
      refused: assigned.refused.filter((refusal) => !standsOut(refusal)),
    }
    const nesting = readNesting({side: right, lineage: lineage.right})
    const wrapping = readNesting({side: left, lineage: lineage.left})
    const invertsSettled = readInverts({...lineage, edges: assigned.edges})
    const carriableWith = (also: readonly Edge[]) => {
      const held = [...assigned.edges, ...also]
      return readCarriable({edges: held, lineage, wrapping, inverts: readInverts({...lineage, edges: held})})
    }
    const carriable = carriableWith([])
    const seatedAt = new Set(assigned.edges.map((edge) => address(edge.right)))
    const leftovers = [
      ...offered.refused.map((refusal) => refusal.node),
      ...rightRefs.filter((ref) => !seatedAt.has(address(ref))),
    ]
    const uncarried = countUncarried({leftovers, costs, carriable})
    if (uncarried.count > NOTHING_UNCARRIED)
      yield* Log.info('design would not carry a node onto a partner the tree it came from does not place it under', {
        kind: input.kind,
        uncarried: uncarried.count,
        leftovers: leftovers.length,
        examples: uncarried.examples,
      })
    const carried = carriableCosts({costs, carriable})
    const absorbs = readAbsorbs({
      dropped: new Set(inverted.map((one) => one.edge.left.key)),
      parents: lineage.left.parents,
      edges: assigned.edges,
    })
    const units = unitKeys(pageUnits(input.right))
    const expandsIntoOne = (node: Ref): boolean => {
      const held = nodes.get(address(node))
      return (
        held !== undefined &&
        'kind' in held &&
        standsForANodeOfItsOwn(held) &&
        lineage.left.descendants.get(node.key) === ONE_PART
      )
    }
    const stage = (solved: Pairings): CoverInput => ({
      solved,
      units,
      expandsIntoOne,
      costs: carried,
      refuse,
      carriable: carriableWith,
      under: (node) => depthOfDesign(node.key),
      encloses: (over, node) => sitsUnder({lineage: lineage.left, key: node.key, over: over.key}),
      above: (over, node) => sitsUnder({lineage: lineage.right, key: node.key, over: over.key}),
      parentSupport: (edges) => {
        const parents = readAbove({parents: lineage.left.parents, solved: {edges, refused: []}})
        const previous = readExplained(input.explained?.edges ?? [])
        const held = new Set(edges.map((edge) => edge.right.key))
        return (node, candidate) => {
          const upTo = parents.get(node.key)?.key
          if (upTo === undefined || above.has(node.key)) return NO_EVIDENCE
          return parentCredit({
            nesting,
            from: candidate.key,
            upTo,
            claimed: held,
            explained: previous,
            rules: input.rules,
          })
        }
      },
      absorbs,
      band: input.band,
    })
    const joined = input.pairing.covers.reduce((solved, cover) => cover(stage(solved)), offered)
    const anchoredByCover = new Set(joined.edges.flatMap((edge) => (anchorsItsPair(edge) ? [address(edge.right)] : [])))
    const yielded = doubted.filter((one) => anchoredByCover.has(address(one.edge.right)))
    const held = doubted.filter((one) => !anchoredByCover.has(address(one.edge.right)))
    if (yielded.length > NOTHING_CROWDED)
      yield* Log.info(
        'design gave the element a seat it doubts had taken to a pair it stands behind, and left the doubted node refused',
        {
          kind: input.kind,
          yielded: yielded.length,
          doubted: doubted.length,
          examples: yielded.slice(NOTHING_CROWDED, CROWDED_SHOWN).map(sayCrowded),
        },
      )
    const covered: Pairings = {
      edges: [...joined.edges, ...held.map((one) => one.edge)],
      refused: [
        ...joined.refused.map(readContests(joined.edges, {differs, margin: input.band.margin})),
        ...yielded.map(refusedCrowded),
        ...assigned.refused
          .filter(standsOut)
          .map((refusal): Refusal => (unbuiltAt.has(address(refusal.node)) ? {...refusal, why: 'unbuilt'} : refusal)),
        ...refusedForStatingNoArea({left: input.left, placed: left}),
      ],
    }
    if (covered.edges.length !== assigned.edges.length)
      yield* Log.info('design pairing completed its assignment into an edge cover', {
        kind: input.kind,
        assigned: assigned.edges.length,
        covered: covered.edges.length,
        refusedBefore: assigned.refused.length,
        refusedAfter: covered.refused.length,
        invertedAbsorbed: covered.edges.filter(
          (edge) => edge.cover?.level === COVER_JOINED && invertedAt.has(address(edge.left)),
        ).length,
      })
    const unwitnessed = unwitnessedPairs({edges: covered.edges, left: input.left, right: input.right})
    const unwitnessedAt = new Set(unwitnessed.map((one) => address(one.edge.left)))
    const witnessed: Pairings = {
      edges: covered.edges.filter((edge) => !unwitnessedAt.has(address(edge.left))),
      refused: [...covered.refused, ...unwitnessed.map((one) => refusedPair(one.edge, 'unbuilt'))],
    }
    if (unwitnessed.length > NOTHING_UNWITNESSED)
      yield* Log.info(
        'design refused a seat no element outside its own chain was ever scored against and the element renders no text at all, while the design node it took states text',
        {
          kind: input.kind,
          unwitnessed: unwitnessed.length,
          covered: covered.edges.length,
          examples: unwitnessed.slice(NOTHING_UNWITNESSED, UNWITNESSED_SHOWN).map(sayUnwitnessed),
        },
      )
    yield* logUnjoined({kind: input.kind, covered: witnessed, costs, carried, refuse})
    const settledMapping = yield* input.pairing.stabiliser({
      kind: input.kind,
      fresh: witnessed.edges,
      refused: witnessed.refused,
      previous: input.previous,
      band: input.band,
      revision: input.revision,
      inverts: invertsSettled,
    })
    const wrappers = explainedWrappers({
      kind: input.kind,
      edges: settledMapping.edges,
      above: lineage.left.parents,
      nesting,
    })
    const explained = keepExplained({mapping: settledMapping, wrappers, explained: input.explained})
    const mapping: Mapping = {...explained, culled: candidacy.culled}
    const complete = blind.complete && grounded.complete
    yield* Log.info('design pairing settled a page', {
      kind: input.kind,
      leftNodes: left.length,
      rightNodes: right.length,
      candidatesKept: kept,
      candidatesDropped: candidacy.dropped,
      candidatesCulledRecorded: candidacy.culled.length,
      edges: mapping.edges.length,
      revision: mapping.revision,
      matched: countStanding(mapping, 'matched'),
      tentative: countStanding(mapping, 'tentative'),
      lost: countStanding(mapping, 'lost'),
      orphan: countStanding(mapping, 'orphan'),
      complete,
      pending: grounded.pending.length,
      wrappersExplained: wrappers.length,
    })
    return {value: mapping, complete, pending: grounded.pending}
  })
