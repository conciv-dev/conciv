import {z} from 'zod'
import {RefSchema, type Model} from './ref.js'

export const EdgeKindSchema = z.enum(['fom-com', 'fom-dom', 'fom-src', 'fom-fom', 'com-dom', 'com-src', 'dom-cssom'])

export type EdgeKind = z.infer<typeof EdgeKindSchema>

const MODELS_OF_KIND: Readonly<Record<EdgeKind, readonly [Model, Model]>> = {
  'fom-com': ['fom', 'com'],
  'fom-dom': ['fom', 'dom'],
  'fom-src': ['fom', 'src'],
  'fom-fom': ['fom', 'fom'],
  'com-dom': ['com', 'dom'],
  'com-src': ['com', 'src'],
  'dom-cssom': ['dom', 'cssom'],
}

export const edgeModels = (kind: EdgeKind): readonly [Model, Model] => MODELS_OF_KIND[kind]

export const CardinalitySchema = z.enum(['one', 'many-to-one', 'one-to-many', 'painted-by'])

export type Cardinality = z.infer<typeof CardinalitySchema>

export const ScoreSchema = z.object({total: z.number(), terms: z.record(z.string(), z.number())})

export type Score = z.infer<typeof ScoreSchema>

export const BallotSchema = z.object({candidate: RefSchema, score: ScoreSchema, won: z.boolean()})

export type Ballot = z.infer<typeof BallotSchema>

export const EdgeReasonSchema = z.discriminatedUnion('by', [
  z.object({by: z.literal('stamp')}),
  z.object({by: z.literal('cascade')}),
  z.object({by: z.literal('vote'), ballots: z.array(BallotSchema)}),
  z.object({by: z.literal('name'), term: z.string()}),
  z.object({by: z.literal('carried'), from: RefSchema}),
  z.object({by: z.literal('declared')}),
])

export type EdgeReason = z.infer<typeof EdgeReasonSchema>

export const MovedSchema = z.object({from: RefSchema, why: EdgeReasonSchema})

export type Moved = z.infer<typeof MovedSchema>

const sidesFitKind = (edge: {kind: EdgeKind; left: {model: Model}; right: {model: Model}}) => {
  const [left, right] = edgeModels(edge.kind)
  return edge.left.model === left && edge.right.model === right
}

export const EdgeSchema = z
  .object({
    kind: EdgeKindSchema,
    left: RefSchema,
    right: RefSchema,
    cardinality: CardinalitySchema,
    reason: EdgeReasonSchema,
    confidence: z.number(),
    margin: z.number(),
    pinned: z.boolean(),
    moved: MovedSchema.nullable(),
  })
  .refine(sidesFitKind, 'an edge joins the two models its kind names, in order')

export type Edge = z.infer<typeof EdgeSchema>
