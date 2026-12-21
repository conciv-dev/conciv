import {describe, expect, it} from 'vitest'
import {tempDir} from '@internal/vitest-config/temp-dir'
import type {DesignRef} from '../../src/tools/schemas.js'
import {
  baselineDesign,
  CHANNELS,
  formatRun,
  movedBetween,
  printRecord,
  sweepDesign,
  type Channel,
  type Deviation,
  type Finding,
  type RunRecord,
  type Scenario,
} from '../utils/design-run.js'

describe('the check reports where the page departs from the design it was built from, and nowhere outside the subtree it touched', () => {
  const PROJECT = '/repo'

  const ROUTE = '/chal1-figma3'

  const DESIGN: DesignRef = {file: 'figma3-tagged-nodes', node: '0:1'}

  const BEYOND_BASELINE = '2'

  const DEPARTS: Finding['verdict'] = 'violated'

  const retext = (page: string): Deviation => ({
    edit: {does: 'retext', side: 'right', target: {model: 'dom', key: page}, to: 'Nothing like what it said'},
  })

  const padded = (page: string): Deviation => ({
    restyle: {key: page, property: 'padding', value: '32px', moves: 'inset', by: 8},
  })

  const spread = (page: string): Deviation => ({
    restyle: {key: page, property: 'column-gap', value: '32px', moves: 'spread', by: 8},
  })

  const smaller = (page: string): Deviation => ({
    restyle: {key: page, property: 'font-size', value: '36px', moves: 'none', by: 0},
  })

  const repainted = (page: string): Deviation => ({
    restyle: {key: page, property: 'background-color', value: '#ededed', moves: 'none', by: 0},
  })

  const untagged = (page: string): Deviation => ({
    edit: {does: 'rename', side: 'right', target: {model: 'dom', key: page}, to: 'div'},
  })

  const unpainted = (page: string): Deviation => ({
    restyle: {key: page, property: 'background-color', value: 'rgba(0, 0, 0, 0)', moves: 'none', by: 0},
  })

  const deviations: Readonly<Record<Channel, (page: string) => Deviation>> = {
    retext,
    padding: padded,
    gap: spread,
    'font size': smaller,
    fill: repainted,
    control: untagged,
    'painted-by': unpainted,
  }

  const readOutside = (record: RunRecord): readonly string[] =>
    (record.touched?.outside ?? []).map((move) => `${move.page} ${move.kind}`)

  const movedAt = (record: RunRecord, baseline: RunRecord, page: string): readonly string[] =>
    movedBetween(baseline, record)
      .filter((move) => move.page === page)
      .map((move) => `${move.kind} ${move.before ?? 'none'} -> ${move.after ?? 'none'}`)

  const misreadAt = (record: RunRecord, baseline: RunRecord, page: string): readonly string[] =>
    movedBetween(baseline, record)
      .filter((move) => move.page === page && move.verdict !== DEPARTS)
      .map((move) => `${move.kind} ${move.verdict ?? 'no verdict'}`)

  const departuresIn = (record: RunRecord): readonly string[] =>
    record.findings
      .filter((finding) => finding.verdict === DEPARTS)
      .map((finding) => `${finding.design}/${finding.page} ${finding.kind} ${finding.observed ?? 'nothing observed'}`)

  const departsNowhere = (named: string, record: RunRecord): void => {
    const departures = departuresIn(record)
    expect
      .soft(
        departures,
        `${named}: an undeviated page departs nowhere, and this one reports ${departures.join(' | ') || 'no departure'}`,
      )
      .toEqual([])
  }

  it('settles one corpus target as its own baseline, then reports for each of a retext, a padding, a gap, a font size, a fill, a control role and a dropped paint whether the finding at the node that moved moved with it, and nothing moved outside the subtree the deviation touched', async () => {
    const baseline = await baselineDesign({
      project: PROJECT,
      directory: tempDir('design-thesis-baseline-'),
      run: {route: ROUTE, design: DESIGN, by: 'test'},
    })
    printRecord('baseline', baseline)
    expect(baseline.paired).toBe(true)
    expect(baseline.revision).toBe('1')
    expect(baseline.facts.structure).toBe('flat-assignment')
    expect(baseline.facts.designHash).not.toBe('')
    expect(baseline.matched).toBeGreaterThan(0)
    expect(baseline.findings).not.toHaveLength(0)
    expect(formatRun(baseline)).toContain('slots nearness=normalized-gaussian-wasserstein')

    expect(
      baseline.targets.map((target) => target.channel),
      'every channel has a design node that states the property it deviates',
    ).toEqual(CHANNELS)

    departsNowhere('baseline', baseline)

    const pages = new Map<string, string>(baseline.targets.map((target) => [target.channel, target.page ?? '']))
    const scenarios: readonly Scenario[] = baseline.targets.map((target) => ({
      named: target.channel,
      deviation: deviations[target.channel](target.page ?? ''),
      departs: DEPARTS,
    }))
    const differentials = await sweepDesign({
      project: PROJECT,
      directory: tempDir('design-thesis-deviated-'),
      run: {route: ROUTE, design: DESIGN, by: 'test'},
      scenarios,
      keep: printRecord,
    })

    for (const {named, baseline: held, deviated} of differentials) {
      const page = pages.get(named) ?? ''
      expect.soft(held.revision, `${named} did not settle its own baseline first`).toBe('1')
      departsNowhere(`${named} baseline`, held)
      const recorded = deviated.touched?.page ?? null
      const wanted = page === '' ? null : page
      expect.soft(recorded, `${named}: recorded no touched subtree, so the scenario deviated nothing`).not.toBeNull()
      expect
        .soft(recorded, `${named}: touched page ${recorded ?? 'none'} is not the target page ${wanted ?? 'none'}`)
        .toBe(wanted)
      expect.soft(movedAt(deviated, held, page), `${named} is blind at ${page}`).not.toEqual([])
      const misread = misreadAt(deviated, held, page)
      expect
        .soft(
          misread,
          `${named}: the deviated node reports ${misread.join(' ') || 'nothing but a departure'} rather than a departure`,
        )
        .toEqual([])
      expect.soft(readOutside(deviated), `${named} moved a finding outside the subtree rooted at ${page}`).toEqual([])
    }

    expect(
      differentials.map(({named, deviated}) => `${named} ${deviated.revision}`),
      'every deviation mints a revision beyond its own baseline',
    ).toEqual(scenarios.map(({named}) => `${named} ${BEYOND_BASELINE}`))
  })
})
