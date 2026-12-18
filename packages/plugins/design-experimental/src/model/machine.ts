import type {Hashed} from './tree.js'

export type Machine<In extends Hashed, Out extends Hashed> = (input: In, previous: Out | null) => Out
