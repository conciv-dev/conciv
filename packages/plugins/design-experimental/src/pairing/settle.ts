import {readSide} from './sides.js'
import type {Ref} from '../model/ref.js'
import {Clock, Effect, Option} from 'effect'
import {readSitePosition} from '../page/stamps.js'
import type {WidthBand} from '../page/intervals.js'
import {ScorerFactory} from '../services/scorer.js'
import {Candidates} from '../services/candidates.js'
import {KindMatchers} from '../services/matchers.js'
import {Covers, Solver} from '../services/solver.js'
import {Stabiliser} from '../services/stabiliser.js'
import {Log} from '@conciv/backend-plugin-api/effect'
import {readAppearance} from '../model/appearance.js'
import {CANDIDATES_KEPT, runPairing} from './pair.js'
import {ChosenStrategies} from '../services/chosen.js'
import {declaredSeeds, readClaims} from './declared.js'
import type {RankedCatalog} from '../model/component.js'
import {sameModelKind, wrapperKind} from './wrappers.js'
import {MappingStore} from '../services/mapping-store.js'
import type {CallerSession} from '../services/session.js'
import type {PageClaim, PageStamp} from '../page/stamps.js'
import {ProjectComponents} from '../services/components.js'
import {Measurer, type Reading} from '../services/measurer.js'
import {readPageHash, readTreeHash} from '../identity/hashes.js'
import {framedAs, noDocuments} from '../tools/held-documents.js'
import {type DesignError, designErrors} from '../errors/errors.js'
import type {ChosenStrategies as Chosen, RunFacts} from '../model/run.js'
import {DesignSource, readDesignTree} from '../services/design-source.js'
import type {KindMatchers as Matchers, Pairing} from '../model/pairing.js'
import {absorbedUnits, designUnits, pageUnits, unitKeys} from './canonical.js'
import {type Correspondence, heldCorrespondence} from '../components/fom-com.js'
import {type Edge, type EdgeKind, edgeModels, SOLVED_KIND} from '../model/edge.js'
import type {DesignRef, PageRef, Pasted, Region, Unanswered} from '../tools/schemas.js'
import {heldStampings, placeInstances, readSrcTree, stampEdges} from '../identity/trees.js'
import {MEASURE_RESERVE, MEASURED_BAND, MEASURED_TOLERANCES, NO_DIALECT} from './tolerances.js'
import type {AnyNode, CssomNode, DomNode, FomNode, Measured, SeenNode, SrcNode} from '../model/nodes.js'
import {observationOfWidth, seenComponents, seenDesign, seenPage, seenSource, seenStyles} from '../store/seen.js'
import {
  type Answer,
  cutByTransport,
  type Deadline,
  NOTHING_UNREACHED,
  type Tree,
  type Unreached,
  type Unserved,
} from '../model/tree.js'
import {
  type DesignFrame,
  framesToMeasure,
  governFrames,
  NOTHING_IN_THE_BAND,
  PAST_THE_DEADLINE,
  widthlessFrames,
  withinBand,
} from './governs.js'
import {
  type Mapping,
  mappingOfKind,
  mappingOfKinds,
  type Moved,
  pageOutgrew,
  pairingMoved,
  persistMapping,
  readPairedFingerprints,
  type Revision,
  reviveMapping,
  type Seen,
  seenAt,
  type StandingEntry,
  UNSEEN,
  type Unseen,
} from '../model/mapping.js'

export type SettleInput = {
  readonly session: CallerSession
  readonly designs: readonly DesignRef[]
  readonly page: PageRef
  readonly region: Region | null
  readonly boundaries: readonly number[]
  readonly deadline: Deadline
  readonly repair?: boolean
} & (
  | {readonly designFrames: readonly ReadFrame[]}
  | {
      readonly siblings: readonly DesignRef[]
      readonly documents: ReadonlyMap<string, Pasted>
      readonly reread?: boolean
    }
)

export type SettledFrame = Answer<Mapping> & {
  readonly unanswered: Unanswered | null
  readonly design: DesignRef
  readonly band: WidthBand
  readonly tree: Tree<FomNode>
  readonly readings: readonly Measured[]
  readonly paired: boolean
  readonly page: Tree<DomNode> | null
  readonly cssom: Tree<CssomNode> | null
  readonly stamps: readonly PageStamp[]
  readonly claims: readonly PageClaim[]
  readonly unreached: readonly Unreached[]
}

