import {describe, expect, it} from 'vitest'
import {maskedBy} from '../../src/check/pixels.js'
import {MEASURED_TOLERANCES} from '../../src/pairing/tolerances.js'
import {FILL, INK, WHITE, flat, painted} from '../utils/raster-fixture.js'

describe('the mask the pixel pass hands the levels', () => {
  const SIDE = 8

  const DIFFERS = 1

  const NONE = 0

  const SPOT = {x: 2, y: 3, w: 2, h: 2}

  const compare = maskedBy(MEASURED_TOLERANCES.color.provisionalTextAndEdgeDeltaE2000)

  const counted = (differs: Uint8Array): number => differs.reduce((total, pixel) => total + pixel, NONE)

  it('marks nothing when the page and the design carry the same pixels', () => {
    const mask = compare(flat({side: SIDE, colour: WHITE}), flat({side: SIDE, colour: WHITE}))
    expect({width: mask.width, height: mask.height}).toEqual({width: SIDE, height: SIDE})
    expect(counted(mask.differs)).toBe(NONE)
  })

  it('marks every pixel of a patch the design does not paint', () => {
    const mask = compare(painted({side: SIDE, ground: WHITE, box: SPOT, ink: INK}), flat({side: SIDE, colour: WHITE}))
    expect(counted(mask.differs)).toBe(SPOT.w * SPOT.h)
    expect(mask.differs[(SPOT.y * SIDE + SPOT.x) | NONE]).toBe(DIFFERS)
  })

  it('covers the square the two sides share when they are not the same size, and marks every pixel of it the design does not paint', () => {
    const mask = compare(flat({side: SIDE, colour: FILL}), flat({side: SIDE + DIFFERS, colour: WHITE}))
    expect({width: mask.width, height: mask.height}).toEqual({width: SIDE, height: SIDE})
    expect(counted(mask.differs)).toBe(SIDE * SIDE)
  })
})
