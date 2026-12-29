import {z} from 'zod'
import {PropShapeSchema} from './nodes.js'

export const DEFAULT_EXPORT = 'default'

const KEY_MARK = '#'

export const identityName = (each: {readonly name: string; readonly exported: string | null}): string =>
  each.exported === DEFAULT_EXPORT || each.exported === null ? each.name : each.exported

export const identityKey = (input: {readonly name: string; readonly pkg: string | null}): string =>
  `${input.pkg ?? ''}${KEY_MARK}${input.name}`

export const canonicalName = (name: string): string => name.toLowerCase().replaceAll(/[^a-z0-9]+/gu, '')

export const ComponentMarkSchema = z.enum(['prefer', 'do-not-use'])

export type ComponentMark = z.infer<typeof ComponentMarkSchema>

const ComponentTierSchema = z.enum(['kit', 'app'])

export type ComponentTier = z.infer<typeof ComponentTierSchema>

const ComponentRoleSchema = z.enum(['part', 'page'])

export type ComponentRole = z.infer<typeof ComponentRoleSchema>

const ComponentPropSchema = z.strictObject({
  name: PropShapeSchema.shape.name,
  kind: PropShapeSchema.shape.kind,
  uses: z.number().int().nonnegative(),
})

export type ComponentProp = z.infer<typeof ComponentPropSchema>

export const RankingSchema = z.strictObject({
  damping: z.number().gt(0).lt(1).default(0.85),
  epsilon: z.number().gt(0).default(0.000001),
  iterations: z.number().int().positive().max(1000).default(100),
  renderWeight: z.number().positive().default(1),
  importWeight: z.number().positive().default(0.25),
  repeatedRenders: z.enum(['once', 'each']).default('once'),
})

export type Ranking = z.infer<typeof RankingSchema>

export const ComponentRankSchema = z.strictObject({
  score: z.number().finite().nonnegative(),
  usedBy: z.number().int().nonnegative(),
  routes: z.number().int().nonnegative().nullable(),
})

export type ComponentRank = z.infer<typeof ComponentRankSchema>

const ComponentSchema = z.strictObject({
  standing: z.literal('in-use'),
  name: z.string().min(1),
  role: ComponentRoleSchema.nullable(),
  tier: ComponentTierSchema.nullable(),
  specifier: z.string().min(1),
  pkg: z.string().nullable(),
  version: z.string().nullable(),
  file: z.string().nullable(),
  exported: z.string().min(1).nullable(),
  unresolved: z.string().nullable(),
  importLine: z.string().min(1).nullable(),
  why: z.string().min(1).nullable(),
  props: z.array(ComponentPropSchema),
  imports: z.number().int().nonnegative(),
  renders: z.number().int().nonnegative(),
  rank: ComponentRankSchema,
  mark: ComponentMarkSchema.nullable(),
})

export type Component = z.infer<typeof ComponentSchema>

const AvailableComponentSchema = z.strictObject({
  standing: z.literal('available'),
  name: z.string().min(1),
  exported: z.string().min(1),
  pkg: z.string().min(1),
  version: z.string().nullable(),
  specifier: z.string().min(1),
  importLine: z.string().min(1),
})

export type AvailableComponent = z.infer<typeof AvailableComponentSchema>

const UnresolvedSchema = z.strictObject({
  specifier: z.string().min(1),
  file: z.string().min(1),
  reason: z.string().min(1),
})

export type Unresolved = z.infer<typeof UnresolvedSchema>

const SeedModeSchema = z.enum(['uniform', 'personalized'])

const SeedSourceSchema = z.enum(['declared', 'observed'])

export type SeedSource = z.infer<typeof SeedSourceSchema>

const CatalogSeedsSchema = z.strictObject({
  mode: SeedModeSchema,
  source: SeedSourceSchema.nullable(),
  routes: z.array(z.string().min(1)),
  unseeded: z.string().nullable(),
})

export type CatalogSeeds = z.infer<typeof CatalogSeedsSchema>

const RankedCatalogSchema = z.strictObject({
  components: z.array(ComponentSchema),
  available: z.array(AvailableComponentSchema),
  rest: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
  unresolved: z.array(UnresolvedSchema),
  ranking: RankingSchema,
  seeds: CatalogSeedsSchema,
})

export type RankedCatalog = z.infer<typeof RankedCatalogSchema>

const AdviceSchema = z.strictObject({first: z.string().min(1), ifMissing: z.string().min(1)})

const SharedSchema = z.strictObject({
  method: z.string().min(1),
  destination: z.string().min(1),
  evidence: z.array(z.string().min(1)).min(1),
})

const ObtainSchema = z.discriminatedUnion('state', [
  AdviceSchema.extend({state: z.literal('established'), shared: SharedSchema}),
  AdviceSchema.extend({state: z.literal('local')}),
  z.strictObject({state: z.literal('unknown'), reason: z.string().min(1)}),
])

export type Obtain = z.infer<typeof ObtainSchema>

export const ComponentCatalogSchema = RankedCatalogSchema.extend({obtain: ObtainSchema})
