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

export type Mapping = {
  readonly edges: readonly Edge[]
  readonly at: (node: Ref) => Standing | null
  readonly revision: number
}

export const StoredMappingSchema = z.strictObject({
  edges: z.array(EdgeSchema).readonly(),
  standings: z.array(z.strictObject({node: RefSchema, standing: StandingSchema})).readonly(),
  revision: z.number().int().nonnegative(),
})

export type StoredMapping = z.infer<typeof StoredMappingSchema>

const address = (node: Ref) => `${node.model}:${node.key}`

export const reviveMapping = (stored: StoredMapping): Mapping => {
  const standings = new Map(stored.standings.map((entry) => [address(entry.node), entry.standing]))
  return {
    edges: stored.edges,
    at: (node) => standings.get(address(node)) ?? null,
    revision: stored.revision,
  }
}

export const persistMapping = (input: {readonly mapping: Mapping; readonly nodes: readonly Ref[]}): StoredMapping => ({
  edges: input.mapping.edges,
  standings: input.nodes.flatMap((node) => {
    const standing = input.mapping.at(node)
    return standing === null ? [] : [{node, standing}]
  }),
  revision: input.mapping.revision,
})
