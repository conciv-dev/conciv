import {z} from 'zod'
import type {Ballot, Edge} from './edge.js'
import type {Ref} from './ref.js'

export const BandSchema = z
  .strictObject({
    incumbent: z.number().finite().nonnegative(),
    margin: z.number().finite().nonnegative(),
    mint: z.number().finite().nonnegative(),
    retire: z.number().finite().nonnegative(),
  })
  .refine((band) => band.mint >= band.retire, 'minting an identity costs at least what retiring one costs')

export type Band = z.infer<typeof BandSchema>

export type Standing =
  | {readonly state: 'matched'; readonly edge: Edge; readonly runs: number}
  | {readonly state: 'tentative'; readonly edge: Edge; readonly runs: number}
  | {readonly state: 'lost'; readonly was: Edge; readonly missing: number}
  | {readonly state: 'orphan'; readonly tried: readonly Ballot[]}

export type Mapping = {
  readonly edges: readonly Edge[]
  readonly at: (node: Ref) => Standing | null
  readonly revision: number
}
