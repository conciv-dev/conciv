import {Context, Effect, FileSystem, Layer, Path, Schema} from 'effect'
import type {EvlogError} from 'evlog'
import type {Context as PluginContext} from '@conciv/backend-plugin-api/effect/plugin'
import {designErrors} from '../errors/errors.js'
import {Design} from '../model/design.js'
import {Log} from '@conciv/backend-plugin-api/effect'

const Cached = Schema.fromJsonString(Schema.Struct({design: Design, image: Schema.String}))

export type CachedFrame = {readonly design: Design; readonly image: Uint8Array}

export interface DesignCacheShape {
  readonly get: (key: string) => Effect.Effect<CachedFrame | null, EvlogError>
  readonly version: (designId: string) => Effect.Effect<CachedFrame | null, EvlogError>
  readonly put: (key: string, frame: CachedFrame) => Effect.Effect<void, EvlogError>
  readonly image: (design: Design) => Effect.Effect<Uint8Array, EvlogError>
}

export const DesignCache = Context.Service<DesignCacheShape>('@conciv/plugin-design/DesignCache')

export const designCacheLayer = (storage: Pick<PluginContext['storage'], 'get' | 'set' | 'directory'>) =>
  Layer.effect(DesignCache)(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const folder = path.join(storage.directory, 'frames')
      const imagePath = (design: Design) => path.join(folder, `${design.id}.png`)

      const image = (design: Design) =>
        fs
          .readFile(imagePath(design))
          .pipe(
            Effect.mapError((cause) =>
              designErrors.UNREADABLE({file: imagePath(design), detail: cause.message, cause}),
            ),
          )

      const load = (entry: string) =>
        Effect.gen(function* () {
          const stored = yield* storage.get(entry)
          if (typeof stored !== 'string') return null
          const decoded = yield* Schema.decodeUnknownEffect(Cached)(stored).pipe(
            Effect.catch((cause) =>
              Effect.as(Log.warn('a design cache entry does not decode, read again', {entry, cause}), null),
            ),
          )
          if (decoded === null) return null
          const bytes = yield* fs
            .readFile(decoded.image)
            .pipe(
              Effect.catch((cause) =>
                Effect.as(
                  Log.warn('a design cache image is unreadable, read again', {image: decoded.image, cause}),
                  null,
                ),
              ),
            )
          if (bytes === null) return null
          return {design: decoded.design, image: bytes} satisfies CachedFrame
        })

      const put = (key: string, frame: CachedFrame) =>
        Effect.gen(function* () {
          const file = imagePath(frame.design)
          yield* fs.makeDirectory(folder, {recursive: true}).pipe(
            Effect.andThen(fs.writeFile(file, frame.image)),
            Effect.mapError((cause) => designErrors.UNWRITABLE({file, detail: cause.message, cause})),
          )
          const encoded = yield* Schema.encodeEffect(Cached)({design: frame.design, image: file}).pipe(
            Effect.mapError((cause) => designErrors.STORE({detail: cause.message, cause})),
          )
          yield* storage.set(`frames/${key}`, encoded)
          yield* storage.set(`designs/${frame.design.id}`, encoded)
        })

      const get = (key: string) => load(`frames/${key}`)
      const version = (designId: string) => load(`designs/${designId}`)

      return {get, version, put, image} satisfies DesignCacheShape
    }),
  )
