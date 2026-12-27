import {Context} from 'effect'
import type {KindMatchers as Matchers} from '../model/pairing.js'

export const KindMatchers = Context.Service<Matchers>('@conciv/plugin-design-experimental/services/KindMatchers')
