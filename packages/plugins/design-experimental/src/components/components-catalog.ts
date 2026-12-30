import {z} from 'zod'
import {readObtain} from './obtain.js'
import {availableExports} from './available.js'
import {projectModules} from './project-modules.js'
import type {RouteReader} from './route-sources.js'
import {Log} from '@conciv/backend-plugin-api/effect'
import type {ModuleComponents} from './read-module.js'
import type {ModuleResolve} from '../identity/stamper.js'
import {ProjectComponents} from '../services/components.js'
import {Effect, FileSystem, Layer, Ref, type Schema} from 'effect'
import {type ComponentMarks, listedCatalog, readUnresolved, shownComponent} from './rank.js'
import {
  type AvailableComponent,
  canonicalName,
  type ComponentMark,
  ComponentMarkSchema,
  type Ranking,
} from '../model/component.js'

const MARKS_KEY = 'components/marks'

const NONE = 0

const SAID_EXAMPLES = 5

const NO_MARKS: ComponentMarks = {}

const MarksSchema = z.record(z.string().min(1), ComponentMarkSchema)

export type ComponentStorage = {
  readonly get: (key: string) => Effect.Effect<Schema.Json | undefined>
  readonly set: (key: string, value: Schema.Json) => Effect.Effect<void>
}

const readMarks = (storage: ComponentStorage): Effect.Effect<ComponentMarks> =>
  storage.get(MARKS_KEY).pipe(
    Effect.map((held) => {
      const read = MarksSchema.safeParse(held)
      return read.success ? read.data : NO_MARKS
    }),
    Effect.orElseSucceed(() => NO_MARKS),
  )

const writeMark = (input: {
  readonly storage: ComponentStorage
  readonly name: string
  readonly mark: ComponentMark | null
}): Effect.Effect<void> =>
  Effect.gen(function* () {
    const held = yield* readMarks(input.storage)
    const kept = Object.fromEntries(Object.entries(held).filter(([name]) => name !== input.name))
    const marks = input.mark === null ? kept : {...kept, [input.name]: input.mark}
    yield* input.storage.set(MARKS_KEY, marks)
  })

const sayUnresolved = (modules: readonly ModuleComponents[]): Effect.Effect<void> => {
  const unresolved = readUnresolved(modules)
  const shown = unresolved.slice(NONE, SAID_EXAMPLES)
  return unresolved.length === NONE
    ? Effect.void
    : Log.warn(
        'design read import specifiers that name neither a package nor a project file, so the components they bring in are listed with no package and no file',
        {
          unresolved: unresolved.length,
          specifiers: shown.map((one) => one.specifier),
          files: shown.map((one) => one.file),
          reasons: shown.map((one) => one.reason),
        },
      )
}

export const componentsCatalogLayer = (input: {
  readonly root: string
  readonly storage: ComponentStorage
  readonly ranking: Ranking
  readonly routes: RouteReader
  readonly resolve: ModuleResolve
}): Layer.Layer<ProjectComponents, never, FileSystem.FileSystem> =>
  Layer.effect(ProjectComponents)(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const walked = yield* Ref.make<ReadonlyMap<string, ModuleComponents>>(new Map())
      const written = yield* Effect.cached(projectModules({fs, root: input.root, resolve: input.resolve}))
      const modules = (): Effect.Effect<readonly ModuleComponents[]> =>
        Effect.all([written, Ref.get(walked)]).pipe(
          Effect.map(([read, held]) => {
            const found = new Map(read.map((one) => [one.file, one] as const))
            for (const [file, one] of held) found.set(file, one)
            return [...found.values()]
          }),
        )
      const surface = yield* Effect.cached(availableExports({fs, root: input.root, resolve: input.resolve}))
      const available = (names: readonly string[]): Effect.Effect<readonly AvailableComponent[]> =>
        names.length === NONE
          ? Effect.succeed([])
          : surface.pipe(
              Effect.map((held) => {
                const found = new Map<string, AvailableComponent>()
                for (const name of names) {
                  const one = held.get(canonicalName(name))
                  if (one !== undefined && !found.has(one.name)) found.set(one.name, one)
                }
                return [...found.values()]
              }),
              Effect.withSpan('design.available'),
            )
      return {
        obtain: modules().pipe(Effect.flatMap((read) => readObtain({fs, root: input.root, modules: read}))),
        record: (module) => Ref.update(walked, (held) => new Map(held).set(module.file, module)),
        listed: (asked) =>
          Effect.all([modules(), readMarks(input.storage), input.routes()]).pipe(
            Effect.tap(([read]) => sayUnresolved(read)),
            Effect.map(([read, marks, reading]) =>
              listedCatalog({modules: read, marks, ranking: input.ranking, reading, limit: asked.limit}),
            ),
            Effect.withSpan('design.catalog'),
          ),
        shown: (name) =>
          Effect.all([modules(), readMarks(input.storage), input.routes()]).pipe(
            Effect.tap(([read]) => sayUnresolved(read)),
            Effect.map(([read, marks, reading]) =>
              shownComponent({modules: read, marks, ranking: input.ranking, reading, name}),
            ),
            Effect.flatMap((catalog) =>
              catalog.components.length > NONE
                ? Effect.succeed(catalog)
                : available([name]).pipe(Effect.map((read) => ({...catalog, available: [...read]}))),
            ),
            Effect.withSpan('design.catalog'),
          ),
        available,
        mark: (asked) => writeMark({storage: input.storage, name: asked.name, mark: asked.mark}),
      } satisfies ProjectComponents
    }),
  )
