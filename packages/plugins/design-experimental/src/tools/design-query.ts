import * as Tool from '@conciv/protocol/schema/tool'
import {Context, Effect} from 'effect'
import {z} from 'zod'
import {designErrors, type DesignError} from '../errors/errors.js'
import {
  AssetFactsSchema,
  BallotFactsSchema,
  EdgeFactsSchema,
  ObservationFactsSchema,
  OrderSchema,
  StoredRunSchema,
  type Query,
} from '../model/row.js'
import {CheckScorer} from '../services/check-scorer.js'
import {ImageStore, type Swept} from '../services/images.js'
import {MappingStore, type MappingTarget} from '../services/mapping-store.js'
import type {SettleServices} from '../pairing/settle.js'
import {toolFailure} from './tool-error.js'
import {DESIGN_TOOL_OPTIONS} from './tool-options.js'
import type {Targets} from './targets.js'

const MAX_EXPRESSION = 2000

const MAX_ORDERS = 8

const MAX_ROWS = 1000

const MAX_WIDTH = 100000

export const QueryInputSchema = z.object({
  from: z.enum(['edges', 'ballots', 'runs', 'observations', 'assets']),
  route: z.string().min(1),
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

const SweptSchema = z.object({
  took: z.array(z.string().min(1)),
  bytes: z.number().int().nonnegative(),
  held: z.number().int().nonnegative(),
  kept: z.number().int().nonnegative(),
  stopped: z.string().min(1),
  plan: z.boolean(),
})

export const QueryOutputSchema = z.object({
  results: z.array(
    z.union([EdgeFactsSchema, BallotFactsSchema, StoredRunSchema, ObservationFactsSchema, AssetFactsSchema]),
  ),
  total: z.number().int().nonnegative(),
  next: z.string().nullable(),
  swept: SweptSchema.nullish(),
  reclaimed: z.number().int().nonnegative().nullish(),
})

const DESCRIPTION =
  'Query what the pairing concluded, as rows. from names edges (one row per design node: kind, leftKey, rightKey, state, runs, confidence, margin, pinned, reason, movedFrom, refusedTests naming which band test refused the pair the assignment chose with the refusedConfidence and refusedMargin it was refused on, coverId and coverLevel for the rows one decision settled together (coverLevel 0 is the pair the assignment decided and 1 a node the cover joined to it, and a design node absorbed into a canonical unit is filed under that unit at the level below it), revision, seq), ballots (one row per candidate the solve considered: kind, leftKey, candidateKey, score, terms, chosen for the candidate the assignment chose, which is not the same as a pair the band accepted), runs (one row per write: the strategy slot in each of strategyNearness, strategyAssignment, strategyText and strategyStructure, every tolerance by value, designHash, pageHash, the designMs, measureMs, pairMs and totalMs timings, widthProbes for how many widths the boundary search read to establish the intervals, traceId, how many pairs came back in pairsMatched, pairsTentative, pairsLost and pairsOrphaned, and, once a check has scored that revision, deltasReported, deltasHonoured, deltasViolated, deltasAdvisory, scoredPins and scoredUnpaired), assets (one row per picture a run kept: digest, role naming the page side, the design side or the difference between them, revision, region, width, height, the byte count in bytes, and reclaimed with the time the sweep took the bytes, which is how a reclaimed revision answers that it was reclaimed rather than answering nothing) or observations (one row per node sighting: object, revision, observation, the width the reading was taken at in width, the run of widths it holds for in widthFrom and widthTo, where each end of that run came from in widthFromEdge and widthToEdge (declared when the stylesheet states the boundary and the structure keeps it, declared-unproved when it states one the structure does not keep, bisected when the search found an undeclared transition at that pixel, range when the end is only the end of the width range), parentKey, name, the box in boxX, boxY, boxW and boxH, text, fingerprint, and unitKey naming the canonical unit this node was absorbed into). where is a CEL predicate over those columns, e.g. kind == "fom-dom" && margin < 0.2 or strategyStructure == "flat-assignment" && totalMs > 2000, and a row missing a field the predicate reads does not match. sweep, with from assets, runs the asset sweep on demand and answers in swept: plan says what it would take and takes nothing, take deletes the bytes of every asset no kept run still names that is older than the grace period, and takes the oldest ones beyond that while the directory is over its byte ceiling. A run row also names the tree it was measured against: checkout for the working copy it ran in, branch, head for the commit, dirty for whether the tree carried uncommitted changes, treeUnread saying why none of those could be read when they could not, and ballotsReclaimed and observationsReclaimed with the time the sweep took that revision\'s rows. With from ballots or observations and a revision, reclaimed answers that time, so a revision whose rows the sweep took says it was reclaimed rather than answering no rows, and a revision that never cast a ballot answers null with no rows. width answers a viewport by lookup instead of by measurement: it gives the observations whose width run contains it, on the newest revision that has one, and nothing when no run covers it.'

const readReclaimed = (input: {
  readonly store: MappingStore
  readonly from: QueryInput['from']
  readonly revision: QueryInput['revision']
}): Effect.Effect<number | null, DesignError> => {
  const {from, revision} = input
  if (revision === undefined || revision === null) return Effect.succeed(null)
  if (from !== 'ballots' && from !== 'observations') return Effect.succeed(null)
  return input.store.reclaimedRows({revision, of: from})
}

const sourced = (store: MappingStore, from: QueryInput['from'], target: MappingTarget & Query) => {
  if (from === 'edges') return store.edgesWhere(target)
  if (from === 'ballots') return store.ballotsWhere(target)
  if (from === 'runs') return store.runsWhere(target)
  return from === 'assets' ? store.assetsWhere(target) : store.observationsWhere(target)
}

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

export const designQueryTool = (input: {
  readonly services: Context.Context<SettleServices | CheckScorer | ImageStore>
  readonly targets: Targets
}): Tool.Info<typeof QueryInputSchema, typeof QueryOutputSchema> => ({
  name: 'query',
  description: DESCRIPTION,
  options: DESIGN_TOOL_OPTIONS,
  input: QueryInputSchema,
  output: QueryOutputSchema,
  execute: (args) =>
    Effect.gen(function* () {
      const [design] = yield* input.targets.recall(args.route)
      if (design === undefined) return yield* Effect.fail(designErrors.SOURCE_UNREACHABLE({ref: args.route}))
      const store = yield* MappingStore
      const target = {route: args.route, design, ...asQuery(args)}
      const taken = yield* swept({store: yield* ImageStore, from: args.from, sweep: args.sweep})
      const reclaimed = yield* readReclaimed({store, from: args.from, revision: args.revision})
      const page = yield* sourced(store, args.from, target)
      return {
        output: QueryOutputSchema.parse({
          results: page.results,
          total: page.total,
          next: page.next,
          swept: taken,
          reclaimed,
        }),
      }
    }).pipe(Effect.provideContext(input.services), Effect.catch(toolFailure), Effect.withSpan('design.query')),
})
