import {describe, expect, it} from 'vitest'
import {CheckInputSchema, CheckOutputSchema, RegionSchema} from '../../src/tools/schemas.js'

describe('the tool schemas', () => {
  it('takes a region that is a figma node', () => {
    expect(RegionSchema.safeParse({model: 'fom', key: '100-1110'}).success).toBe(true)
  })

  it('refuses a region in any other model', () => {
    expect(RegionSchema.safeParse({model: 'com', key: 'abc'}).success).toBe(false)
  })

  it('refuses a check with no region', () => {
    expect(CheckInputSchema.safeParse({page: null}).success).toBe(false)
  })

  it('answers partially with what is pending', () => {
    const output = {
      region: {model: 'fom', key: '100-1110'},
      verdict: 'not-yet',
      hints: [],
      honoured: [],
      unpaired: [],
      complete: false,
      pending: [{model: 'fom', key: '100-1114'}],
    }
    expect(CheckOutputSchema.safeParse(output).success).toBe(true)
  })

  it('refuses a complete answer that still lists pending work', () => {
    const output = {
      region: {model: 'fom', key: '100-1110'},
      verdict: 'done',
      hints: [],
      honoured: [],
      unpaired: [],
      complete: true,
      pending: [{model: 'fom', key: '100-1114'}],
    }
    expect(CheckOutputSchema.safeParse(output).success).toBe(false)
  })
})
