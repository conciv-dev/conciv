import {Context, type Effect} from 'effect'
import {z} from 'zod'
import type {DesignError} from '../errors/errors.js'
import type {EdgeKind} from '../model/edge.js'
import type {AnyNode, CssomNode} from '../model/nodes.js'
import {RefSchema} from '../model/ref.js'
import type {Tree} from '../model/tree.js'
import type {Pairing} from './pair.js'

const CountSchema = z.number().int().nonnegative()

const PageNameSchema = z.string().trim().min(1)

export const GoldLinkSchema = z.strictObject({
  left: RefSchema,
  right: RefSchema,
  claim: z.enum(['defended', 'admissible']),
})

export type GoldLink = z.infer<typeof GoldLinkSchema>

export const SideSchema = z.enum(['left', 'right'])

export type Side = z.infer<typeof SideSchema>

export const EditSchema = z.discriminatedUnion('does', [
  z.strictObject({does: z.literal('rename'), side: SideSchema, target: RefSchema, to: z.string().trim().min(1)}),
  z.strictObject({does: z.literal('wrap'), side: SideSchema, target: RefSchema}),
  z.strictObject({does: z.literal('move'), side: SideSchema, target: RefSchema, under: RefSchema}),
  z.strictObject({does: z.literal('retext'), side: SideSchema, target: RefSchema, to: z.string().min(1)}),
])

export type Edit = z.infer<typeof EditSchema>

export type LabelledPage = {
  readonly page: string
  readonly kind: EdgeKind
  readonly left: Tree<AnyNode>
  readonly right: Tree<AnyNode>
  readonly styles: Tree<CssomNode>
  readonly gold: readonly GoldLink[]
}

export type Corpus = {
  readonly fit: readonly LabelledPage[]
  readonly held: readonly LabelledPage[]
}

export const PlacedSchema = z.strictObject({
  matched: CountSchema,
  missed: CountSchema,
  spurious: CountSchema,
  error: z.number().finite().nonnegative(),
})

export type Placed = z.infer<typeof PlacedSchema>

const FillReadingSchema = z.strictObject({
  surface: z.enum(['flat', 'text-or-edge']),
  deltaE2000: z.number().finite().nonnegative(),
})

const FilledSchema = z.strictObject({
  readings: z.array(FillReadingSchema).readonly(),
  beyondProvisional: CountSchema,
  designUnstated: CountSchema,
  pageUnstated: CountSchema,
})

export const PageScoreSchema = z.strictObject({
  page: PageNameSchema,
  placed: PlacedSchema,
  flips: CountSchema,
  filled: FilledSchema,
})

export type PageScore = z.infer<typeof PageScoreSchema>

export const ReportSchema = z.strictObject({
  placed: PlacedSchema,
  flips: CountSchema,
  filled: FilledSchema,
  perPage: z.array(PageScoreSchema).readonly(),
  fitted: z.array(PageNameSchema).readonly(),
})

export type Report = z.infer<typeof ReportSchema>

export const PairedPageSchema = z.strictObject({
  page: PageNameSchema,
  base: PlacedSchema,
  challenger: PlacedSchema,
})

export type PairedPage = z.infer<typeof PairedPageSchema>

export const ContestSchema = z.strictObject({
  pages: z.array(PairedPageSchema).readonly(),
  won: CountSchema,
  lost: CountSchema,
  tied: CountSchema,
})

export type Contest = z.infer<typeof ContestSchema>

export type Bench = {
  readonly run: (input: {
    readonly corpus: Corpus
    readonly pairing: Pairing
    readonly edits: readonly Edit[]
  }) => Effect.Effect<Report, DesignError>
  readonly compare: (input: {readonly base: Report; readonly challenger: Report}) => Effect.Effect<Contest, DesignError>
}

export const Bench = Context.Service<Bench>('@conciv/plugin-design-experimental/services/Bench')
