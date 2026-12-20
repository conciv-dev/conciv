import {z} from 'zod'
import {BallotSchema, EdgeSchema, type Edge} from './edge.js'
import {RefSchema, type Ref} from './ref.js'
import type {Fingerprint, Identified, Tree} from './tree.js'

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

export const FingerprintsSchema = z.record(z.string().min(1), z.int().positive())

export type Fingerprints = z.infer<typeof FingerprintsSchema>

export type Mapping = {
  readonly edges: readonly Edge[]
  readonly standings: readonly StandingEntry[]
  readonly at: (node: Ref) => Standing | null
  readonly revision: number
  readonly fingerprints: Fingerprints | null
}

export const StoredMappingSchema = z.strictObject({
  edges: z.array(EdgeSchema).readonly(),
  standings: z.array(StandingEntrySchema).readonly(),
  revision: z.number().int().nonnegative(),
  fingerprints: FingerprintsSchema.nullable(),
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
    fingerprints: stored.fingerprints,
  }
}

export const persistMapping = (mapping: Mapping): StoredMapping => ({
  edges: mapping.edges,
  standings: mapping.standings,
  revision: mapping.revision,
  fingerprints: mapping.fingerprints,
})

const NONE = 0

const ONCE = 1

export type PairedSides = {
  readonly mapping: Mapping
  readonly left: Tree<Identified>
  readonly right: Tree<Identified>
}

const counted = (prints: readonly (Fingerprint | null)[]): Fingerprints => {
  const times: Record<string, number> = {}
  for (const print of prints) if (print !== null) times[print] = (times[print] ?? NONE) + ONCE
  return times
}

const printsPaired = (sides: PairedSides): readonly (Fingerprint | null)[] => [
  ...sides.mapping.standings.map((entry) => sides.left.byKey[entry.node.key]?.fingerprint ?? null),
  ...sides.mapping.edges.map((edge) => sides.right.byKey[edge.right.key]?.fingerprint ?? null),
]

export const readPairedFingerprints = (sides: PairedSides): Fingerprints | null => {
  const prints = printsPaired(sides)
  return prints.some((print) => print === null) ? null : counted(prints)
}

export const keysKnown = (sides: PairedSides): boolean =>
  sides.mapping.edges.every((edge) => sides.right.byKey[edge.right.key] !== undefined)

export const contentMoved = (sides: PairedSides): boolean => {
  const was = sides.mapping.fingerprints
  if (was === null) return true
  const now = counted(
    [...Object.values(sides.left.byKey), ...Object.values(sides.right.byKey)].map((node) => node.fingerprint),
  )
  return Object.entries(was).some(([print, times]) => (now[print] ?? NONE) < times)
}
