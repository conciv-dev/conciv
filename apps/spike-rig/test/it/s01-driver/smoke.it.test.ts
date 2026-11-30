import {existsSync} from 'node:fs'
import {join} from 'node:path'
import {describe, expect, test} from 'vitest'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {runSmokeCli} from '../../utils/s01-driver/smoke-cli.js'

describe('the driver smoke command through its CLI entry', () => {
  test.for([
    ['H-01 not granted exits 2', [], 2, 'UNDECIDED: H-01'],
    ['another hold granted exits 2', ['--grant', 'H-02'], 2, 'UNDECIDED: H-01'],
    ['a mistyped flag exits 4', ['--grnt', 'H-01'], 4, ''],
  ] as const)('%s', ([, flags, exit, printed]) => {
    const dir = tempDir('s01-smoke-')
    const runDir = join(dir, '20261130T1200Z-0.27')
    const ran = runSmokeCli(dir, runDir, flags)
    expect(ran.status).toBe(exit)
    expect(ran.stdout.trim()).toBe(printed)
    expect(existsSync(runDir)).toBe(false)
  })
})
