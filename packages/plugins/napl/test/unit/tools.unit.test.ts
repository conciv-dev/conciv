import {describe, expect, test} from 'vitest'
import {AttributionClaimSchema} from '../../src/contracts/tools.js'
import {
  invalidToolFixtures as invalid,
  toolSchemas as schemas,
  validToolFixtures as valid,
} from '../utils/contract-fixtures.js'

describe('the napl tool contracts on their fixtures', () => {
  test('there are at least three of each', () => {
    expect([Object.keys(valid).length >= 3, Object.keys(invalid).length >= 3]).toEqual([true, true])
  })

  test.for(Object.entries(valid))('%s is accepted', ([, fixture]) => {
    expect(schemas[fixture.schema].safeParse(fixture.value).success).toBe(true)
  })

  test.for(Object.entries(invalid))('%s is rejected', ([, fixture]) => {
    expect(schemas[fixture.schema].safeParse(fixture.value).success).toBe(false)
  })

  test('all four tool schemas are exercised by a valid fixture', () => {
    const covered = new Set(Object.values(valid).map((fixture) => fixture.schema))
    expect([...covered].toSorted()).toEqual(Object.keys(schemas).toSorted())
  })
})

describe('the attribution claim', () => {
  test.for([
    ['a one-line claim', {}, true],
    ['a note', {note: 'why'}, true],
    ['an unknown key', {extra: 1}, false],
    ['an empty file', {file: ''}, false],
    ['a three-number pair', {lines: [1, 2, 3]}, false],
  ] as const)('%s', ([, patch, accepted]) => {
    const claim = {promptLines: [1, 1], file: 'src/overlay.ts', lines: [1, 1], direction: 'prompt_to_code', ...patch}
    expect(AttributionClaimSchema.safeParse(claim).success).toBe(accepted)
  })
})
