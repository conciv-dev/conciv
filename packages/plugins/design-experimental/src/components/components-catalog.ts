import {Effect, Layer, Ref, type Schema} from 'effect'
import {z} from 'zod'
import {ComponentMarkSchema, type ComponentMark, type Ranking} from '../model/component.js'
import {ProjectComponents} from '../services/components.js'
import {listedCatalog, shownComponent, type ComponentMarks} from './rank.js'
import type {ModuleComponents} from './read-module.js'
import type {RouteReader} from './route-sources.js'

const MARKS_KEY = 'components/marks'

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

export const componentsCatalogLayer = (input: {
  readonly storage: ComponentStorage
  readonly ranking: Ranking
  readonly routes: RouteReader
}): Layer.Layer<ProjectComponents> =>
  Layer.effect(ProjectComponents)(
    Effect.gen(function* () {
      const walked = yield* Ref.make<ReadonlyMap<string, ModuleComponents>>(new Map())
      const modules = (): Effect.Effect<readonly ModuleComponents[]> =>
        Ref.get(walked).pipe(Effect.map((held) => [...held.values()]))
      return {
        record: (module) => Ref.update(walked, (held) => new Map(held).set(module.file, module)),
        listed: (asked) =>
          Effect.all([modules(), readMarks(input.storage), input.routes()]).pipe(
            Effect.map(([read, marks, reading]) =>
              listedCatalog({modules: read, marks, ranking: input.ranking, reading, limit: asked.limit}),
            ),
          ),
        shown: (name) =>
          Effect.all([modules(), readMarks(input.storage), input.routes()]).pipe(
            Effect.map(([read, marks, reading]) =>
              shownComponent({modules: read, marks, ranking: input.ranking, reading, name}),
            ),
          ),
        mark: (asked) => writeMark({storage: input.storage, name: asked.name, mark: asked.mark}),
      } satisfies ProjectComponents
    }),
  )
