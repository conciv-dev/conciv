import * as Tool from '@conciv/protocol/schema/tool'
import {Context, Effect} from 'effect'
import {z} from 'zod'
import {designErrors} from '../errors/errors.js'
import {BallotFactsSchema, EdgeFactsSchema, OrderSchema, StoredRunSchema, type Query} from '../model/row.js'
import {CheckScorer} from '../services/check-scorer.js'
import {MappingStore, type MappingTarget} from '../services/mapping-store.js'
import type {SettleServices} from '../pairing/settle.js'
import {toolFailure} from './tool-error.js'
import {DESIGN_TOOL_OPTIONS} from './tool-options.js'
import type {Targets} from './targets.js'

const MAX_EXPRESSION = 2000

const MAX_ORDERS = 8

const MAX_ROWS = 1000

export const QueryInputSchema = z.object({
  from: z.enum(['edges', 'ballots', 'runs']),
  route: z.string().min(1),
  where: z.string().min(1).max(MAX_EXPRESSION).nullish(),
  grep: z.string().min(1).nullish(),
  sort: z.array(OrderSchema).max(MAX_ORDERS).nullish(),
  limit: z.number().int().positive().max(MAX_ROWS).nullish(),
  cursor: z.string().min(1).nullish(),
  revision: z.string().min(1).nullish(),
})

export type QueryInput = z.infer<typeof QueryInputSchema>

export const QueryOutputSchema = z.object({
  results: z.array(z.union([EdgeFactsSchema, BallotFactsSchema, StoredRunSchema])),
  total: z.number().int().nonnegative(),
  next: z.string().nullable(),
})

export type QueryOutput = z.infer<typeof QueryOutputSchema>

const DESCRIPTION =
  'Query what the pairing concluded, as rows. from names edges (one row per design node: kind, leftKey, rightKey, state, runs, confidence, margin, pinned, reason, movedFrom, revision, seq), ballots (one row per candidate the solve considered: kind, leftKey, candidateKey, score, terms, won) or runs (one row per write: the strategy slot in each of strategyNearness, strategyAssignment, strategyText and strategyStructure, every tolerance by value, designHash, pageHash, the designMs, measureMs, pairMs and totalMs timings, traceId, how many pairs came back in pairsMatched, pairsTentative, pairsLost and pairsOrphaned, and, once a check has scored that revision, deltasReported, deltasHonoured, deltasViolated, deltasAdvisory, scoredPins and scoredUnpaired). where is a CEL predicate over those columns, e.g. kind == "fom-dom" && margin < 0.2 or strategyStructure == "flat-assignment" && totalMs > 2000, and a row missing a field the predicate reads does not match.'

const sourced = (store: MappingStore, from: QueryInput['from'], target: MappingTarget & Query) => {
  if (from === 'edges') return store.edgesWhere(target)
  return from === 'ballots' ? store.ballotsWhere(target) : store.runsWhere(target)
}

const asQuery = (args: QueryInput) => ({
  where: args.where ?? undefined,
  grep: args.grep ?? undefined,
  sort: args.sort ?? undefined,
  limit: args.limit ?? undefined,
  cursor: args.cursor ?? undefined,
  revision: args.revision ?? undefined,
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
    }).pipe(Effect.provideContext(input.services), Effect.catch(toolFailure)),
})
