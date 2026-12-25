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
    color: {flatAreaDeltaE2000: 1, provisionalTextAndEdgeDeltaE2000: 2.3, boundNotationDeltaE2000: 3.5},
    spacing: {groupingWinsByRatio: '3 / 2', outrankedBy: 'containment'},
    pairingNearestRatio: 0.8,
    asymmetry: {missingCost: 3, extraCost: 1},
    wrapper: {openCost: 1, extendCost: 0.5},
    reportWhenExpectedByChanceBelow: 1,
  }

  it('takes a measured set tightest on position, and refuses a field in the wrong unit or too loose to judge by', () => {
    expect(TolerancesSchema.safeParse(measured).success).toBe(true)
    const placementAsLength = {...measured, placementPercentOfSeparation: 4}
    expect(TolerancesSchema.safeParse(placementAsLength).success).toBe(false)
    const colourAsChannels = {...measured, color: {r: 4, g: 4, b: 4}}
    expect(TolerancesSchema.safeParse(colourAsChannels).success).toBe(false)
    const colourFilteredAsAnImage = {...measured, color: {...measured.color, spatialFilter: 's-cielab'}}
    expect(TolerancesSchema.safeParse(colourFilteredAsAnImage).success).toBe(false)
    const spacingInPixels = {...measured, spacing: {groupingWinsByRatio: '8px', outrankedBy: 'containment'}}
    expect(TolerancesSchema.safeParse(spacingInPixels).success).toBe(false)
    const positionLooserThanLength = {...measured, alignmentPx: 6}
    expect(TolerancesSchema.safeParse(positionLooserThanLength).success).toBe(false)
    const oneCostForBothFaults = {...measured, asymmetry: {missingCost: 2, extraCost: 2}}
    expect(TolerancesSchema.safeParse(oneCostForBothFaults).success).toBe(false)
    const nestingCostsWhatWrappingDoes = {...measured, wrapper: {openCost: 1, extendCost: 1}}
    expect(TolerancesSchema.safeParse(nestingCostsWhatWrappingDoes).success).toBe(false)
    const chanceClearedOftenByRandomLayouts = {...measured, reportWhenExpectedByChanceBelow: 4}
    expect(TolerancesSchema.safeParse(chanceClearedOftenByRandomLayouts).success).toBe(false)
  })
})
