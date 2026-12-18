import {Context} from 'effect'
import type {Coverage, Delta} from '../model/check.js'
import type {Verdict} from '../tools/schemas.js'

export type Judge = {
  readonly verdict: (input: {readonly deltas: readonly Delta[]; readonly coverage: Coverage}) => Verdict
}

export const Judge = Context.Service<Judge>('@conciv/plugin-design-experimental/services/Judge')
