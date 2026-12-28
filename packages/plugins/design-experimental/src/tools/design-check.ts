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
import {groupedByCause, placedAtTheNode, readEveryReading} from './departures.js'
import {readExpressible, sayUnexpressible, unionOfUnexpressible} from './expressible.js'
import {readPageRef, type OpenTabs} from './page.js'
import {
  CHECK_TOOL,
  CheckInputSchema,
  CheckOutputSchema,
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

const DESCRIPTION =
  'Check one region of the page against the design it was built from: the stored pairing is read back, the page is measured again, and the answer says what is honoured, what is still unpaired, and whether the region is done. pairing says which stored pairing this call read back, because that pairing and not this call is what the pictures of this answer are filed under: stored with the revision it was read back from and age, the milliseconds since the run that wrote that pairing, so a reader cannot take served, which names the document’s designSource, readerFormat and readerStatus relative to this reader, plus any cached supplement, as a word about the pictures too; unaged with that revision and the reason where no run row names it, since a revision whose age could not be read must not be shaped like one that was read as new; unvouched with that revision, its age and why, where the code that settled the pairing is not the code this call runs, or cannot be shown to be: another version of this plugin settled it, another commit of this plugin’s own files settled it, or it was settled or is being read by a working copy of this plugin carrying uncommitted changes, which names no code any commit holds. It is served rather than refused, because a person editing a page is the common case and an answer withheld mid-edit helps nobody, and it is named rather than served as stored, because a pairing the running code did not make must not be shaped like one it did; and unpaired with the reason no pairing was read back at all, which is what every picture field of this answer then rests on. A revision is the identity of a pairing and not of a call, and a later call on an unchanged page reads the same revision back, so two runs a day apart file their pictures under one revision and only the at of a row and the took of the query that reaches it tell them apart. It is not a reading’s pairing, which says how sure the pair behind that one finding was. addressed names every finding whose page address is not the node the pairing happened to pick: a finding on a node the pairing absorbed into a canonical unit names the unit and lists the page nodes that unit holds, because the member is arbitrary and the unit is the identity, and a finding whose unit could not be read says unread rather than naming the node as itself. departures names what the page departs from and nothing else: the hints the check answered violated, which is the field to count the faults of a page in and the field a page that matches the design empties. readings is everything the check read instead, an agreement as much as a departure, so a page that matches earns more entries there and not fewer, and a reader after the faults alone reads departures or keeps the readings whose answer says violated. readings is the join over the signals the other fields carry raw, grouped by the cause behind them: one entry per cause, which is the hint kind, what the design states in it and what the check answered about that statement, because one family in the theme is one fix however many nodes it reaches, and a reader that counts nodes cannot see that. The entries are ordered as a queue of what to edit next and not in the order the check read them: every cause the page was found to depart from first, then the ones a doubted pair left advisory, then the ones no verdict was reached on at all, then what the page honours, and within each of those by what weighs the cause, in three tiers: first the causes the pass saw differing pixels at, the ones that account for more of them before the ones that account for fewer, because a colour departure on a large surface explains more of the picture than one on a 4px divider and only the pixels know that; then the causes it weighed no pixel of because the boxes of text-bearing nodes covered every one of them, ordered by the area it left out there, so a font departure on a headline sits above one on a caption; then the causes it weighed pixels of and saw none of them differ, and last the ones it weighed and excluded nothing at. Measured evidence outranks the proxy and the proxy outranks a pass that saw nothing differ: a cause the pass watched differ is one the picture is known to show, a cause weighed only by excluded area is one the picture may show and the pass was in no position to look at, and a cause whose every weighed pixel agreed is one the picture does not show there at all. weighs is what that order rests on and the only thing it rests on, and it names which kind of weight it is, so a number read off pixels the pass compared is never taken for one read off area it left out: pixels and differing, how many pixels the pixel pass weighed at the pairs this cause was read at and how many of them differ, over pairs of them, each pair counted once however many widths the cause was read at; excluded with that same pairs, where the pass weighed no pixel at any pair of it because the boxes of text-bearing nodes covered every pixel of them, which is the area the comparison left out of itself at those pairs and a measure of how much of the picture the cause covers, never a count of anything the pass compared, with the reason saying so; or none with the reason, where the pass weighed no pixel at any pair of it and left no pixel of one out either, which is a cause whose place in the order rests on nothing the pass saw and never a cause the pass found nothing wrong with. The counts are the pairs’ own and not a share of the region apportioned between the causes read at them: two causes read at one pair each weigh the same pixels, so the entries do not sum to the differing of pixels.compared, and a cause whose nodes carry only text weighs little in pixels whatever it states, and is weighed by excluded rather than by pixels where the glyphs cover its pairs whole, because the comparison leaves the glyph pixels of every text node out of itself on both sides and says so in compared.text. The order is the whole of what this answer says about one cause explaining another: no entry claims that fixing it resolves a second, because nothing the check reads establishes that. unexplained is ordered the same way, by the differing pixels of each region and then by the pixels it weighed there. cause names that identity, with states carrying the design statement without the nodes it names and answer carrying the verdict and what the page was observed to render, or absent with why no verdict was reached. seen lists every place that cause was read at, so nothing a node-by-node answer reported stops being reported and a reader can confirm a fix landed at each of them: naming the design node, the run of widths that reading holds over in interval and the widths it was actually read at in widths, the hint itself, what the check said about it (scored with the page node, the address, stands saying whether the pair the reading was taken against is one a verdict can rest on at all, and where it is not, which of four it is, because they are four different doubts and not one word. A doubt only qualifies a reading where it bears on that reading, which the two boxes of the pair are what decides: confident; unconfident for a pair whose confidence sits under the floor and for a box reading on a pair the cover joined to a page node another design node already anchors; covered for a design node the cover joined as a part of its partner, where the page node holds several design nodes, the margin separated none of them, and the two boxes are not the same box, so this design node is a part being read against the whole, which disqualifies any reading of it and not only a reading of its box, since a part shares neither the geometry nor the paint of the thing that holds it, and never for the node that anchors that cover, which carries the same relation and the same boxes and is nonetheless the pair the assignment decided rather than a part joined to it, so it keeps its verdict as it did before anything was joined to it; and tentative for a reading taken against a pair the stabiliser never settled whose two boxes are different sizes of thing, which is one box holding the other on both axes in either direction: the page box holding the design box is the signature of a node the assignment gave an ancestor of its own, and the design box holding the page box the signature of one it gave a descendant, and the two are one defect seen from two sides. That doubt reaches every reading taken through the pair and not only a reading of the element’s box, because whether the hint reads a box and whether the pair is the right element are two questions: a paint reading compares what the design node states to what the element the pairing chose renders, so an element four times the size of the node it was paired to makes that comparison the wrong one whatever is being read off it. A doubt whose boxes say it does not bear is not raised at all: a cover join sitting on its page node’s own box states the paint and the words of that element as much as the pair the assignment decided does, and a near-tie against a page node of its own size is reading the right box, so both keep their verdicts. Each of the three doubts reaches no verdict beyond advisory, because a design node the assignment put on a page node it does not correspond to makes a departure and an agreement equally unfounded, and a pair the tool was itself unsure of is not the same claim as a pair it scored too low. The reading is reported either way and is never dropped: a real departure can sit on a doubted pair too, and hiding it would buy a quieter false count with a true finding, the verdict and what was observed, or absent with why no verdict was reached: unpaired when no pair names the design node and the page node together, untargeted when the hint names no page node, unscored when a pair names both and no width could be read), where it lives in source (source with the file, line, column and the component the import line names, unresolved when the page node carries no stamp although the run read stamps elsewhere on the page, unread with the reason when the run read no stamp anywhere on the page, so that a page the stamping step never ran over says that once per finding instead of reporting every node as one that carries no stamp, unsought when no place was looked up because the hint was not violated, untargeted when the hint names no page node), what the pixel pass saw at that node (differences; nothing when the pass compared and found none there, which a node part of whose pixels were left out of the comparison still answers, since what was weighed there agreed and the count it was weighed on is the pixels and excluded of that pair in pixels.pairs; excluded with excluded, how many pixels of that pair the comparison left out, pixels, which is then none, and reason, where the boxes of text-bearing nodes covered every pixel of the pair, so the pass weighed none of it and neither reports a difference there nor rules one out, which is a different fact from nothing and was read as it before this case existed; or unread with the reason it never compared) together with pictures, the crops of that one node the pass kept whatever it saw there: crops naming the digest of the page crop, the design crop and the crop of the difference between them, which design_query reaches in assets, together with alike, which says whether the two crops are the same bytes, since content addressing gives two identical crops one digest and a departure whose two sides picture the same is evidence against itself, or sides naming the digest of the page crop and of the design crop alone, each cut at its own box in its own picture and grown the same way, with its own grew, which is what a finding carries when the two pictures could not be compared at one scale, with the reason they were not, or unread with the reason no crop was taken at all, because a reader looking at one finding should be able to look at the node it is about rather than at a picture of the whole region, how sure the pairing behind it was in pairing, which says for the fom-dom pair the verdict was read through in page and the fom-src pair its design node was named through in source what the confidence and margin of that pair were and whether it was scored, naming the test that decided it, or carried, naming the node it passed through and bounding the confidence at that hop, with null where no such pair names the design node at all, so a reader can sort the findings resting on a weak pair from the ones resting on a strong one without re-deriving them from edges, and the design_query call that reaches the ballots behind the pair, which are not inlined because they are long, and beside it in assets the design_query call that reaches the pictures of this one finding, which is the question a reader actually has and which no field answered before: a crop is kept under the page node it was cut at, so asked carries from assets with the route, the revision and a where over both the page node the crop is filed under and the region it was cut in, and every row that call answers says in opens the path to open it at; beside them took says which run those rows are of, in the words served uses of the design: fresh where this call cut the crops of that node itself and wrote them, and stored where it cut none there, so every row the query answers was kept by an earlier run of the same pairing and the at of each row says when, which is the one thing a picture read back and a picture taken now do not otherwise differ in; reason says which of the two in full; a finding no pair names a page node for carries none with the reason instead, because a query that would match nothing must not be shaped like one that would. pictures says, once for the whole answer, where the bytes those digests name are kept: folder with the folder they are in and the suffix each file carries, so a reader opens the page crop of one finding at folder, then its digest, then that suffix, and needs no rule it had to infer and no query over the store; or unread with the reason this run can name no folder, which is what a run that kept no picture at all answers rather than naming a folder nobody can open. Each pair in pixels.pairs also says cut, the two boxes its crops were cut at rather than the one box the pair names: inPage in the page picture and inDesign in the design picture, each grown past the node’s own box by what the design states paints outside it, which is the reach of its drop-shadows (offset, blur and spread), of a layer blur and of a stroke drawn outside or centred, and nothing at all for a node that paints only inside itself, because a crop cut at the box cannot show a shadow that falls under it and a reader who looks at one believes they have seen the thing the finding is about; grew says which of four that was, nothing with the reason, whole with outside, the reach in the design’s own units, short with outside, held, as much of that reach as both crops could keep, and the reason the edge of one of the two pictures cut into it, or unstated with outside, the reach the design does state and the crops hold whole, and unstated, what the design never stated to reach by, which is a shadow it states no spread for, whose spread could pull the shadow in or push it past that blur, so a crop that shows the whole of its subject cannot be mistaken for one cut at a picture’s edge nor for one holding only the part of the reach the design put a number on; both crops grow by the same reach, each scaled in its own picture, so the two still name one region; or the page box alone with the reason the design side states none; and registered, what the two crops say about one another, which is measured with dx and dy, the offset at which the edges of the two agree best, searched sixteen pixels either way, together with atZero and atOffset, the agreement at no offset and at that one, so a reader of one pair can tell a comparison that is in register (dx and dy zero, and nothing better off it) from one whose two crops are merely the same size, and tell both from a pair whose crops carry nothing to register, where atZero and atOffset are equal. A better offset is not on its own a claim that the two crops picture one drawing, so where the best offset is past the displacement floor and beats no offset, the two crops are compared again shifted by it: unlike carries that offset with agreeing, the share of the marked edges of the busier crop that land on a marked edge of the other once shifted, apart, the share of the pixels the two then share that still differ, and the reason, where shifting it does not bring them into agreement, which is a node drawing something other than what the design states and never a node that merely moved; or unread with the reason none of that could be read, which is a weaker claim than a pair that kept no crop at all and says so in pictures. A reading names two nodes, and they answer two questions. stated is the node the design states the hint of, which never moves. design is the node the finding is reported at, and it is the same node unless the pass read the node that was stated as merely displaced: where the two crops of that node agree better at an offset than where each sits, it draws what the design states and sits elsewhere, so the fault is in whatever moved it rather than in it, and the finding is reported at the nearest node above it that holds it and did not shift with it. displaced says that, with by naming how far the two crops agree better, and it is null where nothing of the sort was read. Where every node that holds it shifted with it, displaced answers unattributed and the finding stays where it was stated: a pass that cannot say what moved something does not move the finding to a guess. unexplained is the pass’s own finding rather than any channel’s verdict, and it is shaped so the two cannot be confused: it carries no verdict and names no hint, because what it says is that a region of the picture differs and nothing in the vocabulary accounts for it. One entry per region the comparison weighed and found differing beyond what chance explains, with the design node and the page node it falls in, the box, the pixels weighed and how many of them differ, expectedByChance from the same a-contrario test the differences are reported through, where the page node lives in source, and the crops of that node. says is which of four it is, and they are four different facts: unstated, where the vocabulary states nothing about that node at this width, so no channel was in a position to call it right or wrong; honoured, where every statement about it was honoured and it differs anyway, which is the case the other channels cannot see at all and the one combination that says the vocabulary is blind at that node rather than wrong: such a region names in contradicts every statement the check answered honoured over those pixels, as the cause identity readings groups by — the hint kind, what the design states in it and the verdict and observation it was answered with, and never the hint itself, which this finding still names none of — so a reader of the region sees the claim its pixels contradict and finds every place it was read at under the same cause in readings, without re-deriving it. No other says carries one: a region nothing was stated about contradicts nothing, and a region a violated statement accounts for is a departure and is not listed here at all. It is no verdict and nothing is scored worse for it, which is what makes it reportable at all: a page that answers honoured at a node and differs in the picture at that same node is a page whose channels do not reach what differs there, and that is a fact about the channels and not a fault of the page; unnamed, where the differing pixels fall in no node’s box on either side, so nothing states what should be there; and moved, where the two crops of the node agree better displaced than where each sits, which is a node drawing the right thing in the wrong place, so it is demoted rather than reported as a fault of its own and the fault is in whatever moved it. A region a violated statement already accounts for is not listed at all, because that is a departure and it is reported as one. Each entry is weighed against what the vocabulary states at the one width this region was pictured at, which its why names, and against no statement the check read at another width, so a difference at one width is not explained away by a departure at another. The pixel pass pictures the region at the one width the design states, so a reading at any other width carries no crop and no displacement of its own and says unread, naming the width the pass did picture at, rather than carrying the crops of that width as its own. A statement the check reads again at the next interval and answers identically at is one fact and is reported once, carrying the run of widths it holds over rather than one entry per interval, because the page is read at as many widths as its structure changes at and a reader counting entries would otherwise read one theme as ten. Only an identical statement is joined that way — two readings that differ in anything a reader would act on stay two entries, and so do two runs of widths a reading holds over with a gap between them, since a width nothing was read at is not a width the statement holds at. widths names each reading behind the entry, so the run it claims can be checked against the widths that stated it. A cause read at one node is a group of one, reported no differently. A setup hint names no design node and no verdict is reached on one, so it is no departure and no reading either, and design_get is where it is read. finished says that every width this call asked for was measured and at least one measurement came back, and nothing more: it says nothing about how much the design source carried, so a region whose text, fills and autoLayout were never read still finishes, with those facts named in unread. Note it is a narrower claim than design_get’s finished, which also folds in whether every pairing answered. Call design_get first; a region outside a pairing it made comes back unpaired.'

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
              route: page.route,
              revision: held.mapping.revision,
              region: args.region.key,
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
        finished: complete,
        pending: [...measured.pending],
        unserved: [...measured.unserved],
        unreached: [...read.unreached],
        unread: [...(tree?.unread ?? NOTHING_UNREAD)],
        served: tree?.served ?? null,
      }
      return {
        output: yield* parsedAnswer({
          schema: CheckOutputSchema,
          answer: output,
          tool: CHECK_TOOL,
          wrote: revisionWritten(mapping),
        }),
      }
    }).pipe(Effect.provideContext(input.services), Effect.catch(toolFailure), Effect.withSpan('design.check')),
})
