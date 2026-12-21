import {Context, type Effect} from 'effect'
import type {DesignError} from '../errors/errors.js'
import type {ImageRef} from '../store/images.js'

export type ImageStore = {
  readonly keep: (input: {
    readonly bytes: Uint8Array
    readonly width: number
    readonly height: number
  }) => Effect.Effect<ImageRef, DesignError>
}

export const ImageStore = Context.Service<ImageStore>('@conciv/plugin-design-experimental/services/ImageStore')
