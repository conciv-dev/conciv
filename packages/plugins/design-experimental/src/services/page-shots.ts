import {Context, type Effect} from 'effect'
import type {DesignError} from '../errors/errors.js'
import type {Shot} from '../model/shot.js'
import type {Deadline} from '../model/tree.js'
import type {PageRef} from '../tools/schemas.js'
import type {CallerSession} from './session.js'

export type PageShot = Shot & {readonly devicePixelRatio: number | null}

export type PageShots = {
  readonly read: (input: {
    readonly session: CallerSession
    readonly page: PageRef
    readonly key: string
    readonly scale: number | null
    readonly deadline: Deadline
  }) => Effect.Effect<PageShot, DesignError>
}

export const PageShots = Context.Service<PageShots>('@conciv/plugin-design-experimental/services/PageShots')
