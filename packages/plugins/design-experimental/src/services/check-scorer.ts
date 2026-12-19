import {Context} from 'effect'
import type {Scored} from '../model/check.js'
import type {Verdict} from '../tools/schemas.js'

export type CheckScorer = {
  readonly verdict: (input: Scored) => Verdict
}

export const CheckScorer = Context.Service<CheckScorer>('@conciv/plugin-design-experimental/services/CheckScorer')
