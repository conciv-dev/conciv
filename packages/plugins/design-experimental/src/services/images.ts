import {Context, type Effect} from 'effect'
import type {DesignError} from '../errors/errors.js'
import type {Revision} from '../model/mapping.js'
import type {AssetRole} from '../model/row.js'
import type {ImageRef} from '../store/images.js'
import type {SweepStopped} from '../store/sweep-machine.js'
import type {PicturesHeld} from '../tools/schemas.js'

export type AssetName =
  | {
      readonly of: 'run'
      readonly role: AssetRole
      readonly run: Revision
      readonly region: string
      readonly picturedNode: string | null
    }
  | {
      readonly of: 'export'
      readonly role: AssetRole
      readonly file: string
      readonly node: string
      readonly render: string
      readonly scale: number
    }

export type Swept = {
  readonly took: readonly string[]
  readonly bytes: number
  readonly held: number
  readonly kept: number
  readonly stopped: SweepStopped | 'a sweep was already running'
  readonly plan: boolean
}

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
  readonly where: Effect.Effect<PicturesHeld, DesignError>
}

export const ImageStore = Context.Service<ImageStore>('@conciv/plugin-design-experimental/services/ImageStore')
