import {existsSync, readFileSync, readdirSync} from 'node:fs'
import {join} from 'node:path'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {describe, expect, test} from 'vitest'
import {validateRun} from '../../../src/validate-run.js'
import {fixture, readRecords, runCli} from '../../utils/s03-anchors/cli.js'

describe('the fixture-only demo run', () => {
  test('snapshots, re-resolves and writes an audit sheet that validate-run accepts', () => {
    const runsDir = tempDir('s03-runs-')
    const outcome = runCli(['demo', '--fixtures', fixture(), '--runs-dir', runsDir, '--seed', '4'])
    expect(outcome.code).toBe(0)
    const [runId] = readdirSync(runsDir)
    const runDir = join(runsDir, runId ?? '')
    expect(runId).toMatch(/^\d{8}T\d{4}Z-0\.56$/)
    expect(validateRun(runDir)).toEqual({ok: true, errors: []})
    expect(readdirSync(join(runDir, 'snapshots')).toSorted()).toEqual(['docs-c.mhtml', 'news-b.mhtml', 'shop-a.mhtml'])
    const summary = JSON.parse(readFileSync(join(runDir, 'summary.json'), 'utf8'))
    expect(summary).toMatchObject({
      eligible: 63,
      undecided: 3,
      missing: 4,
      wrongElementCount: 3,
      appliedOrMovedShare: 56 / 63,
    })
    const rows = readFileSync(join(runDir, 'audit-sheet.csv'), 'utf8').trimEnd().split('\n')
    const wrong = readRecords(join(runDir, 'records.jsonl')).filter((record) => record.verdict === 'wrong-element')
    expect(rows).toHaveLength(51)
    expect(
      rows
        .slice(1, 4)
        .map((row) => row.split(',')[0])
        .toSorted(),
    ).toEqual(wrong.map((record) => record.opId).toSorted())
    expect(existsSync(join(runDir, 'result.json'))).toBe(true)
    expect(JSON.parse(readFileSync(join(runDir, 'result.json'), 'utf8')).exit).toBe('UNDECIDED')
  })
})
