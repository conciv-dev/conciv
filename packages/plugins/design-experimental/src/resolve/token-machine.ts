import type {DesignValue, Dialect, Resolved} from '../model/dialect.js'
import type {Machine} from '../model/machine.js'
import type {Hashed} from '../model/tree.js'

export type TokenInput = Hashed & {readonly value: DesignValue; readonly dialect: Dialect}

export type TokenOutput = Hashed & {readonly resolved: Resolved}

export type TokenMachine = Machine<TokenInput, TokenOutput>
