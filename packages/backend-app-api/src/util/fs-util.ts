import {Context, Effect, FileSystem, Layer, Path} from 'effect'
import type {PlatformError} from 'effect/PlatformError'
import type {EvlogError} from 'evlog'
import {causeFrom, filesystemErrors} from '@conciv/errors'

export namespace FSUtil {
  export type Error = PlatformError | EvlogError

  export interface Interface extends FileSystem.FileSystem {
    readonly isDir: (path: string) => Effect.Effect<boolean, EvlogError>
    readonly isFile: (path: string) => Effect.Effect<boolean, EvlogError>
    readonly existsSafe: (path: string) => Effect.Effect<boolean>
    readonly readFileStringSafe: (path: string) => Effect.Effect<string | undefined, Error>
    readonly readJson: (path: string) => Effect.Effect<unknown, Error>
    readonly ensureDir: (path: string) => Effect.Effect<void, Error>
    readonly resolve: (path: string) => Effect.Effect<string>
  }

  export const Service = Context.Service<Interface>('@conciv/FSUtil')

  export const layer = Layer.effect(
    Service,
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const windows = path.sep === '\\'

      const existsSafe = Effect.fn('FileSystem.existsSafe')(function* (target: string) {
        return yield* fs.exists(target).pipe(Effect.orElseSucceed(() => false))
      })

      const readFileStringSafe = Effect.fn('FileSystem.readFileStringSafe')(function* (target: string) {
        return yield* fs.readFileString(target).pipe(
          Effect.catchIf(
            (error) => error.reason._tag === 'NotFound' || isAccessDenied(error),
            () => Effect.undefined,
          ),
        )
      })

      const checkType = (target: string, type: 'File' | 'Directory') =>
        fs.stat(target).pipe(
          Effect.map((info) => info.type === type),
          Effect.catchIf(
            (error) => error.reason._tag === 'NotFound',
            () => Effect.succeed(false),
          ),
          Effect.mapError((cause) =>
            filesystemErrors.FILESYSTEM_FAILED({method: 'stat', ...causeFrom(cause, {target})}),
          ),
        )
      const isDir = Effect.fn('FileSystem.isDir')((target: string) => checkType(target, 'Directory'))
      const isFile = Effect.fn('FileSystem.isFile')((target: string) => checkType(target, 'File'))

      const resolve = Effect.fnUntraced(function* (input: string) {
        const resolved = path.resolve(windows ? windowsPath(input) : input)
        return yield* fs.realPath(resolved).pipe(
          Effect.map((real) => (windows && real.toLowerCase() === resolved.toLowerCase() ? resolved : real)),
          Effect.catchIf(
            (error) => error.reason._tag === 'NotFound' || isAccessDenied(error),
            () => Effect.succeed(resolved),
          ),
          Effect.orDie,
        )
      })

      const readJson = Effect.fn('FileSystem.readJson')(function* (target: string) {
        const text = yield* fs.readFileString(target)
        return yield* Effect.try({
          try: () => JSON.parse(text),
          catch: (cause) =>
            filesystemErrors.FILESYSTEM_FAILED({
              method: 'readJson',
              cause: cause instanceof globalThis.Error ? cause : undefined,
            }),
        })
      })

      const ensureDir = Effect.fn('FileSystem.ensureDir')(function* (target: string) {
        yield* fs.makeDirectory(target, {recursive: true}).pipe(
          Effect.catchIf(
            (error) => error.reason._tag === 'AlreadyExists',
            (error) => isDir(target).pipe(Effect.flatMap((exists) => (exists ? Effect.void : Effect.fail(error)))),
          ),
        )
      })

      return Service.of({
        ...fs,
        existsSafe,
        readFileStringSafe,
        isDir,
        isFile,
        resolve,
        readJson,
        ensureDir,
      })
    }),
  )

  export function isAccessDenied(error: PlatformError) {
    if (error.reason._tag === 'PermissionDenied') return true
    const cause = error.reason.cause
    return (
      error.reason._tag === 'Unknown' && cause instanceof globalThis.Error && 'code' in cause && cause.code === 'EPERM'
    )
  }

  export function windowsPath(p: string): string {
    return p
      .replace(/^\/([a-zA-Z]):(?:[\\/]|$)/, (_, drive) => `${drive.toUpperCase()}:/`)
      .replace(/^\/([a-zA-Z])(?:\/|$)/, (_, drive) => `${drive.toUpperCase()}:/`)
      .replace(/^\/cygdrive\/([a-zA-Z])(?:\/|$)/, (_, drive) => `${drive.toUpperCase()}:/`)
      .replace(/^\/mnt\/([a-zA-Z])(?:\/|$)/, (_, drive) => `${drive.toUpperCase()}:/`)
  }

  export const ignoredDirectories = ['node_modules', '.git', '.venv', 'venv', '__pycache__']

  export const ignoreGlobs = [...ignoredDirectories, `**/{${ignoredDirectories.join(',')}}/**`]

  export function contains(path: Path.Path, parent: string, child: string) {
    const result = path.relative(parent, child)
    return result === '' || (!path.isAbsolute(result) && result !== '..' && !result.startsWith(`..${path.sep}`))
  }
}
