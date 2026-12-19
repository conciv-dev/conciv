import {z} from 'zod'

export const MEASURE_OPERATION = 'design-experimental.measure'

export const MeasureInputSchema = z.strictObject({widths: z.array(z.number().int().positive())})

export type MeasureInput = z.infer<typeof MeasureInputSchema>

const BoxSchema = z.strictObject({x: z.number(), y: z.number(), w: z.number(), h: z.number()})

const MarkSchema = z.strictObject({
  kind: z.enum(['image', 'svg', 'video']),
  source: z.string(),
  natural: z.strictObject({w: z.number(), h: z.number()}),
  decorative: z.boolean(),
})

const DomNodeSchema = z.strictObject({
  hash: z.string().min(1),
  tag: z.string().min(1),
  box: BoxSchema,
  text: z.string().nullable(),
  marks: z.array(MarkSchema),
  role: z.string().nullable(),
  label: z.string().nullable(),
  get children(): z.ZodArray<typeof DomNodeSchema> {
    return z.array(DomNodeSchema)
  },
})

const DeclarationSchema = z.strictObject({
  property: z.string().min(1),
  value: z.string(),
  authored: z.string(),
  specificity: z.tuple([z.number().int(), z.number().int(), z.number().int()]),
  order: z.number().int().nonnegative(),
})

const ContainerSchema = z.strictObject({
  name: z.string().nullable(),
  type: z.enum(['normal', 'inline-size', 'size']),
})

const CssomNodeSchema = z.strictObject({
  hash: z.string().min(1),
  declarations: z.array(DeclarationSchema),
  properties: z.record(z.string(), z.string()),
  container: ContainerSchema.nullable(),
})

export const MeasurementSchema = z.strictObject({
  measured: z.array(z.strictObject({width: z.number(), dom: DomNodeSchema, cssom: z.array(CssomNodeSchema)})),
  missed: z.array(z.number()),
})

export type Measurement = z.infer<typeof MeasurementSchema>
