import {Effect, FileSystem, Path, Ref, Schema} from 'effect'
import type {EvlogError} from 'evlog'
import {parseSync} from 'oxc-parser'
import type {BundlerHooks} from '@conciv/backend-plugin-api/effect/plugin'
import {designErrors} from '../errors/errors.js'
import {StampMachine} from './stamp-machine.js'

function parseModule(file: string, code: string): Effect.Effect<StampMachine.Parsed, EvlogError> {
  return Effect.try({
    try: () => parseSync(file, code, {sourceType: 'module', lang: file.endsWith('.tsx') ? 'tsx' : 'jsx'}),
    catch: (cause) => designErrors.UNPARSED({file, detail: String(cause)}),
  }).pipe(
    Effect.flatMap((parsed) => {
      const [error] = parsed.errors
      if (error !== undefined) return Effect.fail(designErrors.UNPARSED({file, detail: error.message}))
      return Effect.succeed(StampMachine.readParsed(parsed.program))
    }),
  )
}

function readDisk(file: string, expected: number) {
  return Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const text = yield* fs.readFileString(file).pipe(
      Effect.catchReason('PlatformError', 'NotFound', () => Effect.succeed(null)),
      Effect.mapError((cause) => designErrors.UNREADABLE({file, detail: cause.message, cause})),
    )
    if (text === null) return null
    const parsed = yield* parseModule(file, text).pipe(Effect.orElseSucceed(() => null))
    if (parsed === null || parsed.openings.length !== expected) return null
    return {text, openings: parsed.openings} satisfies StampMachine.Disk
  })
}

const ReactManifest = Schema.fromJsonString(Schema.Struct({version: Schema.String}))

export function readReactVersion(root: string) {
  return Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const file = path.join(root, 'node_modules', 'react', 'package.json')
    const text = yield* fs.readFileString(file).pipe(
      Effect.catchReason('PlatformError', 'NotFound', () => Effect.succeed(null)),
      Effect.mapError((cause) => designErrors.UNREADABLE({file, detail: cause.message, cause})),
    )
    if (text === null) return null
    const manifest = yield* Schema.decodeUnknownEffect(ReactManifest)(text).pipe(
      Effect.mapError((cause) => designErrors.UNREADABLE({file, detail: cause.message, cause})),
    )
    return manifest.version
  })
}

export function stampHooks(input: {
  readonly keys: Ref.Ref<StampMachine.KeyFiles>
  readonly root: string
  readonly fs: FileSystem.FileSystem
  readonly react: string | null
}): BundlerHooks {
  const functionRefs = StampMachine.functionRefs(input.react)
  const transform = (code: string, id: string) =>
    Effect.gen(function* () {
      const file = StampMachine.moduleFile(id)
      if (file === null) return null
      const parsed = yield* parseModule(file, code).pipe(Effect.orElseSucceed(() => null))
      if (parsed === null || parsed.openings.length === 0) return null
      const disk = yield* readDisk(file, parsed.openings.length)
      const before = (yield* Ref.get(input.keys))[file]
      const stamped = StampMachine.stampModule({before, root: input.root, file, code, parsed, disk, functionRefs})
      const {keyed} = stamped
      if (keyed !== null) yield* Ref.update(input.keys, (files) => ({...files, [file]: keyed}))
      return stamped.output
    }).pipe(Effect.provideService(FileSystem.FileSystem, input.fs))
  return {
    transform,
    resolveId: (id) => Effect.succeed(id === StampMachine.STAMP_MODULE ? StampMachine.STAMP_MODULE_ID : null),
    load: (id) => Effect.succeed(id === StampMachine.STAMP_MODULE_ID ? StampMachine.STAMP_MODULE_CODE : null),
  }
}
