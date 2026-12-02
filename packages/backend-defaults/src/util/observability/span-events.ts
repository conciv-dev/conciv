import {SpanStatusCode, trace, type HrTime, type Span as ApiSpan} from '@opentelemetry/api'
import type {ReadableSpan, Span, SpanProcessor} from '@opentelemetry/sdk-trace-base'
import type {WideEvent} from 'evlog'
import {omit} from 'es-toolkit'
import {Predicate} from 'effect'
import {contract} from '@conciv/protocol'
import {RPC_PREFIX} from '@conciv/serve/rpc'
import type {Enabled} from './log-level.js'

const SESSION = 'conciv.session.id'
const RUN = 'conciv.run.id'
const TOOL_CALL = 'conciv.tool.call.id'
const GEN_AI_TOOL_CALL = 'gen_ai.tool.call.id'
const LOGS_PROCEDURES = Object.keys(contract.logs)
const UNSTORED_ATTRIBUTES = ['gen_ai.input.messages', 'gen_ai.output.messages']
const TOOL_NAME = 'conciv.tool.name'
const MODEL = 'gen_ai.request.model'
const TURN = 'ChatServer.turn'
const SLOW_SPAN_MS = 1000

type StoredLevel = 'info' | 'debug'

type Started = {
  readonly span: ReadableSpan
  readonly parentSpanId: string | undefined
  readonly inheritedToolCall: string | undefined
}

const severities = {info: 'Info', debug: 'Debug'} as const satisfies Record<StoredLevel, string>

const CARRIED = [SESSION, RUN, TOOL_CALL]

export type SpanEventsOptions = {
  readonly drain: (event: WideEvent) => void
  readonly enabled: Enabled
  readonly environment: string
}

function readCarried(attributes: Readonly<Record<string, unknown>>, key: string): string | undefined {
  const value = attributes[key]
  return typeof value === 'string' && value !== '' ? value : undefined
}

function readParentAttributes(parent: ApiSpan | undefined): Readonly<Record<string, unknown>> {
  if (parent === undefined || !('attributes' in parent) || !Predicate.isObject(parent.attributes)) return {}
  return parent.attributes
}

function carryFromParent(span: Span, parent: ApiSpan | undefined): string | undefined {
  const toolCall = readCarried(span.attributes, GEN_AI_TOOL_CALL)
  if (toolCall !== undefined && readCarried(span.attributes, TOOL_CALL) === undefined)
    span.setAttribute(TOOL_CALL, toolCall)
  const ownToolCall = readCarried(span.attributes, TOOL_CALL)
  const inherited = readParentAttributes(parent)
  for (const key of CARRIED) {
    const value = readCarried(inherited, key)
    if (value !== undefined && readCarried(span.attributes, key) === undefined) span.setAttribute(key, value)
  }
  return ownToolCall === undefined ? readCarried(inherited, TOOL_CALL) : undefined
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

function hasOwnToolCall(started: Started): boolean {
  const toolCall = readCarried(started.span.attributes, TOOL_CALL)
  return toolCall !== undefined && toolCall !== started.inheritedToolCall
}

function isNotable(started: Started): boolean {
  const {span} = started
  return (
    span.name === TURN ||
    span.attributes[MODEL] !== undefined ||
    hasOwnToolCall(started) ||
    span.attributes[GEN_AI_TOOL_CALL] !== undefined ||
    span.attributes[TOOL_NAME] !== undefined
  )
}

function kindLevel(started: Started): StoredLevel {
  return isNotable(started) ? 'info' : 'debug'
}

function spanLevel(started: Started): StoredLevel {
  const {span} = started
  const failed = span.status.code === SpanStatusCode.ERROR
  return failed || toMs(span.duration) >= SLOW_SPAN_MS ? 'info' : kindLevel(started)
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
  const started = new WeakMap<object, Started>()
  const storedSeverities = Object.values(severities)
  const nearestStored = (parent: ApiSpan): string | undefined => {
    const known = started.get(parent)
    if (known === undefined) return parent.spanContext().spanId
    const skipped = !options.enabled(severities[kindLevel(known)], 'engine')
    return skipped ? known.parentSpanId : known.span.spanContext().spanId
  }
  return {
    onStart: (span, parentContext) => {
      if (!storedSeverities.some((severity) => options.enabled(severity, 'engine'))) return
      const parent = trace.getSpan(parentContext)
      if (isLogsRpc(span.name) || (parent !== undefined && logsRpc.has(parent))) {
        logsRpc.add(span)
        return
      }
      started.set(span, {
        span,
        parentSpanId: parent === undefined ? undefined : nearestStored(parent),
        inheritedToolCall: carryFromParent(span, parent),
      })
    },
    onEnd: (span) => {
      const known = started.get(span)
      if (logsRpc.has(span) || known === undefined) return
      const level = spanLevel(known)
      if (!options.enabled(severities[level], 'engine')) return
      options.drain(spanEvent(span, known.parentSpanId, level, options.environment))
    },
    forceFlush: () => Promise.resolve(),
    shutdown: () => Promise.resolve(),
  }
}
