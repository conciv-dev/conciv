import {describe, expect, it} from 'vitest'
import {CheckInputSchema, CheckOutputSchema, RegionSchema} from '../../src/tools/schemas.js'

describe('the tool schemas', () => {
  it('takes a region that is a figma node and no other model, refuses a check with no region, answers partially with what is pending, and refuses a complete answer that still lists pending work', () => {
    expect(RegionSchema.safeParse({model: 'fom', key: '100-1110'}).success).toBe(true)
    expect(RegionSchema.safeParse({model: 'com', key: 'abc'}).success).toBe(false)
    expect(CheckInputSchema.safeParse({page: null}).success).toBe(false)

    const output = {
      region: {model: 'fom', key: '100-1110'},
      verdict: 'not-yet',
      hints: [],
      places: [],
      honoured: [],
      unpaired: [],
      complete: false,
      pending: [{model: 'fom', key: '100-1114'}],
      unserved: [],
      unreached: [],
      unread: null,
    }
    expect(CheckOutputSchema.safeParse(output).success).toBe(true)
    expect(CheckOutputSchema.safeParse({...output, verdict: 'done', complete: true}).success).toBe(false)
  })
})
