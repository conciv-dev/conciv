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
  const filled = {
    readings: [{surface: 'text-or-edge', deltaE2000: 1.8}],
    beyondProvisional: 0,
    designUnstated: 4,
    pageUnstated: 11,
  }
  const report = {
    placed,
    flips: 2,
    filled,
    perPage: [{page: 'pricing', placed, flips: 2, filled}],
    fitted: ['settings'],
  }

  it('keeps every outcome, edit, gold claim and comparison in the form the bench can account for', () => {
    expect(ReportSchema.safeParse(report).success).toBe(true)
    expect(ReportSchema.safeParse({...report, placed: 0.92}).success).toBe(false)
    expect(ReportSchema.safeParse({...report, placed: {...placed, matched: 41.5}}).success).toBe(false)
    expect(ReportSchema.safeParse({...report, filled: {...filled, designUnstated: -1}}).success).toBe(false)
    const fillOfAnUnnamedSurface = {...filled, readings: [{surface: 'gradient', deltaE2000: 1.8}]}
    expect(ReportSchema.safeParse({...report, filled: fillOfAnUnnamedSurface}).success).toBe(false)

    const rename = {does: 'rename', side: 'left', target: {model: 'fom', key: 'n1'}, to: 'Card'}
    expect(EditSchema.safeParse(rename).success).toBe(true)
    expect(EditSchema.safeParse({does: 'rename', side: 'left', to: 'Card'}).success).toBe(false)
    expect(EditSchema.safeParse({does: 'move', side: 'right', target: rename.target}).success).toBe(false)

    const link = {left: {model: 'fom', key: 'n1'}, right: {model: 'dom', key: 'e1'}}
    expect(GoldLinkSchema.safeParse({...link, claim: 'defended'}).success).toBe(true)
    expect(GoldLinkSchema.safeParse({...link, claim: 'admissible'}).success).toBe(true)
    expect(GoldLinkSchema.safeParse({...link, claim: 'true'}).success).toBe(false)
    expect(GoldLinkSchema.safeParse(link).success).toBe(false)

    const contest: Contest = {pages: [{page: 'pricing', base: placed, challenger: placed}], won: 0, lost: 0, tied: 1}
    const compare: Bench['compare'] = () => Effect.succeed(contest)
    // @ts-expect-error a contest is drawn over two reports, never over two means
    expect(compare({base: 0.91, challenger: 0.93})).toBeDefined()
    expect(ContestSchema.safeParse(contest).success).toBe(true)
  })
})
