import {Effect, Layer, Scope} from 'effect'
import {OtlpLogger, OtlpSerialization, type OtlpResource} from 'effect/observability'
import {gate, type Enabled} from './log-level.js'
import {makeRunId} from './shared.js'
import {observabilityErrors} from '@conciv/errors'
import {redactLogFields} from './redact.js'

export interface Options {
  readonly endpoint?: string
  readonly headers?: string
}

export interface App {
  readonly client: string
  readonly version: string
  readonly channel: string
  readonly instance?: string
}

function parseHeaders(value?: string) {
  return value
    ? Object.fromEntries(
        value.split(',').map((entry) => {
          const [key = '', ...rest] = entry.split('=')
          return [key, rest.join('=')]
        }),
      )
    : undefined
}

function resourceAttributes() {
  const value = process.env.OTEL_RESOURCE_ATTRIBUTES
  if (!value) return {}
  try {
    return Object.fromEntries(
      value.split(',').map((entry) => {
        const index = entry.indexOf('=')
        if (index < 1) throw observabilityErrors.RESOURCE_ATTRIBUTE_INVALID()
        return [decodeURIComponent(entry.slice(0, index)), decodeURIComponent(entry.slice(index + 1))]
      }),
    )
  } catch {
    return {}
  }
}

export function resource(
  app: App = {client: 'conciv', version: 'unknown', channel: 'local'},
  run: string = makeRunId(),
): {
  serviceName: string
  serviceVersion: string
  attributes: Record<string, string>
} {
  return {
    serviceName: 'conciv',
    serviceVersion: app.version,
    attributes: {
      ...resourceAttributes(),
      'deployment.environment.name': app.channel,
      'conciv.client': app.client,
      'conciv.run': run,
      'service.instance.id': run,
      ...(app.instance === undefined ? {} : {'conciv.engine.id': app.instance}),
    },
  }
}

export function loggers(options: Options | undefined, app: App, run: string, enabled: Enabled) {
  if (!options?.endpoint) return []
  return [
    OtlpLogger.make({
      url: `${options.endpoint}/v1/logs`,
      resource: resource(app, run),
      headers: parseHeaders(options.headers),
    }).pipe(Effect.map((logger) => gate(enabled, logger))),
  ]
}

function isAnyValue(value: unknown): value is OtlpResource.AnyValue {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readAnyValue(value: unknown): OtlpResource.AnyValue {
  if (typeof value === 'string') return {stringValue: value}
  return isAnyValue(value) ? value : {}
}

function isFields(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function redactRecord<
  LogRecord extends {readonly body?: OtlpResource.AnyValue; readonly attributes: Array<OtlpResource.KeyValue>},
>(record: LogRecord): LogRecord {
  const redacted = redactLogFields({
    body: record.body,
    attributes: Object.fromEntries(record.attributes.map(({key, value}) => [key, value])),
  })
  const attributes = isFields(redacted['attributes']) ? redacted['attributes'] : {}
  return {
    ...record,
    ...(record.body === undefined ? {} : {body: readAnyValue(redacted['body'])}),
    attributes: record.attributes.map(({key}) => ({key, value: readAnyValue(attributes[key])})),
  }
}

function redactLogs(data: OtlpLogger.LogsData): OtlpLogger.LogsData {
  return {
    resourceLogs: data.resourceLogs.map((resourceLogs) => ({
      ...resourceLogs,
      scopeLogs: resourceLogs.scopeLogs.map((scopeLogs) => ({
        ...scopeLogs,
        ...(scopeLogs.logRecords === undefined ? {} : {logRecords: scopeLogs.logRecords.map(redactRecord)}),
      })),
    })),
  }
}

export function serialization(redacting: () => boolean) {
  return Layer.effect(
    OtlpSerialization.OtlpSerialization,
    Effect.map(Effect.service(OtlpSerialization.OtlpSerialization), (json) =>
      OtlpSerialization.OtlpSerialization.of({
        ...json,
        logs: (data) => json.logs(redacting() ? redactLogs(data) : data),
      }),
    ),
  ).pipe(Layer.provide(OtlpSerialization.layerJson))
}

export const tracingLayer = Effect.fnUntraced(function* (options: Options | undefined, app: App, run: string) {
  if (!options?.endpoint) return Layer.empty
  const [{layer}, {OTLPTraceExporter}, {BatchSpanProcessor}, contextHooks, {context}] = yield* Effect.all(
    [
      Effect.promise(() => import('@effect/opentelemetry/NodeSdk')),
      Effect.promise(() => import('@opentelemetry/exporter-trace-otlp-http')),
      Effect.promise(() => import('@opentelemetry/sdk-trace-base')),
      Effect.promise(() => import('@opentelemetry/context-async-hooks')),
      Effect.promise(() => import('@opentelemetry/api')),
    ],
    {concurrency: 'unbounded'},
  )

  const asyncContext = new contextHooks.AsyncLocalStorageContextManager()
  asyncContext.enable()
  context.setGlobalContextManager(asyncContext)

  const tracing = layer(() => ({
    resource: resource(app, run),
    spanProcessor: new BatchSpanProcessor(
      new OTLPTraceExporter({
        url: `${options.endpoint}/v1/traces`,
        headers: parseHeaders(options.headers),
      }),
    ),
  }))
  return Layer.effectContext(
    Effect.acquireRelease(Scope.make(), (scope, exit) => Scope.close(scope, exit).pipe(Effect.ignoreCause)).pipe(
      Effect.flatMap((scope) => Layer.buildWithScope(tracing, scope)),
    ),
  )
})
