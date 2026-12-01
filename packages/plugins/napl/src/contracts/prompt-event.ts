import {z} from 'zod'

export const PROMPT_EVENT_TEXT_MAX_BYTES = 8192

const IDENTIFIER_PATTERN = /@|\/home\/|\/Users\//

const ULID = /^[0-9A-HJKMNP-TV-Z]{26}$/
const SHA256_HEX = /^[0-9a-f]{64}$/

const PseudonymousSchema = z
  .string()
  .min(1)
  .refine((value) => !IDENTIFIER_PATTERN.test(value), {message: 'must not contain @, /home/ or /Users/'})

export const PromptEventCaptureSchema = z.strictObject({
  v: z.literal(1),
  id: z.string().regex(ULID),
  kind: z.literal('prompt'),
  principalId: PseudonymousSchema,
  actor: z.strictObject({kind: z.literal('user')}),
  workspaceId: PseudonymousSchema,
  sessionId: PseudonymousSchema,
  createdAt: z.iso.datetime({offset: true}),
  text: z.string().refine((text) => new TextEncoder().encode(text).length <= PROMPT_EVENT_TEXT_MAX_BYTES, {
    message: 'text exceeds 8192 bytes',
  }),
  textSha256: z.string().regex(SHA256_HEX),
  context: z.strictObject({
    grabSource: z
      .strictObject({
        file: PseudonymousSchema,
        line: z.number().int().min(1),
        col: z.number().int().min(0),
      })
      .optional(),
  }),
  harness: z.strictObject({id: z.string().min(1), model: z.string().min(1)}),
  source: z.strictObject({transcriptRef: PseudonymousSchema}),
})

export type PromptEventCapture = z.infer<typeof PromptEventCaptureSchema>
