import * as Tool from '@conciv/protocol/schema/tool'
import {Clock, Context, Effect} from 'effect'
import {comparedAt, comparedWidths, designAtIntervals, sayUnevaluable, unionOfIntervals} from '../check/at-intervals.js'
import {nothingLooked, readPixels} from '../check/pixels.js'
import {picturedAtTheWidthTheDesignStates, type Picture, type Picturing} from '../check/picture-width.js'
import {readUnexplained} from '../check/unexplained.js'
import {readDeltas} from '../check/read-deltas.js'
import {designErrors, type DesignError} from '../errors/errors.js'
import {readHints, readRegionKeys} from '../hints/hint-reader.js'
import type {Hint} from '../hints/hint.js'
import type {Delta, Scored} from '../model/check.js'
import {SOLVED_KIND, type Edge} from '../model/edge.js'
import {mappingOfKind, pairingMoved, type Mapping, type Moved, type Revision, type Seen} from '../model/mapping.js'
import type {CssomNode, DomNode, FomNode, Measured, TakenFrom} from '../model/nodes.js'
import type {Ref} from '../model/ref.js'
import type {PageStamp} from '../page/stamps.js'
import {JUST_READ, NOTHING_UNREAD, type Tree, type Unreached} from '../model/tree.js'
import {EVERY_WIDTH, frameWidths, type DesignFrame} from '../pairing/governs.js'
import {CHECK_DEADLINE, MEASURED_TOLERANCES, PAGE_WIDTHS, PIXELS_DEADLINE} from '../pairing/tolerances.js'
import {fitUnit, readStatedSpacings} from '../resolve/unit-fit.js'
import {DesignSource, readDesignTree} from '../services/design-source.js'
import {ImageStore} from '../services/images.js'
import {PageShots} from '../services/page-shots.js'
import {PageWidths} from '../services/page-widths.js'
import {CheckScorer} from '../services/check-scorer.js'
import type {Concluded, MappingTarget} from '../model/row.js'
import {MappingStore} from '../services/mapping-store.js'
import {Measurer} from '../services/measurer.js'
import {Resolver} from '../services/resolver.js'
import {Vocabulary} from '../services/vocabulary.js'
import type {SettleServices} from '../pairing/settle.js'
import {behindTheReadings, groupedByCause, placedAtTheNode, readEveryReading} from './departures.js'
import {readExpressible, sayUnexpressible, unionOfUnexpressible} from './expressible.js'
import {readPageRef, type OpenTabs} from './page.js'
import {narrowedToAPage} from './narrowed.js'
import {
  CHECK_TOOL,
  CheckInputSchema,
  CheckOutputSchema,
  ENTRIES_OF_A_PAGE,
  MOST_ENTRIES,
  type Addressed,
  type CheckOutput,
  type Looked,
  type DesignRef,
  type ReadingAt,
  type PairingRead,
  type IntervalFindings,
  type Pictured,
  type Region,
  type SourcedTarget,
  type Unexplained,
} from './schemas.js'
import {readPlaces} from './source-place.js'
import {readRunScored, readScored, readUnpaired} from './standings.js'
import {parsedAnswer, toolFailure} from './tool-error.js'
import {DESIGN_TOOL_OPTIONS} from './tool-options.js'
import type {Targets} from './targets.js'

