import type {Ref} from '../model/ref.js'
import type {Targets} from './targets.js'
import type {Hint} from '../hints/hint.js'
import {readPlaces} from './source-place.js'
import {narrowedToAPage} from './narrowed.js'
import type {PageStamp} from '../page/stamps.js'
import {ImageStore} from '../services/images.js'
import {Measurer} from '../services/measurer.js'
import {Resolver} from '../services/resolver.js'
import {readDeltas} from '../check/read-deltas.js'
import {PageShots} from '../services/page-shots.js'
import * as Tool from '@conciv/protocol/schema/tool'
import {readSuspect} from '../check/check-scorer.js'
import type {Delta, Scored} from '../model/check.js'
import {Vocabulary} from '../services/vocabulary.js'
import {type OpenTabs, readPageRef} from './page.js'
import {Clock, Context, Effect, Result} from 'effect'
import {PageWidths} from '../services/page-widths.js'
import {DESIGN_TOOL_OPTIONS} from './tool-options.js'
import {Log} from '@conciv/backend-plugin-api/effect'
import {readQuality} from '../check/pairing-quality.js'
import {readUnexplained} from '../check/unexplained.js'
import {type Edge, SOLVED_KIND} from '../model/edge.js'
import {CheckScorer} from '../services/check-scorer.js'
import {readRunScored, readScored} from './standings.js'
import {MappingStore} from '../services/mapping-store.js'
import type {CallerSession} from '../services/session.js'
import {parsedAnswer, toolFailure} from './tool-error.js'
import {nothingLooked, readPixels} from '../check/pixels.js'
import type {Concluded, MappingTarget} from '../model/row.js'
import {readHints, readRegionKeys} from '../hints/hint-reader.js'
import {type DesignError, designErrors} from '../errors/errors.js'
import {fitUnit, readStatedSpacings} from '../resolve/unit-fit.js'
import {type Outscored, readOutscored} from '../check/outscored.js'
import {alsoSaying, wordsOtherFramesState} from '../check/also-stated.js'
import {DesignSource, readDesignTree} from '../services/design-source.js'
import {EVERY_WIDTH, framesToMeasure, governFrames} from '../pairing/governs.js'
import {JUST_READ, NOTHING_UNREAD, servedToFrame, type Tree} from '../model/tree.js'
import {documentsOfTheCall, framedAs, type HeldDocuments} from './held-documents.js'
import type {CssomNode, DomNode, FomNode, Measured, TakenFrom} from '../model/nodes.js'
import {type SettleInput, type SettleServices, settleTarget} from '../pairing/settle.js'
import {CHECK_DEADLINE, MEASURED_TOLERANCES, PIXELS_DEADLINE} from '../pairing/tolerances.js'
import {type Picture, picturedAtTheWidthTheDesignStates, type Picturing} from '../check/picture-width.js'
import {type Expressible, readExpressible, sayUnexpressible, unionOfUnexpressible} from './expressible.js'
import {type Mapping, mappingOfKind, type Moved, pairingMoved, type Revision, type Seen} from '../model/mapping.js'
import {behindTheReadings, groupedByCause, placedAtTheNode, readEveryReading, readViolations} from './departures.js'
import {comparedAt, comparedWidths, designAtIntervals, sayUnevaluable, unionOfIntervals} from '../check/at-intervals.js'
import {
  type Addressed,
  CHECK_TOOL,
  CheckInputSchema,
  type CheckOutput,
  CheckOutputSchema,
  type DesignRef,
  ENTRIES_OF_A_PAGE,
  type IntervalFindings,
  type Looked,
  MOST_ENTRIES,
  type PageRef,
  type PairingRead,
  type Pasted,
  type Pictured,
  pixelPassPending,
  type ReadingAt,
  readWidths,
  type Region,
  type SourcedTarget,
  type Unexplained,
  WHAT_THIS_ANSWER_MEASURES,
} from './schemas.js'

