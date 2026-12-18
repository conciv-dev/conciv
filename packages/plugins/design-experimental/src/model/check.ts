import type {Hint} from '../hints/hint.js'
import type {Ref} from './ref.js'

export type Delta = {readonly hint: Hint; readonly honoured: boolean; readonly observed: string | null}

export type Coverage = {readonly paired: readonly Ref[]; readonly unpaired: readonly Ref[]}
