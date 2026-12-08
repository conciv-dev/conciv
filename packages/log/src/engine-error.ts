import {Effect, Option} from 'effect'
import type {EvlogError} from 'evlog'
import {EvlogLogger} from 'evlog/effect'
import {Log} from './effect-api.js'

export function recordEngineError(
  failure: EvlogError,
  answer: {readonly code: string},
  path: readonly string[],
): Effect.Effect<void> {
  const recorded = Effect.serviceOption(EvlogLogger).pipe(
    Effect.map(Option.map((logger) => logger.set({error: {code: failure.code, why: failure.why, fix: failure.fix}}))),
    Effect.asVoid,
  )
  if (answer.code !== 'INTERNAL_SERVER_ERROR') return recorded
  return recorded.pipe(
    Effect.andThen(Log.error('an engine error the procedure does not declare', {path, cause: failure})),
  )
}
