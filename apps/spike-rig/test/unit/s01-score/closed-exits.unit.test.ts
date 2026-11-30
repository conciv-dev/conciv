import {
  appendFileSync,
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import {join} from 'node:path'
import {describe, expect, test} from 'vitest'
import {
  filesReadingPass,
  hasScoreFile,
  listScoreDir,
  listStaging,
  mainArgs,
  measuredSites,
  readFullReport,
  resultExit,
  runMain,
  readTree,
} from '../../utils/s01-score/main-run.js'
import {SAME_OVERLAYS} from '../../utils/s01-score/page.js'
import {
  E_ROW,
  makePassingRun,
  planFirstVariant,
  readFirstVariant,
  rewriteRebases,
  SITE_KEY,
  SLOW,
} from '../../utils/s01-score/closed-exit-fixtures.js'
import {rateAll} from '../../utils/s01-score/rate.js'
import {makeRun, PIN_CHEAP, PIN_DEAR, type RunFixture} from '../../utils/s01-score/run-fixture.js'
import {readPass, readScore} from '../../utils/s01-score/score-run.js'

describe('the S-01 scorer command', () => {
  test('and a later refused or undecided run leaves no verdict from an earlier PASS', SLOW, () => {
    const fixture = makePassingRun()
    const args = mainArgs(fixture)
    expect(runMain(args).status).toBe(0)
    expect(resultExit(fixture)).toBe('pass')
    expect(readScore(fixture).exit).toBe('pass')

    const log = join(fixture.runDir, PIN_CHEAP, 'v1.jsonl')
    const good = readFileSync(log, 'utf8')
    appendFileSync(log, 'not json\n')
    expect(runMain(args).status).toBe(3)
    expect([
      resultExit(fixture),
      hasScoreFile(fixture, PIN_CHEAP, 'score.json'),
      hasScoreFile(fixture, 'refusal.json'),
    ]).toEqual([undefined, false, true])

    writeFileSync(log, good)
    const withoutCorpus = runMain(mainArgs(fixture).filter((arg) => arg !== '--corpus' && arg !== fixture.corpusDir))
    expect(withoutCorpus.status).toBe(2)
    expect(resultExit(fixture)).toBeUndefined()
    expect(withoutCorpus.stdout).toContain('verdict: UNDECIDED')
  })

  test.for<[string, (fixture: RunFixture) => string[], number, string, string | undefined]>([
    ['a mistyped flag', (fixture) => [fixture.runDir, '--cheapest-frist', PIN_CHEAP], 4, 'ERROR', undefined],
    ['no run directory', () => [], 4, 'usage', undefined],
    ['a run directory that does not exist', (fixture) => [join(fixture.runDir, 'absent')], 4, 'ERROR', undefined],
    [
      'an exclusions ledger that cannot be read',
      (fixture) => {
        mkdirSync(join(fixture.runDir, 'exclusions.jsonl'))
        return [fixture.runDir, '--cheapest-first', PIN_CHEAP]
      },
      4,
      'EISDIR',
      'error.json',
    ],
    [
      'a log entry that cannot be read',
      (fixture) => {
        mkdirSync(join(fixture.runDir, PIN_CHEAP, 'v9.jsonl'))
        return [fixture.runDir, '--cheapest-first', PIN_CHEAP]
      },
      3,
      'cannot be read',
      'refusal.json',
    ],
    [
      'a variants file with no Variant',
      (fixture) => {
        const path = join(fixture.runDir, '..', 'variants-empty.json')
        writeFileSync(path, JSON.stringify({v: 1, variants: []}))
        return [fixture.runDir, '--cheapest-first', PIN_CHEAP, '--variants', path]
      },
      2,
      'vacuous',
      'undecided.json',
    ],
  ])('and exits with its own code for %s', ([, args, code, word, marker]) => {
    const fixture = makeRun({corpus: false})
    const run = runMain(args(fixture))
    expect(run.status).toBe(code)
    expect(`${run.stdout}${run.stderr}`).toContain(word)
    expect([resultExit(fixture), hasScoreFile(fixture, PIN_CHEAP, 'score.json')]).toEqual([undefined, false])
    expect(existsSync(join(fixture.runDir, 'absent'))).toBe(false)
    expect([listScoreDir(fixture), listStaging(fixture)]).toEqual([marker === undefined ? [] : [marker], []])
  })

  test.for([
    ['v5 fails (e) beside it', 'v5'],
    ['every other Variant passes (e)', 'none'],
  ])('and never lets a Variant with no kept turn pass (e) when %s', SLOW, ([, failing]) => {
    const fixture = makeRun({
      rebase: () => SAME_OVERLAYS,
      turn: (_pin, variantId) => (variantId === 'v6' ? {kept: false} : {}),
    })
    const args = mainArgs(fixture)
    runMain(args)
    rateAll(fixture.runDir, fixture.sheetsDir, ({kind, variantId}) => {
      if (kind === 'c') return {score: 5, pairs: []}
      return variantId === failing ? {score: 2, pairs: ['1-2', '3-4']} : {score: 0, pairs: []}
    })
    const run = runMain(args)
    const file = readScore(fixture)
    expect(run.status).toBe(2)
    expect(readPass(file, E_ROW)).toBe('UNDECIDED')
    expect(file.notes).toContain('(e) UNDECIDED: vacuous (no kept turn: v6)')
  })

  test.for([
    ['a repeated Rebase record', false],
    ['the same Rebase record with another outcome', true],
  ] as const)('and refuses %s with exit 3', ([, changed]) => {
    const fixture = makeRun({
      rebase: planFirstVariant,
      rewrite: (file, rows) => {
        const last = rows.findLast((row) => row.includes('"kind":"rebase"'))
        if (file.variantId !== 'v1' || last === undefined) return rows
        return [...rows, changed ? last.replace('"ok":true', '"ok":false') : last]
      },
    })
    const run = runMain(mainArgs(fixture))
    expect(run.status).toBe(3)
    expect(run.stderr).toContain(`${PIN_CHEAP}/v1/rebase ${readFirstVariant(fixture).sites[1]} is recorded twice`)
    expect(resultExit(fixture)).toBeUndefined()
  })

  test('and writes the same bytes whatever the order of the lines', SLOW, () => {
    const ordered = makeRun({rebase: planFirstVariant})
    const reversed = makeRun({rebase: planFirstVariant, rewrite: (_file, rows) => rows.toReversed()})
    expect(runMain(mainArgs(ordered)).status).toBe(2)
    expect(runMain(mainArgs(reversed)).status).toBe(2)
    const first = readTree(join(ordered.runDir, 'score'))
    expect(Object.keys(first)).toContain('rebase-measurements.json')
    expect(readFullReport(ordered).rebase.map((entry) => entry.siteKey)).toEqual(readFirstVariant(ordered).sites)
    expect(readTree(join(reversed.runDir, 'score'))).toEqual(first)
  })

  test.for<[string, (fixture: RunFixture) => void, string]>([
    [
      'a Rebase record with no siteKey',
      (fixture) => rewriteRebases(fixture, (row) => row.replace(SITE_KEY, '')),
      'siteKey',
    ],
    [
      'a Variant with no turn-00 starting Spec',
      (fixture) => rmSync(join(fixture.runDir, PIN_CHEAP, 'v1', 'turn-00'), {recursive: true}),
      'turn-00/variant.napl is missing',
    ],
  ])('and refuses %s with exit 3', ([, damage, word]) => {
    const fixture = makeRun({rebase: planFirstVariant})
    damage(fixture)
    const run = runMain(mainArgs(fixture))
    expect(run.status).toBe(3)
    expect(run.stderr).toContain(word)
    expect([resultExit(fixture), hasScoreFile(fixture, PIN_CHEAP, 'score.json')]).toEqual([undefined, false])
  })

  test.for<[string, (fixture: RunFixture) => void, number, string]>([
    [
      'overlays that sit only at the run directory root',
      (fixture) => {
        mkdirSync(join(fixture.runDir, 'turn-10'))
        renameSync(
          join(fixture.runDir, PIN_CHEAP, 'v1', 'turn-10', 'overlay.ts'),
          join(fixture.runDir, 'turn-10', 'overlay.ts'),
        )
      },
      0,
      'does not compile',
    ],
    [
      'a siteKey that is no Site of the Variant',
      (fixture) =>
        rewriteRebases(fixture, (row) =>
          row
            .replace(`"siteKey":"${readFirstVariant(fixture).sites[0]}"`, '"siteKey":"elsewhere.example"')
            .replace(`captures/${readFirstVariant(fixture).sites[0]}/`, 'captures/elsewhere.example/'),
        ),
      1,
      'is no Site of v1',
    ],
  ])('and takes no base path or Site by inference with %s', SLOW, ([, damage, measured, note]) => {
    const fixture = makeRun({rebase: planFirstVariant})
    damage(fixture)
    expect(runMain(mainArgs(fixture)).status).toBe(2)
    expect(measuredSites(fixture)).toEqual(readFirstVariant(fixture).sites.slice(2 - measured))
    expect(
      readFullReport(fixture)
        .rebase.map((entry) => entry.note)
        .join(';'),
    ).toContain(note)
  })

  test.for([
    {
      name: 'a recorded turn with two ledger lines',
      drop: false,
      attempts: 2,
      recorded: 59,
      infra: ['v1-t01'],
      missing: [],
    },
    {
      name: 'a missing turn with two ledger lines',
      drop: true,
      attempts: 2,
      recorded: 59,
      infra: ['v1-t01'],
      missing: [],
    },
    {name: 'a missing turn with no ledger line', drop: true, attempts: 0, recorded: 59, infra: [], missing: ['v1-t01']},
    {name: 'a recorded turn with one ledger line', drop: false, attempts: 1, recorded: 60, infra: [], missing: []},
  ])(
    'and tells an infrastructure turn from a missing turn with $name',
    ({drop, attempts, recorded, infra, missing}) => {
      const turn = {pin: PIN_CHEAP, variantId: 'v1', turnIndex: 1}
      const fixture = makeRun({
        ledger: attempts === 0 ? [] : [{...turn, attempts}],
        drop: drop ? [`${PIN_CHEAP}|v1|1`] : [],
      })
      runMain(mainArgs(fixture))
      const [pin] = readFullReport(fixture).pins
      expect(pin?.turns).toEqual({total: 60, recorded, infra, missing})
    },
  )
  test.skipIf(process.getuid?.() === 0).for<[string, (fixture: RunFixture) => string[], number]>([
    [
      'an unwritable score directory',
      (fixture) => {
        chmodSync(join(fixture.runDir, 'score'), 0o555)
        return mainArgs(fixture)
      },
      4,
    ],
    ['an extra positional', (fixture) => [...mainArgs(fixture), 'extra'], 4],
  ])('and leaves no PASS-reading file after a PASS run and then %s', SLOW, ([, rerun, code]) => {
    const fixture = makePassingRun()
    expect(runMain(mainArgs(fixture)).status).toBe(0)
    expect(filesReadingPass(fixture)).not.toEqual([])
    const args = rerun(fixture)
    try {
      expect(runMain(args).status).toBe(code)
      expect(filesReadingPass(fixture)).toEqual([])
    } finally {
      if (existsSync(join(fixture.runDir, 'score'))) chmodSync(join(fixture.runDir, 'score'), 0o755)
    }
  })

  test('and refuses a pin directory named score and never removes its log', () => {
    const fixture = makeRun({corpus: false})
    mkdirSync(join(fixture.runDir, 'score'))
    const log = join(fixture.runDir, 'score', 'v1.jsonl')
    writeFileSync(log, readFileSync(join(fixture.runDir, PIN_CHEAP, 'v1.jsonl'), 'utf8'))
    const run = runMain([fixture.runDir, '--cheapest-first', PIN_CHEAP])
    expect(run.status).toBe(3)
    expect(run.stderr).toContain('named score is refused')
    expect(existsSync(log)).toBe(true)
  })

  test('and refuses a Variant named score', () => {
    const fixture = makeRun({corpus: false})
    writeFileSync(join(fixture.runDir, PIN_CHEAP, 'score.jsonl'), '')
    const run = runMain([fixture.runDir, '--cheapest-first', PIN_CHEAP])
    expect(run.status).toBe(3)
    expect(existsSync(join(fixture.runDir, PIN_CHEAP, 'score.jsonl'))).toBe(true)
  })

  test('and refuses a Rebase record whose capturePath names another Site', () => {
    const fixture = makeRun({rebase: planFirstVariant})
    rewriteRebases(fixture, (row) =>
      row.replace(`"capturePath":"captures/${readFirstVariant(fixture).sites[0]}/`, '"capturePath":"captures/npr.org/'),
    )
    const run = runMain(mainArgs(fixture))
    expect(run.status).toBe(3)
    expect(run.stderr).toContain('capturePath')
    expect(resultExit(fixture)).toBeUndefined()
  })

  test('and refuses an empty siteKey whose capturePath agrees with it', () => {
    const fixture = makeRun({rebase: planFirstVariant})
    rewriteRebases(fixture, (row) =>
      row.replace(SITE_KEY, '"siteKey":"",').replace(/"capturePath":"captures\/[^/]*\//, '"capturePath":"captures//'),
    )
    const run = runMain(mainArgs(fixture))
    expect(run.status).toBe(3)
    expect(run.stderr).toContain('siteKey')
  })

  test.for<[string, string, string]>([
    ['the first Variant of the first pin', PIN_CHEAP, 'v1'],
    ['the last Variant of the first pin', PIN_CHEAP, 'v6'],
    ['a Variant of the second pin', PIN_DEAR, 'v3'],
  ])('and refuses a missing turn-00 starting Spec on %s', ([, pin, variantId]) => {
    const fixture = makeRun({pins: [PIN_CHEAP, PIN_DEAR]})
    rmSync(join(fixture.runDir, pin, variantId, 'turn-00'), {recursive: true})
    const run = runMain([fixture.runDir, '--cheapest-first', PIN_CHEAP])
    expect(run.status).toBe(3)
    expect(run.stderr).toContain(`${pin}/${variantId}/turn-00`)
  })
})
