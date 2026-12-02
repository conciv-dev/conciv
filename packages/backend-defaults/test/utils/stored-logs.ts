import {expect} from 'vitest'
import {z} from 'zod'
import type {makeRpcClient} from '@conciv/client'
import type {LogsQueryInput} from '@conciv/protocol'

type Rpc = ReturnType<typeof makeRpcClient>

const StoredSpanSchema = z.object({
  name: z.string(),
  traceId: z.string(),
  spanId: z.string(),
  parentSpanId: z.string().optional(),
  toolCallId: z.string().optional(),
  outcome: z.enum(['ok', 'error']),
  attributes: z.record(z.string(), z.unknown()),
})

type StoredSpan = z.infer<typeof StoredSpanSchema>

const StoredRunSchema = z.object({
  runId: z.string(),
  messageId: z.string().optional(),
  name: z.string(),
  outcome: z.string(),
})

const TURN_MODEL_AND_TOOL_SPANS = [
  'ChatServer.turn',
  'chat engine',
  'chat engine #0',
  'chat engine #1',
  'execute_tool execute_typescript',
  'CodeModeJob.execute',
  'CodeMode.execute',
  'CodeMode.toolCall',
  'Tool.execute',
]

export const quickRpcLines: LogsQueryInput = {
  where: 'message.startsWith("rpc ") && level in ["info", "debug"] && durationMs < 1000',
  limit: 2000,
}

const spanRows: LogsQueryInput = {where: 'kind == "span"', limit: 2000}

function readData<Schema extends z.ZodType>(schema: Schema, rows: readonly {data: string | null}[]) {
  return rows.map((row) => schema.parse(JSON.parse(row.data ?? '{}')))
}

export async function readStoredSpans(rpc: Rpc): Promise<StoredSpan[]> {
  return readData(StoredSpanSchema, (await rpc.logs.query(spanRows)).events)
}

export async function countStoredSpans(rpc: Rpc) {
  const counted = await rpc.logs.query({where: spanRows.where, measures: [{fn: 'count'}]})
  return counted.groups[0]?.values[0]
}

function spansInTurn(spans: readonly StoredSpan[]): StoredSpan[] {
  const turn = spans.find((span) => span.name === 'ChatServer.turn')
  return spans.filter((span) => span.traceId === turn?.traceId)
}

function codeModeToolCalls(spans: readonly StoredSpan[]): [string, string | undefined][] {
  return spans.filter((span) => span.name.startsWith('CodeMode.')).map((span) => [span.name, span.toolCallId])
}

function expectModelCallWithoutMessages(spans: readonly StoredSpan[]) {
  const attributes = spans.find((span) => span.name === 'chat engine #0')?.attributes
  expect(attributes).toHaveProperty(['gen_ai.request.model'])
  expect(attributes).not.toHaveProperty(['gen_ai.input.messages'])
  expect(attributes).not.toHaveProperty(['gen_ai.output.messages'])
}

const NestedCallSchema = z.object({
  type: z.literal('tool-call'),
  id: z.string(),
  metadata: z.object({parentToolCallId: z.literal('c1')}),
})

export async function readNestedCallId(rpc: Rpc, sessionId: string): Promise<string | undefined> {
  const {messages} = await rpc.chat.hydrate({sessionId})
  const parts = messages.flatMap((message) => message.parts)
  return parts.flatMap((part) => NestedCallSchema.safeParse(part).data?.id ?? [])[0]
}

export function expectOneTurnTrace(spans: readonly StoredSpan[], nestedCallId: string | undefined) {
  const inTurn = spansInTurn(spans)
  expect(inTurn.map((span) => span.name)).toEqual(
    expect.arrayContaining([
      'ChatServer.turn',
      'chat engine',
      'chat engine #0',
      'CodeMode.execute',
      'CodeMode.toolCall',
    ]),
  )
  const ids = new Set(inTurn.map((span) => span.spanId))
  expect(inTurn.filter((span) => span.parentSpanId !== undefined && !ids.has(span.parentSpanId))).toEqual([])
  expect(codeModeToolCalls(inTurn)).toEqual(
    expect.arrayContaining([
      ['CodeMode.execute', 'c1'],
      ['CodeMode.toolCall', nestedCallId],
    ]),
  )
  expect(inTurn.find((span) => span.name === 'ChatServer.turn')?.outcome).toBe('ok')
  expectModelCallWithoutMessages(inTurn)
}

export async function expectOnlyNotableSpansAtInfo(rpc: Rpc, spans: readonly StoredSpan[]) {
  expect(spans.filter((span) => span.name.startsWith('orpc.logs/') || span.name === 'sql.execute')).toEqual([])
  const stored = await rpc.logs.query(spanRows)
  const quick = readData(
    StoredSpanSchema,
    stored.events.filter((row) => (row.durationMs ?? 0) < 1000),
  )
  const quickAndOk = quick.filter((span) => span.outcome === 'ok')
  expect(new Set(quickAndOk.map((span) => span.name))).toEqual(new Set(TURN_MODEL_AND_TOOL_SPANS))
  expect((await rpc.logs.query(quickRpcLines)).events).toEqual([])
}

export async function expectOneCompletedRun(rpc: Rpc, sessionId: string) {
  const runs = await rpc.logs.query({where: 'kind == "run"'})
  expect(runs.events).toHaveLength(1)
  const [row] = runs.events
  expect(row).toEqual(expect.objectContaining({sessionId, durationMs: expect.any(Number)}))
  expect(row?.durationMs).toBeGreaterThanOrEqual(0)
  const [run] = readData(StoredRunSchema, runs.events)
  expect(run).toEqual(expect.objectContaining({messageId: `${run?.runId}-user`, outcome: 'completed'}))
  expect(row?.message).toBe(`completed run ${run?.name}`)
}

const TOOL_PATH = ['ChatServer.turn', 'CodeModeJob.execute', 'CodeMode.execute', 'CodeMode.toolCall', 'Tool.execute']

export async function expectTurnSpanPaths(rpc: Rpc) {
  const [turn] = (await rpc.logs.query({where: 'kind == "span" && name == "ChatServer.turn"'})).events
  const measures = [{fn: 'count'}, {fn: 'sum', field: 'durationMs'}, {fn: 'p95', field: 'durationMs'}] as const
  const paths = await rpc.logs.query({where: 'kind == "span"', groupBy: [{path: 'span'}], measures: [...measures]})
  expect(paths.events).toEqual([])
  expect(paths.groups).toEqual(
    expect.arrayContaining([
      {
        keys: {},
        bucket: null,
        path: ['ChatServer.turn'],
        values: [1, turn?.durationMs, turn?.durationMs],
        other: false,
      },
      expect.objectContaining({
        path: ['ChatServer.turn', 'chat engine', 'chat engine #0'],
        values: [1, expect.any(Number), expect.any(Number)],
      }),
      expect.objectContaining({path: TOOL_PATH, values: [1, expect.any(Number), expect.any(Number)]}),
    ]),
  )
  const toolOnly = await rpc.logs.query({
    where: 'kind == "span" && name == "Tool.execute"',
    groupBy: [{path: 'span'}],
    measures: [{fn: 'count'}],
  })
  expect(toolOnly.groups).toEqual([{keys: {}, bucket: null, path: TOOL_PATH, values: [1], other: false}])
}
