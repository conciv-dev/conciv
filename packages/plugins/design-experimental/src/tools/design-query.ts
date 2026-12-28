import {join} from 'node:path'
import * as Tool from '@conciv/protocol/schema/tool'
import {Log} from '@conciv/backend-plugin-api/effect'
import {Context, Effect} from 'effect'
import {z} from 'zod'
import {designErrors, type DesignError} from '../errors/errors.js'
import {
  ordered,
  paged,
  AssetFactsSchema,
  BallotFactsSchema,
  CulledFactsSchema,
  EdgeFactsSchema,
  FindingFactsSchema,
  ObservationFactsSchema,
  OrderSchema,
  StoredRunSchema,
  UnevaluableSchema,
  UnexplainedFactsSchema,
  type AssetFacts,
  type MappingTarget,
  type Page,
  type Query,
} from '../model/row.js'
import {NOTHING_UNREACHED, NOTHING_UNREAD, ServedSchema, UnreachedSchema, UnreadSchema} from '../model/tree.js'
import {Cel, greps, sift} from '../store/cel.js'
import {CheckScorer} from '../services/check-scorer.js'
import type {Swept} from '../model/sweep.js'
import {ImageStore} from '../services/images.js'
import {MappingStore} from '../services/mapping-store.js'
import type {SettleServices} from '../pairing/settle.js'
import type {CallerSession} from '../services/session.js'
import {parsedAnswer, toolFailure} from './tool-error.js'
import {DESIGN_TOOL_OPTIONS} from './tool-options.js'
import {AssetOpensSchema, DesignRefSchema, type AssetOpens, type DesignRef, type PicturesHeld} from './schemas.js'
import {readDesignRefs} from './design-link.js'
import {DesignSource} from '../services/design-source.js'
import {Resolver} from '../services/resolver.js'
import {Vocabulary} from '../services/vocabulary.js'
import {readStatedRows, StatedRowSchema, type StatedRow} from './stated.js'
import {DrawnRowSchema, readDrawnRows, type DrawnRow} from './drawn.js'
import {FigmaApi} from '../figma/figma-api.js'
import {ProjectComponents} from '../services/components.js'
import {Measurer} from '../services/measurer.js'
import {readPageRef, type OpenTabId, type OpenTabs} from './page.js'
import {PageRefSchema} from './schemas.js'
import {TokenRowSchema, readTokensOfReading, type ReadTokens, type TokenRow} from './tokens.js'
import type {Targets} from './targets.js'

const MAX_EXPRESSION = 2000

const MAX_ORDERS = 8

const MAX_ROWS = 1000

const MAX_WIDTH = 100000

const NO_WIDTHS: readonly number[] = []

const NO_BOUNDARIES: readonly number[] = []

const NO_DESIGNS: readonly DesignRef[] = []

const TOKENS_DEADLINE = {ms: 20_000}

const QueryInputSchema = z.object({
  from: z.enum([
    'edges',
    'ballots',
    'culled',
    'runs',
    'observations',
    'assets',
    'findings',
    'unexplained',
    'tokens',
    'stated',
    'drawn',
  ]),
  route: z.string().min(1).nullish(),
  design: z.union([z.string().trim().min(1), z.array(z.string().trim().min(1)).min(1)]).nullish(),
  reread: z.boolean().nullish(),
  page: PageRefSchema.nullish(),
  where: z.string().min(1).max(MAX_EXPRESSION).nullish(),
  grep: z.string().min(1).nullish(),
  sort: z.array(OrderSchema).max(MAX_ORDERS).nullish(),
  limit: z.number().int().positive().max(MAX_ROWS).nullish(),
  cursor: z.string().min(1).nullish(),
  revision: z.string().min(1).nullish(),
  width: z.number().int().positive().max(MAX_WIDTH).nullish(),
  sweep: z.enum(['plan', 'take']).nullish(),
})

type QueryInput = z.infer<typeof QueryInputSchema>

const OpenedAssetSchema = AssetFactsSchema.extend({opens: AssetOpensSchema})

const RECLAIMED_BYTES =
  'the sweep took these bytes, so the digest names no file under the folder this store keeps its pictures in'

