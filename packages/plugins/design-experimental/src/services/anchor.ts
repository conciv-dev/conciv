import {Context} from 'effect'
import type {Bundle, Found} from '../model/anchor.js'
import type {AnyNode} from '../model/nodes.js'
import type {Tree} from '../model/tree.js'

export type Anchor = {
  readonly find: (input: {readonly bundle: Bundle; readonly tree: Tree<AnyNode>}) => Found
}

export const Anchor = Context.Service<Anchor>('@conciv/plugin-design-experimental/services/Anchor')
