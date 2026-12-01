import {z} from 'zod'

export const TURN_INDEX_MAX = 10

const TokenCountSchema = z.number().int().min(0)

const ToolCallSchema = z.strictObject({
  seq: z.number().int().min(0),
  name: z.string().min(1),
  rawName: z.string().min(1),
  input: z.unknown(),
  output: z.unknown(),
  ok: z.boolean(),
})

export const TurnRecordSchema = z.strictObject({
  v: z.literal(1),
  kind: z.literal('turn'),
  runId: z.string().min(1),
  pin: z.string().min(1),
  variantId: z.string().min(1),
  turnIndex: z.number().int().min(1).max(TURN_INDEX_MAX),
  promptId: z.string().min(1),
  promptSha256: z.string().regex(/^[0-9a-f]{64}$/),
  doctrineVersion: z.string().min(1),
  startedAt: z.iso.datetime({offset: true}),
  endedAt: z.iso.datetime({offset: true}),
  toolCalls: z.array(ToolCallSchema),
  specRecord: z.strictObject({
    calls: TokenCountSchema,
    firstCheckedAt: z.number().int().min(1).nullable(),
    attributionNonEmpty: z.boolean(),
  }),
  overlayPreview: z.strictObject({
    calls: TokenCountSchema,
    lastOk: z.boolean(),
    overlayHash: z.string().optional(),
  }),
  kept: z.boolean(),
  headBefore: z.string().min(1),
  headAfter: z.string().min(1),
  usage: z.strictObject({
    inputTokens: TokenCountSchema,
    outputTokens: TokenCountSchema,
    cacheReadTokens: TokenCountSchema.optional(),
    cacheWriteTokens: TokenCountSchema.optional(),
  }),
  error: z.string().optional(),
})

export const RebaseRecordSchema = z.strictObject({
  v: z.literal(1),
  kind: z.literal('rebase'),
  runId: z.string().min(1),
  pin: z.string().min(1),
  variantId: z.string().min(1),
  sourceHead: z.string().min(1),
  capturePath: z.string().min(1),
  regeneratedOverlayPath: z.string().min(1),
  originalOverlayPath: z.string().min(1),
  ok: z.boolean(),
  error: z.string().optional(),
})

export const TurnLogLineSchema = z.discriminatedUnion('kind', [TurnRecordSchema, RebaseRecordSchema])

export type TurnRecord = z.infer<typeof TurnRecordSchema>
export type RebaseRecord = z.infer<typeof RebaseRecordSchema>
export type TurnLogLine = z.infer<typeof TurnLogLineSchema>