const openedBy = (input: {readonly held: PicturesHeld; readonly row: AssetFacts}): AssetOpens => {
  if (input.row.reclaimed !== null) return {opens: 'reclaimed', at: input.row.reclaimed, reason: RECLAIMED_BYTES}
  if (input.held.held !== 'folder') return {opens: 'unread', reason: input.held.reason}
  return {opens: 'file', path: join(input.held.folder, `${input.row.digest}${input.held.suffix}`)}
}

const openedAssets = (input: {readonly held: PicturesHeld; readonly rows: readonly AssetFacts[]}) =>
  input.rows.map((row) => ({...row, opens: openedBy({held: input.held, row})}))

const SweptSchema = z.object({
  took: z.array(z.string().min(1)),
  bytes: z.number().int().nonnegative(),
  held: z.number().int().nonnegative(),
  kept: z.number().int().nonnegative(),
  stopped: z.string().min(1),
  plan: z.boolean(),
})

const QueryRowSchema = z.union([
  EdgeFactsSchema,
  BallotFactsSchema,
  CulledFactsSchema,
  StoredRunSchema,
  ObservationFactsSchema,
  OpenedAssetSchema,
  FindingFactsSchema,
  UnexplainedFactsSchema,
  TokenRowSchema,
  StatedRowSchema,
  DrawnRowSchema,
])

type QueryRow = z.infer<typeof QueryRowSchema>

export const QueryOutputSchema = z.object({
  results: z.array(QueryRowSchema),
  total: z.number().int().nonnegative(),
  next: z.string().nullable(),
  unevaluable: z.array(UnevaluableSchema),
  swept: SweptSchema.nullish(),
  reclaimed: z.number().int().nonnegative().nullish(),
  unread: z.array(UnreadSchema).nullish(),
  design: DesignRefSchema.nullish(),
  served: ServedSchema.nullish(),
  unreached: z.array(UnreachedSchema).nullish(),
})

