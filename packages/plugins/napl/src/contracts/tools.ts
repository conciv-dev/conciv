import {z} from 'zod'

export const NAPL_TOOL_NAMES = ['spec_context', 'spec_record'] as const

const LineNumberSchema = z.number().int().min(1)

export const LinePairSchema = z
  .tuple([LineNumberSchema, LineNumberSchema])
  .refine(([start, end]) => start <= end, {message: 'line pair must satisfy start <= end'})

export const AttributionClaimSchema = z.strictObject({
  promptLines: LinePairSchema,
  file: z.string().min(1),
  lines: LinePairSchema,
  direction: z.literal('prompt_to_code'),
  note: z.string().optional(),
})

export type AttributionClaim = z.infer<typeof AttributionClaimSchema>

export const SpecContextInputSchema = z.strictObject({
  module: z.string().min(1).optional(),
  section: z.string().min(1).optional(),
})

export const SpecContextOutputSchema = z.strictObject({
  prompt: z.string(),
  sections: z.array(z.strictObject({id: z.string().min(1), title: z.string().optional(), lines: LinePairSchema})),
})

export const SpecRecordInputSchema = z.strictObject({
  module: z.string().min(1),
  attribution: z.array(AttributionClaimSchema),
  summary: z.string(),
  promptEventId: z.string().min(1).optional(),
})

export const SpecRecordOutputSchema = z.strictObject({
  outcome: z.enum(['checked', 'committed', 'proposed', 'refused']),
  naplOutcome: z.string().optional(),
  transition: z.string().optional(),
  reviewUrl: z.string().optional(),
})

export type SpecContextInput = z.infer<typeof SpecContextInputSchema>
export type SpecContextOutput = z.infer<typeof SpecContextOutputSchema>
export type SpecRecordInput = z.infer<typeof SpecRecordInputSchema>
export type SpecRecordOutput = z.infer<typeof SpecRecordOutputSchema>
