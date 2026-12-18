import {Context, type Effect} from 'effect'
import type {DesignError} from '../errors/errors.js'

export type SourceMap = {readonly version: number; readonly mappings: string}

export type Stamper = {
  readonly transform: (input: {
    readonly code: string
    readonly file: string
    readonly root: string
  }) => Effect.Effect<{readonly code: string; readonly map: SourceMap} | null, DesignError>
}

export const Stamper = Context.Service<Stamper>('@conciv/plugin-design-experimental/services/Stamper')
