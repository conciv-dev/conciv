import {z} from 'zod'

const REFUSAL_OUTCOMES = ['mapping-integrity', 'invalid-candidate']

export function isRefusal(outcome: string | null): boolean {
  return outcome !== null && REFUSAL_OUTCOMES.includes(outcome)
}

export const StepRecordSchema = z.strictObject({
  workspace: z.number().int(),
  step: z.number().int(),
  kind: z.enum(['insert', 'rewrite', 'delete']),
  itemId: z.string(),
  headBefore: z.string(),
  headAfter: z.string().nullable(),
  transition: z.string().nullable(),
  probe: z.strictObject({
    outcome: z.string().nullable(),
    listed: z.array(z.number().int()),
    expected: z.array(z.number().int()),
    matches: z.boolean(),
  }),
  supplied: z.enum(['complete-map', 'affirmations']),
  suppliedEntries: z.number().int(),
  carriedByNapl: z.number().int(),
  droppedClaimProbe: z.strictObject({outcome: z.string().nullable(), exitCode: z.number().int()}).nullable(),
  outcomes: z.strictObject({check: z.string().nullable(), stage: z.string().nullable(), commit: z.string().nullable()}),
  headMoved: z.boolean(),
  tsc: z.strictObject({exitCode: z.number().int(), output: z.string()}),
  sections: z.strictObject({
    total: z.number().int(),
    matching: z.number().int(),
    stray: z.number().int(),
    anchorCopies: z.number().int(),
  }),
  untouched: z.strictObject({
    total: z.number().int(),
    attributionOk: z.number().int(),
    blameOk: z.number().int(),
    mapped: z.number().int(),
  }),
  error: z.string().nullable(),
  ms: z.number(),
})

export type StepRecord = z.infer<typeof StepRecordSchema>

const DiscardRecordSchema = z.strictObject({
  workspace: z.number().int(),
  afterStep: z.number().int(),
  mutation: z.string(),
  restoreExit: z.number().int(),
  restoreOutcome: z.string().nullable(),
  overlayEqualAfterRestore: z.boolean(),
  promptEqualAfterRestore: z.boolean(),
  fallbackUsed: z.boolean(),
  fallbackSource: z.string().nullable(),
  promptEqualAfterFallback: z.boolean(),
  headBlobEqualsRunnerBytes: z.boolean(),
  byteEqual: z.boolean(),
  headUnchanged: z.boolean(),
  statusClean: z.boolean(),
  error: z.string().nullable(),
})

export type DiscardRecord = z.infer<typeof DiscardRecordSchema>
