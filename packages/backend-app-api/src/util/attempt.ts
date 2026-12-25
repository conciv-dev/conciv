import {Effect} from 'effect'
import {EvlogError} from 'evlog'

import {causeFrom, engineErrors} from '@conciv/errors'

export function operationFailed(operation: string) {
  return (error: unknown) =>
    EvlogError.isEvlogError(error) && error.code
      ? error
      : engineErrors.OPERATION_FAILED({operation, ...causeFrom(error)})
}

export function attempt<A>(operation: string, run: (signal: AbortSignal) => PromiseLike<A>) {
  return Effect.tryPromise({try: run, catch: operationFailed(operation)})
}