const DESCRIPTION =
  'Query what the pairing concluded, as rows, and what the design itself states. from names edges (one row per design node: kind, leftKey, rightKey, state, runs, confidence, margin, reason, movedFrom, refusedTests naming which band test refused the pair the assignment chose with the refusedConfidence and refusedMargin it was refused on, coverId and coverLevel for the rows one decision settled together (coverLevel 0 is the pair the assignment decided and 1 a node the cover joined to it, and a design node absorbed into a canonical unit is filed under that unit at the level below it), revision, seq), ballots (one row per candidate the solve considered: kind, leftKey, candidateKey, score, terms, chosen for the candidate the assignment chose, which is not the same as a pair the band accepted), culled (one row per candidate the nearness stage weighed and dropped before the solve ever saw it, which is the fact a reader needs to tell a partner that scored badly from one that was never scored at all: a candidate the solve considered has a ballots row and no culled row, and a candidate this stage dropped has a culled row and no ballot, so the two are never read as one. kind, leftKey and candidateKey name the pair; promise is what the stage scored it, with terms carrying near for how close the two boxes sit, dice for how much of the text they share and family for whether the two are the same kind of thing, which are the three the stage adds and nothing the solve scores; rank is where it came in the order the stage put every candidate of that design node in, cutoff is the promise of the worst candidate the stage kept, and kept, considered and dropped say how many it kept, how many it weighed and how many it dropped. The rows are a window on the dropped and not the whole of them, and the window is taken once by the total and once by each term the stage adds a number for: as many of the best dropped by promise as it keeps candidates, the same many of the best by near, and the same many of the best by dice, which is what lets a candidate that is the closest thing on the page say so even where its total put it far down the order. Family is not one of those orderings because it is one or nothing and orders nothing. So dropped is larger than the rows wherever it dropped more than the window holds, and a candidate with no row was neither kept nor among the best dropped on any single term rather than having been kept. Only the stage that chooses which page nodes a design node is scored against writes here, so a candidate that was never measured at all has no row in any table and is read from observations instead, where a node that was measured and dropped for having no area answers with a zero width or height), runs (one row per write: the strategy slot in each of strategyNearness, strategyAssignment, strategyText and strategyStructure, every tolerance by value, designHash, pageHash, the designMs, measureMs, pairMs and totalMs timings, widthProbes for how many widths the boundary search read to establish the intervals, traceId, how many pairs came back in pairsMatched, pairsTentative, pairsLost and pairsOrphaned, and, once a check has scored that revision, deltasReported, deltasHonoured, deltasViolated, deltasAdvisory and scoredUnpaired), assets (one row per picture a run kept: digest, producer identifying the successful painter or renderer and its designSource, the page capture implementation, or the comparison implementation with both input digests and producers. A legacy producer is unknown. This describes the currently retained picture, which a later check can replace. Each row has a role naming the page side, the design side or the difference between them, revision, region, width, height, the byte count in bytes, and reclaimed with the time the sweep took the bytes, which is how a reclaimed revision answers that it was reclaimed rather than answering nothing; every assets row also says in opens where its bytes are, because the folder a store keeps its pictures in is a property of the store and not of whichever call happens to be running, so a digest this query answers is a file without a second call: file with the path to open, reclaimed with the time the sweep took the bytes and no path, because a row nobody can open must not be shaped like one that can, and unread with the reason where this store names no folder at all. The pictures of one finding are the assets of the page node it was read at, which is what design_check hands a reader in assets on every departure: from assets with that route, revision and where), findings (one row per place a check read a departure at, which is one entry of departures[].seen in the answer that concluded it, written by that check under the revision of the pairing it read back and the region it ran on, so the rows of a run and the tally of that run are one write and cannot disagree: statement is the identity of the design’s own statement, minted over the design node the statement is stated at, the hint kind and what the design states in it, and over nothing of the verdict, the page node or the revision, so one statement answered at two revisions is one finding however its verdict changed and whatever page node the pairing moved it to, and a statement the newer revision holds no row for is a finding that stopped being reported rather than one that was fixed, which is the one question a single answer cannot settle; cause is the identity design_check groups its answer by, minted over the kind, what the design states and the answer it reached, so one family in the theme is one where over that column however many nodes it reaches; kind and states carry that statement by value and hint the whole hint; statedKey the design node the design states it at, which never moves, designKey the node the finding is reported at, which differs from it only where the pass read the stated node as displaced, and pageKey the page node the verdict was read through, null where none was; widthFrom, widthTo, widthFromEdge and widthToEdge for the run of widths the reading holds over, in the shape observations uses, and widths for the widths it was actually read at; answered, with verdict and stands on a finding the check scored and because on one it could not, never both, so a reading with no verdict is never shaped like one with a verdict; observed for what the page was seen to render; displaced for a node demoted because its two crops agree better at an offset; pairing for how the pair behind the reading was decided, with pageConfidence and pageMargin beside it as columns, so the findings resting on a weak pair sort without re-deriving them from edges; placed with sourceFile, sourceLine, sourceColumn and component, so every finding in one file is one where; saw for what the pixel pass saw at that node; and pictured with pageDigest, designDigest and differenceDigest, the crops of that one finding, which are the digest column of the assets rows of the same run, so a picture outlives the claim it was evidence for), unexplained (one row per region the comparison weighed and found differing beyond what chance explains, kept apart from findings because it is a different claim: it carries no verdict and names no hint, and what it says is that a region differs and nothing in the vocabulary accounts for it. says is which of the four it is and why says it in words, designKey and pageKey name the nodes it falls in, with null where it falls in none, boxX, boxY, boxW and boxH the region, pixels and differing how many were weighed and how many differ, expectedByChance the a-contrario test it was reported through, and the same placed and pictured columns findings carries) or observations (one row per node sighting: object, which is the identity of the row the store files that node under, key naming the node itself in the key space of its model, which is the same key edges name on either side and the same key parentKey and unitKey are already stated in, model naming which of the five that key space is, revision, observation, the width the reading was taken at in width, the run of widths it holds for in widthFrom and widthTo, where each end of that run came from in widthFromEdge and widthToEdge (declared when the stylesheet states the boundary and the structure keeps it, declared-unproved when it states one the structure does not keep, bisected when the search found an undeclared transition at that pixel, range when the end is only the end of the width range), parentKey, name, the box in boxX, boxY, boxW and boxH, text, fingerprint, and unitKey naming the canonical unit this node was absorbed into). where is a CEL predicate over those columns, e.g. kind == "fom-dom" && margin < 0.2 or strategyStructure == "flat-assignment" && totalMs > 2000. A row does not carry its null columns into the context the predicate runs against, and a predicate that reads a column this row does not carry does not match it, which is this tool’s rule and not an accident of how the context is built: a where over a nullable column answers the rows that carry it and says nothing about the rows that do not. A row the predicate could not be evaluated against at all is neither a match nor a non-match, so it is never dropped: unevaluable counts those rows against the reason each one failed on, and total counts only the rows that matched, so an answer whose unevaluable is empty is the only one that establishes its own total. Where every row the predicate reached could not be evaluated, that is a fact about the expression rather than about any row, and the call fails with that reason instead of answering rows. Every row of one answer is ordered totally, by sort where it is given and otherwise by seq and then by the row’s own columns, so two calls paging one query with limit and cursor never repeat or skip a row. sweep, with from assets, runs the asset sweep on demand and answers in swept: plan says what it would take and takes nothing, take deletes the bytes of every asset no kept run still names that is older than the grace period, and takes the oldest ones beyond that while the directory is over its byte ceiling. codeVersion, codeCommit, codeDirty and codeUnread identify the plugin code that settled a run and any reason it could not be identified. A run row also names the tree it was measured against: checkout for the working copy it ran in, branch, head for the commit, dirty for whether the tree carried uncommitted changes, treeUnread saying why none of those could be read when they could not, and ballotsReclaimed and observationsReclaimed with the time the sweep took that revision\'s rows. With from ballots or observations and a revision, reclaimed answers that time, so a revision whose rows the sweep took says it was reclaimed rather than answering no rows, and a revision that never cast a ballot answers null with no rows. width answers a viewport by lookup instead of by measurement: it gives the observations whose width run contains it, on the newest revision that has one, and nothing when no run covers it. tokens is a view over the same reading of the page the hints are read from, taken at the moment of the call and kept nowhere, so it is never a table that can disagree with the page under test: the call measures the page at the width it is open at and answers the custom properties that reading holds. Every row says which source it was read from in source, which is page for a row read from the open page, and it is stated on every row from the first one so a second source can be added later without any row becoming ambiguous about where it came from. kind is declared for a property a declaration the cascade carries to that element states, and use for a property a declaration reads through var(); the two are never merged, so counting what this page names and counting where it is used stay separate questions over one answer. A row names the property in token, the value it resolves to at that element in value, read at the element itself rather than at :root, because one project legitimately gives one token different values in different parts of one page and a single root reading would state the wrong one; the element it was read at in element; the CSS property the declaration wrote in property, which is the longhand the rule declared rather than the shorthand it belongs to; the text that declaration wrote in declared, e.g. calc(var(--radius) + 4px) rather than the 14px it comes to, so a reader sees what was written beside what it means; the sheet and the selector of the rule it was read from in sheet and selector, with null where the reading carried neither; the width the reading was taken at in width and whether it was taken from the live page or from a mirror of it in taken; and declarations for how many declarations state that same row, counted rather than repeated. A use whose property no declaration reaching that element gives a value answers value null and says so in unresolved: that is an element naming a token the page does not have, which is how a stylesheet never imported on this route shows up, and it is reported as a row rather than left out, because a table would report that same token as agreeing. A row from a reading that carried no resolved values at all says that instead, which is a different fact again. unread says what could not be read, in the shape design_get uses, so a page that uses no token and a page that could not be read are different answers. stated is a view over what the design itself states, read from the design source at the moment of the call and kept nowhere, so it answers with no pairing in existence and with no page open at all; it describes a design and never compares one, which is what hints and departures are for. It reads no table, so it names no route and takes the frame in design, a Figma URL whose node-id names it or a file key, exactly as design_get takes it; with no design given it reads the one this route last paired, and with neither it fails rather than guessing at a frame. reread drops the design the store held and reads the design source again, which is what to do when served reports an age the design may have moved on in, and served names the design source that answered, whether the design came fresh or from the store and how old that one is, in the shape design_get uses, so a design read back from the store is never shaped like one just read; design names the frame the rows are of. One row per node of that frame and its descendants, depth-first in the order the design holds them: key names the node in the key space edges and observations already name it in, parentKey its parent inside this frame and null at the frame itself, depth how far under the frame it sits and seq that order, so the tree can be rebuilt from the rows alone. name and kind are the node\u2019s own name and which of frame, group, text, vector, image, instance and component it is, and boxX, boxY, boxW and boxH its box in the design\u2019s own units, in the shape observations uses. Then what it is drawn with: fills, one entry per visible paint, solid with the colour, gradient with its angle and its stops, image with its source, fit and repeat; stroke with align, weight, the sides it is drawn on and its own paints; radius per corner; effects, one entry per shadow with its offset, blur, spread and colour, or per blur with its radius; opacity; and clips. text carries the words in content and the type they are set in beside them, in case, family, style, postScript, weight, size, lineHeight, letterSpacing, italic and align, and is null on a node that holds no text. style and postScript are the face the design names, beside the family it belongs to: style is what the design calls that face, such as Italic or Bold, and postScript is the PostScript name of the same face, such as InstrumentSerif-Italic, each null where the design source states none. A design source that spells the face into the family itself, as Figma does in Instrument_Serif:Italic and in a named text style read as family: “font name 2”, style: Italic, is answered here with the family in family and the face in style, split apart rather than left in one string: that is the design stating a face and not this answer reading a slant out of a family name, which it never does. italic is null where the design source carried no slant at all, which is what the Figma REST API answers for a file whose styles state none, and it is never inferred from the family: a serif is not an italic, so a reader that needs the slant reads the face by name in style and postScript rather than reading this column as upright, and a face named Italic is the design stating a face and not this column stating a slant. align is the alignment the design states for the words themselves, horizontal of left, right, center or justified and vertical of top, center or bottom, each null where the design source states none and the whole column null where it states neither. It is a statement about the text and not about the frame around it, so a text node that fills a frame whose own layout stacks its children at the start, and whose words the design centres, answers start in that frame’s layout and center here, and the two disagree about nothing. layout is the node\u2019s auto layout, with axis, gap, padding, align, justify, wrap and grow, and null on a node that lays nothing out; reflow, sizing and constraints are the statements of those names. variables names every property the design bound a variable at, spelled where the design source could spell it, variants the properties of an instance, and styles the Figma styles it is drawn from, each spelled where the design source could spell it. Every value the project has a word for carries that word beside the number, in named, resolved through the same ladder the hints are read through and against the project\u2019s own harvested vocabulary rather than against any page: token with the custom property the project declares and the authored form to write it as, and binds where the design bound a variable of its own at the same place; utility with the class name to write and, for a colour, deltaE measuring its distance from the design; unit with a multiple of the project\u2019s spacing step and the declaration it is stated in; fitted with the base the design\u2019s own spacings fit and how many of them this is; intrinsic for a relation rather than a length; and unnamed with why, where the project has no word for it, which is the answer to read as a value that has to be written literally or a token that has to be added. A length carries px beside named and a paint carries color as hex and alpha as the transparency the design states, even when a name is available. A colour utility already includes that alpha at hex precision. A colour token names the base colour and can still need the stated alpha applied. variable on a paint is the Figma variable the design bound, which is a different fact from named and is null wherever the variables call was refused. nearest is the colour token the project names closest to the one the design states, with deltaE for how far apart the two are, and it is carried only on a paint no rung named: the ladder names a colour at the tolerance a pixel comparison agrees at, which is tighter than the distance at which one theme and one design plainly mean one colour, so a fill the project does have a token for reads as unnamed at 1.7 delta E and nearest is what says which token that is. It is a nearness and never a name: write it only after reading deltaE and the literal in color beside it, because the nearest token of a colour the theme does not have is still the nearest one. A column is null where the design states nothing there, and a fact the design source could not read at all is not a null column: it is named in unread with the reason and the facts it covers, as design_get names it, so a design that states no fill and a design source that could not read fills are different answers, and unreached names a design source that answered nothing. These rows are one side of what a caller building a page needs; the other is from edges with kind == "fom-dom", whose leftKey names every design node the pairing put on a page node. A design node whose key appears in no such row is a node this page does not render yet, so the two answers together are the work list, and with no pairing at all every row of this answer is such a node. That is not what unpaired says in design_get and design_check: unpaired is the nodes the matcher considered and could not pair, so it is empty on a page the solve never ran over, which is every page that has nothing built on it yet. drawn is what a caller building a region needs in order to draw it: one row per asset the design draws, read from the design source and from the Figma REST API at the moment of the call and kept nowhere, so it answers with no pairing in existence and with no page open at all. It takes the frame in design exactly as stated does, and the node it names is the region: every row is an asset under it. A row is one graphic unit and never a fragment of one, which is the same unit accounted counts, so an icon drawn as a frame of vector children is one row under the icon’s own name and its paths are not rows of their own. key names the node in the key space edges and observations already name it in, which for a Figma design is the node id itself, so a row can be asked for again on its own; parentKey, name, kind and the box are the columns stated carries; and draws says which of the two kinds of asset it is, vector for a node Figma renders as artwork and image for a node the design fills with a picture of its own. obtains is how a caller gets it, and never more than one way at once: svg carries the markup itself in svg, with its UTF-8 byte count in bytes, exported through /v1/images/:key with format=svg, which is the whole asset and expires nowhere, so it is written straight into the page; url carries a link in url, with expires saying in words how long Figma serves it for and reason saying why it is a link and not markup, which is what the original behind an image fill is, resolved through /v1/files/:key/images against the imageRef the design states, so a caller that wants to keep that picture downloads it rather than keeping the link; and unobtained says no asset could be obtained, with the reason, the design source that was asked and the call it was asked through, which is how a node Figma would not render is told apart from one nobody asked. A region that draws nothing at all answers no rows, which is a different answer from a row that says unobtained: the first is a design that draws no asset there and the second is an asset this answer could not get. local is the project’s own equivalent where one is establishable and null where none is. It is a name match and nothing else, the design node’s name and a component’s name being the same name in two spellings once case and separators are set aside, so wand-sparkles answers the WandSparkles this project already imports and a name that is merely similar answers nothing. It carries that component’s name, tier, pkg, file, exported name, the import line to write and how often the project renders it, in the columns design_components states them in, so a caller writes the component the page is already built from instead of inlining markup of its own. Nothing of this answer is written anywhere: the bytes are the caller’s to put where it wants them. page names the tab to read, which a call from inside a page may leave out.'

