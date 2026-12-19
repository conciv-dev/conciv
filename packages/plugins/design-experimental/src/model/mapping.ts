import {z} from 'zod'
import {BallotSchema, EdgeSchema, type Edge} from './edge.js'
import {RefSchema, type Ref} from './ref.js'

const RunsSchema = z.number().int().nonnegative()

export const BandSchema = z.strictObject({
  incumbent: z.number().finite().nonnegative(),
  margin: z.number().finite().nonnegative(),
  mint: RunsSchema,
  retire: RunsSchema,
})

export type Band = z.infer<typeof BandSchema>

export const StandingSchema = z.discriminatedUnion('state', [
  z.strictObject({state: z.literal('matched'), edge: EdgeSchema, runs: RunsSchema}),
  z.strictObject({state: z.literal('tentative'), edge: EdgeSchema, runs: RunsSchema}),
  z.strictObject({state: z.literal('lost'), was: EdgeSchema, missing: RunsSchema}),
  z.strictObject({state: z.literal('orphan'), tried: z.array(BallotSchema)}),
])

export type Standing = z.infer<typeof StandingSchema>

export const StandingEntrySchema = z.strictObject({node: RefSchema, standing: StandingSchema})

export type StandingEntry = z.infer<typeof StandingEntrySchema>

export type Mapping = {
  readonly edges: readonly Edge[]
  readonly standings: readonly StandingEntry[]
  readonly at: (node: Ref) => Standing | null
  readonly revision: number
}

export const StoredMappingSchema = z.strictObject({
  edges: z.array(EdgeSchema).readonly(),
  standings: z.array(StandingEntrySchema).readonly(),
  revision: z.number().int().nonnegative(),
})

export type StoredMapping = z.infer<typeof StoredMappingSchema>

const address = (node: Ref) => `${node.model}:${node.key}`

export const reviveMapping = (stored: StoredMapping): Mapping => {
  const byAddress = new Map(stored.standings.map((entry) => [address(entry.node), entry.standing]))
  return {
    edges: stored.edges,
    standings: stored.standings,
    at: (node) => byAddress.get(address(node)) ?? null,
    revision: stored.revision,
  }
}

export const persistMapping = (mapping: Mapping): StoredMapping => ({
  edges: mapping.edges,
  standings: mapping.standings,
  revision: mapping.revision,
})
