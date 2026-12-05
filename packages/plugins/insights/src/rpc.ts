import type {LogEvent, RunsListInput, RunsListOutput} from '@conciv/protocol'
import * as Rpc from '@conciv/protocol/schema/rpc'
import {z} from 'zod'

export type Run = RunsListOutput['runs'][number]

export type RunStatus = Run['status']

export const RUN_STATUSES = [
  'running',
  'interrupted',
  'completed',
  'failed',
  'aborted',
] as const satisfies readonly RunStatus[]

const RunStatus = z.enum(RUN_STATUSES)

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

type Tile = {value: number; spark: number[]}

export type Overview = {cost: Tile; runs: Tile; failedRuns: Tile; errors: Tile}

type TileRow = Tile & {id: keyof Overview}

export type SeriesRow = {id: string; bucket: number; group: string; value: number}

export type TotalRow = {id: string; group: string; value: number}

export type ResultRow = TileRow | SeriesRow | TotalRow

export type SessionRow = {
  id: string
  title: string | null
  cost: number
  tokens: {input: number; output: number; reasoning: number; cache: {read: number; write: number}}
  created: number
  updated: number
  harnessKind: string | null
  model: string | null
  lastRunAt: number | null
  running: boolean
  runs: number
  failedRuns: number
}

export function hasActivity(row: SessionRow, current: string | undefined): boolean {
  return row.lastRunAt !== null || row.cost > 0 || row.id === current
}

type RowChanged =
  | {table: 'runs'; upsert: Run}
  | {table: 'sessions'; upsert: SessionRow}
  | {table: 'sessions'; delete: string}

const View = z.discriminatedUnion('kind', [
  z.object({kind: z.literal('overview'), scope: Scope}),
  z.object({kind: z.literal('series'), scope: Scope, chart: Chart}),
  z.object({kind: z.literal('services'), scope: Scope}),
])
export type LiveView = z.infer<typeof View>

export type Results = {key: string; upserts: ResultRow[]; deletes: string[]}

export const Insights = Rpc.define({
  id: 'insights',
  methods: {
    overview: {input: Scope, output: z.custom<Overview>()},
    series: {
      input: z.object({scope: Scope, chart: Chart}),
      output: z.custom<{buckets: number[]; rows: SeriesRow[]}>(),
    },
    rows: {
      input: z.object({
        scope: Scope,
        where: z.string().max(4096).optional(),
        sort: z.enum(['asc', 'desc']).default('desc'),
        limit: Limit,
        cursor: z.string().max(512).optional(),
      }),
      output: z.custom<{events: LogEvent[]; next: string | null}>(),
      errors: {'invalid-where': z.undefined()},
    },
    runs: {
      input: z.object({
        scope: Scope,
        status: z.array(RunStatus).max(5).optional(),
        limit: Limit,
        cursor: RunsCursor.optional(),
      }),
      output: z.custom<RunsListOutput>(),
    },
    sessions: {
      input: z.object({limit: Limit, cursor: z.string().max(512).optional(), current: z.string().max(256).optional()}),
      output: z.custom<{sessions: SessionRow[]; next: string | null}>(),
    },
    session: {input: z.object({id: z.string().max(256)}), output: z.custom<SessionRow | null>()},
    watch: {input: z.object({view: View}), output: z.custom<{key: string; rows: ResultRow[]}>()},
    unwatch: {input: z.object({key: z.string().max(4096)}), output: z.custom<{watched: boolean}>()},
  },
  events: {
    results: {schema: z.custom<Results>()},
    rowChanged: {schema: z.custom<RowChanged>()},
  },
})
