import {z} from 'zod'

export const KEY_ATTRIBUTE = 'data-conciv-key'

export const SITE_ATTRIBUTE = 'data-conciv-site'

export const LIST_ATTRIBUTE = 'data-conciv-list'

export const STAMPS_OPERATION = 'design-experimental.stamps'

export const StampsInputSchema = z.strictObject({})

export type StampsInput = z.infer<typeof StampsInputSchema>

export const PageStampSchema = z.strictObject({
  node: z.string().min(1),
  key: z.string().min(1),
  site: z.string().min(1),
  list: z.string().min(1).nullable(),
  tag: z.string().min(1),
  parent: z.string().min(1).nullable(),
})

export type PageStamp = z.infer<typeof PageStampSchema>

export const StampingSchema = z.strictObject({stamps: z.array(PageStampSchema)})

export type Stamping = z.infer<typeof StampingSchema>
