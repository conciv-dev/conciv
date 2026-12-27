import {Context, type Effect} from 'effect'
import type {DesignError} from '../errors/errors.js'
import type {FigmaNodesDocument} from '../figma/figma-schema.js'
import type {DesignRef} from '../tools/schemas.js'

export type FigmaBrowser = {
  readonly read: (ref: DesignRef) => Effect.Effect<FigmaNodesDocument, DesignError>
}

export const FigmaBrowser = Context.Service<FigmaBrowser>('@conciv/plugin-design-experimental/services/FigmaBrowser')
