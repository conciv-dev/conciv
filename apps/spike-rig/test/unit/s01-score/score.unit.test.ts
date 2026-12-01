import {spawnSync} from 'node:child_process'
import {existsSync, readFileSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {describe, expect, test} from 'vitest'
import {runScore} from '../../../src/s01/score/cli.js'
import {validateRun} from '../../../src/validate-run.js'
import {MAIN} from '../../utils/s01-score/paths.js'
import {flat, makeRun, PIN_CHEAP, PIN_DEAR, readText} from '../../utils/s01-score/run-fixture.js'
import {editFirstRow, pairsFor, rateAll, type RatedItem, type Rating} from '../../utils/s01-score/rate.js'
import {passes, readPass, readReport, readScore, score, writeManifest} from '../../utils/s01-score/score-run.js'

describe('the S-01 scorer reads a turn log', () => {
  test.for<[string, (rows: string[]) => string[], string]>([
    ['a line that is not JSON', (rows: string[]) => [...rows, 'not json'], 'not JSON'],
    [
      'a turn index of 11',
      (rows: string[]) => [rows[0]?.replace('"turnIndex":1,', '"turnIndex":11,') ?? '', ...rows.slice(1)],
      'turnIndex',
    ],
    [
      'a first check index that the tool calls do not give',
      (rows: string[]) => [rows[0]?.replace('"firstCheckedAt":1', '"firstCheckedAt":2') ?? '', ...rows.slice(1)],
      'firstCheckedAt',
    ],
    [
      'a record from another pin',
      (rows: string[]) => [rows[0]?.replace(PIN_CHEAP, 'someone-else') ?? '', ...rows.slice(1)],
      'is not the directory',
    ],
    [
      'a record from another run',
      (rows: string[]) => [
        rows[0]?.replace('"runId":"20261130T1200Z-fixture"', '"runId":"20261130T1300Z-other"') ?? '',
        ...rows.slice(1),
      ],
      'is not the run directory',
    ],
  ])('and refuses %s', async ([, rewrite, message]) => {
    const fixture = makeRun({rewrite: (file, rows) => (file.variantId === 'v1' ? rewrite(rows) : rows)})
    const outcome = await score(fixture)
    expect(outcome.code).toBe(3)
    expect(outcome.text).toContain('REFUSED')
    expect(outcome.text).toContain(message)
    expect(existsSync(join(fixture.runDir, 'score', PIN_CHEAP, 'score.json'))).toBe(false)
  })

  test('and the real command refuses one malformed line with a non-zero exit', async () => {
    const fixture = makeRun({
      rewrite: (file, rows) => (file.variantId === 'v2' ? [...rows, '{"v":1,"kind":"turn"}'] : rows),
    })
    const run = spawnSync(process.execPath, [MAIN, fixture.runDir, '--cheapest-first', PIN_CHEAP], {encoding: 'utf8'})
    expect(run.status).toBe(3)
    expect(run.stderr).toContain('REFUSED')
    expect(await runScore([])).toBe(4)
  })

  test('and gives no exit for two pins when it is not told which is cheaper', async () => {
    const fixture = makeRun({pins: [PIN_CHEAP, PIN_DEAR]})
    const outcome = await score(fixture, [])
    expect(outcome.code).toBe(2)
    expect(outcome.text).toContain('verdict: UNDECIDED: cost order of the pins')
    expect(existsSync(join(fixture.runDir, 'result.json'))).toBe(false)
  })

  test('and gives byte-identical files on a second run', async () => {
    const fixture = makeRun()
    await score(fixture)
    const names = [
      'report.json',
      `${PIN_CHEAP}/score.json`,
      'rebase-measurements.json',
      'packets/R1/packet.json',
      'packets/R2/packet.json',
      'analyst/key.json',
    ]
    const first = names.map((name) => readText(join(fixture.runDir, 'score', name)))
    const again = await score(fixture)
    expect(again.code).toBe(2)
    expect(names.map((name) => readText(join(fixture.runDir, 'score', name)))).toEqual(first)
  })

  test.for([
    ['attribution missing on 6 of 60 turns', {attributed: false}, 6, [true, true]],
    ['attribution missing on 7 of 60 turns', {attributed: false}, 7, [false, true]],
    ['a first check at call 3 on 6 turns', {firstChecked: 3}, 6, [true, true]],
    ['a first check at call 3 on 7 turns', {firstChecked: 3}, 7, [true, false]],
    ['no accepted check on 7 turns', {firstChecked: null}, 7, [true, false]],
    ['a first check at call 2 on every turn', {firstChecked: 2}, 60, [true, true]],
  ] as const)('and reads (a) and (b) exactly with %s', async ([, change, count, [a, b]]) => {
    const fixture = makeRun({turn: (_pin, variantId, turnIndex) => (flat(variantId, turnIndex) <= count ? change : {})})
    await score(fixture)
    const file = readScore(fixture)
    expect([readPass(file, 'a_attribution_share'), readPass(file, 'b_checked_within_2_share')]).toEqual([a, b])
  })

  test.for([
    {name: '5 failing turns and one infrastructure turn', failing: 5, infra: 1, missing: 0, rerun: 0, expected: true},
    {
      name: '6 failing turns and one infrastructure turn',
      failing: 6,
      infra: 1,
      missing: 0,
      rerun: 0,
      expected: 'UNDECIDED',
    },
    {name: '6 failing turns and one missing turn', failing: 6, infra: 0, missing: 1, rerun: 0, expected: 'UNDECIDED'},
    {
      name: '3 failing turns and three infrastructure turns',
      failing: 3,
      infra: 3,
      missing: 0,
      rerun: 0,
      expected: true,
    },
    {
      name: '4 failing turns and three infrastructure turns',
      failing: 4,
      infra: 3,
      missing: 0,
      rerun: 0,
      expected: 'UNDECIDED',
    },
    {name: '7 failing turns and one infrastructure turn', failing: 7, infra: 1, missing: 0, rerun: 0, expected: false},
    {
      name: '6 failing turns and one turn that passed on its re-run',
      failing: 6,
      infra: 0,
      missing: 0,
      rerun: 1,
      expected: true,
    },
  ])('and reads the bounds of an undecided turn with $name', async ({failing, infra, missing, rerun, expected}) => {
    const turns = Array.from({length: 4}, (_, index) => ({pin: PIN_CHEAP, variantId: 'v1', turnIndex: index + 1}))
    const unknown = turns.slice(0, infra + missing)
    const fixture = makeRun({
      ledger: [
        ...turns.slice(0, infra),
        ...turns.slice(infra + missing, infra + missing + rerun).map((turn) => ({...turn, attempts: 1})),
      ],
      drop: unknown.map((turn) => `${turn.pin}|${turn.variantId}|${turn.turnIndex}`),
      turn: (_pin, variantId, turnIndex) =>
        flat(variantId, turnIndex) > 10 && flat(variantId, turnIndex) <= 10 + failing ? {attributed: false} : {},
    })
    await score(fixture)
    const file = readScore(fixture)
    expect(readPass(file, 'a_attribution_share')).toBe(expected)
    expect(file.predicates[0].value === null).toBe(expected === 'UNDECIDED')
    expect(readReport(fixture)).toHaveProperty('pins')
  })

  test('and gives no verdict on a pin with a Variant that did not run', async () => {
    const fixture = makeRun({skip: ['v3']})
    const outcome = await score(fixture)
    const file = readScore(fixture)
    expect(outcome.code).toBe(2)
    expect(passes(file)).toEqual(Array.from({length: 6}, () => 'UNDECIDED'))
    expect([file.exit, file.notes]).toEqual(['UNDECIDED', expect.stringContaining('variant held: v3')])
  })
})

describe('the S-01 scorer reads rater sheets', () => {
  test('and leaves (c) undecided until both sheets exist, then reads them', async () => {
    const fixture = makeRun()
    const first = await score(fixture)
    const waiting = readScore(fixture)
    expect([
      first.code,
      waiting.exit,
      readPass(waiting, 'c_fidelity_mean'),
      readPass(waiting, 'c_share_at_least_4'),
    ]).toEqual([2, 'UNDECIDED', 'UNDECIDED', 'UNDECIDED'])
    expect(waiting.notes).toContain('UNDECIDED: raters')
    writeManifest(fixture)
    expect(validateRun(fixture.runDir)).toEqual({ok: true, errors: []})

    rateAll(fixture.runDir, fixture.sheetsDir, ({kind}) => ({score: kind === 'c' ? 5 : 0, pairs: []}))
    const rated = await score(fixture)
    const file = readScore(fixture)
    expect(rated.code).toBe(2)
    expect(passes(file)).toEqual([true, true, true, true, 'UNDECIDED', true])
    expect(validateRun(fixture.runDir)).toEqual({ok: true, errors: []})
  })

  const rated = (c: Rating, e: (item: RatedItem) => Rating = () => ({score: 0, pairs: []})) => {
    return (item: RatedItem): Rating => (item.kind === 'c' ? c : e(item))
  }
  const pairRating = (count: number): Rating => ({score: count, pairs: pairsFor(count)})

  test.for([
    {
      name: 'every turn is rated 3 by both raters',
      rate: rated({score: 3, pairs: []}),
      c: [false, false],
      e: 'UNDECIDED',
      code: 1,
      note: '',
    },
    {
      name: 'every turn is rated 4 by both raters',
      rate: rated({score: 4, pairs: []}),
      c: [true, true],
      e: true,
      code: 2,
      note: '',
    },
    {
      name: 'one rater is far above the other',
      rate: (item: RatedItem) => rated({score: item.rater === 'R1' ? 5 : 1, pairs: []})(item),
      c: ['UNDECIDED', 'UNDECIDED'],
      e: 'UNDECIDED',
      code: 2,
      note: 'rater-reliability: low',
    },
    {
      name: 'the readings split on the lower and higher rater',
      rate: (item: RatedItem) =>
        item.kind === 'e' || !item.odd
          ? rated({score: 5, pairs: []})(item)
          : {score: item.rater === 'R1' ? 4 : 3, pairs: []},
      c: [true, false],
      e: 'UNDECIDED',
      code: 1,
      note: 'rater-sensitive',
    },
    {
      name: '13 turns have an empty amendment and are scored 1 by rule',
      options: {
        turn: (_pin: string, variantId: string, turnIndex: number) =>
          flat(variantId, turnIndex) <= 13 ? {snapshot: 'same' as const} : {},
      },
      rate: rated({score: 5, pairs: []}),
      c: [true, false],
      e: 'UNDECIDED',
      code: 1,
      note: '',
    },
    {
      name: 'five of six Variants hold at most 1.0 pairs, one at exactly 1.0 and one at 1.5',
      rate: rated({score: 5, pairs: []}, (item) =>
        item.variantId === 'v1'
          ? pairRating(item.rater === 'R1' ? 2 : 0)
          : item.variantId === 'v2'
            ? pairRating(item.rater === 'R1' ? 2 : 1)
            : pairRating(0),
      ),
      c: [true, true],
      e: true,
      code: 2,
      note: '',
    },
    {
      name: 'two Variants hold 1.5 pairs',
      rate: rated({score: 5, pairs: []}, (item) =>
        item.variantId === 'v1' || item.variantId === 'v2' ? pairRating(item.rater === 'R1' ? 2 : 1) : pairRating(0),
      ),
      c: [true, true],
      e: false,
      code: 1,
      note: '',
    },
  ])('and applies the aggregation rules when $name', async ({rate, c, e, code, note, options}) => {
    const fixture = makeRun(options)
    await score(fixture)
    rateAll(fixture.runDir, fixture.sheetsDir, rate)
    const outcome = await score(fixture)
    const file = readScore(fixture)
    expect([readPass(file, 'c_fidelity_mean'), readPass(file, 'c_share_at_least_4')]).toEqual(c)
    expect(readPass(file, 'e_variants_with_at_most_1_contradiction')).toBe(e)
    expect(outcome.code).toBe(code)
    expect(file.notes ?? '').toContain(note)
  })

  test.for<[string, (rows: string[]) => string[]]>([
    ['a row missing', (rows: string[]) => rows.slice(0, -1)],
    ['a score of 6', (rows: string[]) => editFirstRow(rows, 'c-', '6,')],
    ['a score of 0', (rows: string[]) => editFirstRow(rows, 'c-', '0,')],
    ['a contradiction count that differs from its pairs', (rows: string[]) => editFirstRow(rows, 'e-', '1,')],
    ['a pair with the larger line first', (rows: string[]) => editFirstRow(rows, 'e-', '1,9-3')],
    ['a row for a stranger item', (rows: string[]) => [...rows, 'c-000000000000,R1,3,']],
    ['a changed header', (rows: string[]) => ['id,rater,score,pairs', ...rows.slice(1)]],
  ])('and reads %s as UNDECIDED raters', async ([, edit]) => {
    const fixture = makeRun()
    await score(fixture)
    rateAll(fixture.runDir, fixture.sheetsDir, ({kind}) => ({score: kind === 'c' ? 5 : 0, pairs: []}))
    const sheet = join(fixture.sheetsDir, 'R1.csv')
    writeFileSync(sheet, `${edit(readFileSync(sheet, 'utf8').trim().split('\n')).join('\n')}\n`)
    const outcome = await score(fixture)
    const file = readScore(fixture)
    expect([outcome.code, readPass(file, 'c_fidelity_mean')]).toEqual([2, 'UNDECIDED'])
    expect(file.notes).toContain('UNDECIDED: raters')
  })
})

describe('the S-01 scorer checks the run against the locked corpus', () => {
  test.for([
    [
      'a prompt hash that differs from the locked text',
      {promptHash: (_p: string, _v: string, turn: number, honest: string) => (turn === 1 ? 'a'.repeat(64) : honest)},
      'prompt-hash',
    ],
    [
      'a doctrine version that changes mid run',
      {doctrine: (_p: string, _v: string, turn: number) => (turn > 5 ? 'v1' : 'v0')},
      'doctrine-frozen',
    ],
    ['a lock written after the first turn', {lockedAt: '2026-12-06T10:30:00Z'}, 'lock-before-run'],
    ['a lock written at the very second the first turn started', {lockedAt: '2026-12-06T10:02:00Z'}, 'lock-before-run'],
    ['a smoke prompt that is also in the corpus', {smokeInCorpus: true}, 'smoke-disjoint'],
    [
      'four turns re-run on one pin',
      {
        ledger: [1, 2, 3, 4].map((turnIndex) => ({pin: PIN_CHEAP, variantId: 'v1', turnIndex})),
        drop: [1, 2, 3, 4].map((turnIndex) => `${PIN_CHEAP}|v1|${turnIndex}`),
      },
      'rerun-cap',
    ],
  ] as const)('and refuses %s', async ([, options, check]) => {
    const fixture = makeRun(options)
    const outcome = await score(fixture)
    expect(outcome.code).toBe(3)
    expect(outcome.text).toContain(check)
    expect(existsSync(join(fixture.runDir, 'result.json'))).toBe(false)
  })

  test.for([
    ['no corpus directory', {corpus: false}, 'prompt-hash'],
    ['four prompts voided once their links are followed', {voided: ['v1-t02', 'v2-t02']}, 'voided-cap'],
  ] as const)('and gives UNDECIDED with %s, and writes no result.json', async ([, options, check]) => {
    const fixture = makeRun(options)
    const outcome = await score(fixture)
    const linkage = readReport(fixture).linkage
    expect(outcome.code).toBe(2)
    expect(outcome.text).toContain(`UNDECIDED ${check}`)
    expect(JSON.stringify(linkage)).toContain(check)
    expect(existsSync(join(fixture.runDir, 'result.json'))).toBe(false)
    expect(existsSync(join(fixture.runDir, 'score', PIN_CHEAP, 'score.json'))).toBe(true)
  })

  test('and takes a voided prompt and the prompts that link to it out of both pins', async () => {
    const fixture = makeRun({pins: [PIN_CHEAP, PIN_DEAR], voided: ['v1-t02', 'v2-t03']})
    await score(fixture, [PIN_CHEAP, PIN_DEAR])
    const turns = [PIN_CHEAP, PIN_DEAR].map((pin) => readScore(fixture, pin).predicates[0].pass)
    expect(JSON.stringify(readReport(fixture).pins)).toContain('"total":57')
    expect(JSON.stringify(readReport(fixture).linkage)).toContain('"id":"voided-cap","verdict":"pass"')
    expect(turns).toEqual([true, true])
  })
})
