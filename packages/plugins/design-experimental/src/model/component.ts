import {z} from 'zod'
import {PropShapeSchema} from './nodes.js'

export const ComponentMarkSchema = z.enum(['prefer', 'do-not-use'])

export type ComponentMark = z.infer<typeof ComponentMarkSchema>

export const ComponentTierSchema = z.enum(['kit', 'app', 'other'])

export type ComponentTier = z.infer<typeof ComponentTierSchema>

export const ComponentPropSchema = z.strictObject({
  name: PropShapeSchema.shape.name,
  kind: PropShapeSchema.shape.kind,
  uses: z.number().int().nonnegative(),
})

export type ComponentProp = z.infer<typeof ComponentPropSchema>

export const ComponentSchema = z.strictObject({
  name: z.string().min(1),
  tier: ComponentTierSchema,
  specifier: z.string().min(1),
  pkg: z.string().nullable(),
  version: z.string().nullable(),
  file: z.string().nullable(),
  exported: z.string().min(1),
  importLine: z.string().min(1),
  props: z.array(ComponentPropSchema),
  imports: z.number().int().nonnegative(),
  renders: z.number().int().nonnegative(),
  mark: ComponentMarkSchema.nullable(),
})

export type Component = z.infer<typeof ComponentSchema>

export const UnresolvedSchema = z.strictObject({
  specifier: z.string().min(1),
  file: z.string().min(1),
  reason: z.string().min(1),
})

export type Unresolved = z.infer<typeof UnresolvedSchema>

export const ComponentCatalogSchema = z.strictObject({
  components: z.array(ComponentSchema),
  rest: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
  unresolved: z.array(UnresolvedSchema),
})

export type ComponentCatalog = z.infer<typeof ComponentCatalogSchema>
