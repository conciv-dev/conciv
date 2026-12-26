import {Effect, FileSystem, PlatformError} from 'effect'
import {causeFrom, harnessErrors} from '@conciv/errors'

export function readOptionalText(path: string) {
  return Effect.flatMap(FileSystem.FileSystem, (fs) =>
    fs.readFileString(path).pipe(
      Effect.catch(whenMissing(null)),
      Effect.mapError((cause) => harnessErrors.CONFIG_READ_FAILED({path, ...causeFrom(cause)})),
    ),
  )
}

export function whenMissing<T>(fallback: T) {
  return <E>(error: E): Effect.Effect<T, E> =>
    PlatformError.isPlatformError(error) && error.reason._tag === 'NotFound'
      ? Effect.succeed(fallback)
      : Effect.fail(error)
}
