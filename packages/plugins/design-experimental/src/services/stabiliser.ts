import {Context, type Effect} from 'effect'
import type {DesignError} from '../errors/errors.js'
import type {Edge} from '../model/edge.js'
import type {Band, Mapping} from '../model/mapping.js'
import type {Refusal} from './solver.js'

export type Stabiliser = (input: {
  readonly fresh: readonly Edge[]
  readonly refused: readonly Refusal[]
  readonly previous: Mapping | null
  readonly band: Band
}) => Effect.Effect<Mapping, DesignError>

export const Stabiliser = Context.Service<Stabiliser>('@conciv/plugin-design-experimental/services/Stabiliser')
