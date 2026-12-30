import {z} from 'zod'
import {join} from 'node:path'
import {Context, Effect} from 'effect'
import type {Targets} from './targets.js'
import {PageRefSchema} from './schemas.js'
import type {Swept} from '../model/sweep.js'
import type {FomNode} from '../model/nodes.js'
import {FigmaApi} from '../figma/figma-api.js'
import {readDesignRefs} from './design-link.js'
import {Cel, greps, sift} from '../store/cel.js'
import {ImageStore} from '../services/images.js'
import {Resolver} from '../services/resolver.js'
import {Measurer} from '../services/measurer.js'
import * as Tool from '@conciv/protocol/schema/tool'
import {Vocabulary} from '../services/vocabulary.js'
import {Log} from '@conciv/backend-plugin-api/effect'
import {DESIGN_TOOL_OPTIONS} from './tool-options.js'
import {CheckScorer} from '../services/check-scorer.js'
import type {SettleServices} from '../pairing/settle.js'
import {MappingStore} from '../services/mapping-store.js'
import type {CallerSession} from '../services/session.js'
import {parsedAnswer, toolFailure} from './tool-error.js'
import {DesignSource} from '../services/design-source.js'
import {ProjectComponents} from '../services/components.js'
import {type DesignError, designErrors} from '../errors/errors.js'
import {type OpenTabId, type OpenTabs, readPageRef} from './page.js'
import {type DrawnRow, DrawnRowSchema, readDrawnRows} from './drawn.js'
import {readStatedRows, type StatedRow, StatedRowSchema} from './stated.js'
import {documentsOfTheCall, framedAs, type HeldDocuments} from './held-documents.js'
import {type ReadTokens, readTokensOfReading, type TokenRow, TokenRowSchema} from './tokens.js'
import {
  type AssetOpens,
  AssetOpensSchema,
  type DesignRef,
  DesignRefSchema,
  PastedSchema,
  type PicturesHeld,
} from './schemas.js'
import {
  NOTHING_UNREACHED,
  NOTHING_UNREAD,
  ServedFrameSchema,
  servedToFrame,
  type Tree,
  UnreachedSchema,
  UnreadSchema,
} from '../model/tree.js'
import {
  type AssetFacts,
  AssetFactsSchema,
  type MappingTarget,
  ordered,
  OrderSchema,
  type Page,
  paged,
  type Query,
  StoredRowSchemas,
  UnevaluableSchema,
} from '../model/row.js'

const MAX_EXPRESSION = 2000

const MAX_ORDERS = 8

const MAX_ROWS = 1000

const MAX_WIDTH = 100000

const NO_WIDTHS: readonly number[] = []

const NO_BOUNDARIES: readonly number[] = []

const NO_DESIGNS: readonly DesignRef[] = []

const TOKENS_DEADLINE = {ms: 20_000}

const STATES_A_DESIGN = 'stated'

const DRAWS_A_DESIGN = 'drawn'

const READS_A_DESIGN: readonly string[] = [STATES_A_DESIGN, DRAWS_A_DESIGN]

const A_DOCUMENT_IS_READ_BY_ONE_OF_THESE =
  'document hands the design itself in and recall reads the one this run already holds, and stated and drawn are the only rows this reads a design for, so either of them beside another from is refused rather than accepted and ignored'

const LiveRowSchemas = {tokens: TokenRowSchema, stated: StatedRowSchema, drawn: DrawnRowSchema}

const QueryInputSchema = z
  .object({
    from: z.object({...StoredRowSchemas, ...LiveRowSchemas}).keyof(),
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
    document: PastedSchema.nullish(),
    recall: z.boolean().nullish(),
  })
  .refine(
    (args) =>
      (args.document === null || args.document === undefined) && args.recall !== true
        ? true
        : READS_A_DESIGN.includes(args.from),
    A_DOCUMENT_IS_READ_BY_ONE_OF_THESE,
  )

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

const QueryRowSchema = z.union(Object.values({...StoredRowSchemas, assets: OpenedAssetSchema, ...LiveRowSchemas}))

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
  unasked: z.array(DesignRefSchema).nullish(),
  served: z.array(ServedFrameSchema).readonly().nullish(),
  unreached: z.array(UnreachedSchema).nullish(),
})

