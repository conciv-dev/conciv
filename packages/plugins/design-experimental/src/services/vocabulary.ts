import {Context, type Effect} from 'effect'
import type {DesignError} from '../errors/errors.js'
import type {Dialect} from '../model/dialect.js'
import type {CssomNode} from '../model/nodes.js'
import type {DeclaredBreakpoints} from '../vocabulary/declared-breakpoints.js'

export type Vocabulary = {
  readonly spoken: () => Effect.Effect<Dialect, DesignError>
  readonly spokenAt: (input: {readonly nodes: readonly CssomNode[]}) => Effect.Effect<Dialect, DesignError>
  readonly boundaries: () => Effect.Effect<DeclaredBreakpoints, DesignError>
}

export const Vocabulary = Context.Service<Vocabulary>('@conciv/plugin-design-experimental/services/Vocabulary')
