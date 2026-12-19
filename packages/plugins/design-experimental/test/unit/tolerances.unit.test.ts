import {describe, expect, it} from 'vitest'
import {TolerancesSchema} from '../../src/model/nodes.js'

describe('the tolerance set', () => {
  const measured = {
    channelOrder: ['position', 'length', 'angle', 'area', 'color'],
    alignmentPx: 1,
    placementPercentOfSeparation: '3%',
    lengthPx: 2,
    angleDegrees: 1.5,
    areaOverlapPercent: '5%',
    color: {flatAreaDeltaE2000: 1, textAndEdgeDeltaE2000: 2.3, spatialFilter: 's-cielab'},
    spacing: {groupingWinsByRatio: '3 / 2', outrankedBy: 'containment'},
    pairingNearestRatio: 0.8,
    asymmetry: {missingCost: 3, extraCost: 1},
    reportWhenExpectedByChanceBelow: 1,
  }

  it('takes a measured set, tightest on position', () => {
    expect(TolerancesSchema.safeParse(measured).success).toBe(true)
  })

  it('refuses an alignment length in the placement field, because placement scales with separation', () => {
    expect(TolerancesSchema.safeParse({...measured, placementPercentOfSeparation: 4}).success).toBe(false)
  })

  it('refuses a colour tolerance given as a channel distance', () => {
    expect(TolerancesSchema.safeParse({...measured, color: {r: 4, g: 4, b: 4}}).success).toBe(false)
  })

  it('refuses a spacing tolerance in pixels, because spacing is compared as a ratio', () => {
    const pixels = {...measured, spacing: {groupingWinsByRatio: '8px', outrankedBy: 'containment'}}
    expect(TolerancesSchema.safeParse(pixels).success).toBe(false)
  })

  it('refuses a set that judges position less precisely than length', () => {
    expect(TolerancesSchema.safeParse({...measured, alignmentPx: 6}).success).toBe(false)
  })

  it('refuses one cost for missing and extra, because they are different faults', () => {
    const symmetric = {...measured, asymmetry: {missingCost: 2, extraCost: 2}}
    expect(TolerancesSchema.safeParse(symmetric).success).toBe(false)
  })

  it('refuses a chance ceiling a random layout clears more than once', () => {
    expect(TolerancesSchema.safeParse({...measured, reportWhenExpectedByChanceBelow: 4}).success).toBe(false)
  })
})
