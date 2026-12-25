import {Effect, PlatformError} from 'effect'

export function whenMissing<T>(fallback: T) {
  return <E>(error: E): Effect.Effect<T, E> =>
    PlatformError.isPlatformError(error) && error.reason._tag === 'NotFound'
      ? Effect.succeed(fallback)
      : Effect.fail(error)
}