type SettleAnswer = Answer<Mapping> & {
  readonly unanswered: readonly Unanswered[]
  readonly paired: boolean
  readonly unserved: readonly Unserved[]
  readonly unreached: readonly Unreached[]
  readonly frames: readonly SettledFrame[]
  readonly design: Tree<FomNode> | null
  readonly page: Tree<DomNode> | null
  readonly cssom: Tree<CssomNode> | null
  readonly stamps: readonly PageStamp[]
  readonly claims: readonly PageClaim[]
  readonly readings: readonly Measured[]
}

export type SettleServices =
  | Matchers
  | Candidates
  | Chosen
  | DesignSource
  | MappingStore
  | Measurer
  | ProjectComponents
  | ScorerFactory
  | Solver
  | Covers
  | Stabiliser

const CATALOGUED = 200

const WRAPPER_KIND = wrapperKind(SOLVED_KIND)

const CANONICAL_KINDS: readonly EdgeKind[] = edgeModels(SOLVED_KIND)
  .map(sameModelKind)
  .filter((kind) => kind !== null)

const ANSWERED_KINDS: readonly EdgeKind[] = [...new Set([SOLVED_KIND, ...CANONICAL_KINDS])]

const readRecordedWrappers = (recorded: Mapping | null): Mapping | null =>
  WRAPPER_KIND === null ? null : mappingOfKind(recorded, WRAPPER_KIND)

const NO_STAMPS: readonly PageStamp[] = []

const NO_SEEN: readonly SeenNode[] = []

const NOTHING_STAMPED = 0

const seenStamped = (input: {
  readonly stamps: readonly PageStamp[]
  readonly src: Tree<SrcNode>
}): readonly SeenNode[] =>
  input.stamps.length === NOTHING_STAMPED
    ? NO_SEEN
    : [...seenComponents(placeInstances(input.stamps).placed), ...seenSource(input.src)]

const authoredStamps = (input: {
  readonly stamps: readonly PageStamp[]
  readonly openings: MappingStore['openings']
  readonly route: string
}): Effect.Effect<Tree<SrcNode>, DesignError> =>
  Effect.gen(function* () {
    const files = [
      ...new Set(
        input.stamps.flatMap((stamp) => {
          const at = readSitePosition(stamp.site)
          return at === null ? [] : [at.file]
        }),
      ),
    ]
    const read = yield* Effect.forEach(files, input.openings)
    return readSrcTree({
      stamps: input.stamps,
      openings: read.filter((file) => file !== null),
      route: input.route,
    })
  })

const UNMEASURED: Revision = 'unmeasured'

const UNWRITTEN: Revision = 'unwritten'

const NOTHING_LEFT = 0

const ASKED_KINDS: readonly EdgeKind[] = [SOLVED_KIND, 'dom-cssom', 'fom-src']

const STYLE_DESIGN_SOURCE = 'the style attribution'

const SOURCE_PAIRING_DESIGN_SOURCE = 'the source pairing'

const SPENT = 'the run spent its budget on the page solve and paired nothing of this kind'

const UNREAD = 'the page read nothing of this model beyond its root, so there was nothing to pair'

const PARTLY = 'the solve left nodes of this kind unassigned, so what it paired of them is partial'

const UNANSWERED =
  'the pairing read back from the store holds nothing of this kind, and the store does not record whether the run that settled it reached this design source, so this answer does not stand for one'

const PARTLY_STORED =
  'the pairing read back from the store holds a standing of this kind at some of the nodes this reading has and none at the rest, so the run that settled it answered this design source for part of them and the rest are unanswered'

const ONLY_ROOT = 1

const PART_OF_THE_PAIRING =
  'a pairing this call started answered for part of the design nodes it was given, and the rest are in pending'

const unansweredFrame = (input: FrameInput, reason: Unanswered['reason']): Unanswered => ({
  design: input.frame.design,
  governs: input.band,
  reason,
})

type Joined = Answer<{readonly edges: readonly Edge[]; readonly standings: readonly StandingEntry[]}> & {
  readonly unreached: readonly Unreached[]
}

const NOTHING_PAIRED = {edges: [], standings: []}

const NO_PENDING: readonly Ref[] = []

const spentAt = (designSource: string, left: Tree<AnyNode>): Joined => ({
  value: NOTHING_PAIRED,
  complete: false,
  pending: readSide(left).map((one) => one.ref),
  unreached: [{designSource, reason: SPENT}],
})

