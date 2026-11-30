import {describe, expect, test} from 'vitest'
import {PromptEventCaptureSchema} from '../../src/contracts/prompt-event.js'
import {invalidPromptEvents, validPromptEvents} from '../utils/contract-fixtures.js'

describe('the prompt event', () => {
  test.for([
    ...Object.entries(validPromptEvents).map(([name, fixture]) => [name, fixture, true] as const),
    ...Object.entries(invalidPromptEvents).map(([name, fixture]) => [name, fixture, false] as const),
  ])('the fixture %s', ([, fixture, accepted]) => {
    expect(PromptEventCaptureSchema.safeParse(fixture).success).toBe(accepted)
  })

  test.for([
    ['text of exactly 8192 bytes', 'x'.repeat(8192), true],
    ['text of 8193 bytes', 'x'.repeat(8193), false],
    ['multi-byte text over 8192 bytes', 'é'.repeat(4097), false],
  ] as const)('the size cap: %s', ([, text, accepted]) => {
    const [first] = Object.values(validPromptEvents)
    expect(PromptEventCaptureSchema.safeParse({...(first as object), text}).success).toBe(accepted)
  })
})
