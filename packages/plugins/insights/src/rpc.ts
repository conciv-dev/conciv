import {LogEvent, LogsQueryInput, RunsListInput, RunsListOutput} from '@conciv/protocol'
import * as Rpc from '@conciv/protocol/schema/rpc'
import {z} from 'zod'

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

const ResultRow = z.union([TileRow, SeriesRow])
export type ResultRow = z.infer<typeof ResultRow>

const SeriesInput = z.object({scope: Scope, chart: Chart})

const View = z.discriminatedUnion('kind', [
  z.object({kind: z.literal('overview'), scope: Scope}),
  z.object({kind: z.literal('series'), scope: Scope, chart: Chart}),
])
export type View = z.infer<typeof View>

const Run = RunsListOutput.shape.runs.element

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
        where: LogsQueryInput.shape.where,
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
        status: RunsListInput.shape.status,
        limit: Limit,
        cursor: RunsListInput.shape.cursor,
      }),
      output: RunsListOutput,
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