const unreadAt = (designSource: string): Joined => ({
  value: NOTHING_PAIRED,
  complete: true,
  pending: NO_PENDING,
  unreached: [{designSource, reason: UNREAD}],
})

const unansweredAt = (designSource: string, left: Tree<AnyNode>): Joined => ({
  value: NOTHING_PAIRED,
  complete: false,
  pending: readSide(left).map((one) => one.ref),
  unreached: [{designSource, reason: UNANSWERED}],
})

const ANSWERED_BEFORE: Joined = {
  value: NOTHING_PAIRED,
  complete: true,
  pending: NO_PENDING,
  unreached: NOTHING_UNREACHED,
}

const partlyStored = (designSource: string, pending: readonly Ref[]): Joined => ({
  value: NOTHING_PAIRED,
  complete: false,
  pending,
  unreached: [{designSource, reason: PARTLY_STORED}],
})

const NOTHING_STOOD = 0

const standingsOfKind = (recorded: Mapping | null, kind: EdgeKind): ReadonlySet<string> =>
  new Set((recorded?.standings ?? []).flatMap((entry) => (entry.at.kind === kind ? [seenAt(entry.at.left)] : [])))

const readStoredDesignSource = (input: {
  readonly recorded: Mapping | null
  readonly kind: EdgeKind
  readonly designSource: string
  readonly left: Tree<AnyNode>
  readonly reachable: boolean
}): Joined => {
  if (!input.reachable) return unreadAt(input.designSource)
  const stood = standingsOfKind(input.recorded, input.kind)
  if (stood.size === NOTHING_STOOD) return unansweredAt(input.designSource, input.left)
  const pending = readSide(input.left)
    .filter((one) => !stood.has(seenAt(one.ref)))
    .map((one) => one.ref)
  return pending.length === NOTHING_LEFT ? ANSWERED_BEFORE : partlyStored(input.designSource, pending)
}

const answeredEvery = (parts: readonly {readonly complete: boolean}[]): boolean => parts.every((part) => part.complete)

const alsoPaired = (input: {
  readonly kind: EdgeKind
  readonly left: Tree<AnyNode>
  readonly right: Tree<AnyNode>
  readonly designSource: string
  readonly recorded: Mapping | null
  readonly carried: Mapping | null
  readonly pairing: Pairing
  readonly ms: number
}): Effect.Effect<Joined, DesignError> =>
  Effect.gen(function* alsoPair() {
    if (input.ms === NOTHING_LEFT) return spentAt(input.designSource, input.left)
    if (Object.keys(input.right.byKey).length <= ONLY_ROOT) return unreadAt(input.designSource)
    const answer = yield* runPairing({
      kind: input.kind,
      left: input.left,
      right: input.right,
      seeds: [],
      previous: mappingOfKind(input.recorded, input.kind),
      explained: null,
      carried: input.carried,
      pairing: input.pairing,
      deadline: {ms: input.ms},
      rules: MEASURED_TOLERANCES,
      dialect: NO_DIALECT,
      band: MEASURED_BAND,
      keep: CANDIDATES_KEPT,
      revision: UNWRITTEN,
    }).pipe(Effect.timeoutOption(input.ms))
    if (Option.isNone(answer)) return spentAt(input.designSource, input.left)
    return {
      value: {edges: answer.value.value.edges, standings: answer.value.value.standings},
      complete: answer.value.complete,
      pending: answer.value.pending,
      unreached: answer.value.complete ? [] : [{designSource: input.designSource, reason: PARTLY}],
    }
  })

const sayUnreached = (
  target: {readonly route: string; readonly designs: readonly DesignRef[]},
  frames: readonly DesignFrame[],
  unreached: readonly Unreached[],
) =>
  frames.length > NOTHING_READ
    ? Effect.void
    : Log.warn('design could not read the design, it measures the page and answers without it', {
        route: target.route,
        design: target.designs.map((ref) => ref.file),
        unreached: unreached.map((one) => `${one.designSource}: ${one.reason}`),
      })

const emptyMapping = (previous: Mapping | null): Mapping =>
  reviveMapping({edges: [], standings: [], revision: previous?.revision ?? UNMEASURED, fingerprints: null})

const keptMapping = (previous: Mapping | null): Mapping => previous ?? emptyMapping(previous)

const NO_FRAMES: readonly SettledFrame[] = []