const DESCRIPTION = `Check one region of the page against the design it was built from.

The stored pairing is read back, the page is measured again, and the answer says what is honoured, what is still unpaired, and whether the region is done.

Every field of that answer is stated field by field in references/check-answer.md of this plugin's design skill, one section per field. Read the section of the field you are holding; this description states what is true of the answer as a whole and nothing of any one field. The fields it states there:
- pairing: which stored pairing this call read back, and on what terms it was served.
- departures: what the page departs from and nothing else.
- readings: one entry per cause the check read, an agreement as much as a departure, with its cause, the places it was read at in seen, and the weighs its place in the order rests on.
- addressed: every finding whose page address is not the node the pairing happened to pick.
- pictures: once for the whole answer, where the bytes every digest of it names are kept.
- pixels.pairs: the crops the pass cut at each pair, and what the two of them say about one another.
- unexplained: one entry per region that differs with nothing in the vocabulary to account for it.
- behind: the design_query calls this answer rests on, stated once for the whole answer.
- unsent: every list this answer carries a page of, with what it holds, what it left and which route reaches the rest.

This answer is a page of itself. Whatever serves it holds one answer under a cap of its own, and a region of any size is read at more places than a cap of that order carries, so every list of this answer holds at most limit entries in that list's own order, readings holding whole causes in queue order until limit places are held between them, and unsent names every list that was cut, how many entries it holds, how many it left and which route reaches the rest. limit is ${String(ENTRIES_OF_A_PAGE)} where the call states none and ${String(MOST_ENTRIES)} at most; a list longer than that most is one no limit carries whole, and unsent says so in reach rather than leaving a reader to find it out at the cap. The rows design_query answers page under any cap by limit and cursor, which is why unsent names them and behind carries the calls that reach them. The verdict, finished and every tally this answer states are read off everything the check read and never off the page of it that came back, and the whole of what the check read is written to the store before this answer is narrowed, so the rows unsent names are the rows of this very run.

The readings entries are ordered as a queue of what to edit next and not in the order the check read them: every cause the page was found to depart from first, then the ones a doubted pair left advisory, then the ones no verdict was reached on at all, then what the page honours, and within each of those by what weighs the cause, in three tiers: first the causes the pass saw differing pixels at, the ones that account for more of them before the ones that account for fewer, because a colour departure on a large surface explains more of the picture than one on a 4px divider and only the pixels know that; then the causes it weighed no pixel of because the boxes of text-bearing nodes covered every one of them, ordered by the area it left out there, so a font departure on a headline sits above one on a caption; then the causes it weighed pixels of and saw none of them differ, and last the ones it weighed and excluded nothing at. Measured evidence outranks the proxy and the proxy outranks a pass that saw nothing differ: a cause the pass watched differ is one the picture is known to show, a cause weighed only by excluded area is one the picture may show and the pass was in no position to look at, and a cause whose every weighed pixel agreed is one the picture does not show there at all.

The order is the whole of what this answer says about one cause explaining another: no entry claims that fixing it resolves a second, because nothing the check reads establishes that. unexplained is ordered the same way, by the differing pixels of each region and then by the pixels it weighed there.

measured names the widths a measurement came back at, and unserved names each width no measurement came back for, the widths left ungoverned among them; between the two a reader sees what the page was read at and concludes for itself whether the work is done, which rests on the departures, the unpaired and the unexplained and on an intent this tool cannot see. Neither says anything about how much the design source carried, so a region whose text, fills and autoLayout were never read is measured all the same, with those facts named in unread.

Call design_get first; a region outside a pairing it made comes back unpaired.`

const revisionWritten = (mapping: Mapping | null): string | null => mapping?.revision ?? null

const narrow = (mapping: Mapping, held: ReadonlySet<string>): Mapping => ({
  edges: mapping.edges.filter((edge) => held.has(edge.left.key)),
  standings: mapping.standings.filter((entry) => held.has(entry.at.left.key)),
  at: mapping.at,
  revision: mapping.revision,
  fingerprints: mapping.fingerprints,
  culled: mapping.culled,
})

type Reading = {
  readonly stored: Mapping | null
  readonly built: Tree<DomNode> | null
  readonly styles: Tree<CssomNode> | null
  readonly tree: Tree<FomNode> | null
  readonly seen: Seen
}

const whatMoved = (input: Reading): Moved | null => {
  const {built, seen, stored, styles, tree} = input
  if (stored === null || tree === null || built === null || styles === null) return null
  return pairingMoved({mapping: stored, left: tree, right: built, styles, seen})
}

type HeldSide = {
  readonly moved: Moved | null
  readonly mapping: Mapping | null
  readonly held: {readonly mapping: Mapping; readonly built: Tree<DomNode>; readonly tree: Tree<FomNode>} | null
}

