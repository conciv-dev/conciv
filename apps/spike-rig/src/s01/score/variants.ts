import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {z} from 'zod'

export const DEFAULT_VARIANTS_PATH = fileURLToPath(
  new URL('../../../spikes/S-01/protocol/variants-v1.json', import.meta.url),
)

const NameSchema = z.string().min(1)

const VariantsSchema = z.strictObject({
  v: z.literal(1),
  variants: z.array(z.strictObject({variantId: NameSchema, sites: z.tuple([NameSchema, NameSchema])})),
})

export type Variant = z.infer<typeof VariantsSchema>['variants'][number]

export function readVariants(path: string): Variant[] | undefined {
  try {
    const parsed = VariantsSchema.safeParse(JSON.parse(readFileSync(path, 'utf8')))
    return parsed.success ? parsed.data.variants : undefined
  } catch {
    return undefined
  }
}

export function slotId(variantId: string, turnIndex: number): string {
  return `${variantId}-t${String(turnIndex).padStart(2, '0')}`
}