const NOTHING_UNANSWERED: readonly Unanswered[] = []

const NOTHING_READ = 0

const answeredWithoutDesign = (input: {
  readonly answered: Mapping | null
  readonly measured: Reading
  readonly unreached: readonly Unreached[]
}): SettleAnswer => {
  const [first] = input.measured.value
  return {
    value: keptMapping(input.answered),
    complete: false,
    unanswered: NOTHING_UNANSWERED,
    pending: input.measured.pending,
    paired: false,
    unserved: input.measured.unserved,
    unreached: input.unreached,
    frames: NO_FRAMES,
    design: null,
    page: first?.dom ?? null,
    cssom: first?.cssom ?? null,
    stamps: first?.stamps ?? NO_STAMPS,
    claims: readClaims(first ?? null),
    readings: input.measured.value,
  }
}

const NOTHING_DROPPED = 0

const NOTHING_DOUBTED: readonly string[] = []

const sayRelated = (input: {
  readonly route: string
  readonly design: string
  readonly catalogue: RankedCatalog
  readonly related: Correspondence
}) =>
  Effect.gen(function* () {
    if (input.related.dropped.length > NOTHING_DROPPED)
      yield* Log.warn('design kept a component correspondence out of the store because no producer named its node', {
        route: input.route,
        design: input.design,
        dropped: input.related.dropped,
      })
    yield* Log.debug('design related the design to the components this project renders', {
      route: input.route,
      design: input.design,
      components: input.catalogue.components.length,
      related: input.related.edges.length,
    })
  })

const remainingMs = (deadline: Deadline, startedAt: number) =>
  Effect.map(Clock.currentTimeMillis, (now) => Math.max(NOTHING_LEFT, deadline.ms - (now - startedAt)))

type FrameInput = {
  readonly frame: DesignFrame
  readonly band: WidthBand
  readonly readings: readonly Measured[]
  readonly page: PageRef
  readonly pairing: Pairing
  readonly strategies: Chosen
  readonly store: MappingStore
  readonly components: ProjectComponents
  readonly measured: Reading
  readonly deadline: Deadline
  readonly startedAt: number
  readonly designMs: number
  readonly measureMs: number
  readonly repair: boolean
}

const unansweredWithoutReading = (input: FrameInput): Unanswered | null =>
  input.measured.unserved.some((one) => cutByTransport(one) && withinBand(input.band, one.width))
    ? null
    : unansweredFrame(input, NOTHING_IN_THE_BAND)

const keptFrame = (input: {
  readonly frame: DesignFrame
  readonly band: WidthBand
  readonly readings: readonly Measured[]
  readonly answered: Mapping | null
  readonly reading: Measured | null
  readonly complete: boolean
  readonly unanswered: Unanswered | null
  readonly pending: readonly Ref[]
  readonly unreached: readonly Unreached[]
}): SettledFrame => ({
  design: input.frame.design,
  band: input.band,
  tree: input.frame.tree,
  readings: input.readings,
  value: keptMapping(input.answered),
  unanswered: input.unanswered,
  complete: input.complete,
  pending: input.pending,
  paired: false,
  page: input.reading?.dom ?? null,
  cssom: input.reading?.cssom ?? null,
  stamps: input.reading?.stamps ?? NO_STAMPS,
  claims: readClaims(input.reading),
  unreached: input.unreached,
})

const whyItWouldPairAgain = (sides: {
  readonly mapping: Mapping | null
  readonly left: Tree<FomNode>
  readonly right: Tree<DomNode>
  readonly styles: Tree<CssomNode>
  readonly seen: Seen
}): Moved | Unseen | null => {
  const {mapping} = sides
  if (mapping === null) return null
  const moved = pairingMoved({...sides, mapping})
  if (moved !== null) return moved
  return pageOutgrew({right: sides.right, seen: sides.seen}) ? UNSEEN : null
}

type Serving = {readonly serves: boolean; readonly previous: Mapping | null}

