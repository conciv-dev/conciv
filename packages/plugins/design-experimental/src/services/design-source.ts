import {Context, type Effect} from 'effect'
import type {DesignError} from '../errors/errors.js'
import type {FomNode} from '../model/nodes.js'
import type {Tree} from '../model/tree.js'
import type {DesignRef} from '../tools/schemas.js'

export type DesignSource = {
  readonly read: (input: {readonly ref: DesignRef}) => Effect.Effect<Tree<FomNode>, DesignError>
}

export const DesignSource = Context.Service<DesignSource>('@conciv/plugin-design-experimental/services/DesignSource')
