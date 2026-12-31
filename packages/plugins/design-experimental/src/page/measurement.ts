import {z} from 'zod'
import {DrawnSchema} from '../hints/typeface.js'
import type {CssomNode, DomNode} from '../model/nodes.js'
import {type WidthRun, WidthRunSchema} from './intervals.js'
import {readFingerprint, UnservedSchema} from '../model/tree.js'
import {type PageClaim, PageClaimSchema, type PageStamp, PageStampSchema} from './stamps.js'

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

const PlaceSchema = z.strictObject({
  sheet: z.string().min(1).optional(),
  selector: z.string().min(1).optional(),
})

export type Place = z.infer<typeof PlaceSchema>

const DeclarationSchema = z.strictObject({
  property: z.string().min(1),
  value: z.string(),
  authored: z.string(),
  specificity: z.tuple([z.number().int(), z.number().int(), z.number().int()]).readonly(),
  important: z.boolean().optional(),
  order: z.number().int().nonnegative(),
  sheet: z.string().min(1).optional(),
  selector: z.string().min(1).optional(),
})

const A_PLACE_IS_SAID_ONCE =
  'a declaration names the place it was said at and also the sheet or selector that place holds, so the two could disagree'

const saysItsPlaceOnce = (said: {
  readonly place?: number
  readonly sheet?: string
  readonly selector?: string
}): boolean => said.place === undefined || (said.sheet === undefined && said.selector === undefined)

const SaidDeclarationSchema = DeclarationSchema.extend({
  place: z.number().int().nonnegative().optional(),
}).refine(saysItsPlaceOnce, A_PLACE_IS_SAID_ONCE)

export type SaidDeclaration = z.infer<typeof SaidDeclarationSchema>

const ContainerSchema = z.strictObject({
  name: z.string().nullable(),
  type: z.enum(['normal', 'inline-size', 'size']),
})

const MirrorLimitsSchema = z.strictObject({
  fonts: z.array(z.string()).readonly(),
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

export const WholeDomSchema = z.strictObject({
  key: z.string().min(1),
  fingerprint: FingerprintSchema,
  tag: z.string().min(1),
  box: BoxSchema,
  text: z.string().nullable(),
  textBoxes: z.array(BoxSchema).readonly().nullable(),
  rendered: z.string().nullable(),
  marks: z.array(MarkSchema).readonly(),
  role: z.string().nullable(),
  label: z.string().nullable(),
  children: z.array(z.string().min(1)).readonly(),
})

const StatedDomSchema = WholeDomSchema.partial().extend({key: z.string().min(1)})

export type StatedDom = z.infer<typeof StatedDomSchema>

export const WholeCssomSchema = z.strictObject({
  key: z.string().min(1),
  fingerprint: FingerprintSchema,
  declarations: z.array(DeclarationSchema).readonly(),
  properties: z.record(z.string().min(1), z.string()),
  container: ContainerSchema.nullable(),
  variables: z.record(z.string().min(1), z.string()).optional(),
  face: DrawnSchema.optional(),
})

const StatedCssomSchema = WholeCssomSchema.partial().extend({
  key: z.string().min(1),
  declarations: z.array(SaidDeclarationSchema).readonly().optional(),
  dropped: z.array(z.string().min(1)).readonly().optional(),
})

export type StatedCssom = z.infer<typeof StatedCssomSchema>

const StatedIntervalSchema = z.strictObject({
  width: z.number(),
  interval: WidthRunSchema,
  taken: TakenSchema,
  root: z.string().min(1),
  dom: z.array(StatedDomSchema).readonly(),
  cssom: z.array(StatedCssomSchema).readonly(),
  gone: z.array(z.string().min(1)).readonly(),
  places: z.array(PlaceSchema).readonly().optional(),
  stamps: z.array(PageStampSchema).readonly().optional(),
  claims: z.array(PageClaimSchema).readonly().optional(),
})

export type StatedInterval = z.infer<typeof StatedIntervalSchema>

export const MeasurementSchema = z.strictObject({
  measured: z.array(StatedIntervalSchema).readonly(),
  unserved: z.array(UnservedSchema).readonly(),
  probes: z.number().int().nonnegative(),
})

export type Measurement = z.infer<typeof MeasurementSchema>

export const UNSTATED_BEFORE_ANY_INTERVAL_SAYS_SO = {textBoxes: null} as const

export type WholeReading = {
  readonly width: number
  readonly interval: WidthRun
  readonly taken: Taken
  readonly dom: DomNode
  readonly cssom: readonly CssomNode[]
  readonly stamps: readonly PageStamp[]
  readonly claims: readonly PageClaim[]
}
