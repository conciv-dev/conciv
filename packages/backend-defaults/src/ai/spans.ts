import {AsyncResource} from 'node:async_hooks'
import type {OtelMiddlewareOptions} from '@tanstack/ai/middlewares/otel'

export type Tracer = OtelMiddlewareOptions['tracer']

export type Meter = NonNullable<OtelMiddlewareOptions['meter']>

type Span = ReturnType<Tracer['startSpan']>

export type SpanAttributes = Record<string, string | number | boolean>

const SPAN_STATUS_ERROR = 2

function markFailed(span: Span, error: unknown): void {
  span.setAttribute('error.type', error instanceof Error ? error.name : typeof error)
  span.setStatus({code: SPAN_STATUS_ERROR})
}

export function inSpan<Value>(
  tracer: Tracer | undefined,
  name: string,
  attributes: SpanAttributes,
  work: () => Promise<Value>,
  placement: {root?: boolean} = {},
): Promise<Value> {
  if (tracer === undefined) return work()
  return tracer.startActiveSpan(name, {attributes, root: placement.root}, async (span) => {
    try {
      return await work()
    } catch (error) {
      markFailed(span, error)
      throw error
    } finally {
      span.end()
    }
  })
}

export function streamInSpan<Value>(
  tracer: Tracer | undefined,
  name: string,
  attributes: SpanAttributes,
  open: () => AsyncIterable<Value>,
  placement: {root?: boolean} = {},
) {
  if (!tracer) return {events: open(), end: () => {}}
  return tracer.startActiveSpan(name, {attributes, root: placement.root}, (span) => {
    const resource = new AsyncResource(name)
    const events: AsyncIterable<Value> = {
      [Symbol.asyncIterator]() {
        const iterator = resource.runInAsyncScope(() => open()[Symbol.asyncIterator]())
        return {
          next: () =>
            resource
              .runInAsyncScope(() => iterator.next())
              .catch((error: unknown) => {
                markFailed(span, error)
                throw error
              }),
          return: () =>
            resource.runInAsyncScope(() => iterator.return?.() ?? Promise.resolve({done: true, value: undefined})),
        }
      },
    }
    return {
      events,
      end: () => {
        resource.emitDestroy()
        span.end()
      },
    }
  })
}