const readStoredSide = (input: Reading & {readonly region: ReadonlySet<string>}): HeldSide => {
  const {built, region, stored, styles, tree} = input
  const moved = whatMoved(input)
  if (stored === null || tree === null || built === null || styles === null) return {moved, mapping: null, held: null}
  const mapping = moved === null ? narrow(stored, region) : null
  return {moved, mapping, held: mapping === null ? null : {mapping, built, tree}}
}

const ONE_RUN = 1

const NOTHING_STATED = 0

const NOTHING_READ = 0

const NO_FRAMES: readonly DesignFrame[] = []

const NOTHING_STORED =
  'the store holds no pairing of this route and this design, so this call read none back and nothing in this answer rests on one; call design_get to make one'

const DESIGN_UNREAD =
  'the design source answered no design for this region, so there was no design side to read a stored pairing back against; what the design source could not read is named in unread and unreached'

const PAGE_UNREAD =
  'the page was measured at no width this call could read a dom from, so there was no page side to read a stored pairing back against; what was left unmeasured is named in unserved and pending'

const KEYS_MOVED =
  'the pairing the store holds names page nodes this page no longer has, so it was not read back and this call carries no reading taken through it; call design_get to pair the page as it stands now'

const PAGE_MOVED =
  'the pairing the store holds names page nodes that now render different content at the same key, so it was not read back and this call carries no reading taken through it; call design_get to pair the page as it stands now'

const DESIGN_MOVED =
  'the design states different content at a node this pairing names, so the pairing names a partner the design no longer has there and it was not read back; call design_get to pair this design as it stands now'

const CONTENT_MOVED =
  'content the pairing was settled against is no longer rendered anywhere in this reading, so it was not read back; call design_get to pair the page as it stands now'

const MOVED_REASONS: Readonly<Record<Moved, string>> = {
  keys: KEYS_MOVED,
  page: PAGE_MOVED,
  design: DESIGN_MOVED,
  content: CONTENT_MOVED,
}

const sayNoRunNamesIt = (revision: Revision): string =>
  `the store answered the pairing at revision ${revision} and no run row of this route and this design names that revision, so how old the pairing is could not be read`

const whyUnpaired = (input: {
  readonly stored: Mapping | null
  readonly tree: Tree<FomNode> | null
  readonly built: Tree<DomNode> | null
  readonly moved: Moved | null
}): string => {
  if (input.stored === null) return NOTHING_STORED
  if (input.tree === null) return DESIGN_UNREAD
  if (input.built === null) return PAGE_UNREAD
  return input.moved === null ? KEYS_MOVED : MOVED_REASONS[input.moved]
}

const readPairing = (input: {
  readonly store: MappingStore
  readonly target: MappingTarget
  readonly read: {
    readonly mapping: Mapping | null
    readonly stored: Mapping | null
    readonly tree: Tree<FomNode> | null
    readonly built: Tree<DomNode> | null
    readonly moved: Moved | null
  }
}): Effect.Effect<PairingRead, DesignError> =>
  Effect.gen(function* readWhichPairing() {
    const {mapping} = input.read
    if (mapping === null) return {read: 'unpaired', reason: whyUnpaired(input.read)} as const
    const {revision} = mapping
    const found = yield* input.store.runsWhere({...input.target, revision, limit: ONE_RUN})
    const [run] = found.results
    if (run === undefined) return {read: 'unaged', revision, reason: sayNoRunNamesIt(revision)} as const
    const now = yield* Clock.currentTimeMillis
    const age = Math.max(JUST_READ, now - run.at)
    const vouched = yield* input.store.vouches({revision})
    if (vouched.state === 'current') return {read: 'stored', revision, age} as const
    return {read: 'unvouched', revision, age, why: [...vouched.why]} as const
  })

const NO_DELTAS: readonly Delta[] = []

const NO_HINTS: readonly Hint[] = []

const NO_STAMPS: readonly PageStamp[] = []

const NO_EDGES: readonly Edge[] = []

const NO_READINGS: readonly ReadingAt[] = []

const regionTarget = (mapping: Mapping, region: Region): Ref | null =>
  mapping.edges.find((edge) => edge.kind === 'fom-dom' && edge.left.key === region.key)?.right ?? null

