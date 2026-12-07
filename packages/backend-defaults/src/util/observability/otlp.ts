import {Cause, Clock, Context, Duration, Effect, Layer, Logger, References, Scope, Tracer, Version} from 'effect'
import {OtlpExporter, OtlpResource, OtlpSerialization} from 'effect/observability'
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

const SEVERITY: Record<string, number> = {Trace: 1, Debug: 5, Info: 9, Warn: 13, Error: 17, Fatal: 21}

function logRecord(options: Logger.Options<unknown>, observed: bigint, redacting: () => boolean) {
  const millis = options.date.getTime()
  const errors = Cause.prettyErrors(options.cause, {includeCauseInStack: true})
  const [first] = errors
  const exception =
    first === undefined
      ? {}
      : {
          'exception.type': first.name,
          'exception.message': first.message,
          'exception.stacktrace': errors.map((error) => error.stack).join('\n'),
        }
  const message = Array.isArray(options.message) ? options.message : [options.message]
  const fields = {
    attributes: {...options.fiber.getRef(References.CurrentLogAnnotations), ...exception},
    body: message.length === 1 ? message[0] : message,
  }
  const {attributes, body} = redacting() ? redactLogFields(fields) : fields
  const span = options.fiber.cache.span
  const traced = span !== undefined && !Context.get(span.annotations, Tracer.DisablePropagation)
  return {
    severityNumber: SEVERITY[options.logLevel] ?? 0,
    severityText: options.logLevel,
    timeUnixNano: String(BigInt(millis) * 1_000_000n),
    observedTimeUnixNano: String(observed),
    attributes: OtlpResource.entriesToAttributes(Object.entries({...attributes, 'effect.fiberId': options.fiber.id})),
    body: OtlpResource.unknownToAttributeValue(body),
    droppedAttributesCount: 0,
    ...(traced ? {traceId: span.traceId.padStart(32, '0'), spanId: span.spanId} : {}),
  }
}

const otlpLogger = Effect.fnUntraced(function* (
  options: Options & {endpoint: string},
  app: App,
  run: string,
  redacting: () => boolean,
) {
  const serialization = yield* OtlpSerialization.OtlpSerialization
  const otelResource = yield* OtlpResource.fromConfig(resource(app, run))
  const scope = {name: 'effect', version: Version.getCurrentVersion()}
  const exporter = yield* OtlpExporter.make({
    label: 'OtlpLogger',
    url: `${options.endpoint}/v1/logs`,
    headers: parseHeaders(options.headers),
    maxBatchSize: 1000,
    exportInterval: Duration.seconds(1),
    shutdownTimeout: Duration.seconds(3),
    body: (logRecords) => [
      serialization.logs({resourceLogs: [{resource: otelResource, scopeLogs: [{scope, logRecords}]}]}),
      Effect.void,
    ],
  })
  const clock = yield* Clock.Clock
  return Logger.make((options) => exporter.push(logRecord(options, clock.currentTimeNanosUnsafe(), redacting)))
})

export function loggers(
  options: Options | undefined,
  app: App,
  run: string,
  enabled: Enabled,
  redacting: () => boolean,
) {
  const endpoint = options?.endpoint
  if (!endpoint) return []
  return [otlpLogger({...options, endpoint}, app, run, redacting).pipe(Effect.map((logger) => gate(enabled, logger)))]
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
