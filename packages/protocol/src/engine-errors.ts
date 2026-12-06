import type {ORPCError} from '@orpc/client'
import type {ErrorMap} from '@orpc/contract'
import {Effect, Option} from 'effect'
import type {EvlogError} from 'evlog'
import {EvlogLogger} from 'evlog/effect'
import {engineErrors, sessionErrors, tabErrors} from '@conciv/errors'
import {answerCatalogErrors, isCatalogError} from './errors.js'

export type EngineWrapOptions = {
  readonly path: readonly string[]
  readonly procedure: {readonly '~orpc': {readonly errorMap: ErrorMap}}
}

function engineFailure(failure: unknown): unknown {
  if (isCatalogError(sessionErrors._prefix, failure) && failure.code === sessionErrors.NOT_FOUND.code)
    return engineErrors.NOT_FOUND({cause: failure})
  if (isCatalogError(tabErrors._prefix, failure))
    return engineErrors.UNAVAILABLE({message: failure.message, cause: failure})
  return failure
}

export type UndeclaredError = (path: readonly string[], failure: EvlogError) => Effect.Effect<void>

function recordEngineError(options: EngineWrapOptions, undeclared: UndeclaredError) {
  return (failure: EvlogError, answer: ORPCError<string, unknown>): Effect.Effect<void> => {
    const recorded = Effect.serviceOption(EvlogLogger).pipe(
      Effect.map(Option.map((logger) => logger.set({error: {code: failure.code, why: failure.why, fix: failure.fix}}))),
      Effect.asVoid,
    )
    if (answer.code !== 'INTERNAL_SERVER_ERROR') return recorded
    return recorded.pipe(Effect.andThen(undeclared(options.path, failure)))
  }
}

export function wrapEngineEffect(undeclared: UndeclaredError) {
  return <A>(effect: Effect.Effect<A, unknown>, options: EngineWrapOptions): Effect.Effect<A, unknown> =>
    effect.pipe(
      Effect.mapError(engineFailure),
      answerCatalogErrors(
        engineErrors._prefix,
        options.procedure['~orpc'].errorMap,
        recordEngineError(options, undeclared),
      ),
    )
}
