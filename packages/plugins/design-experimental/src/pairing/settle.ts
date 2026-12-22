import {Log} from '@conciv/backend-plugin-api/effect'
import {Clock, Effect, Option} from 'effect'
import {heldCorrespondence, type Correspondence} from '../components/fom-com.js'
import {designErrors, type DesignError} from '../errors/errors.js'
import type {ComponentCatalog} from '../model/component.js'
import {edgeModels, SOLVED_KIND, type Edge, type EdgeKind} from '../model/edge.js'
import {readAppearance} from '../model/appearance.js'
import {readPageHash, readTreeHash} from '../identity/hashes.js'
import {heldStampings, placeInstances, readSrcTree, stampEdges} from '../identity/trees.js'
import {readSitePosition} from '../page/stamps.js'
import {
  contentMoved,
  keysKnown,
  mappingOfKind,
  mappingOfKinds,
  persistMapping,
  printsMoved,
  readPairedFingerprints,
  reviveMapping,
  seenAt,
  type Mapping,
  type Revision,
  type StandingEntry,
} from '../model/mapping.js'
import type {AnyNode, CssomNode, DomNode, FomNode, Measured, SrcNode} from '../model/nodes.js'
import type {Ref} from '../model/ref.js'
import type {RunFacts} from '../model/run.js'
import type {PageStamp} from '../page/stamps.js'
import type {Answer, Deadline, Tree, Unreached, Unserved} from '../model/tree.js'
import {absorbedUnits, designUnits, pageUnits, unitKeys} from './canonical.js'
import {CANDIDATES_KEPT, runPairing} from './pair.js'
import {readSide} from './sides.js'
import {sameModelKind, wrapperKind} from './wrappers.js'
import {MEASURED_BAND, MEASURED_TOLERANCES, MEASURE_RESERVE, NO_DIALECT} from './tolerances.js'
import {Candidates} from '../services/candidates.js'
import {KindMatchers} from '../services/matchers.js'
import {ChosenStrategies} from '../services/chosen.js'
import {ProjectComponents} from '../services/components.js'
import {DesignSource, readDesignTree} from '../services/design-source.js'
import {MappingStore} from '../services/mapping-store.js'
import {Measurer, type Reading} from '../services/measurer.js'
import {ScorerFactory} from '../services/scorer.js'
import type {Pairing} from '../services/pair.js'
import type {CallerSession} from '../services/session.js'
import {Covers, Solver} from '../services/solver.js'
import {Stabiliser} from '../services/stabiliser.js'
import {
  observationOfWidth,
  seenComponents,
  seenDesign,
  seenPage,
  seenSource,
  seenStyles,
  type SeenNode,
} from '../store/seen.js'
import type {DesignRef, PageRef, Pasted, Region} from '../tools/schemas.js'

export type SettleInput = {
  readonly session: CallerSession
  readonly design: DesignRef
  readonly document: Pasted | null
  readonly page: PageRef
  readonly region: Region | null
  readonly widths: readonly number[]
  readonly boundaries: readonly number[]
  readonly deadline: Deadline
  readonly reread?: boolean
}

type SettleAnswer = Answer<Mapping> & {
  readonly paired: boolean
  readonly unserved: readonly Unserved[]
  readonly unreached: readonly Unreached[]
  readonly design: Tree<FomNode> | null
  readonly page: Tree<DomNode> | null
  readonly cssom: Tree<CssomNode> | null
  readonly stamps: readonly PageStamp[]
  readonly readings: readonly Measured[]
}

export type SettleServices =
  | KindMatchers
  | Candidates
  | ChosenStrategies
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

export const STYLE_DOOR = 'the style attribution'

export const SOURCE_DOOR = 'the source pairing'

const SPENT = 'the run spent its budget on the page solve and paired nothing of this kind'

const UNREAD = 'the page read nothing of this model beyond its root, so there was nothing to pair'

const PARTLY = 'the solve left nodes of this kind unassigned, so what it paired of them is partial'

const ONLY_ROOT = 1