const statedWidth = (tree: Tree<FomNode>, region: Region): number | null =>
  (tree.root.key === region.key ? tree.root : tree.byKey[region.key])?.box.w ?? null

const widthsTheDesignStates = (input: {
  readonly design: DesignRef
  readonly tree: Tree<FomNode> | null
}): readonly number[] => {
  const stated = frameWidths(input.tree === null ? NO_FRAMES : [{design: input.design, tree: input.tree}])
  return stated.length === NOTHING_STATED ? PAGE_WIDTHS : stated
}

const LIVE: TakenFrom = 'live'

const readCssomOfPage = (readings: readonly Measured[]): readonly CssomNode[] =>
  readings.flatMap((reading) => Object.values(reading.cssom.byKey))

const readingOfThePageItself = (readings: readonly Measured[]): Measured | null =>
  readings.find((one) => one.taken === LIVE) ?? null

const askPixels = (input: {
  readonly held: {readonly mapping: Mapping; readonly built: Tree<DomNode>; readonly tree: Tree<FomNode>} | null
  readonly pictured: Picture
  readonly region: Region
}) => {
  const read = input.held === null ? null : input.pictured.reading
  return {
    region: input.region,
    statedWidth: input.held === null ? null : statedWidth(input.held.tree, input.region),
    revision: input.held?.mapping.revision ?? null,
    target: input.held === null ? null : regionTarget(input.held.mapping, input.region),
    dom: read?.dom ?? null,
    laidOutAt: read?.width ?? null,
    put: input.pictured.put,
    fom: input.held?.tree ?? null,
    pairs: input.held?.mapping.edges ?? NO_EDGES,
  }
}

const scoreRun = (input: {
  readonly store: MappingStore
  readonly target: MappingTarget
  readonly region: string
  readonly regionKeys: ReadonlySet<string>
  readonly mapping: Mapping | null
  readonly complete: boolean
  readonly compared: number
  readonly deltas: readonly Delta[]
  readonly concluded: Concluded
}): Effect.Effect<Scored | null, DesignError> => {
  if (input.mapping === null) return Effect.succeed(null)
  const scored = readScored({
    mapping: input.mapping,
    complete: input.complete,
    readings: input.compared,
    deltas: input.deltas,
  })
  return Effect.as(
    input.store.scored({
      ...input.target,
      region: input.region,
      regionKeys: [...input.regionKeys],
      revision: input.mapping.revision,
      pairs: input.mapping.standings.length,
      readings: input.compared,
      scored: readRunScored(scored),
      concluded: input.concluded,
    }),
    scored,
  )
}

const addressedBy = (deltas: readonly Delta[]): readonly Addressed[] =>
  deltas.flatMap((delta): readonly Addressed[] => {
    const {address} = delta
    if (address.names === 'node') return []
    if (address.names === 'unread') return [{design: delta.pair.left, address}]
    return [{design: delta.pair.left, address: {...address, members: [...address.members]}}]
  })

const violatedHints = (deltas: readonly Delta[]): readonly Hint[] =>
  deltas.flatMap((delta) => (delta.honoured === 'violated' ? [delta.hint] : []))

const honouredRefs = (deltas: readonly Delta[]): readonly Ref[] => {
  const held = new Map<string, Ref>()
  for (const delta of deltas) if (delta.honoured === 'honoured') held.set(delta.pair.left.key, delta.pair.left)
  return [...held.values()]
}

const frameOfRegion = (input: {
  readonly source: DesignSource
  readonly designs: readonly DesignRef[]
  readonly region: Region
}): Effect.Effect<{design: DesignRef; tree: Tree<FomNode> | null; unreached: readonly Unreached[]} | null> =>
  Effect.gen(function* readFrame() {
    const read = yield* Effect.forEach(input.designs, (design) =>
      Effect.map(readDesignTree(input.source.read({ref: design})), (answered) => ({design, ...answered})),
    )
    const states = read.find((one) => one.tree !== null && input.region.key in one.tree.byKey)
    if (states !== undefined) return states
    const [first] = read
    return first ?? null
  })

