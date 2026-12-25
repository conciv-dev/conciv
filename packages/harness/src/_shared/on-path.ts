import {constants} from 'node:fs'
import {access} from 'node:fs/promises'
import {delimiter, join, resolve} from 'node:path'
import {Effect} from 'effect'
import {causeFrom, harnessErrors} from '@conciv/errors'

export const onPath = Effect.fn('core.harness.onPath')(function* (path: string, bin: string, cwd: string) {
  const directories = path.split(delimiter).map((entry) => resolve(cwd, entry))
  const found = yield* Effect.forEach(
    directories,
    (dir) =>
      Effect.isSuccess(
        Effect.tryPromise({
          try: () => access(join(dir, bin), constants.X_OK),
          catch: (cause) => harnessErrors.CLI_ACCESS_FAILED({bin, ...causeFrom(cause)}),
        }),
      ),
    {concurrency: 'unbounded'},
  )
  return found.includes(true)
})
