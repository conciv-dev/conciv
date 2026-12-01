import {beforeAll, describe, expect, test} from 'vitest'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {runS02} from '../../../src/s02/cli.js'
import {validateRun} from '../../../src/validate-run.js'
import {ensureExtensionBuilt} from '../../utils/s02/extension.js'
import {readRun} from '../../utils/s02/runs.js'

describe('the S-02 harness measures a local fixture Site through its CLI', () => {
  beforeAll(ensureExtensionBuilt)

  test.for([
    {siteKey: 'static-css.test', loads: ['--cold', '1', '--warm', '1'], cold: 1, samples: 2, navigations: 0},
    {siteKey: 'static-dom.test', loads: ['--cold=1', '--warm=1'], cold: 1, samples: 2, navigations: 0},
    {siteKey: 'spa-dom.test', loads: ['--cold', '1', '--warm', '1'], cold: 1, samples: 2, navigations: 3},
  ])('$siteKey', async ({siteKey, loads, cold, samples, navigations}) => {
    const runs = tempDir('s02-runs-')
    const code = await runS02([
      '--runs-dir',
      runs,
      '--only',
      siteKey,
      ...loads,
      '--settle-ms',
      '200',
      '--max-load',
      '1000',
      '--slice-id',
      'accept',
    ])
    const {runDir, summary, site, result} = readRun(runs)

    expect(code).toBe(0)
    expect(validateRun(runDir).ok).toBe(true)
    expect([result.exit, result.notes.startsWith('NON-BINDING pilot')]).toEqual(['UNDECIDED', true])
    expect(result.notes).toContain('NOT-LIVE: 1 of 1 overlays are not verified against the live Site')
    expect(result.notes).toContain(`NON-DEFAULT LOADS: --cold ${cold} --warm 1`)
    expect(summary.predicates.map((entry) => entry.reasons)).toEqual(Array.from({length: 4}, () => ['incomplete-run']))
    expect(summary.limits).toEqual({coldLoads: cold, warmLoads: 1})
    expect(site).toMatchObject({
      siteKey,
      status: {kind: 'measured'},
      configuredLoads: cold + 1,
      notApplied: 0,
      reapplyNotApplied: 0,
      traceMissing: 0,
      extensionScriptMs: {n: samples},
      addedMainThreadMs: {n: samples},
      frames: {loads: samples, applied: samples},
      storageReadMs: {n: samples},
      spaReapplyScriptMs: {n: navigations * samples},
      navigationFailures: [],
    })
    expect(site.probes.discriminating).toBeGreaterThan(0)
    expect(site.extensionScriptMs.p50).toBeGreaterThan(0)
    expect(site.addedMainThreadMs.p50).toBeCloseTo(
      site.medianMainThreadMs.withExtension - site.medianMainThreadMs.without,
      2,
    )
    expect(site.frames.medianFrameMs).toBeLessThan(20)
  })

  test('result.json echoes the run loads and a non-default run is not binding', async () => {
    const runs = tempDir('s02-runs-')
    const code = await runS02([
      '--runs-dir',
      runs,
      '--only',
      'static-css.test',
      '--cold',
      '3',
      '--warm',
      '2',
      '--settle-ms',
      '200',
      '--max-load',
      '1000',
      '--slice-id',
      'echo',
    ])
    const {runDir, summary, site, result} = readRun(runs)

    expect(code).toBe(0)
    expect(validateRun(runDir).ok).toBe(true)
    expect(result.limits).toMatchObject({coldLoads: 3, warmLoads: 2})
    expect(summary.limits).toEqual({coldLoads: 3, warmLoads: 2})
    expect(site.configuredLoads).toBe(5)
    expect(result.notes).toContain('NON-DEFAULT LOADS: --cold 3 --warm 2')
    expect(result.notes).toContain('not binding')
  })

  test('an SPA whose overlay never re-applies after navigation records every step as not applied', async () => {
    const runs = tempDir('s02-runs-')
    const code = await runS02([
      '--runs-dir',
      runs,
      '--only',
      'spa-stale.test',
      '--cold',
      '1',
      '--warm',
      '1',
      '--settle-ms',
      '200',
      '--max-load',
      '1000',
      '--slice-id',
      'stale',
    ])
    const {site} = readRun(runs)

    expect(code).toBe(0)
    expect(site).toMatchObject({status: {kind: 'measured'}, notApplied: 0, reapplyNotApplied: 6})
  })
})
