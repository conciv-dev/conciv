import {Context, Effect, Layer} from 'effect'
import type {EvlogError} from 'evlog'
import {causeFrom, designErrors} from '../errors/errors.js'
import type {Bitmap} from './raster-machine.js'

export interface ImagesShape {
  readonly decode: (bytes: Uint8Array) => Effect.Effect<Bitmap, EvlogError>
  readonly resize: (bitmap: Bitmap, width: number, height: number) => Effect.Effect<Bitmap, EvlogError>
}

export const Images = Context.Service<ImagesShape>('@conciv/plugin-design/Images')

const loadPhoton = Effect.tryPromise({
  try: () => import('@silvia-odwyer/photon-node'),
  catch: (cause) => designErrors.RASTER({detail: 'the image library did not load', ...causeFrom(cause)}),
})

export const photonLayer = Layer.effect(Images)(
  Effect.gen(function* () {
    const photon = yield* Effect.cached(loadPhoton)

    const decode: ImagesShape['decode'] = (bytes) =>
      Effect.flatMap(photon, (library) =>
        Effect.try({
          try: (): Bitmap => {
            const decoded = library.PhotonImage.new_from_byteslice(bytes)
            const bitmap = {width: decoded.get_width(), height: decoded.get_height(), data: decoded.get_raw_pixels()}
            decoded.free()
            return bitmap
          },
          catch: (cause) => designErrors.RASTER({detail: 'an image could not be decoded', ...causeFrom(cause)}),
        }),
      )

    const resize: ImagesShape['resize'] = (bitmap, width, height) =>
      bitmap.width === width && bitmap.height === height
        ? Effect.succeed(bitmap)
        : Effect.flatMap(photon, (library) =>
            Effect.try({
              try: (): Bitmap => {
                const source = new library.PhotonImage(bitmap.data, bitmap.width, bitmap.height)
                const resized = library.resize(source, width, height, library.SamplingFilter.Lanczos3)
                const result = {
                  width: resized.get_width(),
                  height: resized.get_height(),
                  data: resized.get_raw_pixels(),
                }
                source.free()
                resized.free()
                return result
              },
              catch: (cause) => designErrors.RASTER({detail: 'an image could not be resized', ...causeFrom(cause)}),
            }),
          )

    return {decode, resize} satisfies ImagesShape
  }),
)