const DESCRIPTION = `Check one region of the page against the design it was built from.

Pass the same document you gave design_get on every check, including a pinned check. It takes one verbatim Figma MCP answer, an array of answers or a Figma nodes document. The pairing stores no document, and the run holds one per design frame: pass recall: true instead of the document itself and the document this run was given for the frames of this route answers, unchanged, which is how a check after a get states the same design without re-sending it. With document and recall both omitted or null the configured design source answers, and recall over frames the run holds no document for is refused rather than answered from another source. served is one entry per design ref read, in the shape design_get uses; a check takes one region and so answers one entry, naming the selected frame in frame and its source in designSource, including when the check repairs the pairing.

The check reads the stored pairing, measures the page again and reports a verdict for this region. Only verdict = "done" means the check found no departures and every pairing standing was matched after comparing the region.

Every field of that answer is stated field by field in references/check-answer.md of this plugin's design skill, one section per field. Read the section of the field you are holding; this description states what is true of the answer as a whole and nothing of any one field. The fields it states there:
- pairing: which stored pairing this call read back, and on what terms it was served, repair among them.
- quality: how much of the design this pairing seated and how sure it was of each seat, GOSPA over the seats it took and the ones it refused, which a count of seats cannot answer. It measures coverage and confidence and never correctness, which measures states in the answer itself: no field of it says whether a seat is on the element the design states, and no field of it says how far the page is from the design either.
- measures: what the counts of this answer measure and what they do not, one entry per field a reader reaches for to rank two builds of one region. closeness names the one figure of this answer that says how far the page is from the design, which is pixels.compared.differing read with pixels.compared.text.differing and pixels.compared.artwork.differing, and verdict, departures and unpaired each say in their own entry that they rank nothing.
- departures lists violations and names the suspect side of each in suspect.
- unpaired names the design nodes without a current match. tentative names each provisional pair. lost names each previous pair the stabiliser still tracks.
- unexpressible explains declined hints and violated escapes where the reader could name neither value.
- readings: one entry per cause the check read, an agreement as much as a departure, with its cause, the places it was read at in seen, and the weighs its place in the order rests on.
- addressed: every finding whose page address is not the node the pairing happened to pick.
- pictures: once for the whole answer, where the bytes every digest of it names are kept.
- pixels.pairs: the crops the pass cut at each pair, and what the two of them say about one another.
- unexplained lists differing regions that no violated statement explains at the pictured width. A statement read on one cover member applies only to that member.
- behind: the design_query calls this answer rests on, stated once for the whole answer.
- unsent: each list cut by the limit, with its total count, how many entries were held or left out and how to reach the rest.

This answer is a page of itself. Whatever serves it holds one answer under a cap of its own, and a region of any size is read at more places than a cap of that order carries, so every list of this answer holds at most limit entries in that list's own order, readings holding whole causes in queue order until limit places are held between them, and unsent names every list that was cut, how many entries it holds, how many it left and which route reaches the rest. limit is ${String(ENTRIES_OF_A_PAGE)} where the call states none and ${String(MOST_ENTRIES)} at most; a list longer than that most is one no limit carries whole, and unsent says so in reach rather than leaving a reader to find it out at the cap. The rows design_query answers page under any cap by limit and cursor, which is why unsent names them and behind carries the calls that reach them. The verdict and every tally cover the full run. The check writes its findings to the store before narrowing this answer.

The readings entries are ordered as a queue of what to edit next and not in the order the check read them: every cause the page was found to depart from first, then the advisory readings, then the ones no verdict was reached on at all, then what the page honours, and within each of those by what weighs the cause, in three tiers: first the causes the pass saw differing pixels at, the ones that account for more of them before the ones that account for fewer, because a colour departure on a large surface explains more of the picture than one on a 4px divider and only the pixels know that; then the causes it weighed no pixel of because the boxes of text-bearing nodes, or the interiors of the artwork it left out, covered every one of them, ordered by the area it left out there, so a font departure on a headline sits above one on a caption; then the causes it weighed pixels of and saw none of them differ, and last the ones it weighed and excluded nothing at. Measured evidence outranks the proxy and the proxy outranks a pass that saw nothing differ: a cause the pass watched differ is one the picture is known to show, a cause weighed only by excluded area is one the picture may show and the pass was in no position to look at, and a cause whose every weighed pixel agreed is one the picture does not show there at all.

The order is the whole of what this answer says about one cause explaining another: no entry claims that fixing it resolves a second, because nothing the check reads establishes that. unexplained is ordered the same way, by the differing pixels of each region and then by the pixels it weighed there.

measured lists the sampled widths returned to this call. sampling explains when get and check select the same widths. transportCut lists readings omitted by the page reply size limit. Raising limit cannot recover them. unserved names widths the page could not serve, including measured widths no frame governs. The check compares only readings in the selected frame’s band. Read unread separately for facts missing from the design source. pending names what this answer still owes, the pixel pass among it: where pixels.compared is null the pass compared nothing, so pixels.pairs and unexplained are empty for want of the measurement rather than because nothing differed, and pending carries pixels: before the region key to say so. Where pixels.compared.outside says left: out the two pictures are not of one size: they were overlapped at the corner they share, every figure of that comparison covers that overlap alone, and the rows or columns it names outside it were weighed by nothing in this answer, so differing there is a floor on the difference between the two pictures and not the whole of it.

Call design_get first; a region outside a pairing it made comes back unpaired, because this call makes no first pairing of a route and a design the store holds none for.

A pairing this call does hold and finds stale — the page or the design has moved under the one the store named, which is what moved states — is one it re-pairs itself rather than refusing, and pairing answers repaired with the revision it made, the revision that made way for it in from, what had moved, and why. That repair measures the page again and runs the pairing again, so it costs what a design_get of this region costs, and everything this answer says rests on the revision it names and not on the one it replaced: the deltas of that older revision are reset by it, and a reader holding a departure at a named revision is holding one of a pairing this call no longer reads. Pass pin to refuse instead, which is what to pass when the question is whether an edit closed a departure at a revision the caller names rather than what the page does now; a pinned call answers unpaired, says it was pinned, and leaves the stored pairing as it stands.`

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