const DESCRIPTION = `Query what the pairing concluded, as rows, and what the design itself states.

Every row of every from comes back in results; total counts the rows that matched, which is the rows of this answer only where no limit and no cursor paged them.

from names which rows one answer holds, one row per:
- edges: a design node, with the pair the assignment chose, its state, and which band test refused it.
- ballots: a candidate the solve considered.
- culled: a candidate the nearness stage weighed and dropped before the solve ever saw it.
- runs: a write, with the strategy in each slot, the tolerances, the timings and the tallies of that run.
- assets: a picture a run kept, each saying in opens where its bytes are.
- findings: a place a check read a departure at.
- unexplained: a region the comparison weighed and found differing beyond what chance explains.
- observations: a node sighting.
- tokens: a custom property the open page declares or uses, measured at the moment of the call and kept nowhere.
- stated: a node of a design frame, read from the design source at the moment of the call and kept nowhere. It also takes document, the way design_get does, so the answers an unread entry's instead names are handed to this call too and the design states what they carry; a document is preferred over the design the store holds for that frame and the served entry for that frame says which of the two answered. It takes recall the way design_get does too: pass recall: true in place of the document and the one this run was given for that frame answers, unchanged. Pass none and the call reads the design source exactly as it always did, which answers what that source can read and no more.
- drawn: an asset the design draws under a region, with the svg, the file it was written to or the url to obtain it. It takes document and recall on exactly the terms stated does, because both of them read a design and one rule governs which door answers: the design the rows are of is read through the door the caller already holds rather than through whatever the store last kept, and the served entry says which one answered. The asset itself is a second door and never this one: obtains names the design source every asset was obtained through, and for a Figma design that is the REST image export whichever door the design came through.

The columns of each from, by name and by what each one states, are in references/rows.md of this plugin's design skill, one section per from. Read the section of the from you are asking for; this description states what is true of every from and nothing of any one of them.

edges, ballots, culled, runs, assets, findings, unexplained and observations read the stored tables of one route and name that route either in route or in page, the same {tab, route} design_get and design_check take, and a call from inside a page may name neither and reads the route that page is on. tokens measures the page that is open. stated and drawn read no table, so they name no route and take the frame in design, a Figma URL whose node-id names it or a file key, exactly as design_get takes it; with no design given they read the one this route last paired, and with neither the call fails rather than guessing at a frame. reread drops the design the store held and reads the design source again, which is what to do when served reports an age the design may have moved on in, and served names the design source that answered, whether the design came fresh or from the store and how old that one is, as one entry per design ref read naming its frame, in the shape design_get uses, so a design read back from the store is never shaped like one just read; design names the frame the rows are of. page names the page to read, the tab for tokens and the route for every stored table, and a call from inside a page may leave it out.

The stored tables are kept per frame and not per route, so one route drawn at two device widths holds the rows of each frame apart, and one answer holds the rows of one of them. design names which, and every answer says in design which frame its rows are of and in unasked every other frame this route holds, whose rows this answer holds none of and which a second call with that design reads. With no design given, the rows are the frame this route last paired, which is one frame of several wherever design_get was passed several; with a revision given, the frame is the one that revision was written under, whichever frame the call named, because a revision names one write and the rows of that write are under the frame it was written for. A repair design_check made is a write like any other and answers in runs under the frame it repaired, so a revision a pairing names is read back by naming it, or by naming its frame, and never by the route alone.

where is a CEL predicate over those columns, e.g. kind == "fom-dom" && margin < 0.2 or strategyStructure == "flat-assignment" && totalMs > 2000. If where names a column the selected from never carries, the call fails and lists the unknown name and the available columns, even when there are no rows. A nullable or optional column is valid even if every row lacks a value. A predicate that reads a missing value does not match that row or count it in unevaluable. A row the predicate could not be evaluated against at all is neither a match nor a non-match, so it is never dropped: unevaluable counts those rows against the reason each one failed on, and total counts only the rows that matched, so an answer whose unevaluable is empty is the only one that establishes its own total. Where every row the predicate reached could not be evaluated, that is a fact about the expression rather than about any row, and the call fails with that reason instead of answering rows.

Every row of one answer is ordered totally, by sort where it is given and otherwise by seq and then by the row’s own columns, so two calls paging one query with limit and cursor never repeat or skip a row.

With from ballots or observations and a revision, reclaimed answers the time the sweep took that revision’s rows, so a revision whose rows the sweep took says it was reclaimed rather than answering no rows, and a revision that never cast a ballot answers null with no rows.

width answers a viewport by lookup instead of by measurement: it gives the observations whose width run contains it, on the newest revision that has one, and nothing when no run covers it.

sweep, with from assets, runs the asset sweep on demand and answers in swept: plan says what it would take and takes nothing, take deletes the bytes of every asset no kept run still names that is older than the grace period, and takes the oldest ones beyond that while the directory is over its byte ceiling.`

