import {Log} from '@conciv/backend-plugin-api/effect'
import {Effect, FileSystem, Layer, Path, Ref} from 'effect'
import type {Dialect} from '../model/dialect.js'
import type {CssomNode} from '../model/nodes.js'
import {NO_DIALECT} from '../pairing/tolerances.js'
import {Vocabulary} from '../services/vocabulary.js'
import {readDeclaredBreakpoints, type DeclaredBreakpoints} from './declared-breakpoints.js'
import {readReading} from './reading-harvest.js'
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

const NOTHING = 0

const HARVEST_ALONE = 'the dialect is the harvest of the project files alone and names only what those files declare'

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
    const joined = joinHarvests(sheets)
    if (joined.unread.length > NOTHING)
      yield* Log.warn('design could not read every stylesheet of this project, so the widths it states may be fewer', {
        unread: joined.unread.length,
        sources: joined.unread.map((one) => one.source),
        reasons: joined.unread.map((one) => one.reason),
      })
    return joined
  })

export const projectVocabularyLayer = (input: {readonly root: string; readonly harvest: Ref.Ref<BundlerHarvest>}) =>
  Layer.effect(Vocabulary)(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const read = readProjectHarvest({fs, path, root: input.root})
      const files = yield* Ref.make<CssHarvest | null>(null)
      const harvested = (): Effect.Effect<CssHarvest> =>
        Effect.gen(function* () {
          const held = yield* Ref.get(files)
          const fromFiles = held ?? (yield* Effect.tap(read, (harvest) => Ref.set(files, harvest)))
          const bundled = yield* Ref.get(input.harvest)
          return joinHarvests([...bundled.values(), fromFiles])
        })
      const spoken = (): Effect.Effect<Dialect> =>
        Effect.map(harvested(), (joined) => (isEmptyHarvest(joined) ? NO_DIALECT : readDialect(joined)))
      const spokenAt = (asked: {readonly nodes: readonly CssomNode[]}): Effect.Effect<Dialect> =>
        Effect.gen(function* () {
          const reading = readReading({nodes: asked.nodes})
          if (reading.account.carrying === NOTHING)
            yield* Log.warn('design read no custom property resolved at any element of the page', {
              ...reading.account,
              detail: HARVEST_ALONE,
            })
          const joined = joinHarvests([reading.harvest, yield* harvested()])
          return isEmptyHarvest(joined) ? NO_DIALECT : readDialect(joined)
        })
      const boundaries = (): Effect.Effect<DeclaredBreakpoints> => Effect.map(harvested(), readDeclaredBreakpoints)
      return {spoken, spokenAt, boundaries}
    }),
  )
