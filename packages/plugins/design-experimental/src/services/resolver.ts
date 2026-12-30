import {Context} from 'effect'
import type {Size} from '../model/geometry.js'
import type {CssomNode} from '../model/nodes.js'
import type {Unit} from '../resolve/unit-fit.js'
import type {DesignNaming} from '../model/rung.js'
import type {DesignValue, Dialect, Resolved} from '../model/dialect.js'

export type Resolver = {
  readonly resolve: (input: {
    readonly value: DesignValue
    readonly dialect: Dialect
    readonly unit: Unit | null
    readonly element: CssomNode | null
    readonly named?: DesignNaming | null
    readonly box?: Size | null
  }) => Resolved
}

export const Resolver = Context.Service<Resolver>('@conciv/plugin-design-experimental/services/Resolver')
