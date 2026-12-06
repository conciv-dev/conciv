import type {z} from 'zod'
import {Effect} from 'effect'
import {Plugin} from '@conciv/backend-plugin-api/effect'
import {testKitErrors} from '@conciv/errors'
import {TestRunner} from '@conciv/plugin-test-runner/rpc'
import testRunnerCode from '@conciv/plugin-test-runner/plugin-experimental?raw'
import {Definition as Page} from '@conciv/protocol/page'
import {builtins as pageBuiltins} from '@internal/plugin-page/builtins'
import type {FakeBundle} from '@internal/test-utils'
import type {PlaygroundRpc} from './play-script'

type RunResult = z.input<(typeof TestRunner)['methods']['run']['output']>

type CurrentRun = z.input<(typeof TestRunner)['methods']['current']['output']>

type TestEvent = NonNullable<CurrentRun['events']>[number]

type StoredGrab = z.output<(typeof Page)['methods']['grabs.save']['input']>['grab']

const NO_RUN: RunResult = {summary: {passed: 0, failed: 0, skipped: 0, durationMs: 0}, failures: [], tests: []}

const TEST_EVENT = `rpc.${TestRunner.id}.event`

const TestEventSchema = TestRunner.events.event.schema

export const testRunnerBundle: FakeBundle = {
  info: {
    id: TestRunner.id,
    source: {type: 'package', target: TestRunner.id},
    features: {server: true, rpc: true, experimental: true},
    state: {status: 'active'},
  },
  experimental: async () => ({
    file: 'plugin-experimental.cjs',
    code: testRunnerCode,
    revision: `${TestRunner.id}-playground`,
    options: {},
    chunks: [],
  }),
}

export function builtinBundle(id: string): FakeBundle {
  return {info: {id, source: {type: 'builtin'}, features: {server: true, rpc: true}, state: {status: 'active'}}}
}

function unscripted(method: string) {
  return () => Effect.die(testKitErrors.FAKE_UNSUPPORTED({domain: `${Page.id}.${method}`}))
}

export function createTestRunnerRpc(): PlaygroundRpc {
  const run: {events: TestEvent[]; result: RunResult} = {events: [], result: NO_RUN}
  return {
    observe: (type, data) => {
      if (type !== TEST_EVENT) return
      const event = TestEventSchema.parse(data)
      if (event.type === 'run-start') run.events = []
      run.events.push(event)
      if (event.type === 'run-end') run.result = {summary: event.summary, failures: event.failures, tests: event.tests}
    },
    plugin: Plugin.define({
      id: TestRunner.id,
      effect: (ctx) =>
        ctx.rpc
          .register(TestRunner, {
            status: () => Effect.sync((): RunResult => run.result),
            current: () =>
              Effect.sync((): CurrentRun => ({
                events: run.events.length === 0 ? null : [...run.events],
                unavailable: null,
              })),
            list: () => Effect.succeed({files: []}),
            run: () => Effect.sync((): RunResult => run.result),
            stop: () => Effect.succeed({ok: true}),
          })
          .pipe(Effect.asVoid, Effect.orDie),
    }),
  }
}

export function createPageRpc(): PlaygroundRpc {
  const grabs = new Map<string, StoredGrab>()
  return {
    plugin: Plugin.define({
      id: pageBuiltins[0].id,
      effect: (ctx) =>
        ctx.rpc
          .register(Page, {
            'grabs.save': ({grab}) =>
              Effect.sync(() => {
                const id = `grab_${crypto.randomUUID()}`
                grabs.set(id, grab)
                return {id}
              }),
            'grabs.get': ({id}) => Effect.sync(() => grabs.get(id) ?? null),
            'captures.list': () => Effect.succeed({captures: [], cssBundles: {}}),
            symbolicate: () => Effect.succeed(null),
            command: unscripted('command'),
            result: unscripted('result'),
            operate: unscripted('operate'),
            'hmr.wait': unscripted('hmr.wait'),
            'queue.wait': unscripted('queue.wait'),
          })
          .pipe(Effect.asVoid, Effect.orDie),
    }),
  }
}
