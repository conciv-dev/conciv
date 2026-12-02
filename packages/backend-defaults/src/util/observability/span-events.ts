import {SpanStatusCode, trace, type Attributes, type HrTime} from '@opentelemetry/api'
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

function spanEvent(span: ReadableSpan, environment: string): WideEvent {
  const {traceId, spanId} = span.spanContext()
  const startMs = toMs(span.startTime)
  return {
    timestamp: new Date(startMs).toISOString(),
    level: 'info',
    service: 'conciv-engine',
    environment,
    source: 'engine',
    message: span.name,
    kind: 'span',
    name: span.name,
    traceId,
    spanId,
    ...optionalField('parentSpanId', span.parentSpanContext?.spanId),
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
  return {
    onStart: (span, parentContext) => {
      const parent = trace.getSpan(parentContext)
      if (isLogsRpc(span.name) || (parent !== undefined && logsRpc.has(parent))) {
        logsRpc.add(span)
        return
      }
      carryFromParent(span, parent)
    },
    onEnd: (span) => {
      if (logsRpc.has(span) || !options.enabled('Info', 'engine')) return
      options.drain(spanEvent(span, options.environment))
    },
    forceFlush: () => Promise.resolve(),
    shutdown: () => Promise.resolve(),
  }
}
