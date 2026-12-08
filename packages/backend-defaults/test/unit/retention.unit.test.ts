import {it} from '@effect/vitest'
import {Effect, Result} from 'effect'
import {TestClock} from 'effect/testing'
import type {WideEvent} from 'evlog'
import {describe, expect} from 'vitest'
import {engineLogLayer, makeRunId} from '@internal/log/server'
import {effectiveLogs, parseRetention} from '@conciv/types/config-types'
import {forkRetentionCleanup} from '../../src/util/retention.js'

describe('the retention cleanup', () => {
  it.effect('a cleanup run that fails is stored as an error row of its unit and the next run still runs', () => {
    const events: WideEvent[] = []
    const logs = engineLogLayer({
      otlp: {},
      app: {client: 'conciv', version: 'test', channel: 'test'},
      run: makeRunId(),
      logs: effectiveLogs({env: {level: 'info'}, project: {}, global: {}, config: {}}),
      store: Effect.succeed(() => undefined),
      logDrain: (context) => events.push(context.event),
    })
    const retention = Result.getOrThrow(parseRetention('2m'))
    const runs: number[] = []
    const cleanup = Effect.suspend(() => {
      runs.push(runs.length + 1)
      return runs.length === 1 ? Effect.fail('the store is locked') : Effect.void
    })
    return Effect.gen(function* () {
      yield* forkRetentionCleanup('logs.cleanup', retention, cleanup)
      yield* TestClock.adjust('1 minute')
      expect(runs).toEqual([1, 2])
      yield* Effect.promise(() =>
        expect
          .poll(() => events)
          .toEqual([
            expect.objectContaining({
              level: 'error',
              action: 'logs.cleanup',
              error: expect.objectContaining({message: 'a retention cleanup run failed'}),
            }),
          ]),
      )
    }).pipe(Effect.scoped, Effect.provide(logs))
  })
})