const NO_CROP_OF_ITS_OWN =
  'no pair of this region kept a crop at the node these pixels fall in, so this finding carries no picture of its own and the region\u2019s own pictures are what a reader opens'

const whatTheRegionKept = (input: {
  readonly pixels: Looked
  readonly at: {readonly design: Ref | null; readonly target: Ref | null}
}): Pictured => {
  const held = input.pixels.pairs.find(
    (one) => one.design.key === input.at.design?.key && one.target.key === input.at.target?.key,
  )
  return held?.pictures ?? {pictured: 'unread', reason: NO_CROP_OF_ITS_OWN}
}

const sayItWasWeighedAtThatWidth = (at: number): string =>
  `these pixels were weighed against what the vocabulary states at the ${String(at)}px this region was pictured at, and against nothing the check read at any other width`

const sayNoWidthWasRead = (at: number): string =>
  `this region was pictured at ${String(at)}px and the check read the design at no reading of that width, so what the vocabulary states there was never established and nothing was weighed against these pixels`

const NO_WIDTH_TO_WEIGH_AT =
  'the width this region was pictured at could not be read, so which statements of the vocabulary hold over these pixels could not be established and nothing was weighed against them'

const sayWhichWidth = (input: {readonly at: number | null; readonly read: boolean}): string =>
  input.at === null
    ? NO_WIDTH_TO_WEIGH_AT
    : input.read
      ? sayItWasWeighedAtThatWidth(input.at)
      : sayNoWidthWasRead(input.at)

const SAME_SHARE = 0

const mostOfThePictureFirst = (
  one: {readonly pixels: number; readonly differing: number},
  other: {readonly pixels: number; readonly differing: number},
): number => {
  const byDiffering = other.differing - one.differing
  return byDiffering === SAME_SHARE ? other.pixels - one.pixels : byDiffering
}

const whatNothingExplains = (input: {
  readonly pixels: Looked
  readonly at: number | null
  readonly intervals: readonly {readonly hints: readonly Hint[]; readonly deltas: readonly Delta[]}[]
  readonly places: readonly SourcedTarget[]
  readonly route: string
}): readonly Unexplained[] => {
  const stated = {
    hints: input.intervals.flatMap((at) => at.hints),
    deltas: input.intervals.flatMap((at) => at.deltas),
  }
  const places = new Map(input.places.map((place) => [place.target.key, place] as const))
  const width = sayWhichWidth({at: input.at, read: input.intervals.length > NOTHING_READ})
  return readUnexplained({pixels: input.pixels, stated})
    .map((one) => ({
      ...one,
      why: `${one.why}; ${width}`,
      place: placedAtTheNode({target: one.target, places}),
      pictures: whatTheRegionKept({pixels: input.pixels, at: one}),
    }))
    .toSorted(mostOfThePictureFirst)
}

type PicturedRegion = {
  readonly looked: Looked
  readonly at: number | null
  readonly dom: Tree<DomNode> | null
}

const widthOfTheReading = (reading: Measured | null): number | null =>
  reading === null ? null : Math.round(reading.width)

const pixelsOfTheRegion = (input: {
  readonly at: Picturing
  readonly read: {
    readonly design: DesignRef
    readonly held: {readonly mapping: Mapping; readonly built: Tree<DomNode>; readonly tree: Tree<FomNode>} | null
    readonly readings: readonly Measured[]
  }
}): Effect.Effect<PicturedRegion, never, PageWidths | Measurer | PageShots | DesignSource | ImageStore> =>
  picturedAtTheWidthTheDesignStates({
    at: input.at,
    stated: input.read.held === null ? null : statedWidth(input.read.held.tree, input.at.region),
    live: readingOfThePageItself(input.read.readings),
    take: (pictured) =>
      Effect.map(
        readPixels({
          session: input.at.session,
          page: input.at.page,
          design: input.read.design,
          tolerances: MEASURED_TOLERANCES,
          deadline: PIXELS_DEADLINE,
          ...askPixels({held: input.read.held, pictured, region: input.at.region}),
        }),
        (looked): PicturedRegion => ({
          looked,
          at: widthOfTheReading(pictured.reading),
          dom: pictured.reading?.dom ?? null,
        }),
      ),
  })

