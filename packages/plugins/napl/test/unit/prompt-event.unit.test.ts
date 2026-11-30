import {describe, expect, test} from 'vitest'
import {PromptEventCaptureSchema} from '../../src/contracts/prompt-event.js'
import {invalidPromptEvents as invalid, validPromptEvents as valid} from '../utils/contract-fixtures.js'

describe('the prompt event on its fixtures', () => {
  test('there are at least three of each', () => {
    expect([Object.keys(valid).length >= 3, Object.keys(invalid).length >= 3]).toEqual([true, true])
  })

  test.for(Object.entries(valid))('%s is accepted', ([, fixture]) => {
    expect(PromptEventCaptureSchema.safeParse(fixture).success).toBe(true)
  })

  test.for(Object.entries(invalid))('%s is rejected', ([, fixture]) => {
    expect(PromptEventCaptureSchema.safeParse(fixture).success).toBe(false)
  })

  test.for([
    ['text of exactly 8192 bytes', 'x'.repeat(8192), true],
    ['text of 8193 bytes', 'x'.repeat(8193), false],
    ['multi-byte text over 8192 bytes', 'é'.repeat(4097), false],
  ] as const)('%s', ([, text, accepted]) => {
    const [first] = Object.values(valid)
    expect(PromptEventCaptureSchema.safeParse({...(first as object), text}).success).toBe(accepted)
  })
})
