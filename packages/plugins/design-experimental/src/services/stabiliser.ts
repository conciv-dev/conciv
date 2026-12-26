import {Context, type Effect} from 'effect'
import type {DesignError} from '../errors/errors.js'
import type {Edge, EdgeKind} from '../model/edge.js'
import type {Band, Mapping, Revision} from '../model/mapping.js'
import type {Inverts, Refusal} from './solver.js'

export type Stabiliser = (input: {
  readonly kind: EdgeKind
  readonly fresh: readonly Edge[]
  readonly refused: readonly Refusal[]
  readonly previous: Mapping | null
  readonly band: Band
  readonly revision: Revision
  readonly inverts: Inverts
}) => Effect.Effect<Mapping, DesignError>

export const Stabiliser = Context.Service<Stabiliser>('@conciv/plugin-design-experimental/services/Stabiliser')
