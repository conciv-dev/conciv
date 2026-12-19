import type {Hint} from '../hints/hint.js'
import type {Ref} from './ref.js'

export type Delta = {
  readonly hint: Hint
  readonly honoured: 'honoured' | 'violated' | 'advisory'
  readonly observed: string | null
  readonly commonRegion: Ref | null
}

export type Coverage = {readonly paired: readonly Ref[]; readonly unpaired: readonly Ref[]}

export type Counts = {
  readonly much: number
  readonly noticeably: number
  readonly pins: number
  readonly other: number
}

export type Judged = {
  readonly deltas: readonly Delta[]
  readonly coverage: Coverage
  readonly compiled: boolean
  readonly settled: boolean
  readonly unrendered: readonly Ref[]
  readonly counts: {readonly current: Counts; readonly previous: Counts | null}
}