const readReclaimed = (input: {
  readonly store: MappingStore
  readonly from: QueryInput['from']
  readonly revision: QueryInput['revision']
}): Effect.Effect<number | null, DesignError> => {
  const {from, revision} = input
  if (revision === undefined || revision === null) return Effect.succeed(null)
  if (from !== 'ballots' && from !== 'culled' && from !== 'observations') return Effect.succeed(null)
  return input.store.reclaimedRows({revision, of: from})
}

const sourced = (input: {
  readonly store: MappingStore
  readonly from: QueryInput['from']
  readonly target: MappingTarget & Query
  readonly held: PicturesHeld
}): Effect.Effect<Page<QueryRow>, DesignError> => {
  const {store, target} = input
  if (input.from === 'edges') return store.edgesWhere(target)
  if (input.from === 'ballots') return store.ballotsWhere(target)
  if (input.from === 'culled') return store.culledWhere(target)
  if (input.from === 'runs') return store.runsWhere(target)
  if (input.from === 'assets')
    return Effect.map(store.assetsWhere(target), (page) => ({
      ...page,
      results: openedAssets({held: input.held, rows: page.results}),
    }))
  if (input.from === 'findings') return store.findingsWhere(target)
  return input.from === 'unexplained' ? store.unexplainedWhere(target) : store.observationsWhere(target)
}

