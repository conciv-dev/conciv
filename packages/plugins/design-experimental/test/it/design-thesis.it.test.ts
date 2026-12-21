import {describe, expect, it} from 'vitest'
import {tempDir} from '@internal/vitest-config/temp-dir'
import type {DesignRef} from '../../src/tools/schemas.js'
import {
  baselineDesign,
  formatRun,
  movedBetween,
  sweepDesign,
  type Deviation,
  type RunRecord,
  type Scenario,
} from '../utils/design-run.js'

describe('the check reports where the page departs from the design it was built from, and nothing else', () => {
  const PROJECT = '/repo'

  const ROUTE = '/chal1-figma3'

  const DESIGN: DesignRef = {file: 'figma3-tagged-nodes', node: '0:1'}

  const BEYOND_BASELINE = '2'

  const pairedPage = (record: RunRecord): string => {
    const [finding] = record.findings
    return finding?.page ?? record.region.key
  }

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

  const onlyAt = (record: RunRecord, baseline: RunRecord, page: string): readonly string[] =>
    movedBetween(baseline, record)
      .filter((move) => move.page !== page)
      .map((move) => `${move.page} ${move.kind}`)

  const movedAt = (record: RunRecord, baseline: RunRecord, page: string): readonly string[] =>
    movedBetween(baseline, record)
      .filter((move) => move.page === page)
      .map((move) => `${move.kind} ${move.before ?? 'none'} -> ${move.after ?? 'none'}`)

  it('settles one corpus target as its own baseline, then reports for each of a retext, a padding, a gap, a font size and a fill whether the finding at the node that moved moved with it', async () => {
    const baseline = await baselineDesign({
      project: PROJECT,
      directory: tempDir('design-thesis-baseline-'),
      run: {route: ROUTE, design: DESIGN, by: 'test'},
    })
    const page = pairedPage(baseline)

    expect(baseline.paired).toBe(true)
    expect(baseline.revision).toBe('1')
    expect(baseline.facts.structure).toBe('flat-assignment')
    expect(baseline.facts.designHash).not.toBe('')
    expect(baseline.matched).toBeGreaterThan(0)
    expect(baseline.findings).not.toHaveLength(0)
    expect(formatRun(baseline)).toContain('slots nearness=normalized-gaussian-wasserstein')

    const scenarios: readonly Scenario[] = [
      {named: 'retext', deviation: retext(page)},
      {named: 'padding', deviation: padded(page)},
      {named: 'gap', deviation: spread(page)},
      {named: 'font size', deviation: smaller(page)},
      {named: 'fill', deviation: repainted(page)},
    ]
    const differentials = await sweepDesign({
      project: PROJECT,
      directory: tempDir('design-thesis-deviated-'),
      run: {route: ROUTE, design: DESIGN, by: 'test'},
      scenarios,
    })

    for (const {named, baseline: held, deviated} of differentials) {
      expect.soft(held.revision, `${named} did not settle its own baseline first`).toBe('1')
      expect.soft(movedAt(deviated, held, page), `${named} is blind at ${page}`).not.toEqual([])
      expect.soft(onlyAt(deviated, held, page), `${named} is noisy away from ${page}`).toEqual([])
    }

    expect(
      differentials.map(({named, deviated}) => `${named} ${deviated.revision}`),
      'every deviation mints a revision beyond its own baseline',
    ).toEqual(scenarios.map(({named}) => `${named} ${BEYOND_BASELINE}`))
  })
})