const servesWhatItStored = (input: {
  readonly store: MappingStore
  readonly at: {
    readonly route: string
    readonly design: string
    readonly designNodes: number
    readonly pageNodes: number
  }
  readonly stored: Mapping | null
  readonly moved: Moved | Unseen | null
  readonly repair: boolean
}): Effect.Effect<Serving, DesignError> =>
  Effect.gen(function* servedStored() {
    const {at, stored} = input
    if (stored === null) return {serves: false, previous: null}
    const vouched = yield* input.store.vouches({revision: stored.revision})
    const otherwise = vouched.state === 'settled-otherwise'
    const refused: Serving = {
      serves: false,
      previous: input.moved === 'keys' || otherwise ? null : stored,
    }
    if (otherwise)
      yield* Log.info(
        'design re-pairs a target because the pairing it stored was settled under strategies this call does not run, and it carries none of that pairing into the run it makes instead',
        {...at, revision: stored.revision, why: vouched.why},
      )
    if (input.moved !== null || input.repair) {
      yield* Log.info(
        'design re-pairs a target because the page or the design it holds a pairing for is no longer the one that pairing was settled against, which moved names, or because the call asked for it whatever the pairing it holds says, which asked names',
        {
          ...at,
          revision: stored.revision,
          moved: input.moved,
          asked: input.repair,
        },
      )
      return refused
    }
    if (otherwise) return refused
    if (vouched.state === 'moved') {
      yield* Log.info(
        'design re-pairs a target because the pairing it stored was settled by code this call does not run',
        {...at, revision: stored.revision, why: vouched.why},
      )
      return refused
    }
    yield* Log.info('design read a settled target instead of pairing it', {
      ...at,
      revision: stored.revision,
      edges: stored.edges.length,
      vouched: vouched.state,
      why: vouched.state === 'unvouched' ? vouched.why : NOTHING_DOUBTED,
      paired: false,
    })
    return {serves: true, previous: stored}
  })

