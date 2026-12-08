import {Effect, Layer, Scope} from 'effect'
import type {DrainContext} from 'evlog'
import {createOTLPDrain} from 'evlog/otlp'
import {createDrainPipeline} from 'evlog/pipeline'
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

export function otlpDrain(options: Options | undefined, app: App, run: string) {
  const endpoint = options?.endpoint
  if (!endpoint) return undefined
  const {serviceName, serviceVersion, attributes} = resource(app, run)
  return createDrainPipeline<DrainContext>({batch: {size: 1000, intervalMs: 1000}})(
    createOTLPDrain({
      endpoint,
      headers: parseHeaders(options.headers),
      serviceName,
      resourceAttributes: {...attributes, 'service.version': serviceVersion},
    }),
  )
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
