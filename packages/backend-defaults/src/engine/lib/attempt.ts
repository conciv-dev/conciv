import {Effect} from 'effect'
import {EvlogError} from 'evlog'

import {causeFrom, engineErrors} from '@conciv/errors'

export function attempt<A>(operation: string, run: (signal: AbortSignal) => PromiseLike<A>) {
  return Effect.tryPromise({
    try: run,
    catch: (error) =>
      EvlogError.isEvlogError(error) && error.code
        ? error
        : engineErrors.OPERATION_FAILED({operation, ...causeFrom(error)}),
  })
}
