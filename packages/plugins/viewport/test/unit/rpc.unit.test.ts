import {describe, expect, test} from 'vitest'
import {createBrowserTabId} from '@conciv/types/chat-types'
import {SizeSchema, ViewportStateSchema} from '../../src/rpc.js'

describe('the viewport contract', () => {
  test('it takes a device size, refuses a size no device has, and takes null for off', () => {
    expect(SizeSchema.parse({width: 390, height: 844})).toEqual({width: 390, height: 844})
    for (const size of [
      {width: 0, height: 844},
      {width: -1, height: 844},
      {width: 390.5, height: 844},
      {width: 40_000, height: 844},
    ])
      expect(SizeSchema.safeParse(size).success).toBe(false)
    expect(ViewportStateSchema.parse({tabId: createBrowserTabId(), size: null, presetId: null}).size).toBeNull()
  })
})
