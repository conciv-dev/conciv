import {z} from 'zod'
import {readFingerprint, UnservedSchema} from '../model/tree.js'
import {IntervalEdgeSchema} from './intervals.js'
import {PageStampSchema} from './stamps.js'

export const MEASURE_OPERATION = 'design-experimental.measure'

export const MeasureInputSchema = z.strictObject({
  widths: z.array(z.number().int().positive()),
  boundaries: z.array(z.number().int().positive()),
})

export type MeasureInput = z.infer<typeof MeasureInputSchema>

const FingerprintSchema = z.nullable(z.string().min(1).transform(readFingerprint))

const BoxSchema = z.strictObject({x: z.number(), y: z.number(), w: z.number(), h: z.number()})

const MarkSchema = z.strictObject({
  kind: z.enum(['image', 'svg', 'video']),
  source: z.string(),
  natural: z.strictObject({w: z.number(), h: z.number()}),
  decorative: z.boolean(),
})

const DomNodeSchema = z.strictObject({
  key: z.string().min(1),
  fingerprint: FingerprintSchema,
  tag: z.string().min(1),
  box: BoxSchema,
  text: z.string().nullable(),
  rendered: z.string().nullable(),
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
  key: z.string().min(1),
  fingerprint: FingerprintSchema,
  declarations: z.array(DeclarationSchema),
  properties: z.record(z.string(), z.string()),
  container: ContainerSchema.nullable(),
})

const MirrorLimitsSchema = z.strictObject({
  fonts: z.array(z.string()),
  canvases: z.number().int().nonnegative(),
  inlineSizes: z.number().int().nonnegative(),
  scripts: z.number().int().nonnegative(),
  stylesheets: z.number().int().nonnegative(),
  unsettled: z.nullable(z.string().min(1)),
})

export type MirrorLimits = z.infer<typeof MirrorLimitsSchema>

const TakenSchema = z.discriminatedUnion('how', [
  z.strictObject({how: z.literal('live')}),
  z.strictObject({how: z.literal('mirrored'), limits: MirrorLimitsSchema}),
])

export type Taken = z.infer<typeof TakenSchema>

const IntervalSchema = z.strictObject({
  from: z.number().int().positive(),
  to: z.number().int().positive(),
  fromEdge: IntervalEdgeSchema,
  toEdge: IntervalEdgeSchema,
})

export const MeasurementSchema = z.strictObject({
  measured: z.array(
    z.strictObject({
      width: z.number(),
      interval: IntervalSchema,
      dom: DomNodeSchema,
      cssom: z.array(CssomNodeSchema),
      stamps: z.array(PageStampSchema),
      taken: TakenSchema,
    }),
  ),
  unserved: z.array(UnservedSchema),
  probes: z.number().int().nonnegative(),
})

export type Measurement = z.infer<typeof MeasurementSchema>
