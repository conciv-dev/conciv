import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import {
  ContestSchema,
  EditSchema,
  GoldLinkSchema,
  ReportSchema,
  type Bench,
  type Contest,
  type Placed,
} from '../../src/services/bench.js'

describe('the bench report', () => {
  const placed: Placed = {matched: 41, missed: 3, spurious: 2, error: 1.4}
  const report = {
    placed,
    flips: 2,
    perPage: [{page: 'pricing', placed, flips: 2}],
    fitted: ['settings'],
  }

  it('refuses a report whose placed outcomes are rolled into a single number', () => {
    expect(ReportSchema.safeParse(report).success).toBe(true)
    expect(ReportSchema.safeParse({...report, placed: 0.92}).success).toBe(false)
    expect(ReportSchema.safeParse({...report, placed: {...placed, matched: 41.5}}).success).toBe(false)
  })

  it('refuses an edit that does not say which node it perturbs', () => {
    const rename = {does: 'rename', side: 'left', target: {model: 'fom', key: 'n1'}, to: 'Card'}
    expect(EditSchema.safeParse(rename).success).toBe(true)
    expect(EditSchema.safeParse({does: 'rename', side: 'left', to: 'Card'}).success).toBe(false)
    expect(EditSchema.safeParse({does: 'move', side: 'right', target: rename.target}).success).toBe(false)
  })

  it('tells a gold link the labeller defends from one the labeller will not rule out', () => {
    const link = {left: {model: 'fom', key: 'n1'}, right: {model: 'dom', key: 'e1'}}
    expect(GoldLinkSchema.safeParse({...link, claim: 'defended'}).success).toBe(true)
    expect(GoldLinkSchema.safeParse({...link, claim: 'admissible'}).success).toBe(true)
    expect(GoldLinkSchema.safeParse({...link, claim: 'true'}).success).toBe(false)
    expect(GoldLinkSchema.safeParse(link).success).toBe(false)
  })

  it('refuses a comparison given two means rather than the per-page scores they came from', () => {
    const contest: Contest = {pages: [{page: 'pricing', base: placed, challenger: placed}], won: 0, lost: 0, tied: 1}
    const compare: Bench['compare'] = () => Effect.succeed(contest)
    // @ts-expect-error a contest is drawn over two reports, never over two means
    expect(compare({base: 0.91, challenger: 0.93})).toBeDefined()
    expect(ContestSchema.safeParse(contest).success).toBe(true)
  })
})