const readAtThePicturedWidth = (input: {readonly width: number; readonly at: number | null}): boolean =>
  input.at !== null && input.width === input.at

const sayItWasPicturedElsewhere = (at: number | null): string =>
  at === null
    ? 'the pixel pass pictured this region at no width it could read, so nothing it saw is evidence at this width'
    : `the pixel pass pictured this region at the ${String(at)}px the design states and compared nothing at this width, so the crops and the displacement it read are evidence at ${String(at)}px and not here`

export const designCheckTool = (input: {
  readonly services: Context.Context<
    SettleServices | CheckScorer | Resolver | Vocabulary | PageShots | PageWidths | ImageStore
  >
  readonly tabs: OpenTabs
  readonly targets: Targets
}): Tool.Info<typeof CheckInputSchema, typeof CheckOutputSchema> => ({
  name: 'check',
  description: DESCRIPTION,
  options: DESIGN_TOOL_OPTIONS,
  input: CheckInputSchema,
  output: CheckOutputSchema,
  execute: (args, context) =>
    Effect.gen(function* () {
      const page = yield* readPageRef({page: args.page, tabId: context.browserTabId, tabs: input.tabs})
      const framed = yield* input.targets.recall(page.route)
      const source = yield* DesignSource
      const measurer = yield* Measurer
      const store = yield* MappingStore
      const read = yield* frameOfRegion({source, designs: framed, region: args.region})
      if (read === null) return yield* Effect.fail(designErrors.SOURCE_UNREACHABLE({ref: page.route}))
      const design = read.design
      const tree = read.tree
      const declared = yield* (yield* Vocabulary).boundaries()
      const measured = yield* measurer.read({
        session: context.sessionId,
        page,
        widths: widthsTheDesignStates({design, tree}),
        boundaries: declared.viewport.map((boundary) => boundary.px),
        region: args.region,
        deadline: CHECK_DEADLINE,
      })
      const related = yield* store.read({route: page.route, design})
      const seen = yield* store.seen({route: page.route, design})
      const correspondence = related?.edges ?? NO_EDGES
      const stored = mappingOfKind(related, SOLVED_KIND)
      const complete = measured.complete && measured.value.length > 0
      const [first] = measured.value
      const built = first?.dom ?? null
      const styles = first?.cssom ?? null
      const regionKeys = tree === null ? new Set<string>() : readRegionKeys(tree, args.region)
      const {moved, mapping, held} = readStoredSide({stored, built, styles, tree, seen, region: regionKeys})
      const scorer = yield* CheckScorer
      const resolver = yield* Resolver
      const dialect = yield* (yield* Vocabulary).spokenAt({nodes: readCssomOfPage(measured.value)})
      const unit = held === null ? null : fitUnit(readStatedSpacings(held.tree))
      const withHints = yield* Effect.sync(() =>
        held === null
          ? []
          : designAtIntervals({design: held.tree, readings: measured.value}).map((at) => ({
              at,
              hints:
                at.design === null
                  ? NO_HINTS
                  : comparedAt({
                      hints: readHints({
                        design: at.design,
                        page: at.measured.dom,
                        cssom: at.measured.cssom,
                        mapping: held.mapping,
                        dialect,
                        resolver,
                        unit,
                        region: args.region,
                      }),
                      unevaluable: at.unevaluable,
                    }),
            })),
      ).pipe(Effect.withSpan('design.hints'))
      yield* sayUnevaluable(withHints.map((one) => one.at))
      const compared = comparedWidths(withHints.map((one) => one.at))
      const perInterval = yield* Effect.sync(() =>
        withHints.map(({at, hints}) => ({
          interval: at.interval,
          width: at.width,
          unevaluable: at.unevaluable,
          hints,
          deltas:
            at.design === null || held === null
              ? NO_DELTAS
              : readDeltas({
                  mapping: held.mapping,
                  hints,
                  design: at.design,
                  page: at.measured,
                  region: args.region,
                }),
        })),
      ).pipe(Effect.withSpan('design.deltas'))
      const deltas = perInterval.flatMap((at) => at.deltas)
      const intervals: readonly IntervalFindings[] = perInterval.map((at) => ({
        design,
        governs: EVERY_WIDTH,
        interval: at.interval,
        width: at.width,
        unevaluable: [...at.unevaluable],
        hints: [...readExpressible(violatedHints(at.deltas)).hints],
        unexpressible: [...readExpressible(at.hints).unexpressible],
      }))
      const unexpressible = unionOfUnexpressible(intervals)
      yield* sayUnexpressible(unexpressible)
      const pictured = yield* pixelsOfTheRegion({
        at: {
          session: context.sessionId,
          page,
          region: args.region,
          boundaries: declared.viewport.map((boundary) => boundary.px),
          deadline: CHECK_DEADLINE,
        },
        read: {design, held, readings: measured.value},
      })
      const pixels = pictured.looked
      const atThatWidth = perInterval.filter((at) => readAtThePicturedWidth({width: at.width, at: pictured.at}))
      const atOtherWidths = perInterval.filter((at) => !readAtThePicturedWidth({width: at.width, at: pictured.at}))
      const elsewhere = nothingLooked({at: args.region, reason: sayItWasPicturedElsewhere(pictured.at)})
      const pictures = yield* (yield* ImageStore).where
      const violated = unionOfIntervals(intervals)
      const places = yield* readPlaces({
        hints: violated,
        stamps: first?.stamps ?? NO_STAMPS,
        route: page.route,
        correspondence,
        openings: store.openings,
      })
      const readEverythingStatedAt = (at: {
        readonly intervals: typeof perInterval
        readonly pixels: Looked
        readonly dom: Tree<DomNode> | null
      }): readonly ReadingAt[] =>
        held === null
          ? NO_READINGS
          : readEveryReading({
              intervals: at.intervals,
              pairs: held.mapping.edges,
              named: correspondence,
              places,
              pixels: at.pixels,
              dom: at.dom,
            })
      const readings = [
        ...readEverythingStatedAt({intervals: atThatWidth, pixels, dom: pictured.dom}),
        ...readEverythingStatedAt({intervals: atOtherWidths, pixels: elsewhere, dom: null}),
      ].toSorted((one, other) => one.interval.from - other.interval.from)
      const grouped = groupedByCause({readings, pixels})
      const regions = whatNothingExplains({pixels, at: pictured.at, intervals: atThatWidth, places, route: page.route})
      const scored = yield* scoreRun({
        store,
        target: {route: page.route, design},
        region: args.region.key,
        regionKeys,
        mapping,
        complete,
        compared,
        deltas,
        concluded: {readings: grouped, unexplained: regions},
      })
      const pairing = yield* readPairing({
        store,
        target: {route: page.route, design},
        read: {mapping, stored, tree, built, moved},
      })
      const output: CheckOutput = {
        region: args.region,
        verdict: scored === null ? 'not-yet' : scorer.verdict(scored),
        pairing,
        behind: behindTheReadings({held, route: page.route, region: args.region.key}),
        unsent: [],
        departures: [...violated],
        addressed: [...addressedBy(deltas)],
        readings: [...grouped],
        unexplained: [...regions],
        unexpressible: [...unexpressible],
        intervals: [...intervals],
        places: [...places],
        honoured: [...honouredRefs(deltas)],
        pixels,
        pictures,
        unpaired: mapping === null ? [] : [...readUnpaired(mapping)],
        measured: measured.value.map((reading) => Math.round(reading.width)),
        pending: [...measured.pending],
        unserved: [...measured.unserved],
        unreached: [...read.unreached],
        unread: [...(tree?.unread ?? NOTHING_UNREAD)],
        served: tree?.served ?? null,
      }
      return {
        output: yield* parsedAnswer({
          schema: CheckOutputSchema,
          answer: narrowedToAPage({answer: output, limit: args.limit}),
          tool: CHECK_TOOL,
          wrote: revisionWritten(mapping),
        }),
      }
    }).pipe(Effect.provideContext(input.services), Effect.catch(toolFailure), Effect.withSpan('design.check')),
})
