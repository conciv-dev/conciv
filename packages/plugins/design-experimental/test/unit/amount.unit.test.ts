import {describe, expect, it} from 'vitest'
import {AmountSchema, PercentSchema} from '../../src/hints/amount.js'

describe('an amount', () => {
  it('takes a token with its authored form', () => {
    expect(AmountSchema.safeParse({token: 'space.4', as: 'gap-4'}).success).toBe(true)
  })

  it('takes a named relation', () => {
    expect(AmountSchema.safeParse('min-content').success).toBe(true)
  })

  it('refuses a number', () => {
    expect(AmountSchema.safeParse(16).success).toBe(false)
  })

  it('refuses a pixel string', () => {
    expect(AmountSchema.safeParse('16px').success).toBe(false)
  })

  it('refuses a token with no authored form', () => {
    expect(AmountSchema.safeParse({token: 'space.4', as: ''}).success).toBe(false)
  })
})

describe('a percent', () => {
  it.each(['40', '40px', '', 'auto'])('refuses %s', (value) => {
    expect(PercentSchema.safeParse(value).success).toBe(false)
  })

  it('takes 40%', () => {
    expect(PercentSchema.safeParse('40%').success).toBe(true)
  })
})
