import {Context} from 'effect'
import type {Judged} from '../model/check.js'
import type {Verdict} from '../tools/schemas.js'

export type Judge = {
  readonly verdict: (input: Judged) => Verdict
}

export const Judge = Context.Service<Judge>('@conciv/plugin-design-experimental/services/Judge')
