import {describe, expect, test} from 'vitest'
import {invalidToolFixtures, toolSchemas, validToolFixtures} from '../utils/contract-fixtures.js'

describe('the napl tool contracts', () => {
  test.for([
    ...Object.entries(validToolFixtures).map(([name, fixture]) => [name, fixture, true] as const),
    ...Object.entries(invalidToolFixtures).map(([name, fixture]) => [name, fixture, false] as const),
  ])('the fixture %s', ([, fixture, accepted]) => {
    expect(toolSchemas[fixture.schema].safeParse(fixture.value).success).toBe(accepted)
  })

  test('all four tool schemas are exercised by a valid fixture', () => {
    const covered = new Set(Object.values(validToolFixtures).map((fixture) => fixture.schema))
    expect([...covered].toSorted()).toEqual(Object.keys(toolSchemas).toSorted())
  })
})
