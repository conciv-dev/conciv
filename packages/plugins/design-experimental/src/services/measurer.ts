import {Context, type Effect} from 'effect'
import type {DesignError} from '../errors/errors.js'
import type {CssomNode, DomNode, Measured} from '../model/nodes.js'
import type {Measurement} from '../page/measurement.js'
import type {Answer, Deadline, Tree, Unserved} from '../model/tree.js'
import type {PageRef, Region} from '../tools/schemas.js'
import type {CallerSession} from './session.js'

export type DomReader = (input: {readonly root: HTMLElement}) => Tree<DomNode>

export type CssomReader = (input: {readonly element: HTMLElement}) => Tree<CssomNode>

export type Reading = Answer<readonly Measured[]> & {
  readonly unserved: readonly Unserved[]
  readonly probes: number
  readonly said: Measurement | null
}

export type Measurer = {
  readonly read: (input: {
    readonly session: CallerSession
    readonly page: PageRef
    readonly widths: readonly number[]
    readonly boundaries: readonly number[]
    readonly region: Region | null
    readonly deadline: Deadline
  }) => Effect.Effect<Reading, DesignError>
}

export const Measurer = Context.Service<Measurer>('@conciv/plugin-design-experimental/services/Measurer')
