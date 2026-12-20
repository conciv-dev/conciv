import {Effect, FileSystem, Layer, Path, Ref} from 'effect'
import type {Dialect} from '../model/dialect.js'
import type {Fingerprint} from '../model/tree.js'
import {NO_DIALECT} from '../pairing/tolerances.js'
import {Vocabulary} from '../services/vocabulary.js'
import {
  readDialect,
  harvestCss,
  isEmptyHarvest,
  joinHarvests,
  type BundlerHarvest,
  type CssHarvest,
} from './css-harvest.js'

const STYLESHEETS = '**/*.css'

const UNREAD = ''

const NOT_A_PROJECT_STYLESHEET: readonly string[] = [
  '**/node_modules/**',
  '**/dist/**',
  '**/build/**',
  '**/coverage/**',
  '**/.generated/**',
  '**/.next/**',
  '**/.turbo/**',
  '**/.output/**',
]

const MAX_STYLESHEETS = 200

const readProjectHarvest = (input: {
  readonly fs: FileSystem.FileSystem
  readonly path: Path.Path
  readonly root: string
}): Effect.Effect<CssHarvest> =>
  Effect.gen(function* () {
    const found = yield* input.fs
      .glob(STYLESHEETS, {root: input.root, exclude: NOT_A_PROJECT_STYLESHEET})
      .pipe(Effect.orElseSucceed((): readonly string[] => []))
    const sheets = yield* Effect.forEach(found.toSorted().slice(0, MAX_STYLESHEETS), (file) =>
      input.fs.readFileString(input.path.resolve(input.root, file)).pipe(
        Effect.orElseSucceed(() => UNREAD),
        Effect.map((css) => harvestCss({source: input.path.relative(input.root, file), css, from: 'parsed'})),
      ),
    )
    return joinHarvests(sheets)
  })

export const projectVocabularyLayer = (input: {readonly root: string; readonly harvest: Ref.Ref<BundlerHarvest>}) =>
  Layer.effect(Vocabulary)(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const read = readProjectHarvest({fs, path, root: input.root})
      const files = yield* Ref.make<CssHarvest | null>(null)
      const spoken = (): Effect.Effect<Dialect> =>
        Effect.gen(function* () {
          const held = yield* Ref.get(files)
          const fromFiles = held ?? (yield* Effect.tap(read, (harvest) => Ref.set(files, harvest)))
          const bundled = yield* Ref.get(input.harvest)
          const joined = joinHarvests([...bundled.values(), fromFiles])
          return isEmptyHarvest(joined) ? NO_DIALECT : readDialect(joined)
        })
      return {at: (_unused: Fingerprint) => spoken()}
    }),
  )
