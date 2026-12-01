import {AttributionClaimSchema} from '@internal/plugin-napl/contracts/tools'
import {AnchorSchema, CaptureSchema} from '@conciv/grab/capture'
import {z} from 'zod'

export const VARIANT_TOOL_NAMES = ['overlay_preview', 'page_query'] as const

const SHA256_HEX = /^[0-9a-f]{64}$/

export const OverlayPreviewInputSchema = z.strictObject({attribution: z.array(AttributionClaimSchema)})

export const OverlayPreviewOutputSchema = z.strictObject({
  ok: z.boolean(),
  overlayHash: z.string().regex(SHA256_HEX).optional(),
  errors: z.array(z.strictObject({path: z.string(), message: z.string()})).optional(),
  a11yWarnings: z.array(z.string()).optional(),
  sensitiveWarnings: z.array(z.string()).optional(),
})

export const PageQueryInputSchema = z.strictObject({anchor: AnchorSchema.optional(), reason: z.string().min(1)})

export const PageQueryOutputSchema = z.strictObject({
  capture: CaptureSchema.optional(),
  declined: z.literal(true).optional(),
})

export const VariantKeepInputSchema = z.strictObject({
  promptEventId: z.string().min(1),
  overlayHash: z.string().regex(SHA256_HEX),
  specSha256: z.string().regex(SHA256_HEX),
  keepReceipt: z.string().min(1),
  ackWarnings: z.array(z.string()).optional(),
})

export const VariantKeepOutputSchema = z.strictObject({
  outcome: z.enum(['committed', 'refused']),
  transition: z.string().optional(),
  refusal: z.enum(['stale-preview', 'receipt-missing', 'napl-refused']).optional(),
})

export type OverlayPreviewInput = z.infer<typeof OverlayPreviewInputSchema>
export type OverlayPreviewOutput = z.infer<typeof OverlayPreviewOutputSchema>
export type PageQueryInput = z.infer<typeof PageQueryInputSchema>
export type PageQueryOutput = z.infer<typeof PageQueryOutputSchema>
export type VariantKeepInput = z.infer<typeof VariantKeepInputSchema>
export type VariantKeepOutput = z.infer<typeof VariantKeepOutputSchema>