const framesUnasked = (input: {
  readonly store: MappingStore
  readonly route: string
  readonly design: DesignRef
}): Effect.Effect<readonly DesignRef[], DesignError> =>
  Effect.map(input.store.designsFor(input.route), (held) =>
    held.filter((one) => one.file !== input.design.file || one.node !== input.design.node),
  )

const frameNamed = (design: QueryInput['design']): Effect.Effect<DesignRef | null, DesignError> => {
  if (design === undefined || design === null) return Effect.succeed(null)
  const links = readDesignRefs(design)
  const [unlinked] = links.unlinked
  if (unlinked !== undefined)
    return Effect.fail(designErrors.LINK_UNREAD({design: unlinked.given, named: unlinked.named}))
  const [named] = links.refs
  return Effect.succeed(named ?? null)
}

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
  readonly design: QueryInput['design']
  readonly recalled: readonly DesignRef[]
}): Effect.Effect<DesignRef | null, DesignError> =>
  Effect.gen(function* () {
    const {recalled, revision} = input
    const [first] = recalled
    const asked = (yield* frameNamed(input.design)) ?? first ?? null
    if (revision === undefined || revision === null) return asked
    const named = yield* input.store.designOfRevision({route: input.route, revision})
    if (named !== null) return named
    yield* Log.warn(
      'design query was given a revision no design of this route names, and read the rows of the design this call asked for instead, so an empty answer says nothing about that revision',
      {route: input.route, revision, designs: recalled.length},
    )
    return asked
  })

