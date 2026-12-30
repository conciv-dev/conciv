import {Context, type Effect} from 'effect'
import type {CallerSession} from './session.js'
import type {PageRef} from '../tools/schemas.js'
import type {DesignError} from '../errors/errors.js'

export type PageWidth = {readonly width: number; readonly height: number} | null

export type PageWidths = {
  readonly read: (input: {
    readonly session: CallerSession
    readonly page: PageRef
  }) => Effect.Effect<PageWidth, DesignError>
  readonly put: (input: {
    readonly session: CallerSession
    readonly page: PageRef
    readonly size: PageWidth
  }) => Effect.Effect<PageWidth, DesignError>
}

export const PageWidths = Context.Service<PageWidths>('@conciv/plugin-design-experimental/services/PageWidths')
