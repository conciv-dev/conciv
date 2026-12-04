import {z} from 'zod'
import {UsageSnapshotSchema} from '@conciv/types/usage-types'

const RunStatus = z.enum(['running', 'interrupted', 'completed', 'failed', 'aborted'])

export const RunsListInput = z.object({
  sessionId: z.string().max(256).optional(),
  status: z.array(RunStatus).max(5).optional(),
  since: z.number().int().nonnegative().optional(),
  until: z.number().int().nonnegative().optional(),
  limit: z.number().int().min(1).max(500).default(200),
  cursor: z
    .string()
    .max(512)
    .regex(/^\d+:.+$/)
    .optional(),
})
export type RunsListInput = z.input<typeof RunsListInput>

const Run = z.object({
  runId: z.string(),
  sessionId: z.string(),
  harnessId: z.string(),
  model: z.string().nullable(),
  status: RunStatus,
  startedAt: z.number(),
  finishedAt: z.number().nullable(),
  durationMs: z.number().nullable(),
  error: z.string().nullable(),
  errorCode: z.string().nullable(),
  usage: UsageSnapshotSchema.nullable(),
})

export const RunsListOutput = z.object({runs: z.array(Run), next: z.string().nullable()})
export type RunsListOutput = z.infer<typeof RunsListOutput>
