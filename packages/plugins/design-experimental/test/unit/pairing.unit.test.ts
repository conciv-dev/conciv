import {describe, expect, it} from 'vitest'
import {ScoreSchema} from '../../src/model/edge.js'
import {BandSchema} from '../../src/model/mapping.js'
import {SeedSchema} from '../../src/model/seed.js'

describe('the pairing inputs', () => {
  it('refuses a seed whose weight is outside its range', () => {
    const seed = {left: {model: 'fom', key: 'n1'}, right: {model: 'dom', key: 'e1'}, why: {by: 'stamp'}}
    expect(SeedSchema.safeParse({...seed, weight: 4}).success).toBe(true)
    expect(SeedSchema.safeParse({...seed, weight: 0}).success).toBe(false)
    expect(SeedSchema.safeParse({...seed, weight: -4}).success).toBe(false)
    expect(SeedSchema.safeParse({...seed, weight: Number.POSITIVE_INFINITY}).success).toBe(false)
  })

  it('counts the runs a band mints and retires an identity over in whole runs', () => {
    const band = {incumbent: 0.05, margin: 0.1, retire: 3}
    expect(BandSchema.safeParse({...band, mint: 2}).success).toBe(true)
    expect(BandSchema.safeParse({...band, mint: 1.5}).success).toBe(false)
    expect(BandSchema.safeParse({...band, mint: -1}).success).toBe(false)
  })

  it('refuses a score with an unnamed term', () => {
    expect(ScoreSchema.safeParse({total: 2, terms: {overlap: 2}}).success).toBe(true)
    expect(ScoreSchema.safeParse({total: 2, terms: {'': 2}}).success).toBe(false)
  })
})