const SWEPT_NO_REVISION =
  'this call ran the asset sweep, which deletes bytes across every revision rather than writing one, so it names no revision'

const sweptAnswer = (swept: Swept | null) => (swept === null ? null : {...swept, took: [...swept.took]})

const sweptRevision = (sweep: QueryInput['sweep']): string | null => (sweep === null ? null : SWEPT_NO_REVISION)

const designAsked = (input: {
  readonly store: MappingStore
  readonly route: string
  readonly revision: QueryInput['revision']
  readonly recalled: readonly DesignRef[]
}): Effect.Effect<DesignRef | null, DesignError> =>
  Effect.gen(function* () {
    const {recalled, revision} = input
    const [first] = recalled
    if (revision === undefined || revision === null) return first ?? null
    const named = yield* input.store.designOfRevision({route: input.route, revision})
    if (named !== null) return named
    yield* Log.warn(
      'design query was given a revision no design of this route names, and read the rows of the first design the route holds instead, so an empty answer says nothing about that revision',
      {route: input.route, revision, designs: recalled.length},
    )
    return first ?? null
  })

const designOfTheCall = (input: {
  readonly targets: Targets
  readonly route: QueryInput['route']
  readonly design: QueryInput['design']
}): Effect.Effect<DesignRef, DesignError> =>
  Effect.gen(function* () {
    const {design, route} = input
    if (design !== undefined && design !== null) {
      const links = readDesignRefs(design)
      const [unlinked] = links.unlinked
      if (unlinked !== undefined) return yield* Effect.fail(designErrors.LINK_UNREAD({design: unlinked}))
      const [named] = links.refs
      if (named !== undefined) return named
    }
    const recalled = route === undefined || route === null ? NO_DESIGNS : yield* input.targets.recall(route)
    const [remembered] = recalled
    return remembered ?? (yield* Effect.fail(designErrors.NAMED_NO_FRAME()))
  })

