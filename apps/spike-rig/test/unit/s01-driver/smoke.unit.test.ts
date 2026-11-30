import {existsSync, readdirSync} from 'node:fs'
import {join} from 'node:path'
import {expect, test} from 'vitest'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {runS01Driver} from '../../../src/s01/driver/cli.js'
import {capturedIo} from '../../utils/s01-driver/io.js'
import {SMOKE_RUN_NAME, writeSmokePrompts} from '../../utils/s01-driver/smoke-prompts.js'

test.for([
  ['a pin that climbs out of the run directory', ['--pin', '../x'], {}, 4, ''],
  ['a pin with a separator', ['--pin', 'a/b'], {}, 4, ''],
  ['a pin that is only dots', ['--pin', '..'], {}, 4, ''],
  ['no pin', [], {}, 4, ''],
  ['a turn timeout of zero', ['--pin', 'opus', '--turn-timeout-ms', '0'], {}, 4, ''],
  ['a turn timeout that is not a number', ['--pin', 'opus', '--turn-timeout-ms', 'soon'], {}, 4, ''],
  ['a turn timeout with a fraction', ['--pin', 'opus', '--turn-timeout-ms', '1.5'], {}, 4, ''],
  [
    'a valid pin and turn timeout',
    ['--pin', 'claude-sonnet-5-5', '--turn-timeout-ms', '90000'],
    {},
    2,
    'UNDECIDED: H-01',
  ],
  [
    'a siteKey that climbs out of the run directory',
    ['--pin', 'opus', '--grant', 'H-01'],
    {siteKey: '../../escape'},
    3,
    'prompts:1',
  ],
  ['a siteKey with a separator', ['--pin', 'opus', '--grant', 'H-01'], {siteKey: 'a/b'}, 3, 'prompts:1'],
  ['a variantId that climbs out', ['--pin', 'opus', '--grant', 'H-01'], {variantId: '../v'}, 3, 'prompts:1'],
  ['an empty siteKey', ['--pin', 'opus', '--grant', 'H-01'], {siteKey: ''}, 3, 'prompts:1'],
] as const)(
  'smoke with %s ends as the closed exit code before it writes anything',
  async ([, flags, prompt, exit, printed]) => {
    const dir = tempDir('s01-smoke-')
    const runDir = join(dir, 'runs', SMOKE_RUN_NAME)
    const prompts = writeSmokePrompts(dir, prompt)
    const captured = capturedIo()

    const code = await runS01Driver(['smoke', runDir, '--prompts', prompts, ...flags], captured.io)

    expect(code).toBe(exit)
    expect(captured.out() + captured.err()).toContain(printed)
    expect(existsSync(runDir)).toBe(false)
    expect(readdirSync(dir)).toEqual(['smoke-v1.jsonl'])
  },
)
