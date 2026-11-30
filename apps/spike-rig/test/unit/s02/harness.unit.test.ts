import {beforeAll, describe, expect, test} from 'vitest'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {runS02} from '../../../src/s02/cli.js'
import {validateRun} from '../../../src/validate-run.js'
import {ensureExtensionBuilt} from '../../utils/s02/extension.js'
import {readRun} from '../../utils/s02/runs.js'

describe('the S-02 harness measures a local fixture Site through its CLI', () => {
  beforeAll(ensureExtensionBuilt)

  test.for([
    {siteKey: 'static-css.test', loads: ['--cold', '1', '--warm', '1'], samples: 2, navigations: 0},
    {siteKey: 'static-dom.test', loads: ['--cold', '0', '--warm', '1'], samples: 1, navigations: 0},
    {siteKey: 'spa-dom.test', loads: ['--cold', '0', '--warm', '1'], samples: 1, navigations: 3},
  ])('$siteKey', async ({siteKey, loads, samples, navigations}) => {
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
    const {runDir, summary, result} = readRun(runs)
    const [site] = summary.sites

    expect(code).toBe(0)
    expect(validateRun(runDir).ok).toBe(true)
    expect([result.exit, result.notes.startsWith('NON-BINDING pilot')]).toEqual(['UNDECIDED', true])
    expect(result.notes).toContain('NOT-LIVE: 1 of 1 overlays are not verified against the live Site')
    expect(summary.predicates.map((entry) => entry.reasons)).toEqual(Array.from({length: 4}, () => ['incomplete-run']))
    expect(site?.siteKey).toBe(siteKey)
    expect(site?.status).toEqual({kind: 'measured'})
    expect([site?.notApplied, site?.traceMissing]).toEqual([0, 0])
    expect(site?.probes.discriminating).toBeGreaterThan(0)
    expect(site?.extensionScriptMs.n).toBe(samples)
    expect(site?.extensionScriptMs.p50).toBeGreaterThan(0)
    expect(site?.addedMainThreadMs.n).toBe(samples)
    expect(site?.addedMainThreadMs.p50).toBeCloseTo(
      (site?.medianMainThreadMs.withExtension ?? Number.NaN) - (site?.medianMainThreadMs.without ?? Number.NaN),
      2,
    )
    expect([site?.frames.loads, site?.frames.applied]).toEqual([samples, samples])
    expect(site?.frames.medianFrameMs).toBeLessThan(20)
    expect(site?.storageReadMs.n).toBe(samples)
    expect(site?.spaReapplyScriptMs.n).toBe(navigations * samples)
    expect(site?.navigationFailures).toEqual([])
  })
})
