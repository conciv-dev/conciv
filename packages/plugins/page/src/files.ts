export * as PageFiles from './files.js'
import type {EvlogError} from 'evlog'
import * as Tool from '@conciv/protocol/schema/tool'
import {causeFrom, pageErrors} from './errors/errors.js'
import {Effect, type FileSystem, type Path} from 'effect'
import {CONCIV_STATE_DIR} from '@conciv/types/state-types'
import {type File, MAX_FILE_BYTES} from '@conciv/protocol/page'

export type Disk = {readonly fileSystem: FileSystem.FileSystem; readonly path: Path.Path; readonly root: string}

export function save(files: readonly File[], disk: Disk) {
  return saving(files, disk).pipe(Effect.mapError(failure))
}
import {errorMessage} from '@conciv/errors'

function saving(files: readonly File[], {fileSystem, path, root}: Disk) {
  return Effect.gen(function* () {
    if (files.length === 0) return []
    if (files.reduce((size, file) => size + file.data.byteLength, 0) > MAX_FILE_BYTES)
      return yield* Effect.fail(pageErrors.FILES_TOO_LARGE())
    const screenshots = path.join(CONCIV_STATE_DIR, 'screenshots')
    yield* fileSystem.makeDirectory(path.join(root, screenshots), {recursive: true}).pipe(Effect.mapError(notSaved))
    return yield* Effect.forEach(
      files,
      (file) => {
        const saved = path.join(screenshots, `${crypto.randomUUID()}${path.extname(captureName(file.name))}`)
        return fileSystem
          .writeFile(path.join(root, saved), file.data, {flag: 'wx'})
          .pipe(
            Effect.mapError(notSaved),
            Effect.as({id: file.id, name: file.name, mime: file.mime, bytes: file.data.byteLength, path: saved}),
          )
      },
      {concurrency: 'unbounded'},
    )
  })
}

function captureName(name: string) {
  const sanitized = name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-160)
  if (!sanitized || /^\.{1,2}$/.test(sanitized) || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i.test(sanitized))
    return 'capture'
  return sanitized
}

function notSaved(cause: unknown) {
  return pageErrors.FILES_NOT_SAVED(causeFrom(cause))
}

function failure(error: EvlogError) {
  const advice = [error.message, error.why, error.fix].filter(Boolean).join(' ')
  if (error.code !== pageErrors.FILES_NOT_SAVED.code) return Tool.toolError({message: advice, error})
  const cause = error.cause
  const detail = errorMessage(cause)
  return Tool.toolError({message: `${advice} Details: ${detail.slice(0, 400)}`, error: cause})
}