type ReadSide = {
  readonly built: Tree<DomNode> | null
  readonly styles: Tree<CssomNode> | null
  readonly tree: Tree<FomNode> | null
  readonly region: ReadonlySet<string>
}

type StoredSide = HeldSide & {readonly related: Mapping | null; readonly stored: Mapping | null}

const readStoredPairing = (input: {
  readonly store: MappingStore
  readonly target: MappingTarget
  readonly side: ReadSide
}): Effect.Effect<StoredSide, DesignError> =>
  Effect.gen(function* readStored() {
    const related = yield* input.store.read(input.target)
    const seen = yield* input.store.seen(input.target)
    const stored = mappingOfKind(related, SOLVED_KIND)
    return {related, stored, ...readStoredSide({...input.side, stored, seen})}
  })

const readPairedSide = (input: {
  readonly store: MappingStore
  readonly target: MappingTarget
  readonly sides: ReadSide
  readonly pin: boolean
  readonly settle: SettleInput
}): Effect.Effect<{readonly side: StoredSide; readonly repair: Repaired | null}, DesignError, SettleServices> =>
  Effect.gen(function* readPaired() {
    const read = {store: input.store, target: input.target, side: input.sides}
    const stale = yield* readStoredPairing(read)
    const {moved, stored} = stale
    if (moved === null || stored === null || input.pin) return {side: stale, repair: null}
    const settled = yield* Effect.result(settleTarget(input.settle))
    const why = Result.isFailure(settled) ? settled.failure.message : null
    const side = why === null ? yield* readStoredPairing(read) : stale
    return {side, repair: {from: stored.revision, moved, why}}
  })

