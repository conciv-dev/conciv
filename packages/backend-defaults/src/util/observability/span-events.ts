import {SpanStatusCode, trace, type Attributes, type HrTime, type Span as ApiSpan} from '@opentelemetry/api'
import type {ReadableSpan, Span, SpanProcessor} from '@opentelemetry/sdk-trace-base'
import type {WideEvent} from 'evlog'
import {omit} from 'es-toolkit'
import {z} from 'zod'
import {contract} from '@conciv/protocol'
import {RPC_PREFIX} from '@conciv/serve/rpc'
import type {Enabled} from './log-level.js'

const SESSION = 'conciv.session.id'
const RUN = 'conciv.run.id'
const TOOL_CALL = 'conciv.tool.call.id'
const GEN_AI_TOOL_CALL = 'gen_ai.tool.call.id'
const LOGS_PROCEDURES = Object.keys(contract.logs)
const UNSTORED_ATTRIBUTES = ['gen_ai.input.messages', 'gen_ai.output.messages']
const DB_SYSTEM = 'db.system.name'
const ORPC_SCOPE = '@orpc/opentelemetry'
const SLOW_RPC_MS = 1000

type StoredLevel = 'info' | 'debug'

type Started = {readonly span: ReadableSpan; readonly parentSpanId: string | undefined}

const severities = {info: 'Info', debug: 'Debug'} as const satisfies Record<StoredLevel, string>

const Carried = z.string().min(1).optional().catch(undefined)

const InheritedSchema = z.object({
  attributes: z.object({[SESSION]: Carried, [RUN]: Carried, [TOOL_CALL]: Carried}),
})

export type SpanEventsOptions = {
  readonly drain: (event: WideEvent) => void
  readonly enabled: Enabled
  readonly environment: string
}

function readCarried(attributes: Attributes, key: string): string | undefined {
  return Carried.parse(attributes[key])
}

function carryFromParent(span: Span, parent: unknown): void {
  const toolCall = readCarried(span.attributes, GEN_AI_TOOL_CALL)
  if (toolCall !== undefined && readCarried(span.attributes, TOOL_CALL) === undefined)
    span.setAttribute(TOOL_CALL, toolCall)
  const inherited = InheritedSchema.safeParse(parent).data?.attributes ?? {}
  for (const [key, value] of Object.entries(inherited)) {
    if (value !== undefined && readCarried(span.attributes, key) === undefined) span.setAttribute(key, value)
  }
}

function isLogsRpc(name: string): boolean {
  const [method = '', pathname = ''] = name.split(' ')
  const request = /^[A-Z]+$/.test(method)
  return LOGS_PROCEDURES.some(
    (procedure) =>
      name === `orpc.logs/${procedure}` ||
      (request && (pathname === `/logs/${procedure}` || pathname.endsWith(`${RPC_PREFIX}/logs/${procedure}`))),
  )
}

function toMs(time: HrTime): number {
  return time[0] * 1000 + time[1] / 1_000_000
}

function optionalField(name: string, value: string | undefined): Record<string, string> {
  return value === undefined ? {} : {[name]: value}
}

function isRpcSpan(span: ReadableSpan): boolean {
  return span.instrumentationScope.name === ORPC_SCOPE
}

function isDetail(span: ReadableSpan): boolean {
  return span.attributes[DB_SYSTEM] !== undefined || isRpcSpan(span)
}

function spanLevel(span: ReadableSpan, rpcRequest: boolean, rpcFailed: boolean): StoredLevel {
  if (span.attributes[DB_SYSTEM] !== undefined) return 'debug'
  if (!isRpcSpan(span)) return 'info'
  if (!rpcRequest) return 'debug'
  const failed = rpcFailed || span.status.code === SpanStatusCode.ERROR
  return failed || toMs(span.duration) >= SLOW_RPC_MS ? 'info' : 'debug'
}

function spanEvent(
  span: ReadableSpan,
  parentSpanId: string | undefined,
  level: StoredLevel,
  environment: string,
): WideEvent {
  const {traceId, spanId} = span.spanContext()
  const startMs = toMs(span.startTime)
  return {
    timestamp: new Date(startMs).toISOString(),
    level,
    service: 'conciv-engine',
    environment,
    source: 'engine',
    message: span.name,
    kind: 'span',
    name: span.name,
    traceId,
    spanId,
    ...optionalField('parentSpanId', parentSpanId),
    startMs,
    durationMs: toMs(span.duration),
    outcome: span.status.code === SpanStatusCode.ERROR ? 'error' : 'ok',
    ...optionalField('sessionId', readCarried(span.attributes, SESSION)),
    ...optionalField('runId', readCarried(span.attributes, RUN)),
    ...optionalField('toolCallId', readCarried(span.attributes, TOOL_CALL)),
    attributes: omit(span.attributes, UNSTORED_ATTRIBUTES),
  }
}

export function spanEvents(options: SpanEventsOptions): SpanProcessor {
  const logsRpc = new WeakSet<object>()
  const rpcRequests = new WeakMap<object, object>()
  const failedRpcRequests = new WeakSet<object>()
  const started = new WeakMap<object, Started>()
  const nearestStored = (parent: ApiSpan): string | undefined => {
    const known = started.get(parent)
    if (known === undefined) return parent.spanContext().spanId
    const skipped = isDetail(known.span) && !options.enabled('Debug', 'engine')
    return skipped ? known.parentSpanId : known.span.spanContext().spanId
  }
  return {
    onStart: (span, parentContext) => {
      const parent = trace.getSpan(parentContext)
      if (isLogsRpc(span.name) || (parent !== undefined && logsRpc.has(parent))) {
        logsRpc.add(span)
        return
      }
      if (isRpcSpan(span)) rpcRequests.set(span, (parent === undefined ? undefined : rpcRequests.get(parent)) ?? span)
      started.set(span, {span, parentSpanId: parent === undefined ? undefined : nearestStored(parent)})
      carryFromParent(span, parent)
    },
    onEnd: (span) => {
      if (logsRpc.has(span)) return
      const request = rpcRequests.get(span)
      if (request !== undefined && span.status.code === SpanStatusCode.ERROR) failedRpcRequests.add(request)
      const level = spanLevel(span, request === span, failedRpcRequests.has(span))
      if (!options.enabled(severities[level], 'engine')) return
      options.drain(spanEvent(span, started.get(span)?.parentSpanId, level, options.environment))
    },
    forceFlush: () => Promise.resolve(),
    shutdown: () => Promise.resolve(),
  }
}
