import type {z} from 'zod'
import {TestRunner} from '@conciv/plugin-test-runner/rpc'
import {createTestRunState} from '@conciv/plugin-test-runner/test-utils'
import testRunnerCode from '@conciv/plugin-test-runner/plugin-experimental?raw'
import type {FakeBundle, FakePluginHandler, FakeTool} from '@internal/test-utils'
import type {DemoEmit} from './demo-script'

export type RunResult = z.input<(typeof TestRunner)['methods']['run']['output']>

export type TestRunEvent = z.input<(typeof TestRunner)['events']['event']['schema']>

type TestRunExtras = {
  readonly bundles: readonly FakeBundle[]
  readonly rpc: Readonly<Record<string, Readonly<Record<string, FakePluginHandler>>>>
  readonly tools: Readonly<Record<string, FakeTool>>
}

const EVENT: `rpc.${typeof TestRunner.id}.event` = `rpc.${TestRunner.id}.event`

const bundle: FakeBundle = {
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

export function testRunnerExtras(events: readonly TestRunEvent[], result: RunResult) {
  return (emit: DemoEmit): TestRunExtras => {
    const state = createTestRunState()
    return {
      bundles: [bundle],
      rpc: {
        [TestRunner.id]: {
          ...state.handlers,
          list: () => ({files: []}),
          run: () => state.last.result,
          stop: () => ({ok: true}),
        },
      },
      tools: {
        test_runner_run: {
          run: () => {
            events.forEach((event) => {
              const parsed = TestRunner.events.event.schema.parse(event)
              state.events.push(parsed)
              emit(EVENT, {...parsed})
            })
            state.last.result = TestRunner.methods.run.output.parse(result)
            return state.last.result
          },
        },
      },
    }
  }
}
