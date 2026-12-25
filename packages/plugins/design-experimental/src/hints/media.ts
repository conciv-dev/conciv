import {z} from 'zod'
import {RefSchema} from '../model/ref.js'
import {EmSchema, IconStepSchema, PercentSchema, RatioSchema, TokenSchema} from './amount.js'

const mediaFields = z.strictObject({
  kind: z.literal('media'),
  target: RefSchema,
  design: RefSchema,
  as: z.enum(['icon', 'art', 'photo', 'logo', 'background']),
  ratio: RatioSchema.nullable(),
  size: z.union([EmSchema, IconStepSchema, PercentSchema, TokenSchema]).nullable(),
  fit: z.enum(['cover', 'contain', 'none']).nullable(),
  decorative: z.boolean().nullable(),
})

type MediaFields = z.infer<typeof mediaFields>

const SIZE_FITS_WHAT_IT_IS: Readonly<Record<MediaFields['as'], (media: MediaFields) => boolean>> = {
  icon: (media) => media.size === '1em' || IconStepSchema.safeParse(media.size).success,
  art: (media) => media.ratio !== null && PercentSchema.safeParse(media.size).success,
  photo: (media) => media.ratio !== null && media.fit !== 'none',
  logo: (media) => media.ratio !== null && EmSchema.safeParse(media.size).success,
  background: () => true,
}

const sizedByWhatItIs = (media: MediaFields) => SIZE_FITS_WHAT_IT_IS[media.as](media)

export const MediaSchema = mediaFields.refine(
  sizedByWhatItIs,
  'an icon is 1em beside text or a named step in a control, art is a ratio and a percentage, a photo is a ratio and, where the design states one, an object-fit that is not none, a logo is a ratio and a height in em',
)

export type Media = z.infer<typeof MediaSchema>