const ONE_RUN = 1

const NOTHING_READ = 0

const NOTHING_STORED =
  'the store holds no pairing of this route and this design, so this call read none back and nothing in this answer rests on one; call design_get to make one'

const DESIGN_UNREAD =
  'the design source answered no design for this region, so there was no design side to read a stored pairing back against; what the design source could not read is named in unread and unreached'

const PAGE_UNREAD =
  'this call received no page reading in the band this frame governs. See transportCut, unserved and pending for missing widths'

const KEYS_MOVED =
  'the pairing the store holds names page nodes this page no longer has, so it was not read back and this call carries no reading taken through it'

const PAGE_MOVED =
  'the pairing the store holds names page nodes that now render different content at the same key, so it was not read back and this call carries no reading taken through it'

const DESIGN_MOVED =
  'the design states different content at a node this pairing names, so the pairing names a partner the design no longer has there and it was not read back'

const CONTENT_MOVED =
  'content the pairing was settled against is no longer rendered anywhere in this reading, so it was not read back'

const SEATED_NOTHING =
  'the pairing the store holds seats no node of this design anywhere on this page, so there is no pair of it the page could have moved under, and the page now renders nodes the run that settled it never saw: it was settled against a page that did not hold them, which is what a pairing made before the region was built looks like'

const MOVED_REASONS: Readonly<Record<Moved, string>> = {
  keys: KEYS_MOVED,
  page: PAGE_MOVED,
  design: DESIGN_MOVED,
  content: CONTENT_MOVED,
  unseen: SEATED_NOTHING,
}

const PAIR_THE_PAGE = 'call design_get to pair the page as it stands now'

const PAIR_THE_DESIGN = 'call design_get to pair this design as it stands now'

const MOVED_CALLS: Readonly<Record<Moved, string>> = {
  keys: PAIR_THE_PAGE,
  page: PAIR_THE_PAGE,
  design: PAIR_THE_DESIGN,
  content: PAIR_THE_PAGE,
  unseen: PAIR_THE_PAGE,
}

const sayItWasNotReadBack = (moved: Moved): string => `${MOVED_REASONS[moved]}; ${MOVED_CALLS[moved]}`

const sayPinned = (why: string): string =>
  `${why}; this call was made with pin, which refuses to re-pair rather than repairing the pairing it finds stale, so the stored pairing stands as it was and a call without pin is the one that repairs it`

const sayItWasRepaired = (moved: Moved): string =>
  `the pairing the store held was settled against a page or a design that has moved since, which moved names, so this call paired this region again and read everything in this answer back through the pairing it made; the revision in from is the one it replaced and nothing here rests on it, so a departure held at that revision is a departure of a pairing no call reads any more. What had moved: ${MOVED_REASONS[moved]}, and this call has already paired it again, so there is nothing left to call for it.`

const sayRepairDidNotTake = (input: {readonly moved: Moved; readonly why: string}): string =>
  `${MOVED_REASONS[input.moved]}; this call paired the region again rather than refusing it and that repair answered no pairing of this region either, so there was none to read back: ${input.why}`

const sayNoRunNamesIt = (revision: Revision): string =>
  `the store answered the pairing at revision ${revision} and no run row of this route and this design names that revision, so how old the pairing is could not be read`

type Repaired = {readonly from: Revision; readonly moved: Moved; readonly why: string | null}

type WhyUnpaired = {
  readonly stored: Mapping | null
  readonly tree: Tree<FomNode> | null
  readonly built: Tree<DomNode> | null
  readonly moved: Moved | null
  readonly pin: boolean
  readonly repair: Repaired | null
}

const MOVED_WITHOUT_SAYING: Moved = 'keys'

