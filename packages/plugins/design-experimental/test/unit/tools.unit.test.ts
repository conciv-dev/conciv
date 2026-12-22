import {describe, expect, it} from 'vitest'
import {CheckInputSchema, CheckOutputSchema, RegionSchema} from '../../src/tools/schemas.js'

describe('the tool schemas', () => {
  it('takes a region that is a figma node and no other model, refuses a check with no region, answers partially with what is pending, refuses a complete answer that still lists pending work, and says which intervals it read even when it established none', () => {
    expect(RegionSchema.safeParse({model: 'fom', key: '100-1110'}).success).toBe(true)
    expect(RegionSchema.safeParse({model: 'com', key: 'abc'}).success).toBe(false)
    expect(CheckInputSchema.safeParse({page: null}).success).toBe(false)

    const output = {
      region: {model: 'fom', key: '100-1110'},
      verdict: 'not-yet',
      hints: [],
      intervals: [],
      places: [],
      honoured: [],
      unpaired: [],
      complete: false,
      pending: [{model: 'fom', key: '100-1114'}],
      unserved: [],
      unreached: [],
      unread: null,
      pixels: {
        page: null,
        design: null,
        compared: null,
        differences: [],
        unattributed: [],
        unread: [{level: 'shot', at: null, reason: 'the page was never measured'}],
      },
    }
    expect(CheckOutputSchema.safeParse(output).success).toBe(true)
    expect(
      CheckOutputSchema.safeParse({...output, pixels: {...output.pixels, unread: []}}).success,
      'a comparison that took no shot and gives no reason is refused',
    ).toBe(false)
    expect(
      CheckOutputSchema.safeParse({
        ...output,
        pixels: {
          ...output.pixels,
          differences: [
            {
              level: 'shot',
              target: {model: 'dom', key: '1'},
              design: {model: 'fom', key: '0:3'},
              box: {x: 0, y: 0, w: 8, h: 5},
              expectedByChance: 0,
            },
          ],
        },
      }).success,
      'a difference standing on a comparison the answer states no region for is refused',
    ).toBe(false)
    expect(CheckOutputSchema.safeParse({...output, verdict: 'done', complete: true}).success).toBe(false)
    expect(CheckOutputSchema.safeParse({...output, intervals: undefined}).success).toBe(false)
    expect(
      CheckOutputSchema.safeParse({
        ...output,
        intervals: [
          {
            interval: {from: 360, to: 899, fromEdge: 'range', toEdge: 'declared'},
            width: 600,
            hints: [],
            unevaluable: [{key: '0:3', reason: 'it states no auto-layout anywhere'}],
          },
        ],
      }).success,
    ).toBe(true)
  })
})
