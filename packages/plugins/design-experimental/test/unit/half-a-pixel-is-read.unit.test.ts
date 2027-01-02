import {describe, expect, it} from 'vitest'
import {comparePixels} from '../../src/raster/compare.js'
import type {Pixels, Rgb} from '../../src/raster/raster.js'
import {NOTHING_DIFFERED} from '../../src/check/subpixel.js'
import {MEASURED_TOLERANCES} from '../../src/pairing/tolerances.js'
import {maskedBy, whatWasCompared} from '../../src/check/pixels.js'
import {type ArtworkRegions, type Look, readImageLevels, type TextRegions} from '../../src/check/image-levels.js'

describe('a difference of half a pixel is read and named, and nothing is taken out of the comparison for it', () => {
  const SIDE = 32

  const NONE = 0

  const STEP = 1

  const CHANNELS = 4

  const OPAQUE = 255

  const ACTUAL_SIZE = 1

  const HALF_A_PIXEL = 0.5

  const ORIGIN = {x: 0, y: 0}

  const WHITE: Rgb = [255, 255, 255]

  const RULE: Rgb = [128, 128, 128]

  const SPREAD: Rgb = [192, 192, 192]

  const SNAPPED_ROW = 10

  const ROW_ABOVE = SNAPPED_ROW - STEP

  const ROW_BELOW = SNAPPED_ROW + STEP

  const TWO_ROWS = 2

  const DELTA_E_2000 = MEASURED_TOLERANCES.color.provisionalTextAndEdgeDeltaE2000

  const NO_TEXT: TextRegions = {read: 'boxes', inPicture: [], reason: 'no node of this region draws text of its own'}

  const NO_ARTWORK: ArtworkRegions = {
    read: 'candidates',
    candidates: [],
    reason: 'no node of this region draws a box of its own from an asset',
  }

  const ruled = (rows: ReadonlyMap<number, Rgb>): Pixels => {
    const data = new Uint8Array(SIDE * SIDE * CHANNELS)
    for (let y = NONE; y < SIDE; y += STEP)
      for (let x = NONE; x < SIDE; x += STEP) {
        const colour = rows.get(y) ?? WHITE
        data.set([colour[0], colour[1], colour[2], OPAQUE], (y * SIDE + x) * CHANNELS)
      }
    return {width: SIDE, height: SIDE, data}
  }

  const compared = (page: Pixels, design: Pixels) => {
    const look: Look = {
      level: 'shot',
      at: {model: 'fom', key: '1:0'},
      origin: ORIGIN,
      frames: [],
      text: NO_TEXT,
      artwork: NO_ARTWORK,
      taken: {
        took: 'rendered',
        page: {bitmap: page, scale: ACTUAL_SIZE},
        design: {bitmap: design, scale: ACTUAL_SIZE},
      },
    }
    return whatWasCompared({
      difference: comparePixels({page, design, deltaE2000: DELTA_E_2000}),
      looking: readImageLevels({looks: [look], compare: maskedBy(DELTA_E_2000), tolerances: MEASURED_TOLERANCES}),
      scale: ACTUAL_SIZE,
    })
  }

  it('says how much of the difference a half-pixel displacement accounts for where one side snapped a hairline the other spread over two rows', () => {
    const said = compared(
      ruled(new Map([[SNAPPED_ROW, RULE]])),
      ruled(
        new Map([
          [ROW_ABOVE, SPREAD],
          [SNAPPED_ROW, SPREAD],
        ]),
      ),
    )
    expect(said?.differing).toBe(TWO_ROWS * SIDE)
    expect(said?.subpixel).toMatchObject({
      read: 'displaced',
      accounted: TWO_ROWS * SIDE,
      resampled: 'page',
      by: {dx: NONE, dy: HALF_A_PIXEL},
    })
  })

  it('accounts for none of a rule the page draws a whole pixel from where the design states it', () => {
    const said = compared(ruled(new Map([[ROW_BELOW, RULE]])), ruled(new Map([[SNAPPED_ROW, RULE]])))
    expect(said?.differing).toBe(TWO_ROWS * SIDE)
    expect(said?.subpixel.read).toBe('still')
  })

  it('reads nothing where the two pictures agree, rather than reporting that no displacement was found', () => {
    const said = compared(ruled(new Map([[SNAPPED_ROW, RULE]])), ruled(new Map([[SNAPPED_ROW, RULE]])))
    expect(said?.differing).toBe(NONE)
    expect(said?.subpixel).toEqual({read: 'unread', reason: NOTHING_DIFFERED})
  })
})