const whyUnpaired = (input: WhyUnpaired): string => {
  if (input.stored === null) return NOTHING_STORED
  if (input.tree === null) return DESIGN_UNREAD
  if (input.built === null) return PAGE_UNREAD
  const moved = input.moved ?? MOVED_WITHOUT_SAYING
  if (input.repair !== null)
    return sayRepairDidNotTake({moved: input.repair.moved, why: input.repair.why ?? MOVED_REASONS[moved]})
  return input.pin ? sayPinned(MOVED_REASONS[moved]) : sayItWasNotReadBack(moved)
}

const readPairing = (input: {
  readonly store: MappingStore
  readonly target: MappingTarget
  readonly read: WhyUnpaired & {readonly mapping: Mapping | null}
}): Effect.Effect<PairingRead, DesignError> =>
  Effect.gen(function* readWhichPairing() {
    const {mapping, repair} = input.read
    if (mapping === null) return {read: 'unpaired', reason: whyUnpaired(input.read)} as const
    const {revision} = mapping
    if (repair !== null && repair.from !== revision)
      return {
        read: 'repaired',
        revision,
        from: repair.from,
        moved: repair.moved,
        why: sayItWasRepaired(repair.moved),
      } as const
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

const NO_HINTS: Expressible = {hints: [], unexpressible: []}

const NO_STAMPS: readonly PageStamp[] = []

const NO_EDGES: readonly Edge[] = []

const NO_READINGS: readonly ReadingAt[] = []

const NO_PIXELS_OWED: readonly Ref[] = []

const regionTarget = (mapping: Mapping, region: Region): Ref | null =>
  mapping.edges.find((edge) => edge.kind === 'fom-dom' && edge.left.key === region.key)?.right ?? null

const statedWidth = (tree: Tree<FomNode>, region: Region): number | null =>
  (tree.root.key === region.key ? tree.root : tree.byKey[region.key])?.box.w ?? null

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

const outscoredSeats = (pairs: readonly Edge[]): readonly Outscored[] =>
  pairs.flatMap((edge) => {
    if (edge.kind !== SOLVED_KIND) return []
    const outscored = readOutscored(edge)
    return outscored === null ? [] : [outscored]
  })

const addressedBy = (deltas: readonly Delta[]): readonly Addressed[] =>
  deltas.flatMap((delta): readonly Addressed[] => {
    const {address} = delta
    if (address.names === 'node') return []
    if (address.names === 'unread') return [{design: delta.pair.left, address}]
    return [{design: delta.pair.left, address: {...address, members: [...address.members]}}]
  })

const honouredRefs = (deltas: readonly Delta[]): readonly Ref[] => {
  const held = new Map<string, Ref>()
  for (const delta of deltas) if (delta.honoured === 'honoured') held.set(delta.pair.left.key, delta.pair.left)
  return [...held.values()]
}

type RegionInput = {
  readonly session: CallerSession
  readonly page: PageRef
  readonly designs: readonly DesignRef[]
  readonly documents: ReadonlyMap<string, Pasted>
  readonly region: Region
}

const frameOfRegion = (input: RegionInput) =>
  Effect.gen(function* readFrame() {
    const source = yield* DesignSource
    const read = yield* Effect.forEach(input.designs, (design) => {
      const handed = input.documents.get(framedAs(design))
      const asked = handed === undefined ? {ref: design} : {ref: design, pasted: handed}
      return Effect.map(readDesignTree(source.read(asked)), (answered) => ({design, ...answered}))
    })
    const candidates = read.filter((one) => one.tree !== null && input.region.key in one.tree.byKey)
    const selected = candidates.find((one) => one.tree?.root.key === one.design.node) ?? candidates[0] ?? read[0]
    if (selected === undefined) return yield* Effect.fail(designErrors.SOURCE_UNREACHABLE({ref: input.page.route}))
    const {tree} = selected
    return {
      ...selected,
      designFrames: read,
      ...framesToMeasure(read),
      regionKeys: tree === null ? new Set<string>() : readRegionKeys(tree, input.region),
      unread: tree?.unread ?? NOTHING_UNREAD,
      served: tree?.served ?? null,
    }
  })

const measureRegion = (input: RegionInput) =>
  Effect.gen(function* measure() {
    const askedAt = yield* Clock.currentTimeMillis
    const {frames, widths, ...selected} = yield* frameOfRegion(input)
    const declared = yield* (yield* Vocabulary).boundaries()
    const readAt = yield* Clock.currentTimeMillis
    const at = {
      session: input.session,
      page: input.page,
      region: input.region,
      boundaries: declared.viewport.map((boundary) => boundary.px),
      deadline: CHECK_DEADLINE,
    }
    const measured = yield* (yield* Measurer).read({...at, widths})
    const measuredAt = yield* Clock.currentTimeMillis
    const governing = governFrames({frames, readings: measured.value})
    const frame = governing.governed.find((one) => one.frame.design === selected.design)
    const first = frame?.readings[0]
    return {
      ...selected,
      at,
      frame,
      measured,
      spent: {designMs: readAt - askedAt, pageMs: measuredAt - readAt},
      complete: measured.complete && first !== undefined,
      built: first?.dom ?? null,
      styles: first?.cssom ?? null,
      stamps: first?.stamps ?? NO_STAMPS,
      widths: readWidths(measured.value, [...measured.unserved, ...governing.ungoverned]),
    }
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
  `These pixels were weighed against what the vocabulary states at the ${String(at)}px this region was pictured at, and against nothing the check read at any other width`

const sayNoWidthWasRead = (at: number): string =>
  `This region was pictured at ${String(at)}px and the check read the design at no reading of that width, so what the vocabulary states there was never established and nothing was weighed against these pixels`

const NO_WIDTH_TO_WEIGH_AT =
  'The width this region was pictured at could not be read, so which statements of the vocabulary hold over these pixels could not be established and nothing was weighed against them'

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
  readonly intervals: readonly {
    readonly hints: readonly Hint[]
    readonly deltas: readonly Delta[]
    readonly tree: Tree<FomNode> | null
  }[]
  readonly places: readonly SourcedTarget[]
  readonly dom: Tree<DomNode> | null
}): readonly Unexplained[] => {
  const stated = {
    hints: input.intervals.flatMap((at) => at.hints),
    deltas: input.intervals.flatMap((at) => at.deltas),
  }
  const places = new Map(input.places.map((place) => [place.target.key, place] as const))
  const width = sayWhichWidth({at: input.at, read: input.intervals.length > NOTHING_READ})
  const [pictured] = input.intervals
  const boxes = pictured?.tree && input.dom ? {design: pictured.tree.byKey, page: input.dom.byKey} : null
  return readUnexplained({pixels: input.pixels, stated, boxes})
    .map((one) => ({
      ...one,
      why: `${one.why}. ${width}`,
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

const whatThePixelPassStillOwes = (input: {readonly pixels: Looked; readonly region: Region}): readonly Ref[] =>
  input.pixels.compared === null ? [pixelPassPending(input.region)] : NO_PIXELS_OWED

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
  readonly documents: HeldDocuments
}): Tool.Info<typeof CheckInputSchema, typeof CheckOutputSchema> => ({
  name: 'check',
  description: DESCRIPTION,
  options: DESIGN_TOOL_OPTIONS,
  input: CheckInputSchema,
  output: CheckOutputSchema,
  execute: (args, context) =>
    Effect.gen(function* () {
      const askedAt = yield* Clock.currentTimeMillis
      const page = yield* readPageRef({page: args.page, tabId: context.browserTabId, tabs: input.tabs})
      const designs = yield* input.targets.recall(page.route)
      const documents = yield* documentsOfTheCall({
        documents: input.documents,
        session: context.sessionId,
        designs,
        document: args.document ?? null,
        recall: args.recall === true,
      })
      const heldAt = yield* Clock.currentTimeMillis
      const read = yield* measureRegion({
        session: context.sessionId,
        page,
        designs,
        documents,
        region: args.region,
      })
      const {design, tree, measured, frame, built, regionKeys} = read
      const store = yield* MappingStore
      const target = {route: page.route, design}
      const pin = args.pin === true
      const {side, repair} = yield* readPairedSide({
        store,
        target,
        sides: {built, styles: read.styles, tree, region: regionKeys},
        pin,
        settle: {...read.at, designs: [design], designFrames: read.designFrames},
      })
      const pairedAt = yield* Clock.currentTimeMillis
      const {related, stored, moved, mapping, held} = side
      const alsoStated = yield* Effect.forEach(
        read.designFrames.filter((one) => framedAs(one.design) !== framedAs(design)),
        (one) =>
          Effect.map(store.read({route: page.route, design: one.design}), (sibling) => ({
            tree: one.tree,
            mapping: mappingOfKind(sibling, SOLVED_KIND),
          })),
      ).pipe(Effect.map(wordsOtherFramesState))
      const correspondence = related?.edges ?? NO_EDGES
      const scorer = yield* CheckScorer
      const resolver = yield* Resolver
      const painted = readCssomOfPage(measured.value)
      const dialect = yield* (yield* Vocabulary).spokenAt({nodes: painted})
      const unit = held === null ? null : fitUnit(readStatedSpacings(held.tree))
      const withHints = yield* Effect.sync(() =>
        held === null || frame === undefined
          ? []
          : designAtIntervals({design: held.tree, readings: frame.readings}).map((at) => ({
              at,
              read:
                at.design === null
                  ? NO_HINTS
                  : comparedAt({
                      ...alsoSaying(
                        readHints({
                          design: at.design,
                          page: at.measured.dom,
                          cssom: at.measured.cssom,
                          mapping: held.mapping,
                          dialect,
                          resolver,
                          unit,
                          region: args.region,
                        }),
                        alsoStated,
                      ),
                      unevaluable: at.unevaluable,
                    }),
            })),
      ).pipe(Effect.withSpan('design.hints'))
      const hintedAt = yield* Clock.currentTimeMillis
      yield* sayUnevaluable(withHints.map((one) => one.at))
      const compared = comparedWidths(withHints.map((one) => one.at))
      const perInterval = yield* Effect.sync(() =>
        withHints.map((one) => {
          const {at} = one
          const expressed = readExpressible(one.read.hints)
          return {
            tree: at.design,
            interval: at.interval,
            width: at.width,
            unevaluable: at.unevaluable,
            hints: expressed.hints,
            unexpressible: [...one.read.unexpressible, ...expressed.unexpressible],
            deltas:
              at.design === null || held === null
                ? NO_DELTAS
                : readDeltas({
                    mapping: held.mapping,
                    hints: expressed.hints,
                    design: at.design,
                    page: at.measured,
                    region: args.region,
                  }),
          }
        }),
      ).pipe(Effect.withSpan('design.deltas'))
      const deltasAt = yield* Clock.currentTimeMillis
      const deltas = perInterval.flatMap((at) => at.deltas)
      const intervals: readonly IntervalFindings[] = perInterval.map((at) => {
        const violated = readViolations(at.deltas)
        return {
          design,
          governs: frame?.band ?? EVERY_WIDTH,
          interval: at.interval,
          width: at.width,
          unevaluable: [...at.unevaluable],
          hints: [...readExpressible(violated.hints).hints],
          unexpressible: [...at.unexpressible, ...violated.unexpressible],
        }
      })
      const unexpressible = unionOfUnexpressible(intervals)
      yield* sayUnexpressible(unexpressible)
      const pictured = yield* pixelsOfTheRegion({
        at: read.at,
        read: {design, held, readings: measured.value},
      })
      const picturedAt = yield* Clock.currentTimeMillis
      const pixels = pictured.looked
      const atThatWidth = perInterval.filter((at) => readAtThePicturedWidth({width: at.width, at: pictured.at}))
      const atOtherWidths = perInterval.filter((at) => !readAtThePicturedWidth({width: at.width, at: pictured.at}))
      const elsewhere = nothingLooked({at: args.region, reason: sayItWasPicturedElsewhere(pictured.at)})
      const pictures = yield* (yield* ImageStore).where
      const violated = unionOfIntervals(intervals)
      const outscored = outscoredSeats(held?.mapping.edges ?? NO_EDGES)
      const places = yield* readPlaces({
        hints: violated,
        also: outscored.flatMap((seat) => [seat.page, seat.candidate]),
        stamps: read.stamps,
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
      const regions = whatNothingExplains({
        pixels,
        at: pictured.at,
        intervals: atThatWidth,
        places,
        dom: pictured.dom,
      })
      const scored = yield* scoreRun({
        store,
        target,
        region: args.region.key,
        regionKeys,
        mapping,
        complete: read.complete,
        compared,
        deltas,
        concluded: {readings: grouped, unexplained: regions},
      })
      const pairing = yield* readPairing({
        store,
        target,
        read: {mapping, stored, tree, built, moved, pin, repair},
      })
      const coverage = scored === null ? {missing: [], tentative: [], lost: []} : scored.coverage
      const output: CheckOutput = {
        region: args.region,
        verdict: scored === null ? 'not-yet' : scorer.verdict(scored),
        pairing,
        quality: mapping === null ? null : readQuality(mapping, read.served),
        measures: WHAT_THIS_ANSWER_MEASURES,
        behind: behindTheReadings({held, route: page.route, region: args.region.key}),
        unsent: [],
        departures: violated.map((hint) => ({...hint, suspect: readSuspect(hint)})),
        outscored: [...outscored],
        addressed: [...addressedBy(deltas)],
        readings: [...grouped],
        unexplained: [...regions],
        unexpressible: [...unexpressible],
        intervals: [...intervals],
        places: [...places],
        honoured: [...honouredRefs(deltas)],
        pixels,
        pictures,
        unpaired: [...coverage.missing],
        tentative: [...coverage.tentative],
        lost: [...coverage.lost],
        ...read.widths,
        pending: [...measured.pending, ...whatThePixelPassStillOwes({pixels, region: args.region})],
        unreached: [...read.unreached],
        unread: [...read.unread],
        served: servedToFrame({frame: read.design, served: read.served ?? undefined}),
      }
      const answer = yield* parsedAnswer({
        schema: CheckOutputSchema,
        answer: narrowedToAPage({answer: output, limit: args.limit}),
        tool: CHECK_TOOL,
        wrote: revisionWritten(mapping),
      })
      const answeredAt = yield* Clock.currentTimeMillis
      yield* Log.info('design checked a region and says what each phase of the call spent', {
        route: page.route,
        design: design.node,
        region: args.region.key,
        recallMs: heldAt - askedAt,
        designMs: read.spent.designMs,
        pageMs: read.spent.pageMs,
        pairMs: pairedAt - heldAt - read.spent.designMs - read.spent.pageMs,
        hintsMs: hintedAt - pairedAt,
        deltasMs: deltasAt - hintedAt,
        pixelsMs: picturedAt - deltasAt,
        answerMs: answeredAt - picturedAt,
        totalMs: answeredAt - askedAt,
        probes: measured.probes,
        intervals: perInterval.length,
        crops: pixels.pairs.length,
        repaired: repair !== null,
        cssomNodes: painted.length,
      })
      return {output: answer}
    }).pipe(Effect.provideContext(input.services), Effect.catch(toolFailure), Effect.withSpan('design.check')),
})
