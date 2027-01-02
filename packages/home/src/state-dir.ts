import {randomUUID} from 'node:crypto'
import {dirname, join} from 'node:path'
import {Log} from '@internal/log/effect'
import {Effect, FileSystem, Result} from 'effect'
import {isSessionId} from '@conciv/types/chat-types'
import {CONCIV_STATE_DIR} from '@conciv/types/state-types'
import {causeFrom, engineErrors, toolErrors} from '@conciv/errors'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'

export function concivStateDir(root: string): string {
  return join(root, CONCIV_STATE_DIR)
}

function projectImagesDir(root: string): string {
  return join(concivStateDir(root), 'images')
}

export function sessionImagesDir(root: string, sessionId: string): string {
  return join(projectImagesDir(root), sessionId)
}

const imagesDirWithin = Effect.fn('core.home.imagesDirWithin')(function* (root: string) {
  const fs = yield* FileSystem.FileSystem
  const images = projectImagesDir(root)
  const found = yield* Effect.result(fs.lstat(images))
  if (Result.isFailure(found)) {
    if (found.failure.reason._tag === 'NotFound') return null
    yield* Log.warn('The attached images of this project could not be read, so none were removed', {
      root,
      cause: found.failure,
    })
    return null
  }
  if (found.success.type !== 'Directory') {
    yield* Log.warn('The attached images of this project are not a folder, so none were removed', {
      root,
      type: found.success.type,
    })
    return null
  }
  const resolved = yield* Effect.result(Effect.all([fs.realPath(root), fs.realPath(images)]))
  if (Result.isFailure(resolved)) {
    yield* Log.warn('The attached images of this project could not be resolved, so none were removed', {
      root,
      cause: resolved.failure,
    })
    return null
  }
  const [realRoot, realImages] = resolved.success
  if (realImages !== join(realRoot, CONCIV_STATE_DIR, 'images')) {
    yield* Log.warn('The attached images of this project resolve outside it, so none were removed', {
      root,
      resolved: realImages,
    })
    return null
  }
  return realImages
})

export const removeSessionImages = Effect.fn('core.home.removeSessionImages')(function* (
  root: string,
  sessionIds: readonly string[],
) {
  if (sessionIds.length === 0) return 0
  const images = yield* imagesDirWithin(root)
  if (images === null) return 0
  const named = sessionIds.filter(isSessionId)
  const refused = sessionIds.filter((sessionId) => !isSessionId(sessionId))
  if (refused.length > 0)
    yield* Log.warn('Some names this project records are not session ids, so their attached images were kept', {
      root,
      count: refused.length,
      example: refused[0],
    })
  const fs = yield* FileSystem.FileSystem
  const removed = yield* Effect.forEach(
    named,
    (sessionId) => Effect.result(fs.remove(join(images, sessionId), {recursive: true, force: true})),
    {concurrency: 'unbounded'},
  )
  const failures = removed.filter((outcome) => Result.isFailure(outcome))
  if (failures.length > 0)
    yield* Log.warn('The attached images of some sessions could not be removed', {
      root,
      count: failures.length,
      cause: failures[0]?.failure,
    })
  return named.length - failures.length
}, Effect.uninterruptible)

export const sweepSessionImages = Effect.fn('core.home.sweepSessionImages')(function* (
  root: string,
  recorded: ReadonlySet<string>,
) {
  const fs = yield* FileSystem.FileSystem
  const images = yield* imagesDirWithin(root)
  if (images === null) return
  const listed = yield* Effect.result(fs.readDirectory(images))
  if (Result.isFailure(listed)) {
    if (listed.failure.reason._tag === 'NotFound') return
    return yield* Log.warn('The attached images of this project could not be listed', {
      root,
      cause: listed.failure,
    })
  }
  const gone = listed.success.filter((sessionId) => !recorded.has(sessionId))
  const removed = yield* removeSessionImages(root, gone)
  if (removed > 0)
    yield* Log.info('The attached images of sessions this project no longer records were removed', {
      root,
      count: removed,
    })
})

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
