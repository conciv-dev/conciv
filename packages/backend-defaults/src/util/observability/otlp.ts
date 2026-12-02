import {Effect, Layer, Scope} from 'effect'
import {OtlpLogger} from 'effect/observability'
import type {SpanProcessor} from '@opentelemetry/sdk-trace-base'
import {gate, type Enabled} from './log-level.js'
import {makeRunId} from './shared.js'
import {observabilityErrors} from '@conciv/errors'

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

function exporterProcessors(options: Options | undefined): Effect.Effect<SpanProcessor[]> {
  const endpoint = options?.endpoint
  if (!endpoint) return Effect.succeed([])
  return Effect.all(
    [
      Effect.promise(() => import('@opentelemetry/exporter-trace-otlp-http')),
      Effect.promise(() => import('@opentelemetry/sdk-trace-base')),
    ],
    {concurrency: 'unbounded'},
  ).pipe(
    Effect.map(([{OTLPTraceExporter}, {BatchSpanProcessor}]) => [
      new BatchSpanProcessor(
        new OTLPTraceExporter({url: `${endpoint}/v1/traces`, headers: parseHeaders(options?.headers)}),
      ),
    ]),
  )
}

export const tracingLayer = Effect.fnUntraced(function* (
  options: Options | undefined,
  app: App,
  run: string,
  stored: SpanProcessor,
) {
  const [{layerTracerProvider}, OtelTracer, Resource, contextHooks, {context}, exported] = yield* Effect.all(
    [
      Effect.promise(() => import('@effect/opentelemetry/NodeSdk')),
      Effect.promise(() => import('@effect/opentelemetry/OtelTracer')),
      Effect.promise(() => import('@effect/opentelemetry/Resource')),
      Effect.promise(() => import('@opentelemetry/context-async-hooks')),
      Effect.promise(() => import('@opentelemetry/api')),
      exporterProcessors(options),
    ],
    {concurrency: 'unbounded'},
  )

  const asyncContext = new contextHooks.AsyncLocalStorageContextManager()
  asyncContext.enable()
  context.setGlobalContextManager(asyncContext)

  const tracing = OtelTracer.layer.pipe(
    Layer.provideMerge(layerTracerProvider([stored, ...exported])),
    Layer.provideMerge(Resource.layerFromEnv(Resource.configToAttributes(resource(app, run)))),
  )
  return Layer.effectContext(
    Effect.acquireRelease(Scope.make(), (scope, exit) => Scope.close(scope, exit).pipe(Effect.ignoreCause)).pipe(
      Effect.flatMap((scope) => Layer.buildWithScope(tracing, scope)),
    ),
  )
})