type Joined = Answer<{readonly edges: readonly Edge[]; readonly standings: readonly StandingEntry[]}> & {
  readonly unreached: readonly Unreached[]
}

const NOTHING_PAIRED = {edges: [], standings: []}

const NO_PENDING: readonly Ref[] = []

const spentAt = (door: string, left: Tree<AnyNode>): Joined => ({
  value: NOTHING_PAIRED,
  complete: false,
  pending: readSide(left).map((one) => one.ref),
  unreached: [{door, reason: SPENT}],
})

const unreadAt = (door: string): Joined => ({
  value: NOTHING_PAIRED,
  complete: true,
  pending: NO_PENDING,
  unreached: [{door, reason: UNREAD}],
})

const answeredEvery = (parts: readonly {readonly complete: boolean}[]): boolean => parts.every((part) => part.complete)

const alsoPaired = (input: {
  readonly kind: EdgeKind
  readonly left: Tree<AnyNode>
  readonly right: Tree<AnyNode>
  readonly door: string
  readonly recorded: Mapping | null
  readonly carried: Mapping | null
  readonly pairing: Pairing
  readonly ms: number
}): Effect.Effect<Joined, DesignError> =>
  Effect.gen(function* alsoPair() {
    if (input.ms === NOTHING_LEFT) return spentAt(input.door, input.left)
    if (Object.keys(input.right.byKey).length <= ONLY_ROOT) return unreadAt(input.door)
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
    if (Option.isNone(answer)) return spentAt(input.door, input.left)
    return {
      value: {edges: answer.value.value.edges, standings: answer.value.value.standings},
      complete: answer.value.complete,
      pending: answer.value.pending,
      unreached: answer.value.complete ? [] : [{door: input.door, reason: PARTLY}],
    }
  })

const sayUnreached = (
  target: {readonly route: string; readonly design: DesignRef},
  left: Tree<FomNode> | null,
  unreached: readonly Unreached[],
) =>
  left !== null
    ? Effect.void
    : Log.warn('design could not read the design, it measures the page and answers without it', {
        route: target.route,
        design: target.design.file,
        unreached: unreached.map((one) => `${one.door}: ${one.reason}`),
      })

const emptyMapping = (previous: Mapping | null): Mapping =>
  reviveMapping({edges: [], standings: [], revision: previous?.revision ?? UNMEASURED, fingerprints: null})

const keptMapping = (previous: Mapping | null): Mapping => previous ?? emptyMapping(previous)

const answeredWithoutDesign = (input: {
  readonly answered: Mapping | null
  readonly measured: Reading
  readonly unreached: readonly Unreached[]
}): SettleAnswer => {
  const [first] = input.measured.value
  return {
    value: keptMapping(input.answered),
    complete: false,
    pending: input.measured.pending,
    paired: false,
    unserved: input.measured.unserved,
    unreached: input.unreached,
    design: null,
    page: first?.dom ?? null,
    cssom: first?.cssom ?? null,
    stamps: first?.stamps ?? NO_STAMPS,
    readings: input.measured.value,
  }
}

const NOTHING_DROPPED = 0

