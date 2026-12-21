import {Context, type Effect} from 'effect'
import type {Shot} from '../model/shot.js'
import type {Deadline, Unreached} from '../model/tree.js'
import type {DesignRef} from '../tools/schemas.js'

export type Exported = {readonly shot: Shot} | {readonly unreached: Unreached}

export type DesignShots = {
  readonly export: (input: {
    readonly ref: DesignRef
    readonly scale: number
    readonly deadline: Deadline
  }) => Effect.Effect<Exported>
}

export const DesignShots = Context.Service<DesignShots>('@conciv/plugin-design-experimental/services/DesignShots')
