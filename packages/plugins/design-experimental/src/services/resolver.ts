import {Context} from 'effect'
import type {DesignValue, Dialect, Resolved} from '../model/dialect.js'

export type Resolver = {
  readonly resolve: (input: {readonly value: DesignValue; readonly dialect: Dialect}) => Resolved
}

export const Resolver = Context.Service<Resolver>('@conciv/plugin-design-experimental/services/Resolver')
