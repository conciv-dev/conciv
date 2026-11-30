import {describe, expect, test} from 'vitest'
import {
  invalidToolFixtures as invalid,
  toolSchemas as schemas,
  validToolFixtures as valid,
} from '../utils/contract-fixtures.js'

describe('the variant tool contracts on their fixtures', () => {
  test('there are at least three of each', () => {
    expect([Object.keys(valid).length >= 3, Object.keys(invalid).length >= 3]).toEqual([true, true])
  })

  test.for(Object.entries(valid))('%s is accepted', ([, fixture]) => {
    expect(schemas[fixture.schema].safeParse(fixture.value).success).toBe(true)
  })

  test.for(Object.entries(invalid))('%s is rejected', ([, fixture]) => {
    expect(schemas[fixture.schema].safeParse(fixture.value).success).toBe(false)
  })

  test('all six schemas are exercised by a valid fixture', () => {
    const covered = new Set(Object.values(valid).map((fixture) => fixture.schema))
    expect([...covered].toSorted()).toEqual(Object.keys(schemas).toSorted())
  })
})