const settleFrame = Effect.fn('design.settle.frame')(function* settleOne(input: FrameInput) {
  const left = input.frame.tree
  const target = {route: input.page.route, design: input.frame.design}
  const recorded = yield* input.store.read(target)
  const stored = mappingOfKind(recorded, SOLVED_KIND)
  const answered = mappingOfKinds(recorded, ANSWERED_KINDS)
  const explained = readRecordedWrappers(recorded)
  const [first] = input.readings
  if (first === undefined) {
    yield* Log.warn('design settled nothing for a frame because the page measured nothing in the band it governs', {
      route: input.page.route,
      design: input.frame.design.node,
      band: `${String(input.band.from)}-${input.band.to === null ? 'up' : String(input.band.to)}`,
    })
    return keptFrame({
      ...input,
      answered,
      reading: null,
      complete: false,
      unanswered: unansweredWithoutReading(input),
      pending: input.measured.pending,
      unreached: [],
    })
  }
  const observation = observationOfWidth(first.width)
  const interval = {width: Math.round(first.width), ...first.interval}
  const seen = yield* input.store.seen(target)
  const moved = whyItWouldPairAgain({mapping: stored, left, right: first.dom, styles: first.cssom, seen})
  const serving = yield* servesWhatItStored({
    store: input.store,
    at: {
      route: input.page.route,
      design: input.frame.design.node,
      designNodes: Object.keys(left.byKey).length,
      pageNodes: Object.keys(first.dom.byKey).length,
    },
    stored,
    moved,
    repair: input.repair,
  })
  if (serving.serves) {
    const designSources = [
      readStoredDesignSource({
        recorded,
        kind: 'dom-cssom',
        designSource: STYLE_DESIGN_SOURCE,
        left: first.dom,
        reachable: Object.keys(first.cssom.byKey).length > ONLY_ROOT,
      }),
      readStoredDesignSource({
        recorded,
        kind: 'fom-src',
        designSource: SOURCE_PAIRING_DESIGN_SOURCE,
        left,
        reachable: first.stamps.length > NOTHING_STAMPED,
      }),
    ]
    return keptFrame({
      ...input,
      answered,
      reading: first,
      complete: answeredEvery([input.measured, ...designSources]),
      unanswered: null,
      pending: [...input.measured.pending, ...designSources.flatMap((designSource) => designSource.pending)],
      unreached: designSources.flatMap((designSource) => designSource.unreached),
    })
  }
  const paired = yield* runPairing({
    kind: 'fom-dom',
    left,
    right: first.dom,
    styles: first.cssom,
    seeds: declaredSeeds({claims: readClaims(first), design: left, page: first.dom}),
    previous: serving.previous,
    explained,
    carried: null,
    pairing: input.pairing,
    deadline: {ms: yield* remainingMs(input.deadline, input.startedAt)},
    rules: MEASURED_TOLERANCES,
    dialect: NO_DIALECT,
    band: MEASURED_BAND,
    keep: CANDIDATES_KEPT,
    revision: UNWRITTEN,
  }).pipe(Effect.timeoutOption(yield* remainingMs(input.deadline, input.startedAt)))
  if (Option.isNone(paired)) {
    yield* Log.warn('design ran past its deadline and kept what it had', {
      route: input.page.route,
      design: input.frame.design.node,
      deadlineMs: input.deadline.ms,
    })
    return keptFrame({
      ...input,
      answered,
      reading: first,
      complete: false,
      unanswered: unansweredFrame(input, PAST_THE_DEADLINE),
      pending: Object.keys(left.byKey).map((key) => ({model: 'fom', key})),
      unreached: [],
    })
  }
  const pairedAt = yield* Clock.currentTimeMillis
  const span = yield* Effect.currentSpan.pipe(Effect.orElseSucceed(() => null))
  const concluded = {
    ...paired.value.value,
    fingerprints: readPairedFingerprints({mapping: paired.value.value, left, right: first.dom, styles: first.cssom}),
  }
  const run: RunFacts = {
    strategies: input.strategies,
    tolerances: MEASURED_TOLERANCES,
    band: MEASURED_BAND,
    designHash: readTreeHash(left),
    pageHash: readPageHash(first.dom),
    timings: {
      designMs: input.designMs,
      measureMs: input.measureMs,
      pairMs: pairedAt - input.startedAt - input.designMs - input.measureMs,
      totalMs: pairedAt - input.startedAt,
    },
    traceId: span === null ? null : span.traceId,
    widthProbes: input.measured.probes,
  }
  const absorbed = {design: designUnits(left), page: pageUnits(first.dom)}
  const canonical = {
    design: absorbedUnits('fom-fom', absorbed.design),
    page: absorbedUnits('dom-dom', absorbed.page),
  }
  const src = yield* authoredStamps({stamps: first.stamps, openings: input.store.openings, route: input.page.route})
  const painted = yield* alsoPaired({
    kind: 'dom-cssom',
    left: first.dom,
    right: first.cssom,
    designSource: STYLE_DESIGN_SOURCE,
    recorded,
    carried: null,
    pairing: input.pairing,
    ms: yield* remainingMs(input.deadline, input.startedAt),
  })
  const defined = yield* alsoPaired({
    kind: 'fom-src',
    left,
    right: src,
    designSource: SOURCE_PAIRING_DESIGN_SOURCE,
    recorded,
    carried: reviveMapping({
      edges: [...concluded.edges, ...stampEdges(first.stamps)],
      standings: [],
      revision: UNWRITTEN,
      fingerprints: null,
    }),
    pairing: input.pairing,
    ms: yield* remainingMs(input.deadline, input.startedAt),
  })
  const nodes = [
    ...seenDesign(left, unitKeys(absorbed.design)),
    ...seenPage(first.dom, readAppearance(first.cssom), unitKeys(absorbed.page)),
    ...seenStyles(first.cssom),
    ...seenStamped({stamps: first.stamps, src}),
  ]
  const anchored = new Set(nodes.map((node) => seenAt(node)))
  const stampings = heldStampings({stamps: first.stamps, anchored})
  if (stampings.dropped.length > NOTHING_STAMPED)
    yield* Log.warn('design kept a stamped correspondence out of the store because no producer named its node', {
      route: input.page.route,
      design: input.frame.design.node,
      dropped: stampings.dropped,
    })
  const catalogue = yield* input.components.listed({limit: CATALOGUED})
  const related = heldCorrespondence({design: left, components: catalogue.components, anchored})
  yield* sayRelated({route: input.page.route, design: input.frame.design.file, catalogue, related})
  const revision = yield* input.store.write({
    ...target,
    culled: concluded.culled,
    mapping: reviveMapping({
      ...persistMapping(concluded),
      edges: [
        ...concluded.edges,
        ...stampings.edges,
        ...related.edges,
        ...canonical.design.edges,
        ...canonical.page.edges,
        ...painted.value.edges,
        ...defined.value.edges,
      ],
      standings: [
        ...concluded.standings,
        ...stampings.standings,
        ...related.standings,
        ...canonical.design.standings,
        ...canonical.page.standings,
        ...painted.value.standings,
        ...defined.value.standings,
      ],
    }),
    observation,
    interval,
    nodes: [...nodes, ...related.nodes],
    run,
    said: input.measured.said,
  })
  const settled = {
    ...paired.value,
    value: reviveMapping({
      ...persistMapping(concluded),
      edges: [...concluded.edges, ...canonical.design.edges, ...canonical.page.edges],
      standings: [...concluded.standings, ...canonical.design.standings, ...canonical.page.standings],
      revision,
    }),
  }
  const answeredWhole = answeredEvery([settled, painted, defined])
  yield* Log.info('design paired a target and wrote what it concluded', {
    route: input.page.route,
    design: input.frame.design.file,
    node: input.frame.design.node,
    governs: `${String(input.band.from)}-${input.band.to === null ? 'up' : String(input.band.to)}`,
    designNodes: Object.keys(left.byKey).length,
    pageNodes: Object.keys(first.dom.byKey).length,
    width: first.width,
    interval: `${String(interval.from)}-${String(interval.to)}`,
    intervalEdges: `${interval.fromEdge}/${interval.toEdge}`,
    intervals: input.readings.length,
    probes: input.measured.probes,
    recorded: input.measured.said !== null,
    revision: settled.value.revision,
    observation,
    edges: settled.value.edges.length,
    designUnitsAbsorbed: absorbed.design.length,
    pageUnitsAbsorbed: absorbed.page.length,
    decidedBy: ASKED_KINDS.map((kind) => `${kind}:${input.pairing.matchers.of(kind).named}`),
    painted: painted.value.edges.length,
    defined: defined.value.edges.length,
    complete: answeredWhole,
    paired: true,
  })
  return {
    design: input.frame.design,
    band: input.band,
    tree: left,
    readings: input.readings,
    value: settled.value,
    unanswered: null,
    complete: answeredWhole,
    pending: [...settled.pending, ...painted.pending, ...defined.pending],
    paired: true,
    page: first.dom,
    cssom: first.cssom,
    stamps: first.stamps,
    claims: readClaims(first),
    unreached: [
      ...painted.unreached,
      ...defined.unreached,
      ...(settled.complete
        ? []
        : [{designSource: `the page pairing of ${input.frame.design.node}`, reason: PART_OF_THE_PAIRING}]),
    ],
  } satisfies SettledFrame
})

