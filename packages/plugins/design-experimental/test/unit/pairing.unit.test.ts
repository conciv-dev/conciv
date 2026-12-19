import {describe, expect, it} from 'vitest'
import {ScoreSchema} from '../../src/model/edge.js'
import {BandSchema} from '../../src/model/mapping.js'
import {SeedSchema} from '../../src/model/seed.js'

describe('the pairing inputs', () => {
  it('weighs a seed in range, counts a band in whole runs, and names every term it scores by', () => {
    const seed = {left: {model: 'fom', key: 'n1'}, right: {model: 'dom', key: 'e1'}, why: {by: 'stamp'}}
    expect(SeedSchema.safeParse({...seed, weight: 4}).success).toBe(true)
    expect(SeedSchema.safeParse({...seed, weight: 0}).success).toBe(false)
    expect(SeedSchema.safeParse({...seed, weight: -4}).success).toBe(false)
    expect(SeedSchema.safeParse({...seed, weight: Number.POSITIVE_INFINITY}).success).toBe(false)

    const band = {incumbent: 0.05, margin: 0.1, retire: 3}
    expect(BandSchema.safeParse({...band, mint: 2}).success).toBe(true)
    expect(BandSchema.safeParse({...band, mint: 1.5}).success).toBe(false)
    expect(BandSchema.safeParse({...band, mint: -1}).success).toBe(false)

    expect(ScoreSchema.safeParse({total: 2, terms: {overlap: 2}}).success).toBe(true)
    expect(ScoreSchema.safeParse({total: 2, terms: {'': 2}}).success).toBe(false)
  })
})
