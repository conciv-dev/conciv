import {describe, expect, test} from 'vitest'
import {CAPTURE_MAX_BYTES, CaptureSchema} from '../../src/capture/schema.js'
import {baseCapture, invalidCaptures, validCaptures} from '../utils/capture-fixtures.js'

describe('the capture schema', () => {
  test.for([
    ...Object.entries(validCaptures).map(([name, fixture]) => [name, fixture, true] as const),
    ...Object.entries(invalidCaptures).map(([name, fixture]) => [name, fixture, false] as const),
  ])('the fixture %s', ([, fixture, accepted]) => {
    expect(CaptureSchema.safeParse(fixture).success).toBe(accepted)
  })

  test.for([
    ['an outline of exactly 204800 bytes', {outline: 'x'.repeat(204800)}, true],
    ['an outline of 204801 bytes', {outline: 'x'.repeat(204801)}, false],
    ['an outline whose multi-byte text passes 204800 bytes', {outline: 'é'.repeat(102401)}, false],
    ['a capture just over the whole-object cap', {title: 'x'.repeat(CAPTURE_MAX_BYTES)}, false],
  ] as const)('the size cap: %s', ([, patch, accepted]) => {
    expect(CaptureSchema.safeParse({...baseCapture(), ...patch}).success).toBe(accepted)
  })
})