type ReadFrame = {
  readonly design: DesignRef
  readonly tree: Tree<FomNode> | null
  readonly unreached: readonly Unreached[]
}

const readFrames = (input: {
  readonly designs: readonly DesignRef[]
  readonly documents: ReadonlyMap<string, Pasted>
  readonly reread: boolean
  readonly source: DesignSource
  readonly deadline: Deadline
  readonly startedAt: number
}): Effect.Effect<readonly ReadFrame[]> =>
  Effect.forEach(input.designs, (ref) =>
    Effect.gen(function* readFrame() {
      const spent = yield* Clock.currentTimeMillis
      const designMs = Math.max(NOTHING_LEFT, input.deadline.ms - MEASURE_RESERVE.ms - (spent - input.startedAt))
      const handed = input.documents.get(framedAs(ref))
      const asked = handed === undefined ? {ref, reread: input.reread} : {pasted: handed, ref}
      const answered = yield* readDesignTree(
        input.source.read(asked).pipe(
          Effect.timeoutOrElse({
            duration: designMs,
            orElse: () => Effect.fail(designErrors.DEADLINE_PASSED({ms: designMs})),
          }),
        ),
      )
      return {design: ref, ...answered}
    }),
  )

const joinedFrames = (input: {
  readonly settled: readonly SettledFrame[]
  readonly measured: Reading
  readonly ungoverned: readonly Unserved[]
  readonly designSources: readonly Unreached[]
  readonly answered: Mapping | null
  readonly fallback: Measured
  readonly frames: readonly DesignFrame[]
}): SettleAnswer => {
  const [primary] = input.settled
  const held = primary ?? null
  return {
    value: held?.value ?? keptMapping(input.answered),
    complete: answeredEvery([input.measured, ...input.settled]) && input.ungoverned.length === NOTHING_READ,
    unanswered: input.settled.flatMap((frame) => (frame.unanswered === null ? [] : [frame.unanswered])),
    pending: [...input.measured.pending, ...input.settled.flatMap((frame) => frame.pending)],
    paired: input.settled.some((frame) => frame.paired),
    unserved: [...input.measured.unserved, ...input.ungoverned],
    unreached: [...input.designSources, ...input.settled.flatMap((frame) => frame.unreached)],
    frames: input.settled,
    design: held?.tree ?? input.frames[0]?.tree ?? null,
    page: held?.page ?? input.fallback.dom,
    cssom: held?.cssom ?? input.fallback.cssom,
    stamps: held?.stamps ?? input.fallback.stamps,
    claims: held?.claims ?? readClaims(input.fallback),
    readings: input.measured.value,
  }
}

