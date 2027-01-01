import {z} from 'zod'
import {type Model, RefSchema} from './ref.js'

export const EdgeKindSchema = z.enum([
  'fom-com',
  'fom-dom',
  'fom-src',
  'fom-fom',
  'dom-dom',
  'com-dom',
  'com-src',
  'dom-cssom',
])

export type EdgeKind = z.infer<typeof EdgeKindSchema>

const MODELS_OF_KIND: Readonly<Record<EdgeKind, readonly [Model, Model]>> = {
  'fom-com': ['fom', 'com'],
  'fom-dom': ['fom', 'dom'],
  'fom-src': ['fom', 'src'],
  'fom-fom': ['fom', 'fom'],
  'dom-dom': ['dom', 'dom'],
  'com-dom': ['com', 'dom'],
  'com-src': ['com', 'src'],
  'dom-cssom': ['dom', 'cssom'],
}

export const edgeModels = (kind: EdgeKind): readonly [Model, Model] => MODELS_OF_KIND[kind]

export const SOLVED_KIND: EdgeKind = 'fom-dom'

export const EdgeRelationSchema = z.enum(['equivalent', 'contains', 'part-of', 'related'])

export type EdgeRelation = z.infer<typeof EdgeRelationSchema>

export const CoverSchema = z.strictObject({
  id: z.string().min(1),
  level: z.number().int().nonnegative(),
})

type Cover = z.infer<typeof CoverSchema>

export const COVER_ANCHOR = 0

export const COVER_JOINED = 1

export const SeparationSchema = z.enum(['rivalled', 'ambiguous', 'unobserved'])

export type Separation = z.infer<typeof SeparationSchema>

export const ScoreSchema = z.object({total: z.number(), terms: z.record(z.string().min(1), z.number())})

export type Score = z.infer<typeof ScoreSchema>

export const BallotSchema = z.object({candidate: RefSchema, score: ScoreSchema, chosen: z.boolean()})

export type Ballot = z.infer<typeof BallotSchema>

export const EdgeReasonSchema = z.discriminatedUnion('by', [
  z.object({by: z.literal('stamp')}),
  z.object({by: z.literal('cascade')}),
  z.object({by: z.literal('vote'), ballots: z.array(BallotSchema)}),
  z.object({by: z.literal('residue'), ballots: z.array(BallotSchema)}),
  z.object({by: z.literal('name'), term: z.string()}),
  z.object({by: z.literal('carried'), from: RefSchema}),
  z.object({by: z.literal('declared'), ballots: z.array(BallotSchema).optional()}),
])

export const ReasonTagSchema = z.enum(EdgeReasonSchema.def.options.map((option) => option.shape.by.value))

export type EdgeReason = z.infer<typeof EdgeReasonSchema>

const MovedSchema = z.object({from: RefSchema, why: EdgeReasonSchema})

const sidesFitKind = (edge: {kind: EdgeKind; left: {model: Model}; right: {model: Model}}) => {
  const [left, right] = edgeModels(edge.kind)
  return edge.left.model === left && edge.right.model === right
}

const EXACT_KINDS: readonly EdgeKind[] = ['com-dom', 'com-src', 'dom-cssom']

const EXACT_REASONS: readonly EdgeReason['by'][] = ['stamp', 'cascade']

const exactKindIsCertain = (edge: {
  kind: EdgeKind
  reason: {by: EdgeReason['by']}
  confidence: number
  margin: number
}) =>
  !EXACT_KINDS.includes(edge.kind) ||
  (edge.confidence === 1 && edge.margin === 1 && EXACT_REASONS.includes(edge.reason.by))

const coveredEdgeSaysHowItJoins = (edge: {cover?: Cover; relation: EdgeRelation}) =>
  edge.cover === undefined || edge.relation !== 'equivalent'

export const EdgeSchema = z
  .object({
    kind: EdgeKindSchema,
    left: RefSchema,
    right: RefSchema,
    relation: EdgeRelationSchema,
    reason: EdgeReasonSchema,
    confidence: z.number(),
    margin: z.number(),
    eccentricity: z.number().optional(),
    separation: SeparationSchema.optional(),
    moved: MovedSchema.nullable(),
    cover: CoverSchema.optional(),
  })
  .refine(sidesFitKind, 'an edge joins the two models its kind names, in order')
  .refine(exactKindIsCertain, 'an exact kind is certain, by a stamp or by the cascade')
  .refine(coveredEdgeSaysHowItJoins, 'a row decided inside a cover says how it joins, and that is never an equivalence')

export type Edge = z.infer<typeof EdgeSchema>

export const anchorsItsPair = (edge: Edge): boolean => (edge.cover?.level ?? COVER_ANCHOR) === COVER_ANCHOR

const NO_BALLOTS: readonly Ballot[] = []

export const castBallots = (reason: EdgeReason): readonly Ballot[] =>
  'ballots' in reason ? (reason.ballots ?? NO_BALLOTS) : NO_BALLOTS
