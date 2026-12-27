import {z} from 'zod'
import {describe, expect, it} from 'vitest'
import {UNSTATED_BEFORE_ANY_INTERVAL_SAYS_SO, WholeCssomSchema, WholeDomSchema} from '../../src/page/measurement.js'

describe('the whole shape a stated interval is read against', () => {
  const WHERE_A_DEFAULT_BELONGS =
    'a default on this field survives WholeDomSchema.partial(), so a later interval silent about it parses with the default present and the merge in wholeDom overwrites what an earlier interval stated: drop the default here and put the value in UNSTATED_BEFORE_ANY_INTERVAL_SAYS_SO, which seeds the merge only where nothing was stated before'

  const injectsAValue = (field: unknown): boolean =>
    field instanceof z.ZodDefault || field instanceof z.ZodPrefault || field instanceof z.ZodCatch

  const forcing = (shape: z.ZodRawShape): readonly string[] =>
    Object.entries(shape).flatMap(([name, field]) => (injectsAValue(field) ? [name] : []))

  it('declares no field that puts a value in when a row says nothing, because partial does not suppress one and the merge cannot tell such a value from a statement', () => {
    expect(forcing(WholeDomSchema.shape), WHERE_A_DEFAULT_BELONGS).toEqual([])
    expect(forcing(WholeCssomSchema.shape), WHERE_A_DEFAULT_BELONGS).toEqual([])
    expect(
      Object.keys(UNSTATED_BEFORE_ANY_INTERVAL_SAYS_SO).every((name) => name in WholeDomSchema.shape),
      'everything the merge seeds is a field of the whole shape, so the seed cannot drift away from it',
    ).toBe(true)
  })
})
