import {z} from 'zod'
import {RefSchema} from '../model/ref.js'
import {AmountSchema, TokenSchema} from './amount.js'

const UnstatedSchema = z.literal('unstated')

export type Unstated = z.infer<typeof UnstatedSchema>

export const UNSTATED_SPREAD: Unstated = 'unstated'

const shadowFields = {
  x: AmountSchema,
  y: AmountSchema,
  blur: AmountSchema,
  spread: z.union([AmountSchema, UnstatedSchema]),
  color: TokenSchema,
}

const EffectLayerSchema = z.discriminatedUnion('layer', [
  z.strictObject({layer: z.literal('inner-shadow'), ...shadowFields}),
  z.strictObject({layer: z.literal('drop-shadow'), ...shadowFields}),
  z.strictObject({layer: z.literal('layer-blur'), radius: AmountSchema}),
  z.strictObject({layer: z.literal('background-blur'), radius: AmountSchema}),
])

export const EffectSchema = z.strictObject({
  kind: z.literal('effect'),
  target: RefSchema,
  design: RefSchema,
  layers: z.array(EffectLayerSchema),
})

export type Effect = z.infer<typeof EffectSchema>
