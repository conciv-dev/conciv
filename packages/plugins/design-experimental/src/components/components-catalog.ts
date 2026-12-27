import {Log} from '@conciv/backend-plugin-api/effect'
import {Effect, FileSystem, Layer, Ref, type Schema} from 'effect'
import {z} from 'zod'
import {ComponentMarkSchema, type ComponentMark, type Ranking} from '../model/component.js'
import {ProjectComponents} from '../services/components.js'
import {readObtain} from './obtain.js'
import {listedCatalog, shownComponent, readUnresolved, type ComponentMarks} from './rank.js'
import type {ModuleComponents} from './read-module.js'
import type {RouteReader} from './route-sources.js'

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
}): Layer.Layer<ProjectComponents, never, FileSystem.FileSystem> =>
  Layer.effect(ProjectComponents)(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const walked = yield* Ref.make<ReadonlyMap<string, ModuleComponents>>(new Map())
      const modules = (): Effect.Effect<readonly ModuleComponents[]> =>
        Ref.get(walked).pipe(Effect.map((held) => [...held.values()]))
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
            Effect.withSpan('design.catalog'),
          ),
        mark: (asked) => writeMark({storage: input.storage, name: asked.name, mark: asked.mark}),
      } satisfies ProjectComponents
    }),
  )
