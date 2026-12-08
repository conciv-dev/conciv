import {once} from 'node:events'
import {createServer} from 'node:http'
import {text} from 'node:stream/consumers'
import {z} from 'zod'

const ValueSchema = z.object({
  stringValue: z.string().optional(),
  intValue: z.union([z.number(), z.string()]).optional(),
  doubleValue: z.number().optional(),
  boolValue: z.boolean().optional(),
})

const AttributeSchema = z.object({key: z.string(), value: ValueSchema})

const SpanSchema = z.object({
  traceId: z.string(),
  spanId: z.string(),
  parentSpanId: z.string().optional(),
  name: z.string(),
  attributes: z.array(AttributeSchema).default([]),
  status: z.object({code: z.number().optional()}).optional(),
})

const TracesSchema = z.object({
  resourceSpans: z.array(
    z.object({
      resource: z.object({attributes: z.array(AttributeSchema)}),
      scopeSpans: z.array(z.object({spans: z.array(SpanSchema)})),
    }),
  ),
})

const LogsSchema = z.object({
  resourceLogs: z.array(
    z.object({
      scopeLogs: z.array(z.object({logRecords: z.array(z.object({body: z.object({stringValue: z.string()})}))})),
    }),
  ),
})

const LoggedEventSchema = z.record(z.string(), z.unknown())

function readLoggedEvents(body: string): Record<string, unknown>[] {
  return LogsSchema.parse(JSON.parse(body)).resourceLogs.flatMap((resource) =>
    resource.scopeLogs.flatMap((scope) =>
      scope.logRecords.map((record) => LoggedEventSchema.parse(JSON.parse(record.body.stringValue))),
    ),
  )
}

const STATUS_ERROR = 2

export type Span = {
  readonly traceId: string
  readonly spanId: string
  readonly parentSpanId: string | undefined
  readonly name: string
  readonly engine: string | undefined
  readonly attributes: Readonly<Record<string, string | number | boolean>>
  readonly failed: boolean
}

function readValue(value: z.infer<typeof ValueSchema>): string | number | boolean {
  if (value.intValue !== undefined) return Number(value.intValue)
  return value.stringValue ?? value.doubleValue ?? value.boolValue ?? ''
}

function readSpans(body: string): Span[] {
  return TracesSchema.parse(JSON.parse(body)).resourceSpans.flatMap((resource) => {
    const engine = resource.resource.attributes.find((attribute) => attribute.key === 'conciv.engine.id')
    return resource.scopeSpans.flatMap((scope) =>
      scope.spans.map((span) => ({
        traceId: span.traceId,
        spanId: span.spanId,
        parentSpanId: span.parentSpanId,
        name: span.name,
        engine: engine?.value.stringValue,
        attributes: Object.fromEntries(span.attributes.map(({key, value}) => [key, readValue(value)])),
        failed: span.status?.code === STATUS_ERROR,
      })),
    )
  })
}

export function startCollector() {
  const received: Span[] = []
  const logBodies: string[] = []
  const server = createServer(async (request, response) => {
    const body = await text(request)
    if (request.url === '/v1/traces') received.push(...readSpans(body))
    if (request.url === '/v1/logs') logBodies.push(body)
    response.writeHead(200, {'content-type': 'application/json'}).end('{}')
  })
  server.listen(0, '127.0.0.1')
  return {
    endpoint: async () => {
      if (!server.listening) await once(server, 'listening')
      const address = server.address()
      return `http://127.0.0.1:${typeof address === 'object' && address !== null ? address.port : 0}`
    },
    spans: (): readonly Span[] => [...received],
    logBodies: (): readonly string[] => [...logBodies],
    loggedEvents: (): readonly Record<string, unknown>[] => logBodies.flatMap(readLoggedEvents),
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  }
}

type SpanShape = Pick<Span, 'name' | 'attributes'> & {readonly failed?: boolean}

export function findSpan(spans: readonly Span[], {name, attributes, failed = false}: SpanShape): Span | undefined {
  return spans.find(
    (span) =>
      span.name === name &&
      span.failed === failed &&
      Object.entries(attributes).every(([key, value]) => span.attributes[key] === value),
  )
}

function hasAncestor(spans: readonly Span[], span: Span | undefined, ancestor: Span): boolean {
  if (span?.parentSpanId === undefined) return false
  if (span.parentSpanId === ancestor.spanId) return true
  return hasAncestor(
    spans,
    spans.find((parent) => parent.spanId === span.parentSpanId),
    ancestor,
  )
}

export function spanUnder(spans: readonly Span[], ancestor: Span | undefined, name: string): Span | undefined {
  if (ancestor === undefined) return undefined
  return spans.find((span) => span.name === name && hasAncestor(spans, span, ancestor))
}
