import {join, resolve} from 'node:path'
import {Context, Effect, FileSystem, Layer, Option, Schema, Stream} from 'effect'
import {ChildProcess} from 'effect/process'
import {ChildProcessSpawner} from 'effect/process/ChildProcessSpawner'
import {CatalogMachine} from './catalog-machine.js'

export interface ProjectFactsShape {
  readonly key: Effect.Effect<string>
  readonly fingerprint: (modules: readonly string[]) => Effect.Effect<string>
}

export const ProjectFacts = Context.Service<ProjectFactsShape>('@conciv/plugin-design/ProjectFacts')

const PACKAGE_JSON = 'package.json'
const NUL = '\0'
const STATUS_WIDTH = 3
const GONE = 'gone'

const PackageName = Schema.Struct({name: Schema.optional(Schema.String)})

export const projectFactsLayer = (cwd: string) =>
  Layer.effect(ProjectFacts)(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const spawner = yield* ChildProcessSpawner

      const git = (args: readonly string[]) =>
        Effect.scoped(
          Effect.gen(function* () {
            const handle = yield* spawner.spawn(ChildProcess.make('git', [...args], {cwd, stdin: 'ignore'}))
            const stdout = yield* handle.stdout.pipe(Stream.decodeText, Stream.mkString)
            const code = yield* handle.exitCode
            return code === 0 ? Option.some(stdout) : Option.none<string>()
          }),
        ).pipe(Effect.orElseSucceed(() => Option.none<string>()))

      const stamped = (files: readonly string[]) =>
        Effect.map(
          Effect.forEach(files, (file) =>
            Effect.map(Effect.option(fs.stat(file)), (info) => {
              const mtime = Option.isSome(info) ? Option.getOrUndefined(info.value.mtime) : undefined
              return `${file}\t${mtime === undefined ? GONE : mtime.valueOf()}`
            }),
          ),
          (lines) => lines.toSorted(),
        )

      const packageName = fs.readFileString(join(cwd, PACKAGE_JSON)).pipe(
        Effect.flatMap(Schema.decodeUnknownEffect(Schema.fromJsonString(PackageName))),
        Effect.map((manifest) => (manifest.name === undefined || manifest.name === '' ? cwd : manifest.name)),
        Effect.orElseSucceed(() => cwd),
      )

      const key = yield* Effect.cached(
        Effect.gen(function* () {
          const [remote, prefix, tracked] = yield* Effect.all([
            git(['remote', 'get-url', 'origin']),
            git(['rev-parse', '--show-prefix']),
            git(['ls-files', '--error-unmatch', PACKAGE_JSON]),
          ])
          if (Option.isSome(remote) && Option.isSome(prefix) && Option.isSome(tracked))
            return `${remote.value.trim()}#${prefix.value.trim()}`
          return yield* packageName
        }),
      )

      const fingerprint = (modules: readonly string[]) =>
        Effect.gen(function* () {
          const tree = yield* git(['rev-parse', 'HEAD^{tree}'])
          if (Option.isNone(tree))
            return CatalogMachine.fingerprintHash(yield* stamped(modules.map((module) => resolve(cwd, module))))
          const [top, status] = yield* Effect.all([
            git(['rev-parse', '--show-toplevel']),
            git(['status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=all']),
          ])
          const root = Option.getOrElse(top, () => cwd).trim()
          const dirty = Option.getOrElse(status, () => '')
            .split(NUL)
            .filter((entry) => entry !== '')
            .map((entry) => join(root, entry.slice(STATUS_WIDTH)))
          return CatalogMachine.fingerprintHash([tree.value.trim(), ...(yield* stamped(dirty))])
        })

      return {key, fingerprint} satisfies ProjectFactsShape
    }),
  )