const measuredNothing = (input: {
  readonly measured: Reading
  readonly answered: Mapping | null
  readonly designSources: readonly Unreached[]
  readonly frames: readonly DesignFrame[]
}): SettleAnswer => ({
  value: keptMapping(input.answered),
  complete: false,
  unanswered: NOTHING_UNANSWERED,
  pending: input.measured.pending,
  paired: false,
  unserved: input.measured.unserved,
  unreached: input.designSources,
  frames: NO_FRAMES,
  design: input.frames[0]?.tree ?? null,
  page: null,
  cssom: null,
  stamps: NO_STAMPS,
  claims: readClaims(null),
  readings: input.measured.value,
})

const readTarget = (input: SettleInput, startedAt: number) =>
  Effect.gen(function* () {
    if ('designFrames' in input) return input.designFrames
    const scope = {source: yield* DesignSource, deadline: input.deadline, startedAt}
    const read = yield* readFrames({
      ...scope,
      designs: input.designs,
      documents: input.documents,
      reread: input.reread === true,
    })
    const siblings = yield* readFrames({...scope, designs: input.siblings, documents: noDocuments(), reread: false})
    return [...read, ...siblings]
  })

export const settleTarget = Effect.fn('design.settle')(function* settle(input: SettleInput) {
  const startedAt = yield* Clock.currentTimeMillis
  const measurer = yield* Measurer
  const store = yield* MappingStore
  const components = yield* ProjectComponents
  const strategies = yield* ChosenStrategies
  const pairing: Pairing = {
    matchers: yield* KindMatchers,
    candidates: yield* Candidates,
    scorer: yield* ScorerFactory,
    solver: yield* Solver,
    covers: (yield* Covers).completions,
    stabiliser: yield* Stabiliser,
  }
  const target = {route: input.page.route, designs: input.designs}
  const all = yield* readTarget(input, startedAt)
  const {frames: targetFrames, widths} = framesToMeasure(all)
  const frames = targetFrames.filter((frame) => input.designs.includes(frame.design))
  const unreached = all.flatMap((one) => one.unreached)
  yield* sayUnreached(target, frames, unreached)
  const readAt = yield* Clock.currentTimeMillis
  const measured = yield* measurer.read({
    session: input.session,
    page: input.page,
    widths,
    boundaries: input.boundaries,
    region: input.region,
    deadline: {ms: yield* remainingMs(input.deadline, startedAt)},
  })
  const measuredAt = yield* Clock.currentTimeMillis
  const [primaryRef] = input.designs
  const recorded = primaryRef === undefined ? null : yield* store.read({route: input.page.route, design: primaryRef})
  const answered = mappingOfKinds(recorded, ANSWERED_KINDS)
  const [firstReading] = measured.value
  if (frames.length === NOTHING_READ) return answeredWithoutDesign({answered, measured, unreached})
  const governing = governFrames({frames: targetFrames, readings: measured.value})
  const designSources = [...unreached, ...widthlessFrames(governing.widthless)]
  if (firstReading === undefined) {
    yield* Log.warn('design settled nothing because the page measured empty', {
      route: input.page.route,
      design: input.designs.map((ref) => ref.file),
      widths: widths.length,
    })
    return measuredNothing({measured, answered, designSources, frames})
  }
  const requested = governing.governed.filter((one) => frames.includes(one.frame))
  const settled = yield* Effect.forEach(requested, (governed) =>
    settleFrame({
      frame: governed.frame,
      band: governed.band,
      readings: governed.readings,
      page: input.page,
      pairing,
      strategies,
      store,
      components,
      measured,
      deadline: input.deadline,
      startedAt,
      designMs: readAt - startedAt,
      measureMs: measuredAt - readAt,
      repair: input.repair === true,
    }),
  )
  return joinedFrames({
    settled,
    measured,
    ungoverned: governing.ungoverned,
    designSources,
    answered,
    fallback: firstReading,
    frames,
  })
})
