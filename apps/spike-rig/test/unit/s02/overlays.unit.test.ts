import {readdirSync} from 'node:fs'
import {OverlaySchema} from '@internal/overlay'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {describe, expect, test} from 'vitest'
import {runS02} from '../../../src/s02/cli.js'
import {loadPilotSites, loadRosterSites, readOverlayFiles} from '../../../src/s02/sites.js'

describe('the hand-written overlays', () => {
  test('there is one valid overlay per S-02 roster Site: ten css-only, ten dom, five of each in static and spa', async () => {
    const sites = await loadRosterSites()
    const files = await readOverlayFiles()
    const mix = (kind: string, overlayKind: string) =>
      sites.filter((site) => site.kind === kind && site.overlayKind === overlayKind).length

    expect(sites).toHaveLength(20)
    expect(files.map((file) => file.siteKey).toSorted()).toEqual(sites.map((site) => site.siteKey).toSorted())
    expect(sites.every((site) => OverlaySchema.safeParse(site.overlay).success)).toBe(true)
    expect([mix('static', 'css-only'), mix('static', 'dom'), mix('spa', 'css-only'), mix('spa', 'dom')]).toEqual([
      5, 5, 5, 5,
    ])
    expect(sites.filter((site) => site.verifiedAgainstLiveSite)).toEqual([])
    expect(
      sites
        .filter((site) => site.kind === 'spa' && site.overlayKind === 'dom')
        .map((site) => site.navigation.length > 0),
    ).toEqual([true, true, true, true, true])
  })

  test('the pilot is three local fixture Sites on .test hosts: static css-only, static dom and spa dom', async () => {
    const pilot = await loadPilotSites()
    expect(pilot.map((site) => [site.siteKey, site.kind, site.overlayKind, new URL(site.url).hostname])).toEqual([
      ['static-css.test', 'static', 'css-only', 'static-css.test'],
      ['static-dom.test', 'static', 'dom', 'static-dom.test'],
      ['spa-dom.test', 'spa', 'dom', 'spa-dom.test'],
    ])
  })

  test('the roster run is refused until H-19 is approved', async () => {
    expect(await runS02(['--runs-dir', tempDir('s02-refused-'), '--sites', 'roster'])).toBe(2)
  })

  test.for([
    {name: 'text', args: ['--max-load', 'abc']},
    {name: 'zero', args: ['--max-load', '0']},
    {name: 'negative', args: ['--max-load', '-1']},
    {name: 'not a number', args: ['--max-load', 'NaN']},
    {name: 'infinite', args: ['--max-load', 'Infinity']},
    {name: 'empty', args: ['--max-load', '']},
    {name: 'missing', args: ['--max-load']},
  ])('a $name --max-load is a usage error and nothing is measured', async ({args}) => {
    const runs = tempDir('s02-usage-')

    expect(await runS02(['--runs-dir', runs, ...args])).toBe(2)
    expect(readdirSync(runs)).toEqual([])
  })
})
