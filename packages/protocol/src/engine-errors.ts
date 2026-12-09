import type {ORPCError} from '@orpc/client'
import type {ErrorMap} from '@orpc/contract'
import {Effect} from 'effect'
import type {EvlogError} from 'evlog'
import {engineErrors, sessionErrors, tabErrors} from '@conciv/errors'
import {answerCatalogErrors, isCatalogError} from './errors.js'

export type EngineWrapOptions = {
  readonly path: readonly string[]
  readonly procedure: {readonly '~orpc': {readonly errorMap: ErrorMap}}
}

export type EngineErrorRecord = (recorded: {
  readonly failure: EvlogError
  readonly answer: ORPCError<string, unknown>
  readonly path: readonly string[]
}) => Effect.Effect<void>

function engineFailure(failure: unknown): unknown {
  if (isCatalogError(sessionErrors._prefix, failure) && failure.code === sessionErrors.NOT_FOUND.code)
    return engineErrors.NOT_FOUND({cause: failure})
  if (isCatalogError(tabErrors._prefix, failure))
    return engineErrors.UNAVAILABLE({message: failure.message, cause: failure})
  return failure
}

export function wrapEngineEffect(record: EngineErrorRecord) {
  return <A>(effect: Effect.Effect<A, unknown>, options: EngineWrapOptions): Effect.Effect<A, unknown> =>
    effect.pipe(
      Effect.mapError(engineFailure),
      answerCatalogErrors(engineErrors._prefix, options.procedure['~orpc'].errorMap, (failure, answer) =>
        record({failure, answer, path: options.path}),
      ),
    )
}
