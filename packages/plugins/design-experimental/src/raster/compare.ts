import pixelmatch from 'pixelmatch'
import {CHANNELS, type Pixels} from './raster.js'

export type Difference = {
  readonly differing: number
  readonly compared: number
  readonly share: number
  readonly mask: Pixels
}

const MAX_SQUARED_YIQ_DISTANCE = 35_215

const SQUARED_YIQ_PER_NEUTRAL_LEVEL = 0.5053

const SRGB_LEVELS_PER_DELTA_E2000_AT_MID_GREY = 2.7

const NEUTRAL_LEVELS_AT_FULL_THRESHOLD = Math.sqrt(MAX_SQUARED_YIQ_DISTANCE / SQUARED_YIQ_PER_NEUTRAL_LEVEL)

export const perceptualThreshold = (deltaE2000: number): number =>
  (deltaE2000 * SRGB_LEVELS_PER_DELTA_E2000_AT_MID_GREY) / NEUTRAL_LEVELS_AT_FULL_THRESHOLD

export const comparePixels = (input: {
  readonly page: Pixels
  readonly design: Pixels
  readonly deltaE2000: number
}): Difference | null => {
  const {page, design} = input
  if (page.width !== design.width || page.height !== design.height) return null
  const compared = page.width * page.height
  const mask: Pixels = {width: page.width, height: page.height, data: new Uint8Array(compared * CHANNELS)}
  if (compared === 0) return {differing: 0, compared, share: 0, mask}
  const differing = pixelmatch(page.data, design.data, mask.data, page.width, page.height, {
    threshold: perceptualThreshold(input.deltaE2000),
    includeAA: false,
    diffMask: true,
  })
  return {differing, compared, share: differing / compared, mask}
}
