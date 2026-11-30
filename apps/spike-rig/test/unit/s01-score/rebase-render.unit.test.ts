import {spawnSync} from 'node:child_process'
import {existsSync, readFileSync} from 'node:fs'
import {join} from 'node:path'
import {describe, expect, test} from 'vitest'
import {validateRun} from '../../../src/validate-run.js'
import {MeasurementsSchema} from '../../../src/s01/score/rebase.js'
import {REBASE_CHECK} from '../../utils/s01-score/paths.js'
import {HIDE_CARD, HIDE_CARD_AND_NOTE, HIDE_NOTHING, SAME_OVERLAYS} from '../../utils/s01-score/page.js'
import {PacketEntriesSchema, rateBeforehand} from '../../utils/s01-score/rate.js'
import {FIRST_SITES, makeRun, PIN_CHEAP, PIN_DEAR, type RebasePlan} from '../../utils/s01-score/run-fixture.js'
import {passes, readReport, readScore, score, writeManifest} from '../../utils/s01-score/score-run.js'

describe('the S-01 (d) render and diff', () => {
  test('measures n, u, e and r on a stored page, and agrees with rebase-check.ts on them', async () => {
    const plans: Record<string, RebasePlan> = {
      v1: SAME_OVERLAYS,
      v2: {original: HIDE_CARD, regenerated: HIDE_CARD_AND_NOTE},
      v3: {original: HIDE_CARD, regenerated: 'failed'},
      v4: {original: HIDE_NOTHING, regenerated: HIDE_NOTHING},
      v5: SAME_OVERLAYS,
      v6: SAME_OVERLAYS,
    }
    const fixture = makeRun({rebase: (_pin, variantId) => plans[variantId]})
    rateBeforehand(fixture.runDir, fixture.sheetsDir, [PIN_CHEAP], ({kind}) => ({
      score: kind === 'c' ? 5 : 0,
      pairs: [],
    }))
    const outcome = await score(fixture)

    const measurements = readFileSync(join(fixture.runDir, 'score', 'rebase-measurements.json'), 'utf8')
    const records = MeasurementsSchema.parse(JSON.parse(measurements)).records
    const of = (variantId: string) => records.filter((record) => record.variantId === variantId)
    expect(records).toHaveLength(12)
    expect(of('v1').map((record) => record.regeneratedVsOriginal)).toEqual([0, 0])
    expect(of('v1').every((record) => record.noiseFloor === 0 && record.originalVsUnmodified > 0.02)).toBe(true)
    expect(of('v2').every((record) => (record.regeneratedVsOriginal ?? 0) > 0.02)).toBe(true)
    expect(of('v3').map((record) => record.regeneratedVsOriginal)).toEqual(
      of('v3').map((record) => record.emptyVsOriginal),
    )
    expect(
      of('v4').map((record) => [record.originalVsUnmodified, record.emptyVsOriginal, record.regeneratedVsOriginal]),
    ).toEqual([
      [0, 0, 0],
      [0, 0, 0],
    ])
    expect(JSON.stringify(readReport(fixture).rebase)).toContain('empty-fallback')

    const reference = spawnSync(
      process.execPath,
      [REBASE_CHECK, join(fixture.runDir, 'score', 'rebase-measurements.json')],
      {encoding: 'utf8'},
    )
    expect(reference.stdout).toContain(`${PIN_CHEAP} (d) FAIL (3 pass, 2 fail, 1 undecided of 6)`)
    expect(reference.status).toBe(1)
    expect(passes(readScore(fixture))).toEqual([true, true, true, true, false, true])
    expect(outcome.code).toBe(1)
  })

  test('passes a run whose Rebase reproduces every original, and writes a result that validates', async () => {
    const fixture = makeRun({rebase: () => SAME_OVERLAYS})
    rateBeforehand(fixture.runDir, fixture.sheetsDir, [PIN_CHEAP], ({kind}) => ({
      score: kind === 'c' ? 5 : 0,
      pairs: [],
    }))
    writeManifest(fixture)
    const outcome = await score(fixture)
    const packet = readFileSync(join(fixture.runDir, 'score', 'packets', 'R1', 'packet.json'), 'utf8')
    const image = PacketEntriesSchema.parse(JSON.parse(packet)).items.find(
      (item) => typeof item.image === 'string',
    )?.image
    expect(image).toMatch(/^images\/page-[0-9a-f]{12}\.png$/)
    expect(existsSync(join(fixture.runDir, 'score', 'packets', 'R1', image ?? 'missing'))).toBe(true)

    expect(passes(readScore(fixture))).toEqual([true, true, true, true, true, true])
    expect(outcome.code).toBe(0)
    expect(outcome.text).toContain('verdict: PASS')
    expect(validateRun(fixture.runDir)).toEqual({ok: true, errors: []})
  })

  test.for([
    ['the cheaper pin fails (a)', {cheapFails: true}, PIN_DEAR, 0],
    ['the cheaper pin passes (a) to (c) and the dearer pin has no Rebase', {cheapFails: false}, PIN_CHEAP, 0],
  ] as const)('reads the exit on the cheapest pin that passes (a) to (c) when %s', async ([, shape, chosen, code]) => {
    const fixture = makeRun({
      pins: [PIN_CHEAP, PIN_DEAR],
      turn: (pin, _variantId, turnIndex) =>
        shape.cheapFails && pin === PIN_CHEAP && turnIndex < 8 ? {attributed: false} : {},
      rebase: (pin, _variantId, siteKey) => {
        if (pin === PIN_DEAR) return shape.cheapFails ? SAME_OVERLAYS : undefined
        if (!shape.cheapFails) return SAME_OVERLAYS
        return FIRST_SITES.includes(siteKey) ? {original: HIDE_CARD, regenerated: HIDE_CARD_AND_NOTE} : undefined
      },
    })
    rateBeforehand(fixture.runDir, fixture.sheetsDir, [PIN_CHEAP, PIN_DEAR], ({kind}) => ({
      score: kind === 'c' ? 5 : 0,
      pairs: [],
    }))
    const outcome = await score(fixture, [PIN_CHEAP, PIN_DEAR])
    const result: unknown = JSON.parse(readFileSync(join(fixture.runDir, 'result.json'), 'utf8'))
    const cheap = shape.cheapFails
      ? [false, true, true, true, 'UNDECIDED', 'UNDECIDED']
      : [true, true, true, true, true, true]
    expect(passes(readScore(fixture, PIN_CHEAP))).toEqual(cheap)
    expect(outcome.code).toBe(code)
    expect(result).toMatchObject({pin: chosen, exit: 'pass'})
  })
})
