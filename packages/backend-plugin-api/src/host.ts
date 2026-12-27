import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {Effect, FileSystem} from 'effect'
import {causeFrom, pluginHostErrors} from '@conciv/errors'
import path from 'node:path'
import {z} from 'zod'
import {importModule, resolveModule} from './util/runtime-import.js'

export interface Target {
  readonly directory: string
  readonly name?: string
}

export interface Entrypoints {
  readonly server?: string
  readonly rpc?: string
  readonly experimental?: string
}

export function resolve(input: Target): Promise<Entrypoints> {
  return Effect.runPromise(resolveEntries(input).pipe(Effect.provide(NodeFileSystem.layer)))
}

export const resolveEntries = Effect.fn('PluginModule.resolve')(function* (input: Target) {
  const manifest = input.name ? undefined : yield* packageManifest(input.directory)
  const target =
    typeof manifest?.name === 'string' && manifest.exports !== undefined ? {...input, name: manifest.name} : input
  const entry = Effect.fn('PluginModule.entry')(function* (subpaths: readonly string[]) {
    for (const subpath of subpaths) {
      const specifier = target.name
        ? [target.name, subpath].filter(Boolean).join('/')
        : path.resolve(target.directory, subpath || 'index')
      const resolved = yield* resolveModule(specifier, target.directory).pipe(
        Effect.catchIf(
          (error) => hasCode(error.cause, resolutionMisses),
          () => Effect.succeed(undefined),
        ),
      )
      if (resolved) return resolved
    }
    return undefined
  })
  const experimental = yield* target.name
    ? entry(['plugin-experimental'])
    : entry(['plugin-experimental.cjs', 'plugin-experimental.js'])
  return {
    server: yield* entry(['server', '']),
    rpc: yield* entry(['rpc']),
    experimental: experimental && /\.c?js$/.test(experimental) ? experimental : undefined,
  }
})

export {importModule as load}

export const packageId = Effect.fn('PluginModule.packageId')(function* (target: Target) {
  if (target.name) return target.name
  const name = (yield* packageManifest(target.directory))?.name
  return typeof name === 'string' && name ? name : path.basename(target.directory)
})

const resolutionMisses = [
  'ENOENT',
  'ENOTDIR',
  'MODULE_NOT_FOUND',
  'ERR_MODULE_NOT_FOUND',
  'ERR_PACKAGE_PATH_NOT_EXPORTED',
  'ERR_UNSUPPORTED_DIR_IMPORT',
]

const CodedError = z.object({code: z.unknown()})

function hasCode(error: unknown, codes: readonly string[]) {
  const parsed = CodedError.safeParse(error)
  return error instanceof Error && parsed.success && codes.includes(String(parsed.data.code))
}

const Manifest = z.object({name: z.unknown().optional(), exports: z.unknown().optional()})

const packageManifest = Effect.fn('PluginModule.packageManifest')(function* (directory: string) {
  const fs = yield* FileSystem.FileSystem
  const text = yield* fs
    .readFileString(path.join(directory, 'package.json'))
    .pipe(
      Effect.catch((error) =>
        hasCode(error.reason.cause, ['ENOENT'])
          ? Effect.succeed(undefined)
          : Effect.fail(
              pluginHostErrors.TARGET_READ_FAILED({target: directory, ...causeFrom(error.reason.cause ?? error)}),
            ),
      ),
    )
  if (text === undefined) return undefined
  const parsed = Manifest.safeParse(parseJson(text))
  return parsed.success ? parsed.data : undefined
})

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}
