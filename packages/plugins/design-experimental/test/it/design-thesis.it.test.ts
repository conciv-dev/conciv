import {describe, expect, it} from 'vitest'
import {tempDir} from '@internal/vitest-config/temp-dir'
import type {DesignRef} from '../../src/tools/schemas.js'
import {formatRun, movedBetween, sweepDesign, type Deviation, type RunRecord} from '../utils/design-run.js'

describe('the check reports where the page departs from the design it was built from, and nothing else', () => {
  const PROJECT = '/repo'

  const ROUTE = '/chal1-figma3'

  const DESIGN: DesignRef = {file: 'figma3-tagged-nodes', node: '0:1'}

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
    const [baseline] = await sweepDesign({
      project: PROJECT,
      directory: tempDir('design-thesis-baseline-'),
      run: {route: ROUTE, design: DESIGN, by: 'test'},
      deviations: [null],
    })
    if (baseline === undefined) throw new Error('the corpus target settled nothing to hold the differential to')
    const page = pairedPage(baseline)

    expect(baseline.paired).toBe(true)
    expect(baseline.revision).toBe('1')
    expect(baseline.facts.structure).toBe('flat-assignment')
    expect(baseline.facts.designHash).not.toBe('')
    expect(baseline.matched).toBeGreaterThan(0)
    expect(baseline.findings).not.toHaveLength(0)
    expect(formatRun(baseline)).toContain('slots nearness=normalized-gaussian-wasserstein')

    const deviations: readonly (readonly [string, Deviation])[] = [
      ['retext', retext(page)],
      ['padding', padded(page)],
      ['gap', spread(page)],
      ['font size', smaller(page)],
      ['fill', repainted(page)],
    ]
    const records = await sweepDesign({
      project: PROJECT,
      directory: tempDir('design-thesis-deviated-'),
      run: {route: ROUTE, design: DESIGN, by: 'test'},
      deviations: [null, ...deviations.map(([, deviation]) => deviation)],
    })
    const [held, ...moved] = records

    expect(held?.revision).toBe('1')
    expect(records.map((record) => record.revision)).toEqual(['1', '2', '3', '4', '5', '6'])

    for (const [at, [named]] of deviations.entries()) {
      const record = moved[at]
      if (record === undefined) throw new Error(`the ${named} deviation settled nothing`)
      expect.soft(movedAt(record, baseline, page), `${named} is blind at ${page}`).not.toEqual([])
      expect.soft(onlyAt(record, baseline, page), `${named} is noisy away from ${page}`).toEqual([])
    }
  })
})
