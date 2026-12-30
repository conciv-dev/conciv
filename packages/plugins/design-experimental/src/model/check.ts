import {z} from 'zod'
import type {Ref} from './ref.js'
import type {Edge} from './edge.js'
import type {Hint} from '../hints/hint.js'

export const StandsSchema = z.enum(['confident', 'unconfident', 'tentative', 'covered', 'outscored'])

export type Stands = z.infer<typeof StandsSchema>

export type Address =
  | {readonly names: 'node'; readonly node: Ref}
  | {readonly names: 'unit'; readonly node: Ref; readonly unit: Ref; readonly members: readonly Ref[]}
  | {readonly names: 'unread'; readonly node: Ref}

export type Delta = {
  readonly pair: Edge
  readonly address: Address
  readonly hint: Hint
  readonly stands: Stands
  readonly honoured: 'honoured' | 'violated' | 'advisory'
  readonly observed: string | null
  readonly statedPx?: number
  readonly commonRegion: Ref | null
  readonly expectedByChance: number
}

type Pair = {readonly design: Ref; readonly page: Ref}

export type Coverage = {
  readonly paired: readonly Edge[]
  readonly missing: readonly Ref[]
  readonly tentative: readonly Pair[]
  readonly lost: readonly Pair[]
}

export type Counts = {
  readonly much: number
  readonly noticeably: number
  readonly other: number
}

export type Scored = {
  readonly deltas: readonly Delta[]
  readonly coverage: Coverage
  readonly settled: boolean
  readonly readings: number
  readonly unrendered: readonly Ref[]
  readonly counts: Counts
}
