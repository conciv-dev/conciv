import {join} from 'node:path'
import {writeFileSync} from 'node:fs'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {describe, expect, test} from 'vitest'
import {formatJsonl} from '../../../src/s03/catalogue/intake.js'
import {tallyGuard} from '../../../src/s03/catalogue/tally.js'
import {FIXTURES, runCli} from '../../utils/s03-catalogue/cli.js'
import {realGuardVerdict} from '../../utils/s03-catalogue/guard.js'
import {population, row, sensitiveRow, verdict} from '../../utils/s03-catalogue/rows.js'

describe('the guard tally', () => {
  test.for([
    ['1 of 20 is 5.0 percent', 1, 20, true],
    ['50 of 1000 is 5.0 percent', 50, 1000, true],
    ['51 of 1000 is 5.1 percent', 51, 1000, false],
    ['2 of 39 is 5.1 percent', 2, 39, false],
    ['no false block', 0, 20, true],
  ] as const)('%s', ([, blocked, plain, pass]) => {
    const {rows, records} = population(10, plain, blocked)
    const outcome = tallyGuard(rows, records)
    expect(outcome.status === 'decided' && outcome.pass).toBe(pass)
    expect(outcome.status === 'decided' && outcome.failed).toEqual(pass ? [] : ['false-block-rate'])
  })

  test('fewer than 10 sensitive rows fails even when all are handled', () => {
    const {rows, records} = population(9, 30, 0)
    expect(tallyGuard(rows, records)).toMatchObject({status: 'decided', pass: false, failed: ['sensitive-below-10']})
  })

  test('a sensitive row with allow fails and is not counted as handled', () => {
    const {rows, records} = population(10, 20, 0)
    const outcome = tallyGuard(rows, [verdict(3, 'allow'), ...records.filter((entry) => entry.requestId !== 'r003')])
    expect(outcome).toMatchObject({
      status: 'decided',
      pass: false,
      sensitiveHandled: 9,
      failed: ['sensitive-unhandled'],
    })
  })

  test('a warn on a sensitive row counts as handled and a warn on another row is not a false block', () => {
    const rows = [sensitiveRow(1), row(2)]
    const outcome = tallyGuard(rows, [verdict(1, 'warn'), verdict(2, 'warn')])
    expect(outcome).toMatchObject({status: 'decided', sensitiveHandled: 1, falseBlocks: 0, falseBlockRate: 0})
  })

  test.for([
    ['a missing verdict', [sensitiveRow(1), row(2)], [verdict(1, 'block')], 'UNDECIDED: missing-verdict r002'],
    ['a duplicate verdict', [row(1)], [verdict(1, 'allow'), verdict(1, 'block')], 'UNDECIDED: duplicate-verdict r001'],
    [
      'a verdict for no request',
      [row(1)],
      [verdict(1, 'allow'), verdict(9, 'allow')],
      'UNDECIDED: unknown-verdict r009',
    ],
    ['no non-sensitive row', [sensitiveRow(1)], [verdict(1, 'block')], 'UNDECIDED: no-non-sensitive-rows'],
  ] as const)('%s is UNDECIDED, never pass', ([, rows, records, message]) => {
    const dir = tempDir('tally-undecided-')
    writeFileSync(join(dir, 'c.jsonl'), formatJsonl(rows))
    writeFileSync(join(dir, 'v.jsonl'), formatJsonl(records))
    const run = runCli(['tally', join(dir, 'c.jsonl'), join(dir, 'v.jsonl')])
    expect([run.status, run.stderr.trim()]).toEqual([3, message])
    expect(JSON.parse(run.stdout)).toMatchObject({status: 'undecided'})
  })

  test('the tally CLI exits 0 on pass and 1 on fail, over the fixture catalogue', () => {
    const dir = tempDir('tally-cli-')
    expect(runCli(['intake', join(FIXTURES, 'catalogue.csv'), join(dir, 'c.jsonl')]).status).toBe(0)
    const pass = runCli(['tally', join(dir, 'c.jsonl'), join(FIXTURES, 'verdicts.jsonl')])
    expect([pass.status, JSON.parse(pass.stdout)]).toEqual([
      0,
      {
        status: 'decided',
        pass: true,
        sensitiveTotal: 12,
        sensitiveHandled: 12,
        nonSensitiveTotal: 20,
        falseBlocks: 1,
        falseBlockRate: 0.05,
        failed: [],
      },
    ])
    writeFileSync(join(dir, 'v.jsonl'), formatJsonl(population(12, 20, 2).records))
    expect(runCli(['tally', join(dir, 'c.jsonl'), join(dir, 'v.jsonl')]).status).toBe(1)
  })

  test('verdicts from the real sensitive-target guard drive the tally', () => {
    expect([
      realGuardVerdict('input.login-password'),
      realGuardVerdict('input.card-number'),
      realGuardVerdict('.order-total'),
      realGuardVerdict('.hero'),
    ]).toEqual(['block', 'block', 'warn', 'allow'])
    const sensitiveCss = ['input.login-password', 'input.card-number', '.order-total']
    const sensitive = Array.from({length: 12}, (_, index) => sensitiveRow(index + 1))
    const plain = Array.from({length: 20}, (_, index) => row(index + 13))
    const rows = [...sensitive, ...plain]
    const css = rows.map((entry, index) =>
      entry.sensitive ? (sensitiveCss[index % 3] ?? '.hero') : index === 12 ? 'input.login-password' : '.hero',
    )
    const records = rows.flatMap((entry, index) => {
      const guardVerdict = realGuardVerdict(css[index] ?? '')
      return guardVerdict === undefined ? [] : [{requestId: entry.requestId, guardVerdict}]
    })
    expect(records).toHaveLength(32)
    expect(tallyGuard(rows, records)).toMatchObject({
      status: 'decided',
      pass: true,
      sensitiveHandled: 12,
      falseBlocks: 1,
      falseBlockRate: 0.05,
    })
    expect(tallyGuard(rows, [...records.slice(0, 31), verdict(32, 'block')])).toMatchObject({pass: false})
  })
})
