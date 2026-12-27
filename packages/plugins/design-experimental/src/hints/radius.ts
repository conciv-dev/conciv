import {z} from 'zod'
import {CORNERS} from '../model/geometry.js'
import {RefSchema} from '../model/ref.js'
import {AmountSchema, authoredAs} from './amount.js'

const CornerRadiusSchema = z.strictObject({corner: z.enum(CORNERS), radius: AmountSchema})

export type CornerRadius = z.infer<typeof CornerRadiusSchema>

const ONE = 1

const named = (one: CornerRadius): string => (typeof one.radius === 'string' ? one.radius : authoredAs(one.radius))

const saysWhatOneStatementCannot = (corners: readonly CornerRadius[]): boolean =>
  corners.length < CORNERS.length || new Set(corners.map(named)).size > ONE

const CornersSchema = z
  .array(CornerRadiusSchema)
  .nonempty()
  .refine(saysWhatOneStatementCannot, 'corners that all agree are one statement about every corner, not four findings')

export const RadiusSchema = z.strictObject({
  kind: z.literal('radius'),
  target: RefSchema,
  design: RefSchema,
  corners: z.union([AmountSchema, CornersSchema]),
})

export type Radius = z.infer<typeof RadiusSchema>
