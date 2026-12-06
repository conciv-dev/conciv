import {Plugin} from '@conciv/backend-plugin-api/effect'
import {Effect} from 'effect'
import type {TestEvent, TestRunResult} from '../../src/events.js'
import {TestRunner} from '../../src/rpc.js'

export function createTestRunState() {
  const events: TestEvent[] = []
  const last: {result: TestRunResult} = {
    result: {summary: {passed: 0, failed: 0, skipped: 0, durationMs: 0}, failures: [], tests: []},
  }
  const unanswered = (method: string) => () => Effect.die(new Error(`the test gave no answer to test-runner.${method}`))
  const plugin = Plugin.define({
    id: 'test-runner',
    effect: (ctx) =>
      ctx.rpc
        .register(TestRunner, {
          status: () => Effect.sync(() => last.result),
          current: () => Effect.sync(() => ({events, unavailable: null})),
          list: unanswered('list'),
          run: unanswered('run'),
          stop: unanswered('stop'),
        })
        .pipe(Effect.asVoid, Effect.orDie),
  })
  return {events, last, plugin}
}
