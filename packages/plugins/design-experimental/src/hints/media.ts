import {z} from 'zod'
import {RefSchema} from '../model/ref.js'
import {IconStepSchema, PercentSchema, RatioSchema, TokenSchema} from './amount.js'

export const MediaSchema = z.object({
  kind: z.literal('media'),
  target: RefSchema,
  as: z.enum(['icon', 'art', 'photo', 'logo', 'background']),
  ratio: RatioSchema.nullable(),
  size: z.union([z.literal('1em'), IconStepSchema, PercentSchema, TokenSchema]),
  fit: z.enum(['cover', 'contain', 'none']),
  decorative: z.boolean(),
})

export type Media = z.infer<typeof MediaSchema>

const placedSomewhere = (place: {at: string | null; x: string | null; y: string | null}) =>
  place.at !== null || (place.x !== null && place.y !== null)

export const PlaceSchema = z
  .object({
    kind: z.literal('place'),
    target: RefSchema,
    at: z
      .enum(['top-start', 'top', 'top-end', 'start', 'center', 'end', 'bottom-start', 'bottom', 'bottom-end'])
      .nullable(),
    overhang: z.enum(['inside', 'half', 'outside']),
    x: PercentSchema.nullable(),
    y: PercentSchema.nullable(),
    anchor: RefSchema.nullable(),
  })
  .refine(placedSomewhere, 'a place names a spot, or both percentages')

export type Place = z.infer<typeof PlaceSchema>
