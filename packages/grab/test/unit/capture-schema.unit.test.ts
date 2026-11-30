import {describe, expect, test} from 'vitest'
import {AnchorSchema, CAPTURE_MAX_BYTES, CAPTURE_MEDIA_TYPE, CaptureSchema} from '../../src/capture/schema.js'
import {baseCapture, invalidCaptures as invalid, validCaptures as valid} from '../utils/capture-fixtures.js'

describe('the capture schema on its fixtures', () => {
  test('there are at least three of each', () => {
    expect([Object.keys(valid).length >= 3, Object.keys(invalid).length >= 3]).toEqual([true, true])
  })

  test.for(Object.entries(valid))('%s is accepted', ([, fixture]) => {
    expect(CaptureSchema.safeParse(fixture).success).toBe(true)
  })

  test.for(Object.entries(invalid))('%s is rejected', ([, fixture]) => {
    expect(CaptureSchema.safeParse(fixture).success).toBe(false)
  })
})

describe('the capture size caps', () => {
  test.for([
    ['an outline of exactly 204800 bytes', {outline: 'x'.repeat(204800)}, true],
    ['an outline of 204801 bytes', {outline: 'x'.repeat(204801)}, false],
    ['an outline whose multi-byte text passes 204800 bytes', {outline: 'é'.repeat(102401)}, false],
    ['a capture just over the whole-object cap', {title: 'x'.repeat(CAPTURE_MAX_BYTES)}, false],
  ] as const)('%s', ([, patch, accepted]) => {
    expect(CaptureSchema.safeParse({...baseCapture(), ...patch}).success).toBe(accepted)
  })

  test('pick html over 51200 bytes is rejected', () => {
    const pick = {
      anchor: {css: 'a'},
      html: 'x'.repeat(51201),
      styles: {},
      rect: {x: 0, y: 0, w: 1, h: 1},
    }
    expect(CaptureSchema.safeParse({...baseCapture(), pick}).success).toBe(false)
  })
})

describe('the anchor', () => {
  test.for([
    ['css only', {css: 'main'}, true],
    ['all fields', {css: 'main', alt: ['a', 'b', 'c'], role: 'main', text: 'x'.repeat(80), nth: 2}, true],
    ['an empty css', {css: ''}, false],
    ['a fractional nth', {css: 'main', nth: 1.5}, false],
    ['an unknown key', {css: 'main', xpath: '//main'}, false],
  ] as const)('%s', ([, anchor, accepted]) => {
    expect(AnchorSchema.safeParse(anchor).success).toBe(accepted)
  })

  test('the media type is the one the hub names', () => {
    expect(CAPTURE_MEDIA_TYPE).toBe('application/vnd.conciv.capture+json')
  })
})
