import type {DesignValue, Dialect, Resolved} from '../model/dialect.js'
import type {Machine} from '../model/machine.js'
import type {Hashed} from '../model/tree.js'
import type {Unit} from './unit-fit.js'

export type TokenInput = Hashed & {
  readonly value: DesignValue
  readonly dialect: Dialect
  readonly unit: Unit | null
}

export type TokenOutput = Hashed & {readonly resolved: Resolved}

export type TokenMachine = Machine<TokenInput, TokenOutput>
