import {Effect} from 'effect'
import {z} from 'zod'
import {engineErrors} from '@conciv/errors'
import type {EvlogError} from 'evlog'
export function parseInput<Output>(schema: z.ZodType<Output>, input: unknown): Effect.Effect<Output, EvlogError> {
  const parsed = schema.safeParse(input)
  if (parsed.success) return Effect.succeed(parsed.data)
  return Effect.fail(engineErrors.BAD_REQUEST({message: z.prettifyError(parsed.error)}))
}
