import type {LogEvent as ProtocolLogEvent, RunsListInput, RunsListOutput} from '@conciv/protocol'
import * as Rpc from '@conciv/protocol/schema/rpc'
import {z} from 'zod'

const LogEvent = z.object({
  id: z.string(),
  timestamp: z.string(),
  level: z.string(),
  service: z.string(),
  environment: z.string(),
  message: z.string().nullable(),
  method: z.string().nullable(),
  path: z.string().nullable(),
  status: z.number().nullable(),
  durationMs: z.number().nullable(),
  requestId: z.string().nullable(),
  source: z.string().nullable(),
  sessionId: z.string().nullable(),
  error: z.string().nullable(),
  data: z.string().nullable(),
  createdAt: z.string(),
}) satisfies z.ZodType<ProtocolLogEvent>

const RunStatus = z.enum(['running', 'interrupted', 'completed', 'failed', 'aborted']) satisfies z.ZodType<
  NonNullable<RunsListInput['status']>[number]
>

const Usage = z.object({
  modelId: z.string().optional(),
  contextWindow: z.number().int().nonnegative().optional(),
  inputTokens: z.number().int().nonnegative().optional(),
  outputTokens: z.number().int().nonnegative().optional(),
  cacheReadTokens: z.number().int().nonnegative().optional(),
  cacheWriteTokens: z.number().int().nonnegative().optional(),
  reasoningTokens: z.number().int().nonnegative().optional(),
  contextTokens: z.number().int().nonnegative().optional(),
  totalCostUsd: z.number().nonnegative().optional(),
  numTurns: z.number().int().nonnegative().optional(),
})

const Run = z.object({
  runId: z.string(),
  sessionId: z.string(),
  harnessId: z.string(),
  model: z.string().nullable(),
  status: RunStatus,
  startedAt: z.number(),
  finishedAt: z.number().nullable(),
  durationMs: z.number().nullable(),
  error: z.string().nullable(),
  errorCode: z.string().nullable(),
  usage: Usage.nullable(),
}) satisfies z.ZodType<RunsListOutput['runs'][number]>
export type Run = z.infer<typeof Run>

const RunsPage = z.object({runs: z.array(Run), next: z.string().nullable()}) satisfies z.ZodType<RunsListOutput>

const RunsCursor = z
  .string()
  .max(512)
  .regex(/^\d+:.+$/) satisfies z.ZodType<RunsListInput['cursor']>

const Range = z.enum(['15m', '1h', '24h', '7d'])
export type Range = z.infer<typeof Range>

const Scope = z.object({range: Range})

const Chart = z.enum(['cost', 'runs', 'errorsByService'])
export type Chart = z.infer<typeof Chart>

const Limit = z.number().int().min(1).max(500).default(100)

const Tile = z.object({value: z.number(), spark: z.array(z.number())})

const Overview = z.object({cost: Tile, runs: Tile, failedRuns: Tile, errors: Tile})
export type Overview = z.infer<typeof Overview>

const TileRow = Tile.extend({id: z.enum(['cost', 'runs', 'failedRuns', 'errors'])})

const SeriesRow = z.object({id: z.string(), bucket: z.number(), group: z.string(), value: z.number()})
export type SeriesRow = z.infer<typeof SeriesRow>

const TotalRow = z.object({id: z.string(), group: z.string(), value: z.number()})
export type TotalRow = z.infer<typeof TotalRow>

const ResultRow = z.union([TileRow, SeriesRow, TotalRow])
export type ResultRow = z.infer<typeof ResultRow>

const SeriesInput = z.object({scope: Scope, chart: Chart})

const View = z.discriminatedUnion('kind', [
  z.object({kind: z.literal('overview'), scope: Scope}),
  z.object({kind: z.literal('series'), scope: Scope, chart: Chart}),
  z.object({kind: z.literal('services'), scope: Scope}),
])
export type LiveView = z.infer<typeof View>

const SessionRow = z.object({
  id: z.string(),
  title: z.string().nullable(),
  cost: z.number(),
  tokens: z.object({
    input: z.number(),
    output: z.number(),
    reasoning: z.number(),
    cache: z.object({read: z.number(), write: z.number()}),
  }),
  created: z.number(),
  updated: z.number(),
  harnessKind: z.string().nullable(),
  lastRunAt: z.number().nullable(),
  running: z.boolean(),
})
export type SessionRow = z.infer<typeof SessionRow>

const RowChanged = z.union([
  z.object({table: z.literal('runs'), upsert: Run}),
  z.object({table: z.literal('sessions'), upsert: SessionRow}),
  z.object({table: z.literal('sessions'), delete: z.string()}),
])

export const Insights = Rpc.define({
  id: 'insights',
  methods: {
    overview: {input: Scope, output: Overview},
    series: {input: SeriesInput, output: z.object({buckets: z.array(z.number()), rows: z.array(SeriesRow)})},
    rows: {
      input: z.object({
        scope: Scope,
        where: z.string().max(4096).optional(),
        sort: z.enum(['asc', 'desc']).default('desc'),
        limit: Limit,
        cursor: z.string().max(512).optional(),
      }),
      output: z.object({events: z.array(LogEvent), next: z.string().nullable()}),
      errors: {'invalid-where': z.undefined()},
    },
    runs: {
      input: z.object({
        scope: Scope,
        status: z.array(RunStatus).max(5).optional(),
        limit: Limit,
        cursor: RunsCursor.optional(),
      }),
      output: RunsPage,
    },
    sessions: {
      input: z.object({limit: Limit, cursor: z.string().max(512).optional()}),
      output: z.object({sessions: z.array(SessionRow), next: z.string().nullable()}),
    },
    watch: {input: z.object({view: View}), output: z.object({key: z.string(), rows: z.array(ResultRow)})},
    unwatch: {input: z.object({key: z.string().max(4096)}), output: z.object({watched: z.boolean()})},
  },
  events: {
    results: {schema: z.object({key: z.string(), upserts: z.array(ResultRow), deletes: z.array(z.string())})},
    rowChanged: {schema: RowChanged},
  },
})
