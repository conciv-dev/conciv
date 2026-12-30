import {z} from 'zod'
import type {CssomNode} from './nodes.js'
import {readAppearance} from './appearance.js'
import {type Model, type Ref, RefSchema} from './ref.js'
import type {Fingerprint, Identified, Tree} from './tree.js'
import {
  BallotSchema,
  type Edge,
  type EdgeKind,
  EdgeKindSchema,
  edgeModels,
  EdgeSchema,
  ReasonTagSchema,
  SOLVED_KIND,
} from './edge.js'

const RunsSchema = z.number().int().nonnegative()

export const BandSchema = z.strictObject({
  incumbent: z.number().finite().nonnegative(),
  margin: z.number().finite().nonnegative(),
  confidence: z.number().finite().nonnegative(),
  scored: z.number().finite().nonnegative(),
  mint: RunsSchema,
  retire: RunsSchema,
})

export type Band = z.infer<typeof BandSchema>

export const BandTestSchema = z.enum(['confidence', 'margin'])

export type BandTest = z.infer<typeof BandTestSchema>

const UnseparatedSchema = z.strictObject({
  failed: z.array(BandTestSchema).min(1).readonly(),
  confidence: z.number(),
  margin: z.number(),
})

export type Unseparated = z.infer<typeof UnseparatedSchema>

export const RefusedWhySchema = z.enum([
  'unscored',
  'unjoined',
  'priced-out',
  'contested',
  'inverted',
  'astray',
  'crowded',
  'unseparated',
  'unbuilt',
  'zero-area',
])

export type RefusedWhy = z.infer<typeof RefusedWhySchema>

export const ContestedBySchema = z
  .array(z.strictObject({candidateKey: z.string().min(1), leftKey: z.string().min(1), reason: ReasonTagSchema}))
  .min(1)
  .readonly()

export type ContestedBy = z.infer<typeof ContestedBySchema>

export const RefusalPricesSchema = z.strictObject({
  candidateKey: z.string().min(1),
  score: z.number(),
  left: z.number(),
  right: z.number(),
  gain: z.number(),
  parentCredit: z.number().optional(),
})

export type RefusalPrices = z.infer<typeof RefusalPricesSchema>

export const RevisionSchema = z.string().min(1)

export type Revision = z.infer<typeof RevisionSchema>

export const StandingSchema = z.discriminatedUnion('state', [
  z.strictObject({state: z.literal('matched'), edge: EdgeSchema, runs: RunsSchema}),
  z.strictObject({state: z.literal('tentative'), edge: EdgeSchema, runs: RunsSchema}),
  z.strictObject({
    state: z.literal('lost'),
    was: EdgeSchema,
    missing: RunsSchema,
    lastPairedRevision: RevisionSchema.optional(),
  }),
  z.strictObject({
    state: z.literal('orphan'),
    tried: z.array(BallotSchema),
    eccentricity: z.number().optional(),
    contestedBy: ContestedBySchema.optional(),
    prices: RefusalPricesSchema.optional(),
    unseparated: UnseparatedSchema.nullable(),
    why: RefusedWhySchema.nullable(),
  }),
])

export type Standing = z.infer<typeof StandingSchema>

const StandingAtSchema = z.strictObject({
  kind: EdgeKindSchema,
  left: RefSchema,
  right: RefSchema.nullable(),
})

export type StandingAt = z.infer<typeof StandingAtSchema>

const StandingEntrySchema = z.strictObject({at: StandingAtSchema, standing: StandingSchema})

export type StandingEntry = z.infer<typeof StandingEntrySchema>

const FingerprintsSchema = z.record(z.string().min(1), z.int().positive())

export type Fingerprints = z.infer<typeof FingerprintsSchema>

const CulledTermsSchema = z.strictObject({near: z.number(), dice: z.number(), family: z.number()})

const CulledSchema = z.strictObject({
  left: RefSchema,
  candidate: RefSchema,
  promise: z.number(),
  terms: CulledTermsSchema,
  rank: z.number().int().positive(),
  cutoff: z.number(),
  kept: z.number().int().nonnegative(),
  considered: z.number().int().nonnegative(),
  dropped: z.number().int().nonnegative(),
})

export type Culled = z.infer<typeof CulledSchema>

export type Mapping = {
  readonly edges: readonly Edge[]
  readonly standings: readonly StandingEntry[]
  readonly at: (edge: StandingAt) => Standing | null
  readonly revision: Revision
  readonly fingerprints: Fingerprints | null
  readonly culled: readonly Culled[]
}

export const StoredMappingSchema = z.strictObject({
  edges: z.array(EdgeSchema).readonly(),
  standings: z.array(StandingEntrySchema).readonly(),
  revision: RevisionSchema,
  fingerprints: FingerprintsSchema.nullable(),
})

export type StoredMapping = z.infer<typeof StoredMappingSchema>

const address = (node: Ref) => `${node.model}:${node.key}`

export const standsAt = (edge: {readonly kind: EdgeKind; readonly left: Ref; readonly right: Ref | null}): string =>
  `${edge.kind}|${address(edge.left)}|${edge.right === null ? '' : address(edge.right)}`

export const edgeStanding = (edge: Edge): StandingAt => ({kind: edge.kind, left: edge.left, right: edge.right})

const NOTHING_CULLED: readonly Culled[] = []

export const reviveMapping = (stored: StoredMapping): Mapping => {
  const held = new Map(stored.standings.map((entry) => [standsAt(entry.at), entry]))
  const joined = new Map(stored.edges.map((edge) => [standsAt(edge), edge]))
  return {
    edges: [...joined.values()],
    standings: [...held.values()],
    at: (edge) => held.get(standsAt(edge))?.standing ?? null,
    revision: stored.revision,
    fingerprints: stored.fingerprints,
    culled: NOTHING_CULLED,
  }
}

