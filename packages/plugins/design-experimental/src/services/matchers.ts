import {Context} from 'effect'
import type {EdgeKind} from '../model/edge.js'
import type {Matcher} from './pair.js'

export type NamedMatcher = {readonly named: string; readonly use: Matcher}

export type KindMatchers = {readonly of: (kind: EdgeKind) => NamedMatcher}

export const KindMatchers = Context.Service<KindMatchers>('@conciv/plugin-design-experimental/services/KindMatchers')
