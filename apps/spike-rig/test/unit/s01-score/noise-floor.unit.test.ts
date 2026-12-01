import {describe, expect, test} from 'vitest'
import {openRenderer} from '../../../src/s01/score/render.js'
import {RANDOM_PAINT, readNoiseFloor} from '../../utils/s01-score/noise-floor.js'

describe('the S-01 (d) noise floor', () => {
  test('reads the noise floor from the probe render, not from a copy of the unmodified render', async () => {
    expect(await readNoiseFloor(0)).toBe(0)
    expect(await readNoiseFloor(40)).toBeGreaterThan(0)
  })

  test('takes every probe render afresh, so a page that paints differently each time is not memoised', async () => {
    const renderer = await openRenderer()
    try {
      const rendered = await renderer.render(RANDOM_PAINT, undefined)
      const first = await renderer.probe(RANDOM_PAINT)
      const second = await renderer.probe(RANDOM_PAINT)
      expect(Buffer.compare(rendered, first)).not.toBe(0)
      expect(Buffer.compare(first, second)).not.toBe(0)
    } finally {
      await renderer.close()
    }
  })
})