export const mappingOfKinds = (mapping: Mapping | null, kinds: readonly EdgeKind[]): Mapping | null =>
  mapping === null
    ? null
    : reviveMapping({
        edges: mapping.edges.filter((edge) => kinds.includes(edge.kind)),
        standings: mapping.standings.filter((entry) => kinds.includes(entry.at.kind)),
        revision: mapping.revision,
        fingerprints: mapping.fingerprints,
      })

export const mappingOfKind = (mapping: Mapping | null, kind: EdgeKind): Mapping | null =>
  mappingOfKinds(mapping, [kind])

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

export type PaintedSides = PairedSides & {readonly styles: Tree<CssomNode>}

export const countPrints = (prints: readonly (string | null)[]): Fingerprints => {
  const times: Record<string, number> = {}
  for (const print of prints) if (print !== null) times[print] = (times[print] ?? NONE) + ONCE
  return times
}

const joinsTwoModels = (kind: EdgeKind): boolean => {
  const [left, right] = edgeModels(kind)
  return left !== right
}

const censusStandings = (sides: PairedSides) => sides.mapping.standings.filter((entry) => joinsTwoModels(entry.at.kind))

const censusEdges = (sides: PairedSides) => sides.mapping.edges.filter((edge) => joinsTwoModels(edge.kind))

const leftKeys = (sides: PairedSides): readonly string[] => [
  ...new Set(censusStandings(sides).map((entry) => entry.at.left.key)),
]

const rightKeys = (sides: PairedSides): readonly string[] => [
  ...new Set(censusEdges(sides).map((edge) => edge.right.key)),
]

const printsPaired = (sides: PairedSides): readonly (Fingerprint | null)[] => [
  ...leftKeys(sides).map((key) => sides.left.byKey[key]?.fingerprint ?? null),
  ...rightKeys(sides).map((key) => sides.right.byKey[key]?.fingerprint ?? null),
]

const printsPainted = (sides: PaintedSides): readonly Fingerprint[] => {
  const painted = readAppearance(sides.styles)
  return rightKeys(sides).flatMap((key) => {
    const print = painted[key]
    return print === undefined ? [] : [print]
  })
}

export const readPairedFingerprints = (sides: PaintedSides): Fingerprints | null => {
  const prints = printsPaired(sides)
  return prints.some((print) => print === null) ? null : countPrints([...prints, ...printsPainted(sides)])
}

const keysKnown = (sides: PairedSides): boolean =>
  sides.mapping.edges.every((edge) => sides.right.byKey[edge.right.key] !== undefined)

const contentMoved = (sides: PaintedSides): boolean => {
  const was = sides.mapping.fingerprints
  if (was === null) return true
  const now = countPrints([
    ...[...Object.values(sides.left.byKey), ...Object.values(sides.right.byKey)].map((node) => node.fingerprint),
    ...printsPainted(sides),
  ])
  return Object.entries(was).some(([print, times]) => (now[print] ?? NONE) < times)
}

export type Seen = Readonly<Record<string, string>>

export const seenAt = (ref: Ref): string => address(ref)

const UNPAIRED_STATES: readonly Standing['state'][] = ['orphan', 'lost']

export const PAIRED_STATES: readonly Standing['state'][] = ['matched', 'tentative']

const pairedAs = (at: StandingAt): string => `${at.kind}|${seenAt(at.left)}`

export const readUnpaired = (mapping: Mapping): readonly Ref[] => {
  const paired = new Set(
    mapping.standings.flatMap((entry) => (PAIRED_STATES.includes(entry.standing.state) ? [pairedAs(entry.at)] : [])),
  )
  const unpaired = new Map<string, Ref>()
  for (const entry of mapping.standings)
    if (UNPAIRED_STATES.includes(entry.standing.state) && !paired.has(pairedAs(entry.at)))
      unpaired.set(seenAt(entry.at.left), entry.at.left)
  return [...unpaired.values()]
}

const treeMoved = (side: {readonly model: Model; readonly tree: Tree<Identified>; readonly seen: Seen}): boolean =>
  Object.entries(side.tree.byKey).some(([key, node]) => {
    const now = node.fingerprint
    return now !== null && side.seen[seenAt({model: side.model, key})] !== now
  })

const printsMoved = (sides: PairedSides & {readonly seen: Seen}): boolean =>
  sides.mapping.edges.some((edge) => {
    const was = sides.seen[seenAt(edge.right)]
    const now = sides.right.byKey[edge.right.key]?.fingerprint ?? null
    return was !== undefined && now !== null && was !== now
  })

export const UNSEEN = 'unseen'

export type Unseen = typeof UNSEEN

export type Moved = 'keys' | 'page' | 'design' | 'content' | Unseen

const [DESIGN_MODEL, PAGE_MODEL] = edgeModels(SOLVED_KIND)

export const pageOutgrew = (side: {readonly right: Tree<Identified>; readonly seen: Seen}): boolean =>
  treeMoved({model: PAGE_MODEL, tree: side.right, seen: side.seen})

const seatsNothingOnThePage = (mapping: Mapping): boolean =>
  !mapping.edges.some((edge) => edge.right.model === PAGE_MODEL)

export const pairingMoved = (sides: PaintedSides & {readonly seen: Seen}): Moved | null => {
  if (!keysKnown(sides)) return 'keys'
  if (printsMoved(sides)) return 'page'
  if (treeMoved({model: DESIGN_MODEL, tree: sides.left, seen: sides.seen})) return 'design'
  if (contentMoved(sides)) return 'content'
  return seatsNothingOnThePage(sides.mapping) && pageOutgrew(sides) ? UNSEEN : null
}
