import {z} from 'zod'
import type {Ref} from './ref.js'

export const BundleSchema = z.strictObject({
  id: z.string().min(1).nullable(),
  path: z.array(z.number().int().nonnegative()).readonly(),
  digest: z.string().min(1),
  quote: z.strictObject({text: z.string().min(1), before: z.string(), after: z.string()}).nullable(),
  ancestor: z.string().min(1).nullable(),
})

export type Bundle = z.infer<typeof BundleSchema>

export type Found =
  | {readonly by: 'id'; readonly node: Ref; readonly duplicates: readonly Ref[]}
  | {readonly by: 'path' | 'digest' | 'quote' | 'ancestor'; readonly node: Ref}
  | {readonly by: 'orphan'}
