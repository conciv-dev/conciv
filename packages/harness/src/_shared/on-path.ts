import {constants} from 'node:fs'
import {access} from 'node:fs/promises'
import {delimiter, join, resolve} from 'node:path'
import {Effect} from 'effect'
import {z} from 'zod'
import {causeFrom, harnessErrors} from '@conciv/errors'

const AbsentCandidate = z.object({code: z.enum(['ENOENT', 'ENOTDIR'])})

export const onPath = Effect.fn('core.harness.onPath')(function* (path: string, bin: string, cwd: string) {
  const directories = path.split(delimiter).map((entry) => resolve(cwd, entry))
  const found = yield* Effect.forEach(
    directories,
    (dir) =>
      Effect.tryPromise({try: () => access(join(dir, bin), constants.X_OK), catch: (cause) => cause}).pipe(
        Effect.as(true),
        Effect.catchIf(
          (cause) => AbsentCandidate.safeParse(cause).success,
          () => Effect.succeed(false),
        ),
        Effect.mapError((cause) => harnessErrors.CLI_ACCESS_FAILED({bin, ...causeFrom(cause)})),
        Effect.result,
      ),
    {concurrency: 'unbounded'},
  )
  if (found.some((entry) => entry._tag === 'Success' && entry.success)) return true
  const failed = found.find((entry) => entry._tag === 'Failure')
  if (failed) return yield* Effect.fail(failed.failure)
  return false
})