const swept = (input: {
  readonly store: ImageStore
  readonly from: QueryInput['from']
  readonly sweep: QueryInput['sweep']
}): Effect.Effect<Swept | null, DesignError> => {
  if (input.from !== 'assets' || input.sweep === undefined || input.sweep === null) return Effect.succeed(null)
  return input.store.sweep({plan: input.sweep === 'plan'})
}

const asQuery = (args: QueryInput) => ({
  where: args.where ?? undefined,
  grep: args.grep ?? undefined,
  sort: args.sort ?? undefined,
  limit: args.limit ?? undefined,
  cursor: args.cursor ?? undefined,
  revision: args.revision ?? undefined,
  width: args.width ?? undefined,
})

const selectedRows = <Row extends Readonly<Record<string, unknown>>>(input: {
  readonly cel: Cel
  readonly rows: readonly Row[]
  readonly query: Query
}): Effect.Effect<Page<Row>, DesignError> =>
  Effect.gen(function* () {
    const {where} = input.query
    const program = where === undefined || where.trim() === '' ? null : yield* input.cel.compile('where', where)
    const sifted = yield* sift({
      cel: input.cel,
      program,
      rows: input.rows.filter((row) => greps({row, text: input.query.grep})),
    })
    return paged({
      results: ordered(sifted.kept, input.query.sort),
      limit: input.query.limit,
      cursor: input.query.cursor,
      unevaluable: sifted.unevaluable,
    })
  })

