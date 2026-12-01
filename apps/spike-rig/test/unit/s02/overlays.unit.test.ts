import {readdirSync} from 'node:fs'
import {OverlaySchema} from '@internal/overlay'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {describe, expect, test} from 'vitest'
import {parseOptions} from '../../../src/s02/args.js'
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

  test('the pilot is four local fixture Sites on .test hosts: static css-only, static dom, spa dom and a spa whose overlay goes stale', async () => {
    const pilot = await loadPilotSites()
    expect(pilot.map((site) => [site.siteKey, site.kind, site.overlayKind, new URL(site.url).hostname])).toEqual([
      ['static-css.test', 'static', 'css-only', 'static-css.test'],
      ['static-dom.test', 'static', 'dom', 'static-dom.test'],
      ['spa-dom.test', 'spa', 'dom', 'spa-dom.test'],
      ['spa-stale.test', 'spa', 'dom', 'spa-stale.test'],
    ])
  })

  test('the roster run is refused until H-19 is approved', async () => {
    expect(await runS02(['--runs-dir', tempDir('s02-refused-'), '--sites', 'roster'])).toBe(2)
  })

  test.for([
    {name: 'a --max-load of text', args: ['--max-load', 'abc']},
    {name: 'a zero --max-load', args: ['--max-load', '0']},
    {name: 'a negative --max-load', args: ['--max-load', '-1']},
    {name: 'a --max-load of NaN', args: ['--max-load', 'NaN']},
    {name: 'an infinite --max-load', args: ['--max-load', 'Infinity']},
    {name: 'an exponent --max-load', args: ['--max-load', '1e3']},
    {name: 'an empty --max-load', args: ['--max-load', '']},
    {name: 'an overflowing --max-load', args: ['--max-load', '9'.repeat(400)]},
    {name: 'an unsafe --cold', args: ['--cold', '9'.repeat(30)]},
    {name: 'a --max-load without a value', args: ['--max-load']},
    {name: 'a --max-load= of text', args: ['--max-load=abc']},
    {name: 'an empty --max-load=', args: ['--max-load=']},
    {name: 'a --cold of text', args: ['--cold', 'abc']},
    {name: 'a negative --cold', args: ['--cold', '-1']},
    {name: 'a fractional --cold', args: ['--cold', '1.5']},
    {name: 'an empty --cold', args: ['--cold', '']},
    {name: 'a --cold followed by another flag', args: ['--cold', '--warm', '1']},
    {name: 'a --cold= of text', args: ['--cold=x']},
    {name: 'a --warm of text', args: ['--warm', 'abc']},
    {name: 'a --warm= of text', args: ['--warm=1.5']},
    {name: 'a --settle-ms of text', args: ['--settle-ms', 'abc']},
    {name: 'a negative --settle-ms', args: ['--settle-ms', '-5']},
    {name: 'a --settle-ms= of text', args: ['--settle-ms=fast']},
    {name: 'an unknown flag', args: ['--bogus']},
    {name: 'a misspelled flag', args: ['--maxload', 'abc']},
    {name: 'an unknown flag with a value', args: ['--bogus=1']},
    {name: 'a stray positional argument', args: ['pilot']},
    {name: 'a switch given a value', args: ['--check-only=1']},
    {name: 'a repeated flag', args: ['--cold', '1', '--cold', '2']},
    {name: 'an unknown --sites value', args: ['--sites', 'everything']},
    {name: 'an empty --only', args: ['--only', '']},
    {name: 'an --only with an empty key', args: ['--only', 'a.test,,b.test']},
    {name: 'an empty --slice-id', args: ['--slice-id', '']},
    {name: 'a --slice-id followed by a switch', args: ['--slice-id', '--check-only']},
    {name: 'an --only followed by a switch', args: ['--only', '--check-only']},
    {name: 'an empty --extension-dir', args: ['--extension-dir=']},
    {name: 'no arguments', args: [], bare: true},
    {name: 'a --runs-dir without a value', args: ['--runs-dir'], bare: true},
    {name: 'an empty --runs-dir=', args: ['--runs-dir='], bare: true},
  ])('$name is a usage error and nothing is measured', async ({args, bare}) => {
    const runs = tempDir('s02-usage-')

    expect(await runS02(bare === true ? args : ['--runs-dir', runs, ...args])).toBe(2)
    expect(readdirSync(runs)).toEqual([])
  })

  test.for([
    {
      name: 'the spaced forms',
      args: [
        '--sites',
        'roster',
        '--max-load',
        '5',
        '--cold',
        '1',
        '--warm',
        '0',
        '--settle-ms',
        '0',
        '--only',
        'a.test,b.test',
      ],
      parsed: {sites: 'roster', maxLoad: 5, cold: 1, warm: 0, settleMs: 0, only: ['a.test', 'b.test']},
    },
    {
      name: 'the = forms',
      args: ['--sites=roster', '--max-load=5', '--cold=1', '--warm=0', '--settle-ms=0', '--only=a.test,b.test'],
      parsed: {sites: 'roster', maxLoad: 5, cold: 1, warm: 0, settleMs: 0, only: ['a.test', 'b.test']},
    },
    {
      name: 'a value with an = in it',
      args: ['--slice-id=a=b', '--only', 'a.test'],
      parsed: {sliceId: 'a=b', only: ['a.test']},
    },
    {
      name: 'no flags beyond --runs-dir',
      args: [],
      parsed: {sites: 'pilot', sliceId: '0.29', cold: 10, warm: 10, settleMs: 500, maxLoad: 2, only: []},
    },
    {
      name: 'the switches with a check-only run',
      args: ['--check-only', '--quiet-lease', '--h19-approved', '--cold', '3'],
      parsed: {checkOnly: true, quietLease: true, h19Approved: true, cold: 0, warm: 0},
    },
  ])('$name parse to the documented options', ({args, parsed}) => {
    expect(parseOptions(['--runs-dir', 'out', ...args])).toMatchObject(parsed)
  })
})
