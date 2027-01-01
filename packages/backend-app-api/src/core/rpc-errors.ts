import type {EvlogError} from 'evlog'
import {Cause, Effect, Option, Result} from 'effect'
import type {ErrorMap, ORPCError} from '@orpc/server'
import {contractError, isCatalogError} from '@conciv/protocol'

function caughtCatalogError(prefix: string, cause: Cause.Cause<unknown>): EvlogError | undefined {
  const failure = Cause.findErrorOption(cause)
  if (Option.isSome(failure)) return isCatalogError(prefix, failure.value) ? failure.value : undefined
  const defect = Cause.findDefect(cause)
  return Result.isSuccess(defect) && isCatalogError(prefix, defect.success) ? defect.success : undefined
}

export function answerCatalogErrors(
  prefix: string,
  declared: ErrorMap,
  record: (failure: EvlogError, answer: ORPCError<string, unknown>) => Effect.Effect<void>,
): <A, R>(effect: Effect.Effect<A, unknown, R>) => Effect.Effect<A, unknown, R> {
  return (effect) =>
    effect.pipe(
      Effect.catchCause((cause) => {
        const failure = caughtCatalogError(prefix, cause)
        if (failure === undefined) return Effect.failCause(cause)
        const answer = contractError(failure, declared)
        return record(failure, answer).pipe(Effect.andThen(Effect.fail(answer)))
      }),
    )
}