type Answered = {readonly output: z.infer<typeof QueryOutputSchema>}

const tokensOfThePage = (input: {
  readonly args: QueryInput
  readonly context: {readonly browserTabId: OpenTabId | null; readonly sessionId: CallerSession}
  readonly tabs: OpenTabs
}): Effect.Effect<Answered, DesignError, Measurer | Cel> =>
  Effect.gen(function* () {
    const {args, context} = input
    const page = yield* readPageRef({page: args.page ?? null, tabId: context.browserTabId, tabs: input.tabs})
    const reading = yield* (yield* Measurer).read({
      session: context.sessionId,
      page,
      widths: NO_WIDTHS,
      boundaries: NO_BOUNDARIES,
      region: null,
      deadline: TOKENS_DEADLINE,
    })
    const read: ReadTokens = readTokensOfReading({measured: reading.value, unserved: reading.unserved})
    const rows = yield* selectedRows<TokenRow>({cel: yield* Cel, rows: read.rows, query: asQuery(args)})
    return {
      output: yield* parsedAnswer({
        schema: QueryOutputSchema,
        answer: {
          results: [...rows.results],
          total: rows.total,
          next: rows.next,
          unevaluable: [...rows.unevaluable],
          unread: [...read.unread],
        },
        tool: 'design_query',
        wrote: null,
      }),
    }
  })

const EVERY_COMPONENT_THE_PROJECT_HAS = 100_000

