import {randomUUID} from 'node:crypto'
import {Log} from '@internal/log'
import {Effect, FileSystem} from 'effect'
import {mkdir, writeFile} from 'node:fs/promises'
import {dirname, join} from 'node:path'
import {z} from 'zod'
import {causeFrom, engineErrors, toolErrors} from '@conciv/errors'
import {CONCIV_STATE_DIR} from '@conciv/types/state-types'

export function concivStateDir(root: string): string {
  return join(root, CONCIV_STATE_DIR)
}

const CONCIV_STATE_GITIGNORE = ['*', '!.gitignore', '!settings/', '!settings/**', ''].join('\n')

const ExistingFileErrorSchema = z.object({code: z.literal('EEXIST')})

export async function createConcivStateDir(stateDir: string): Promise<string> {
  await mkdir(stateDir, {recursive: true})
  const ignoreFile = join(stateDir, '.gitignore')
  try {
    await writeFile(ignoreFile, CONCIV_STATE_GITIGNORE, {flag: 'wx'})
  } catch (error) {
    if (!ExistingFileErrorSchema.safeParse(error).success)
      throw toolErrors.STATE_IGNORE_UNWRITABLE({file: ignoreFile, ...causeFrom(error)})
  }
  return stateDir
}

export const ensureStateDirectory = Effect.fn('core.ensureStateDirectory')(function* (stateDir: string) {
  const fs = yield* FileSystem.FileSystem
  yield* fs
    .makeDirectory(stateDir, {recursive: true})
    .pipe(Effect.mapError((cause) => engineErrors.STATE_DIRECTORY_FAILED(causeFrom(cause))))
  const file = join(stateDir, '.gitignore')
  yield* fs.writeFileString(file, CONCIV_STATE_GITIGNORE, {flag: 'wx'}).pipe(
    Effect.catchIf(
      (error) => error.reason._tag === 'AlreadyExists',
      () => Effect.void,
    ),
    Effect.mapError((cause) => toolErrors.STATE_IGNORE_UNWRITABLE({file, ...causeFrom(cause)})),
  )
  return stateDir
})

const FILE_MODE = 0o600
export const savePrivateFile = Effect.fn('core.savePrivateFile')(
  function* (path: string, contents: string) {
    const fs = yield* FileSystem.FileSystem
    yield* fs.makeDirectory(dirname(path), {recursive: true})
    const tempPath = yield* Effect.acquireRelease(
      Effect.sync(() => `${path}.${process.pid}.${randomUUID()}.tmp`),
      (temp, exit) =>
        exit._tag === 'Success'
          ? Effect.void
          : fs
              .remove(temp, {force: true})
              .pipe(
                Effect.catch((cause) => Log.warn('A temporary engine file could not be removed', {path: temp, cause})),
              ),
    )
    yield* fs.writeFileString(tempPath, contents, {mode: FILE_MODE})
    yield* fs.chmod(tempPath, FILE_MODE)
    yield* fs.rename(tempPath, path)
  },
  Effect.scoped,

  Effect.mapError((cause) => engineErrors.PRIVATE_FILE_FAILED(causeFrom(cause))),
)