const sayRelated = (input: {
  readonly route: string
  readonly design: string
  readonly catalogue: ComponentCatalog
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

const MIN_DESIGN_WIDTH = 240

const MAX_DESIGN_WIDTH = 4000

const designWidths = (design: Tree<FomNode> | null, asked: readonly number[]): readonly number[] => {
  if (design === null) return asked
  const width = Math.round(design.root.box.w)
  if (width < MIN_DESIGN_WIDTH || width > MAX_DESIGN_WIDTH) return asked
  return [width]
}

const remainingMs = (deadline: Deadline, startedAt: number) =>
  Effect.map(Clock.currentTimeMillis, (now) => Math.max(NOTHING_LEFT, deadline.ms - (now - startedAt)))

export const settleTarget = Effect.fn('design.settle')(function* settle(input: SettleInput) {
  const startedAt = yield* Clock.currentTimeMillis
  const source = yield* DesignSource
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
  const target = {route: input.page.route, design: input.design}
  const designMs = Math.max(NOTHING_LEFT, input.deadline.ms - MEASURE_RESERVE.ms)
  const read = yield* readDesignTree(
    source
      .read(input.document === null ? {ref: input.design, reread: input.reread === true} : {pasted: input.document})
      .pipe(
        Effect.timeoutOrElse({
          duration: designMs,
          orElse: () => Effect.fail(designErrors.DEADLINE_PASSED({ms: designMs})),
        }),
      ),
  )
  const left = read.tree
  const unreached = read.unreached
  yield* sayUnreached(target, left, unreached)
  const readAt = yield* Clock.currentTimeMillis
  const widths = designWidths(left, input.widths)
  const measured = yield* measurer.read({
    session: input.session,
    page: input.page,
    widths,
    boundaries: input.boundaries,
    region: input.region,
    deadline: {ms: yield* remainingMs(input.deadline, startedAt)},
  })
  const measuredAt = yield* Clock.currentTimeMillis
  const recorded = yield* store.read(target)
  const stored = mappingOfKind(recorded, SOLVED_KIND)
  const answered = mappingOfKinds(recorded, ANSWERED_KINDS)
  const explained = readRecordedWrappers(recorded)
  const [first] = measured.value
  if (left === null) return answeredWithoutDesign({answered, measured, unreached})
  if (first === undefined) {
    yield* Log.warn('design settled nothing because the page measured empty', {
      route: input.page.route,
      design: input.design.file,
      widths: input.widths.length,
    })
    const value = keptMapping(answered)
    return {
      value,
      complete: false,
      pending: measured.pending,
      paired: false,
      unserved: measured.unserved,
      unreached,
      design: left,
      page: null,
      cssom: null,
      stamps: NO_STAMPS,
      readings: measured.value,
    } satisfies SettleAnswer
  }
  const observation = observationOfWidth(first.width)
  const interval = {width: Math.round(first.width), ...first.interval}
  const seen = yield* store.seen(target)
  const known = stored !== null && keysKnown({mapping: stored, left, right: first.dom})
  const previous = known ? stored : null
  const shifted = previous !== null && printsMoved({mapping: previous, left, right: first.dom, seen})
  if (
    previous !== null &&
    !shifted &&
    !contentMoved({mapping: previous, left, right: first.dom, styles: first.cssom})
  ) {
    yield* Log.info('design read a settled target instead of pairing it', {
      route: input.page.route,
      design: input.design.file,
      designNodes: Object.keys(left.byKey).length,
      pageNodes: Object.keys(first.dom.byKey).length,
      revision: previous.revision,
      edges: previous.edges.length,
      paired: false,
    })
    return {
      value: keptMapping(answered),
      complete: measured.complete,
      pending: measured.pending,
      paired: false,
      unserved: measured.unserved,
      unreached,
      design: left,
      page: first.dom,
      cssom: first.cssom,
      stamps: first.stamps,
      readings: measured.value,
    } satisfies SettleAnswer
  }
  if (shifted)
    yield* Log.info('design re-pairs a target because a node it stored now carries another fingerprint at its key', {
      route: input.page.route,
      design: input.design.file,
      revision: previous?.revision ?? null,
    })
  const paired = yield* runPairing({
    kind: 'fom-dom',
    left,
    right: first.dom,
    seeds: [],
    previous,
    explained,
    carried: null,
    pairing,
    deadline: {ms: yield* remainingMs(input.deadline, startedAt)},
    rules: MEASURED_TOLERANCES,
    dialect: NO_DIALECT,
    band: MEASURED_BAND,
    keep: CANDIDATES_KEPT,
    revision: UNWRITTEN,
  }).pipe(Effect.timeoutOption(yield* remainingMs(input.deadline, startedAt)))
  if (Option.isNone(paired)) {
    yield* Log.warn('design ran past its deadline and kept what it had', {
      route: input.page.route,
      design: input.design.file,
      deadlineMs: input.deadline.ms,
    })
    const value = keptMapping(answered)
    return {
      value,
      complete: false,
      pending: measured.pending,
      paired: false,
      unserved: measured.unserved,
      unreached,
      design: left,
      page: first.dom,
      cssom: first.cssom,
      stamps: first.stamps,
      readings: measured.value,
    } satisfies SettleAnswer
  }
  const pairedAt = yield* Clock.currentTimeMillis
  const span = yield* Effect.currentSpan.pipe(Effect.orElseSucceed(() => null))
  const concluded = {
    ...paired.value.value,
    fingerprints: readPairedFingerprints({mapping: paired.value.value, left, right: first.dom, styles: first.cssom}),
  }
  const run: RunFacts = {
    strategies,
    tolerances: MEASURED_TOLERANCES,
    band: MEASURED_BAND,
    designHash: readTreeHash(left),
    pageHash: readPageHash(first.dom),
    timings: {
      designMs: readAt - startedAt,
      measureMs: measuredAt - readAt,
      pairMs: pairedAt - measuredAt,
      totalMs: pairedAt - startedAt,
    },
    traceId: span === null ? null : span.traceId,
    widthProbes: measured.probes,
  }
  const absorbed = {design: designUnits(left), page: pageUnits(first.dom)}
  const canonical = {
    design: absorbedUnits('fom-fom', absorbed.design),
    page: absorbedUnits('dom-dom', absorbed.page),
  }
  const src = yield* authoredStamps({stamps: first.stamps, openings: store.openings, route: input.page.route})
  const painted = yield* alsoPaired({
    kind: 'dom-cssom',
    left: first.dom,
    right: first.cssom,
    door: STYLE_DOOR,
    recorded,
    carried: null,
    pairing,
    ms: yield* remainingMs(input.deadline, startedAt),
  })
  const defined = yield* alsoPaired({
    kind: 'fom-src',
    left,
    right: src,
    door: SOURCE_DOOR,
    recorded,
    carried: reviveMapping({
      edges: [...concluded.edges, ...stampEdges(first.stamps)],
      standings: [],
      revision: UNWRITTEN,
      fingerprints: null,
    }),
    pairing,
    ms: yield* remainingMs(input.deadline, startedAt),
  })
  const doors = [...unreached, ...painted.unreached, ...defined.unreached]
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
      design: input.design.file,
      dropped: stampings.dropped,
    })
  const catalogue = yield* components.listed({limit: CATALOGUED})
  const related = heldCorrespondence({design: left, components: catalogue.components, anchored})
  yield* sayRelated({route: input.page.route, design: input.design.file, catalogue, related})
  const revision = yield* store.write({
    ...target,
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
    said: measured.said,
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
  yield* Log.info('design paired a target and wrote what it concluded', {
    route: input.page.route,
    design: input.design.file,
    designNodes: Object.keys(left.byKey).length,
    pageNodes: Object.keys(first.dom.byKey).length,
    width: first.width,
    interval: `${String(interval.from)}-${String(interval.to)}`,
    intervalEdges: `${interval.fromEdge}/${interval.toEdge}`,
    intervals: measured.value.length,
    probes: measured.probes,
    recorded: measured.said !== null,
    revision: settled.value.revision,
    observation,
    edges: settled.value.edges.length,
    designUnitsAbsorbed: absorbed.design.length,
    pageUnitsAbsorbed: absorbed.page.length,
    decidedBy: ASKED_KINDS.map((kind) => `${kind}:${pairing.matchers.of(kind).named}`),
    painted: painted.value.edges.length,
    defined: defined.value.edges.length,
    complete: answeredEvery([settled, measured, painted, defined]),
    paired: true,
  })
  return {
    value: settled.value,
    complete: answeredEvery([settled, measured, painted, defined]),
    pending: [...settled.pending, ...measured.pending, ...painted.pending, ...defined.pending],
    paired: true,
    unserved: measured.unserved,
    unreached: doors,
    design: left,
    page: first.dom,
    cssom: first.cssom,
    stamps: first.stamps,
    readings: measured.value,
  } satisfies SettleAnswer
})
