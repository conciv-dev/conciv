import {describe, expect, test} from 'vitest'
import {TurnLogLineSchema} from '../../src/s01/turn-log.js'
import {invalidTurnLogLines as invalid, validTurnLogLines as valid} from '../utils/turn-log-fixtures.js'

describe('the S-01 turn log on its fixtures', () => {
  test('there are at least three of each', () => {
    expect([Object.keys(valid).length >= 3, Object.keys(invalid).length >= 3]).toEqual([true, true])
  })

  test.for(Object.entries(valid))('%s is accepted', ([, fixture]) => {
    expect(TurnLogLineSchema.safeParse(fixture).success).toBe(true)
  })

  test.for(Object.entries(invalid))('%s is rejected', ([, fixture]) => {
    expect(TurnLogLineSchema.safeParse(fixture).success).toBe(false)
  })

  test('both record kinds appear among the valid fixtures', () => {
    const kinds = new Set(
      Object.values(valid).map((fixture) => {
        const parsed = TurnLogLineSchema.safeParse(fixture)
        return parsed.success ? parsed.data.kind : 'invalid'
      }),
    )
    expect([...kinds].toSorted()).toEqual(['rebase', 'turn'])
  })
})
