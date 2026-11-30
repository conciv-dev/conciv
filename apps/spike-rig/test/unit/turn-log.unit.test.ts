import {describe, expect, test} from 'vitest'
import {TurnLogLineSchema} from '../../src/s01/turn-log.js'
import {invalidTurnLogLines, validTurnLogLines} from '../utils/turn-log-fixtures.js'

describe('the S-01 turn log', () => {
  test.for([
    ...Object.entries(validTurnLogLines).map(([name, fixture]) => [name, fixture, true] as const),
    ...Object.entries(invalidTurnLogLines).map(([name, fixture]) => [name, fixture, false] as const),
  ])('the fixture %s', ([, fixture, accepted]) => {
    expect(TurnLogLineSchema.safeParse(fixture).success).toBe(accepted)
  })

  test('both record kinds appear among the valid fixtures', () => {
    const kinds = new Set(
      Object.values(validTurnLogLines).map((fixture) => {
        const parsed = TurnLogLineSchema.safeParse(fixture)
        return parsed.success ? parsed.data.kind : 'invalid'
      }),
    )
    expect([...kinds].toSorted()).toEqual(['rebase', 'turn'])
  })
})
