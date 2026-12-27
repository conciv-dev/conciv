import {describe, expect, test} from 'vitest'
import {evlogLog} from '@internal/log'
import {ownedInvalidate} from '../../src/lib/navigate.js'

describe('a move that fails', () => {
  test('settles instead of rejecting, and says which action could not reach its address', async () => {
    const lines: {level: string; fields: Record<string, unknown>}[] = []
    const refused = new Error('the address was refused')
    const log = evlogLog((level, fields) => lines.push({level, fields}))

    const invalidate = ownedInvalidate(() => Promise.reject(refused), {log, action: 'probe'})

    await expect(invalidate()).resolves.toBeUndefined()
    expect(lines).toEqual([
      {
        level: 'error',
        fields: {
          message: 'the widget could not reach its address',
          action: 'probe',
          plugin: undefined,
          error: refused,
        },
      },
    ])

    await expect(ownedInvalidate(() => Promise.resolve(), {log, action: 'probe'})()).resolves.toBeUndefined()
    expect(lines).toHaveLength(1)
  })
})