const designOfTheCall = (input: {
  readonly targets: Targets
  readonly route: QueryInput['route']
  readonly design: QueryInput['design']
}): Effect.Effect<DesignRef, DesignError> =>
  Effect.gen(function* () {
    const {route} = input
    const named = yield* frameNamed(input.design)
    if (named !== null) return named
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
  readonly from: keyof typeof LiveRowSchemas
  readonly rows: readonly Row[]
  readonly query: Query
}): Effect.Effect<Page<Row>, DesignError> =>
  Effect.gen(function* () {
    const {from} = input
    const program = yield* input.cel.compile({part: 'where', from, schema: LiveRowSchemas[from]}, input.query.where)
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

const routeOfTheRows = (input: {
  readonly args: QueryInput
  readonly context: {readonly browserTabId: OpenTabId | null}
  readonly tabs: OpenTabs
}): Effect.Effect<string, DesignError> => {
  const {args, context} = input
  const named = args.route ?? null
  if (named !== null) return Effect.succeed(named)
  const page = args.page ?? null
  if (page === null && context.browserTabId === null) return Effect.fail(designErrors.ROUTE_UNNAMED({from: args.from}))
  return Effect.map(readPageRef({page, tabId: context.browserTabId, tabs: input.tabs}), (ref) => ref.route)
}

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
    const rows = yield* selectedRows<TokenRow>({from: 'tokens', cel: yield* Cel, rows: read.rows, query: asQuery(args)})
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

const readTheDesign = (input: {
  readonly args: QueryInput
  readonly asked: DesignRef
  readonly documents: HeldDocuments
  readonly session: CallerSession
  readonly source: DesignSource
}): Effect.Effect<Tree<FomNode>, DesignError> =>
  Effect.gen(function* () {
    const {args, asked} = input
    const documents = yield* documentsOfTheCall({
      documents: input.documents,
      session: input.session,
      designs: [asked],
      document: args.document ?? null,
      recall: args.recall === true,
    })
    const handed = documents.get(framedAs(asked))
    return yield* input.source.read(
      handed === undefined ? {ref: asked, reread: args.reread === true} : {pasted: handed, ref: asked},
    )
  })

const whatTheDesignDraws = (input: {
  readonly args: QueryInput
  readonly targets: Targets
  readonly documents: HeldDocuments
  readonly session: CallerSession
}): Effect.Effect<Answered, DesignError, DesignSource | ProjectComponents | FigmaApi | ImageStore | Cel> =>
  Effect.gen(function* () {
    const {args} = input
    const asked = yield* designOfTheCall({targets: input.targets, route: args.route, design: args.design})
    const tree = yield* readTheDesign({
      args,
      asked,
      documents: input.documents,
      session: input.session,
      source: yield* DesignSource,
    })
    const components = yield* ProjectComponents
    const catalog = yield* components.listed({limit: EVERY_COMPONENT_THE_PROJECT_HAS})
    const drawn = yield* readDrawnRows({
      tree,
      design: asked,
      api: yield* FigmaApi,
      pictures: yield* ImageStore,
      catalog,
      available: components.available,
    })
    const rows = yield* selectedRows<DrawnRow>({from: 'drawn', cel: yield* Cel, rows: drawn, query: asQuery(args)})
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
          served: servedToFrame({frame: asked, served: tree.served}),
        },
        tool: 'design_query',
        wrote: null,
      }),
    }
  })

const whatTheDesignStates = (input: {
  readonly args: QueryInput
  readonly targets: Targets
  readonly documents: HeldDocuments
  readonly session: CallerSession
}): Effect.Effect<Answered, DesignError, DesignSource | Vocabulary | Resolver | Cel> =>
  Effect.gen(function* () {
    const {args} = input
    const asked = yield* designOfTheCall({targets: input.targets, route: args.route, design: args.design})
    const tree = yield* readTheDesign({
      args,
      asked,
      documents: input.documents,
      session: input.session,
      source: yield* DesignSource,
    })
    const spoken = {dialect: yield* (yield* Vocabulary).spoken(), resolver: yield* Resolver}
    const rows = yield* selectedRows<StatedRow>({
      from: 'stated',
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
          served: servedToFrame({frame: asked, served: tree.served}),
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
  readonly documents: HeldDocuments
}): Tool.Info<typeof QueryInputSchema, typeof QueryOutputSchema> => ({
  name: 'query',
  description: DESCRIPTION,
  options: DESIGN_TOOL_OPTIONS,
  input: QueryInputSchema,
  output: QueryOutputSchema,
  execute: (args, context) =>
    Effect.gen(function* () {
      if (args.from === 'tokens') return yield* tokensOfThePage({args, context, tabs: input.tabs})
      const reading = {args, targets: input.targets, documents: input.documents, session: context.sessionId}
      if (args.from === STATES_A_DESIGN) return yield* whatTheDesignStates(reading)
      if (args.from === DRAWS_A_DESIGN) return yield* whatTheDesignDraws(reading)
      const route = yield* routeOfTheRows({args, context, tabs: input.tabs})
      const store = yield* MappingStore
      const recalled = yield* input.targets.recall(route)
      const design = yield* designAsked({store, route, revision: args.revision, design: args.design, recalled})
      if (design === null) return yield* Effect.fail(designErrors.SOURCE_UNREACHABLE({ref: route}))
      const target = {route, design, ...asQuery(args)}
      const unasked = yield* framesUnasked({store, route, design})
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
            design,
            unasked: [...unasked],
          },
          tool: 'design_query',
          wrote: sweptRevision(args.sweep),
        }),
      }
    }).pipe(Effect.provideContext(input.services), Effect.catch(toolFailure), Effect.withSpan('design.query')),
})
