import {playTurns} from '../play-turns'
import type {RunResult} from '../test-runner'

type TestRow = RunResult['tests'][number]

const FILE = '/workspace/src/App.test.tsx'

const failure = {
  file: FILE,
  name: 'the counter starts at zero',
  message: 'expected "Count is 5" to be "Count is 0"',
  stack: 'expected "Count is 5" to be "Count is 0"',
  line: 14,
}

const tests: TestRow[] = [
  {id: 't1', file: FILE, name: 'renders the heading', state: 'pass', durationMs: 12},
  {id: 't2', file: FILE, name: 'the counter goes up on click', state: 'pass', durationMs: 31},
  {id: 't3', file: FILE, name: 'the counter starts at zero', state: 'fail', durationMs: 9, error: failure},
]

const result: RunResult = {summary: {passed: 2, failed: 1, skipped: 0, durationMs: 412}, failures: [failure], tests}

export default playTurns({
  title: 'Run the tests live',
  notes: {app: 'the page does not change while the tests run', panel: 'results land in the Tests tab: 2 pass, 1 fails'},
  screen: 'panel',
  stats: ['step', 'tools', 'pageChanges', 'time'],
  services: {
    testRun: {
      events: [
        {type: 'run-start', runId: 'run-1', files: [FILE]},
        ...tests.map((test) => ({type: 'test' as const, ...test})),
        {type: 'file-end', file: FILE, ok: false, durationMs: 412},
        {type: 'run-end', runId: 'run-1', ...result},
      ],
      result,
    },
  },
  turns: [
    {
      prompt: 'Run the tests.',
      replies: [
        {kind: 'tool', name: 'test_runner_run', step: 'Runs the tests', input: {}},
        {
          kind: 'text',
          text: 'Two tests pass and one fails: **the counter starts at zero** expects 0. Open the **Tests** tab to see the run.',
        },
      ],
      after: [{kind: 'click', role: 'tab', label: 'Tests', step: 'Opens the Tests tab'}],
    },
  ],
})