const whatTheDesignDraws = (input: {
  readonly args: QueryInput
  readonly targets: Targets
}): Effect.Effect<Answered, DesignError, DesignSource | ProjectComponents | FigmaApi | Cel> =>
  Effect.gen(function* () {
    const {args} = input
    const asked = yield* designOfTheCall({targets: input.targets, route: args.route, design: args.design})
    const tree = yield* (yield* DesignSource).read({ref: asked, reread: args.reread === true})
    const catalog = yield* (yield* ProjectComponents).listed({limit: EVERY_COMPONENT_THE_PROJECT_HAS})
    const drawn = yield* readDrawnRows({tree, design: asked, api: yield* FigmaApi, catalog})
    const rows = yield* selectedRows<DrawnRow>({cel: yield* Cel, rows: drawn, query: asQuery(args)})
    return {
      output: yield* parsedAnswer({
        schema: QueryOutputSchema,
        answer: {
          results: [...rows.results],
          total: rows.total,
          next: rows.next,
          unevaluable: [...rows.unevaluable],
          unread: [...(tree.unread ?? NOTHING_UNREAD)],
          unreached: [...(tree.unreached ?? NOTHING_UNREACHED)],
          design: asked,
          served: tree.served ?? null,
        },
        tool: 'design_query',
        wrote: null,
      }),
    }
  })

const whatTheDesignStates = (input: {
  readonly args: QueryInput
  readonly targets: Targets
}): Effect.Effect<Answered, DesignError, DesignSource | Vocabulary | Resolver | Cel> =>
  Effect.gen(function* () {
    const {args} = input
    const asked = yield* designOfTheCall({targets: input.targets, route: args.route, design: args.design})
    const tree = yield* (yield* DesignSource).read({ref: asked, reread: args.reread === true})
    const spoken = {dialect: yield* (yield* Vocabulary).spoken(), resolver: yield* Resolver}
    const rows = yield* selectedRows<StatedRow>({
      cel: yield* Cel,
      rows: readStatedRows({tree, spoken}),
      query: asQuery(args),
    })
    return {
      output: yield* parsedAnswer({
        schema: QueryOutputSchema,
        answer: {
          results: [...rows.results],
          total: rows.total,
          next: rows.next,
          unevaluable: [...rows.unevaluable],
          unread: [...(tree.unread ?? NOTHING_UNREAD)],
          unreached: [...(tree.unreached ?? NOTHING_UNREACHED)],
          design: asked,
          served: tree.served ?? null,
        },
        tool: 'design_query',
        wrote: null,
      }),
    }
  })

export const designQueryTool = (input: {
  readonly services: Context.Context<SettleServices | CheckScorer | ImageStore | Cel | Resolver | Vocabulary | FigmaApi>
  readonly tabs: OpenTabs
  readonly targets: Targets
}): Tool.Info<typeof QueryInputSchema, typeof QueryOutputSchema> => ({
  name: 'query',
  description: DESCRIPTION,
  options: DESIGN_TOOL_OPTIONS,
  input: QueryInputSchema,
  output: QueryOutputSchema,
  execute: (args, context) =>
    Effect.gen(function* () {
      if (args.from === 'tokens') return yield* tokensOfThePage({args, context, tabs: input.tabs})
      if (args.from === 'stated') return yield* whatTheDesignStates({args, targets: input.targets})
      if (args.from === 'drawn') return yield* whatTheDesignDraws({args, targets: input.targets})
      const route = args.route ?? null
      if (route === null) return yield* Effect.fail(designErrors.ROUTE_UNNAMED({from: args.from}))
      const store = yield* MappingStore
      const recalled = yield* input.targets.recall(route)
      const design = yield* designAsked({store, route, revision: args.revision, recalled})
      if (design === null) return yield* Effect.fail(designErrors.SOURCE_UNREACHABLE({ref: route}))
      const target = {route, design, ...asQuery(args)}
      const pictures = yield* ImageStore
      const taken = yield* swept({store: pictures, from: args.from, sweep: args.sweep})
      const reclaimed = yield* readReclaimed({store, from: args.from, revision: args.revision})
      const held = yield* pictures.where
      const page = yield* sourced({store, from: args.from, target, held})
      return {
        output: yield* parsedAnswer({
          schema: QueryOutputSchema,
          answer: {
            results: [...page.results],
            total: page.total,
            next: page.next,
            unevaluable: [...page.unevaluable],
            swept: sweptAnswer(taken),
            reclaimed,
          },
          tool: 'design_query',
          wrote: sweptRevision(args.sweep),
        }),
      }
    }).pipe(Effect.provideContext(input.services), Effect.catch(toolFailure), Effect.withSpan('design.query')),
})
