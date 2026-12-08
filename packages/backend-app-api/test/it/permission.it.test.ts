import {Effect, Fiber, Queue, Schema} from 'effect'
import {describe, expect, it} from 'vitest'
import {Bus, Permission} from '../../src/backend-app-api.js'
import {run, sessionId} from '../utils/permission-service.js'

describe('an ask that ends unanswered says so', () => {
  it('an ask interrupted before an answer, and an ask open when the service closes, each publish permission.cancelled once and no replied', () =>
    run(
      Effect.gen(function* () {
        const ask = {sessionId, action: 'notes.publish', resources: ['plan.md'], fallback: 'ask' as const}
        const isAsked = Schema.is(Permission.Event.Asked.data)
        const isSettled = Schema.is(Permission.Event.Cancelled.data)
        const settledTypes: readonly string[] = [Permission.Event.Cancelled.type, Permission.Event.Replied.type]
        const bus = yield* Bus.Service
        const permission = yield* Permission.Service
        const asked = yield* Queue.unbounded<string>()
        const settled: {type: string; requestId: string}[] = []
        yield* bus.listen((event) =>
          Effect.gen(function* () {
            if (event.type === Permission.Event.Asked.type && isAsked(event.data))
              yield* Queue.offer(asked, event.data.id)
            if (settledTypes.includes(event.type) && isSettled(event.data))
              settled.push({type: event.type, requestId: event.data.requestId})
          }),
        )

        const interrupted = yield* Effect.forkChild(permission.assert(ask))
        const stopped = yield* Queue.take(asked)
        yield* Fiber.interrupt(interrupted)

        const waiting = yield* Effect.forkChild(permission.assert(ask))
        const closing = yield* Queue.take(asked)
        yield* permission.close
        yield* Fiber.await(waiting)

        expect(settled).toEqual([
          {type: 'permission.cancelled', requestId: stopped},
          {type: 'permission.cancelled', requestId: closing},
        ])
      }),
    ))
})
