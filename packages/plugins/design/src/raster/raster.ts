import {diff} from '@blazediff/core'
import {Context, Effect, Layer} from 'effect'
import type {EvlogError} from 'evlog'
import pixelmatch from 'pixelmatch'
import {PNG} from 'pngjs'
import {causeFrom, designErrors} from '../errors/errors.js'
import {RasterMachine, type Bitmap} from './raster-machine.js'

export interface PngShape {
  readonly decode: (bytes: Uint8Array) => Effect.Effect<Bitmap, EvlogError>
  readonly encode: (bitmap: Bitmap) => Effect.Effect<Uint8Array, EvlogError>
}

export const Png = Context.Service<PngShape>('@conciv/plugin-design/Png')

export const pngLayer = Layer.succeed(Png)({
  decode: (bytes) =>
    Effect.try({
      try: () => {
        const decoded = PNG.sync.read(Buffer.from(bytes))
        return {width: decoded.width, height: decoded.height, data: new Uint8Array(decoded.data)}
      },
      catch: (cause) => designErrors.RASTER({detail: 'the PNG could not be decoded', ...causeFrom(cause)}),
    }),
  encode: (bitmap) =>
    Effect.try({
      try: () => {
        const encoded = new PNG({width: bitmap.width, height: bitmap.height, filterType: 1})
        encoded.data = Buffer.from(bitmap.data)
        return new Uint8Array(PNG.sync.write(encoded, {filterType: 1}))
      },
      catch: (cause) => designErrors.RASTER({detail: 'the PNG could not be encoded', ...causeFrom(cause)}),
    }),
})

export type Compared = {readonly mismatch: number; readonly mask: Uint8Array}

export interface PixelDiffShape {
  readonly compare: (a: Bitmap, b: Bitmap) => Effect.Effect<Compared, EvlogError>
}

export const PixelScore = Context.Service<PixelDiffShape>('@conciv/plugin-design/PixelScore')

export const PixelMasks = Context.Service<PixelDiffShape>('@conciv/plugin-design/PixelMasks')

type Differ = (
  a: Uint8Array,
  b: Uint8Array,
  output: Uint8Array,
  width: number,
  height: number,
  options: {readonly threshold: number; readonly includeAA: boolean; readonly diffMask: boolean},
) => number

function makeDiff(differ: Differ, threshold: number): PixelDiffShape {
  return {
    compare: (one, two) =>
      Effect.try({
        try: () => {
          const {a, b} = RasterMachine.shared(one, two)
          const output = new Uint8Array(a.data.length)
          const count = differ(a.data, b.data, output, a.width, a.height, {threshold, includeAA: false, diffMask: true})
          const total = a.width * a.height
          return {mismatch: total === 0 ? 0 : count / total, mask: RasterMachine.diffMask(output, a.width, a.height)}
        },
        catch: (cause) => designErrors.RASTER({detail: 'the images could not be compared', ...causeFrom(cause)}),
      }),
  }
}

export const blazediff = (threshold: number) =>
  makeDiff((a, b, output, w, h, options) => diff(a, b, output, w, h, options), threshold)

export const pixelmatchDiff = (threshold: number) =>
  makeDiff((a, b, output, w, h, options) => pixelmatch(a, b, output, w, h, options), threshold)

export const pixelLayers = (threshold: number) =>
  Layer.mergeAll(
    Layer.succeed(PixelScore)(blazediff(threshold)),
    Layer.succeed(PixelMasks)(pixelmatchDiff(threshold)),
    pngLayer,
  )
