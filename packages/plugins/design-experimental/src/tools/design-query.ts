import * as Tool from '@conciv/protocol/schema/tool'
import {Context, Effect} from 'effect'
import {z} from 'zod'
import {designErrors} from '../errors/errors.js'
import {
  BallotFactsSchema,
  EdgeFactsSchema,
  ObservationFactsSchema,
  OrderSchema,
  StoredRunSchema,
  type Query,
} from '../model/row.js'
import {CheckScorer} from '../services/check-scorer.js'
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
  from: z.enum(['edges', 'ballots', 'runs', 'observations']),
  route: z.string().min(1),
  where: z.string().min(1).max(MAX_EXPRESSION).nullish(),
  grep: z.string().min(1).nullish(),
  sort: z.array(OrderSchema).max(MAX_ORDERS).nullish(),
  limit: z.number().int().positive().max(MAX_ROWS).nullish(),
  cursor: z.string().min(1).nullish(),
  revision: z.string().min(1).nullish(),
  width: z.number().int().positive().max(MAX_WIDTH).nullish(),
})

export type QueryInput = z.infer<typeof QueryInputSchema>

export const QueryOutputSchema = z.object({
  results: z.array(z.union([EdgeFactsSchema, BallotFactsSchema, StoredRunSchema, ObservationFactsSchema])),
  total: z.number().int().nonnegative(),
  next: z.string().nullable(),
})

export type QueryOutput = z.infer<typeof QueryOutputSchema>

const DESCRIPTION =
  'Query what the pairing concluded, as rows. from names edges (one row per design node: kind, leftKey, rightKey, state, runs, confidence, margin, pinned, reason, movedFrom, coverId and coverLevel for the rows one decision settled together (coverLevel 0 is the pair the assignment decided and 1 a node the cover joined to it, and a design node absorbed into a canonical unit is filed under that unit at the level below it), revision, seq), ballots (one row per candidate the solve considered: kind, leftKey, candidateKey, score, terms, won), runs (one row per write: the strategy slot in each of strategyNearness, strategyAssignment, strategyText and strategyStructure, every tolerance by value, designHash, pageHash, the designMs, measureMs, pairMs and totalMs timings, widthProbes for how many widths the boundary search read to establish the intervals, traceId, how many pairs came back in pairsMatched, pairsTentative, pairsLost and pairsOrphaned, and, once a check has scored that revision, deltasReported, deltasHonoured, deltasViolated, deltasAdvisory, scoredPins and scoredUnpaired) or observations (one row per node sighting: object, revision, observation, the width the reading was taken at in width, the run of widths it holds for in widthFrom and widthTo, where each end of that run came from in widthFromEdge and widthToEdge (declared when the stylesheet states the boundary and the structure keeps it, declared-unproved when it states one the structure does not keep, bisected when the search found an undeclared transition at that pixel, range when the end is only the end of the width range), parentKey, name, the box in boxX, boxY, boxW and boxH, text, fingerprint, unitKey naming the canonical unit this node was absorbed into, and facts). where is a CEL predicate over those columns, e.g. kind == "fom-dom" && margin < 0.2 or strategyStructure == "flat-assignment" && totalMs > 2000, and a row missing a field the predicate reads does not match. width answers a viewport by lookup instead of by measurement: it gives the observations whose width run contains it, on the newest revision that has one, and nothing when no run covers it.'

const sourced = (store: MappingStore, from: QueryInput['from'], target: MappingTarget & Query) => {
  if (from === 'edges') return store.edgesWhere(target)
  if (from === 'ballots') return store.ballotsWhere(target)
  return from === 'runs' ? store.runsWhere(target) : store.observationsWhere(target)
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
  readonly services: Context.Context<SettleServices | CheckScorer>
  readonly targets: Targets
}): Tool.Info<typeof QueryInputSchema, typeof QueryOutputSchema> => ({
  name: 'query',
  description: DESCRIPTION,
  options: DESIGN_TOOL_OPTIONS,
  input: QueryInputSchema,
  output: QueryOutputSchema,
  execute: (args) =>
    Effect.gen(function* () {
      const design = yield* input.targets.recall(args.route)
      if (design === null) return yield* Effect.fail(designErrors.SOURCE_UNREACHABLE({ref: args.route}))
      const store = yield* MappingStore
      const target = {route: args.route, design, ...asQuery(args)}
      const page = yield* sourced(store, args.from, target)
      return {output: QueryOutputSchema.parse({results: page.results, total: page.total, next: page.next})}
    }).pipe(Effect.provideContext(input.services), Effect.catch(toolFailure), Effect.withSpan('design.query')),
})
