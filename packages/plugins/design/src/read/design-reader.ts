import {Context, Effect, Layer} from 'effect'
import type {EvlogError} from 'evlog'
import {designErrors} from '../errors/errors.js'
import {FigmaApi} from '../figma/figma-api.js'
import {documentVersion, type FrameInput} from '../figma/link-machine.js'
import type {Design} from '../model/design.js'
import type {Tolerances} from '../tolerances.js'
import {DesignCache} from './design-cache.js'
import {Png} from '../raster/raster.js'
import {DesignAssets} from '../assets/design-assets.js'
import {FrameReader} from './frame-reader.js'
import {ReadMachine} from './read-machine.js'

export type ReadFrame = {readonly key: string; readonly design: Design; readonly image: Uint8Array}

export interface DesignReaderShape {
  readonly read: (input: FrameInput) => Effect.Effect<ReadFrame, EvlogError>
}

export const DesignReader = Context.Service<DesignReaderShape>('@conciv/plugin-design/DesignReader')

const SCALE = 1

export const designReaderLayer = (tolerances: Tolerances) =>
  Layer.effect(DesignReader)(
    Effect.gen(function* () {
      const reader = yield* FrameReader
      const cache = yield* DesignCache
      const api = yield* FigmaApi
      const png = yield* Png
      const assets = yield* DesignAssets

      const variables = (design: Design) => {
        const source = ReadMachine.variablesSource(design)
        if (source.type === 'kept') return Effect.succeed<ReadMachine.Variables>(source)
        return api.variables(source.link).pipe(
          Effect.map((names): ReadMachine.Variables => ({type: 'named', names})),
          Effect.catch((failure) => Effect.succeed(ReadMachine.variablesFailed(failure.message))),
        )
      }

      const read = (input: FrameInput) =>
        Effect.gen(function* () {
          const frame = yield* reader.read(input, SCALE)
          const version = documentVersion(frame.document)
          const cached = yield* cache.get(frame.key)
          if (cached !== null && ReadMachine.reuseCached(cached, version))
            return {key: frame.key, design: cached.design, image: cached.image} satisfies ReadFrame
          const image = yield* frame.image
          const bitmap = yield* png.decode(image)
          const built = ReadMachine.buildDesign({
            bitmap,
            document: frame.document,
            link: frame.link,
            ref: frame.ref,
            scale: SCALE,
            tolerances,
          })
          if (built.type === 'missing') return yield* Effect.fail(designErrors.FIGMA_FRAME({detail: built.message}))
          const named = ReadMachine.nameTokens(built.design, yield* variables(built.design))
          const finished = ReadMachine.finishDesign(named)
          const placed = yield* assets.write(finished, image)
          const design = {...placed.design, warnings: [...placed.design.warnings, placed.line]}
          yield* cache.put(frame.key, {design, image})
          return {key: frame.key, design, image} satisfies ReadFrame
        })

      return {read} satisfies DesignReaderShape
    }),
  )
