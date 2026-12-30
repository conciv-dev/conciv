import pixelmatch from 'pixelmatch'
import type {Box} from '../model/geometry.js'
import {CHANNELS, createRaster, type Pixels} from './raster.js'

export type Uncompared = {
  readonly pixels: number
  readonly rows: number
  readonly columns: number
}

export type Outside =
  | {readonly left: 'nothing'}
  | {readonly left: 'out'; readonly page: Uncompared; readonly design: Uncompared}

export type Difference = {
  readonly differing: number
  readonly compared: number
  readonly share: number
  readonly region: Box
  readonly outside: Outside
  readonly mask: Pixels
}

const NOTHING = 0

const MAX_SQUARED_YIQ_DISTANCE = 35_215

const SQUARED_YIQ_PER_NEUTRAL_LEVEL = 0.5053

const SRGB_LEVELS_PER_DELTA_E2000_AT_MID_GREY = 2.7

const NEUTRAL_LEVELS_AT_FULL_THRESHOLD = Math.sqrt(MAX_SQUARED_YIQ_DISTANCE / SQUARED_YIQ_PER_NEUTRAL_LEVEL)

const perceptualThreshold = (deltaE2000: number): number =>
  (deltaE2000 * SRGB_LEVELS_PER_DELTA_E2000_AT_MID_GREY) / NEUTRAL_LEVELS_AT_FULL_THRESHOLD

export const overlapFromTheCorner = (input: {
  readonly page: {readonly width: number; readonly height: number}
  readonly design: {readonly width: number; readonly height: number}
}): Box | null => {
  const w = Math.min(input.page.width, input.design.width)
  const h = Math.min(input.page.height, input.design.height)
  return w <= NOTHING || h <= NOTHING ? null : {x: NOTHING, y: NOTHING, w, h}
}

const withinRegion = (pixels: Pixels, region: Box): Pixels =>
  pixels.width === region.w && pixels.height === region.h ? pixels : createRaster(pixels).crop(region)

const beyondRegion = (pixels: Pixels, region: Box): Uncompared => ({
  pixels: pixels.width * pixels.height - region.w * region.h,
  rows: pixels.height - region.h,
  columns: pixels.width - region.w,
})

const whatFellOutside = (input: {readonly page: Pixels; readonly design: Pixels; readonly region: Box}): Outside => {
  const page = beyondRegion(input.page, input.region)
  const design = beyondRegion(input.design, input.region)
  return page.pixels === NOTHING && design.pixels === NOTHING ? {left: 'nothing'} : {left: 'out', page, design}
}

export const comparePixels = (input: {
  readonly page: Pixels
  readonly design: Pixels
  readonly deltaE2000: number
}): Difference | null => {
  const {page, design} = input
  const region = overlapFromTheCorner({page, design})
  if (region === null) return null
  const compared = region.w * region.h
  const mask: Pixels = {width: region.w, height: region.h, data: new Uint8Array(compared * CHANNELS)}
  const differing = pixelmatch(
    withinRegion(page, region).data,
    withinRegion(design, region).data,
    mask.data,
    region.w,
    region.h,
    {threshold: perceptualThreshold(input.deltaE2000), includeAA: false, diffMask: true},
  )
  return {
    differing,
    compared,
    share: differing / compared,
    region,
    outside: whatFellOutside({page, design, region}),
    mask,
  }
}
