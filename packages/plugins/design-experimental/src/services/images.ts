import {Context, type Effect} from 'effect'
import type {DesignError} from '../errors/errors.js'
import type {AssetName, BytesRead, ImageRef} from '../model/image.js'
import type {Revision} from '../model/mapping.js'
import type {AssetRole} from '../model/row.js'
import type {Swept} from '../model/sweep.js'
import type {PicturesHeld} from '../tools/schemas.js'

export type ImageStore = {
  readonly keep: (input: {
    readonly bytes: Uint8Array
    readonly width: number
    readonly height: number
    readonly name: AssetName
  }) => Effect.Effect<ImageRef, DesignError>
  readonly keepOnly: (input: {
    readonly run: Revision
    readonly region: string
    readonly picturedNode: string | null
    readonly roles: readonly AssetRole[]
  }) => Effect.Effect<void, DesignError>
  readonly sweep: (input: {readonly plan: boolean}) => Effect.Effect<Swept, DesignError>
  readonly bytes: (digest: string) => Effect.Effect<BytesRead, DesignError>
  readonly where: Effect.Effect<PicturesHeld, DesignError>
}

export const ImageStore = Context.Service<ImageStore>('@conciv/plugin-design-experimental/services/ImageStore')
