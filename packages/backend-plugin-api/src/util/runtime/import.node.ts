import {z} from 'zod'
import path from 'node:path'
import {statSync} from 'node:fs'
import type {EvlogError} from 'evlog'
import {pathToFileURL} from 'node:url'
import {Log} from '@internal/log/effect'
import {Effect, FileSystem} from 'effect'
import {registerHooks} from 'node:module'
import {constants, Script} from 'node:vm'
import {catalogError, causeFrom, pluginHostErrors} from '@conciv/errors'

export const importModule = Effect.fn('PluginModule.importModule')(function* (
  specifier: string,
  onFailure?: (cause: unknown) => EvlogError,
) {
  const failed = (cause: unknown) =>
    catalogError(cause) ??
    onFailure?.(cause) ??
    pluginHostErrors.ENTRYPOINT_UNLOADABLE({entry: specifier, ...causeFrom(cause)})
  const imported: unknown = yield* Effect.tryPromise({
    try: async () =>
      new Script(`import(${JSON.stringify(specifier)})`, {
        importModuleDynamically: constants.USE_MAIN_CONTEXT_DEFAULT_LOADER,
      }).runInThisContext(),
    catch: failed,
  })
  return yield* Effect.try({try: () => moduleExports(imported), catch: failed})
})

function moduleExports(imported: unknown) {
  if (typeof imported !== 'object' || imported === null) return imported
  const exports: unknown = Reflect.get(imported, 'module.exports')
  if (
    exports !== Reflect.get(imported, 'default') ||
    (typeof exports !== 'object' && typeof exports !== 'function') ||
    exports === null
  )
    return imported
  return Object.assign({}, imported, exports)
}

export const resolveModule = Effect.fn('PluginModule.resolveModule')(function* (specifier: string, directory: string) {
  if (path.isAbsolute(specifier)) return yield* resolveFile(specifier)
  const failed = (cause: unknown) =>
    catalogError(cause) ?? pluginHostErrors.TARGET_READ_FAILED({target: specifier, ...causeFrom(cause)})
  return yield* Effect.acquireUseRelease(
    Effect.try({
      try: () =>
        registerHooks({
          resolve(next, context, nextResolve) {
            return nextResolve(next, {...context, parentURL: pathToFileURL(path.join(directory, 'package.json')).href})
          },
        }),
      catch: failed,
    }),
    () => Effect.try({try: () => resolvePackage(specifier), catch: failed}),
    (hook) =>
      Effect.try({try: () => hook.deregister(), catch: failed}).pipe(
        Effect.catch((cause) =>
          Log.error('The plugin module resolver could not unregister its hook', {specifier, cause}),
        ),
      ),
  ).pipe(Effect.uninterruptible)
})

const resolveFile = Effect.fn('PluginModule.resolveFile')(function* (target: string) {
  const fs = yield* FileSystem.FileSystem
  const candidates = path.extname(target) ? [target] : [target, ...extensions.map((extension) => target + extension)]
  const files = yield* Effect.forEach(
    candidates,
    (candidate) =>
      fs.stat(candidate).pipe(
        Effect.map((stats) => (stats.type === 'File' ? candidate : undefined)),
        Effect.catch((error) =>
          missing(error.reason.cause)
            ? Effect.succeed(undefined)
            : Effect.fail(pluginHostErrors.TARGET_READ_FAILED({target, ...causeFrom(error.reason.cause ?? error)})),
        ),
      ),
    {concurrency: 'unbounded'},
  )
  const file = files.find((candidate) => candidate !== undefined)
  return file && pathToFileURL(file).href
})

function resolvePackage(specifier: string) {
  try {
    return resolveExisting(specifier)
  } catch (error) {
    if (path.extname(specifier) || !missing(error)) throw error
    for (const extension of extensions) {
      try {
        return resolveExisting(specifier + extension)
      } catch (cause) {
        if (!missing(cause)) throw cause
      }
    }
    throw error
  }
}

function resolveExisting(specifier: string) {
  const resolved = import.meta.resolve(specifier)
  if (resolved.startsWith('file:') && !statSync(new URL(resolved)).isFile())
    throw pluginHostErrors.MODULE_FILE_MISSING({resolved})
  return resolved
}

const extensions = ['.ts', '.tsx', '.js', '.jsx', '.mts', '.mjs', '.cts', '.cjs']

const CodedError = z.object({code: z.unknown()})

function missing(error: unknown) {
  const parsed = CodedError.safeParse(error)
  return (
    error instanceof Error &&
    parsed.success &&
    ['ENOENT', 'ENOTDIR', 'ERR_MODULE_NOT_FOUND', pluginHostErrors.MODULE_FILE_MISSING.code].includes(
      String(parsed.data.code),
    )
  )
}
