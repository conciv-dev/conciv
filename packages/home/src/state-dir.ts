import {Log} from '@internal/log'
import {randomUUID} from 'node:crypto'
import {dirname, join} from 'node:path'
import {Effect, FileSystem, Result} from 'effect'
import {CONCIV_STATE_DIR} from '@conciv/types/state-types'
import {causeFrom, engineErrors, toolErrors} from '@conciv/errors'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'

export function concivStateDir(root: string): string {
  return join(root, CONCIV_STATE_DIR)
}

function projectImagesDir(root: string): string {
  return join(concivStateDir(root), 'tmp', 'images')
}

export function sessionImagesDir(root: string, sessionId: string): string {
  return join(projectImagesDir(root), sessionId)
}

export const releaseSessionImages = Effect.fn('core.home.releaseSessionImages')(
  function* (root: string, sessionId: string) {
    const fs = yield* FileSystem.FileSystem
    yield* fs
      .remove(sessionImagesDir(root, sessionId), {recursive: true, force: true})
      .pipe(
        Effect.catch((cause) =>
          Log.warn('The attached images of a session could not be removed', {root, sessionId, cause}),
        ),
      )
  },
  Effect.uninterruptible,
  Effect.provide(NodeFileSystem.layer),
)

export const sweepSessionImages = Effect.fn('core.home.sweepSessionImages')(
  function* (root: string, live: ReadonlySet<string>) {
    const fs = yield* FileSystem.FileSystem
    const images = projectImagesDir(root)
    const listed = yield* Effect.result(fs.readDirectory(images))
    if (Result.isFailure(listed)) {
      if (listed.failure.reason._tag === 'NotFound') return
      return yield* Log.warn('The attached images of this project could not be listed', {
        root,
        cause: listed.failure,
      })
    }
    const gone = listed.success.filter((sessionId) => !live.has(sessionId))
    if (gone.length === 0) return
    const removed = yield* Effect.forEach(
      gone,
      (sessionId) => Effect.result(fs.remove(join(images, sessionId), {recursive: true, force: true})),
      {concurrency: 'unbounded'},
    )
    const failures = removed.filter((outcome) => Result.isFailure(outcome))
    if (failures.length > 0)
      yield* Log.warn('The attached images of sessions that are gone could not be removed', {
        root,
        count: failures.length,
        cause: failures[0]?.failure,
      })
    if (failures.length < gone.length)
      yield* Log.info('The attached images of sessions that are gone were removed', {
        root,
        count: gone.length - failures.length,
      })
  },
  Effect.uninterruptible,
  Effect.provide(NodeFileSystem.layer),
)

const CONCIV_STATE_GITIGNORE = ['*', '!.gitignore', '!settings/', '!settings/**', ''].join('\n')

export function createConcivStateDir(stateDir: string): Promise<string> {
  return Effect.runPromise(ensureStateDirectory(stateDir).pipe(Effect.provide(NodeFileSystem.layer)))
}

export const ensureStateDirectory = Effect.fn('core.home.ensureStateDirectory')(function* (stateDir: string) {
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
export const savePrivateFile = Effect.fn('core.home.savePrivateFile')(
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
                Effect.catch((cause) => Log.error('A temporary engine file could not be removed', {path: temp, cause})),
              ),
    )
    yield* fs.writeFileString(tempPath, contents, {mode: FILE_MODE})
    yield* fs.chmod(tempPath, FILE_MODE)
    yield* fs.rename(tempPath, path)
  },
  Effect.scoped,

  Effect.mapError((cause) => engineErrors.PRIVATE_FILE_FAILED(causeFrom(cause))),
)
