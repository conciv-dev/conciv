import {Context, type Effect} from 'effect'
import type {DesignError} from '../errors/errors.js'
import type {SrcNode} from '../model/nodes.js'
import type {Fingerprint, Tree} from '../model/tree.js'

export type Catalog = {
  readonly at: (fingerprint: Fingerprint) => Effect.Effect<Tree<SrcNode>, DesignError>
}

export const Catalog = Context.Service<Catalog>('@conciv/plugin-design-experimental/services/Catalog')
