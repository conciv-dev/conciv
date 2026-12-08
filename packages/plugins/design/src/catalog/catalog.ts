import {dirname, join, resolve} from 'node:path'
import {and, desc, eq} from 'drizzle-orm'
import {groupBy, uniq} from 'es-toolkit'
import {Clock, Context, Effect, FileSystem, Layer, Option, Ref, Schema} from 'effect'
import type {EvlogError} from 'evlog'
import {designErrors} from '../errors/errors.js'
import {Component, type Counted, type Flag, type NodeRef, type Ranked, type Token} from '../model/catalog.js'
import type {Options} from '../options.js'
import {CheckStore, StoreDb, storeFailed} from '../store/check-store.js'
import {componentFlags, components, componentScans, componentSites} from '../store/store-schema.js'
import {CatalogMachine} from './catalog-machine.js'
import {ModuleWalk} from './module-walk.js'
import {ProjectFacts} from './project-facts.js'
import {TokenMachine} from './token-machine.js'
import {Log} from '@conciv/backend-plugin-api/effect'

export interface CatalogShape {
  readonly walking: boolean
  readonly list: (query: {
    readonly live: readonly string[]
    readonly hidden: boolean
  }) => Effect.Effect<readonly Ranked[], EvlogError>
  readonly show: (
    name: string,
  ) => Effect.Effect<{readonly component: Component; readonly nodes: readonly NodeRef[]}, EvlogError>
  readonly mark: (name: string, mark: CatalogMachine.CatalogMark) => Effect.Effect<void, EvlogError>
  readonly tokens: Effect.Effect<readonly Token[], EvlogError>
  readonly resolves: (from: string, specifier: string) => Effect.Effect<boolean, EvlogError>
}

export const Catalog = Context.Service<CatalogShape>('@conciv/plugin-design/Catalog')

const PACKAGE_JSON = 'package.json'
const KIT = 'kit'

const Props = Component.fields.props
const PackageExports = Schema.Struct({name: Schema.optional(Schema.String), exports: Schema.optional(Schema.Unknown)})

export const catalogLayer = (input: {readonly cwd: string; readonly options: Options['catalog']}) =>
  Layer.effect(Catalog)(
    Effect.gen(function* () {
      const {cwd, options} = input
      const db = yield* StoreDb
      const facts = yield* ProjectFacts
      const store = yield* CheckStore
      const fs = yield* FileSystem.FileSystem
      const walk = yield* Effect.serviceOption(ModuleWalk)
      const walked = yield* Ref.make<readonly string[]>([])
      const walking = Option.isSome(walk) && options.sources.length > 0

      const lastFingerprint = (project: string) =>
        db
          .select({fingerprint: componentScans.fingerprint})
          .from(componentScans)
          .where(and(eq(componentScans.project, project), eq(componentScans.tree, cwd)))
          .orderBy(desc(componentScans.seq))
          .limit(1)
          .pipe(
            Effect.map((rows) => rows[0]?.fingerprint ?? null),
            Effect.mapError(storeFailed),
          )

      const stored = (project: string, scan: CatalogMachine.StoredScan) =>
        Effect.gen(function* () {
          const at = yield* Clock.currentTimeMillis
          const imports = CatalogMachine.importCounts(scan.scan)
          yield* db
            .transaction((tx) =>
              Effect.gen(function* () {
                yield* tx.delete(components).where(and(eq(components.project, project), eq(components.tree, cwd)))
                yield* tx
                  .delete(componentSites)
                  .where(and(eq(componentSites.project, project), eq(componentSites.tree, cwd)))
                yield* Effect.forEach(
                  scan.scan.components,
                  (component) =>
                    Effect.gen(function* () {
                      const {sites, lines, ...rest} = component
                      yield* tx.insert(components).values({
                        ...rest,
                        project,
                        tree: cwd,
                        lineStart: lines.start,
                        lineEnd: lines.end,
                        imports: imports[component.file] ?? 0,
                        previewError: null,
                        scannedAt: at,
                      })
                      if (sites.length > 0)
                        yield* tx
                          .insert(componentSites)
                          .values(sites.map((site) => ({project, tree: cwd, componentId: component.id, ...site})))
                    }),
                  {discard: true},
                )
                yield* tx.insert(componentScans).values({
                  project,
                  tree: cwd,
                  fingerprint: scan.fingerprint,
                  modules: scan.scan.modules.length,
                  components: scan.scan.components.length,
                  at,
                })
              }),
            )
            .pipe(Effect.mapError(storeFailed))
        })

      const scanIfStale = Effect.gen(function* () {
        if (Option.isNone(walk) || options.sources.length === 0) return
        const project = yield* facts.key
        const fingerprint = yield* facts.fingerprint(yield* Ref.get(walked))
        if ((yield* lastFingerprint(project)) === fingerprint) return
        const scan = yield* walk.value.scan(cwd)
        yield* Ref.set(walked, scan.modules)
        yield* stored(project, {scan, fingerprint: yield* facts.fingerprint(scan.modules)})
      })

      const rows = Effect.gen(function* () {
        yield* scanIfStale
        const project = yield* facts.key
        const sites = yield* db
          .select()
          .from(componentSites)
          .where(and(eq(componentSites.project, project), eq(componentSites.tree, cwd)))
          .pipe(Effect.mapError(storeFailed))
        const bySite = groupBy(sites, (site) => site.componentId)
        const found = yield* db
          .select()
          .from(components)
          .where(and(eq(components.project, project), eq(components.tree, cwd)))
          .pipe(Effect.mapError(storeFailed))
        return found.map((row): Counted => ({
          id: row.id,
          names: row.names,
          file: row.file,
          pkg: row.pkg,
          version: row.version,
          specifier: row.specifier,
          renders: row.renders,
          framework: row.framework,
          sentence: row.sentence,
          props: Option.getOrElse(Schema.decodeUnknownOption(Props)(row.props), () => 'see file' as const),
          usage: row.usage,
          story: row.story,
          lines: {start: row.lineStart, end: row.lineEnd},
          sites: (bySite[row.id] ?? []).map((site) => ({file: site.file, line: site.line})),
          imports: row.imports,
          previewError: row.previewError,
        }))
      })

      const flags = Effect.gen(function* () {
        const project = yield* facts.key
        const found = yield* db
          .select()
          .from(componentFlags)
          .where(eq(componentFlags.project, project))
          .pipe(Effect.mapError(storeFailed))
        return Object.fromEntries(found.map((flag): readonly [string, Flag] => [flag.componentId, flag.flag]))
      })

      const list: CatalogShape['list'] = (query) =>
        Effect.gen(function* () {
          const found = yield* rows
          return CatalogMachine.rankComponents({
            components: found,
            flags: yield* flags,
            onPage: CatalogMachine.onPageCounts({found, live: query.live, cwd}),
            hidden: query.hidden,
          })
        })

      const namedComponent = (name: string) =>
        Effect.flatMap(rows, (found) => {
          const component = CatalogMachine.findNamed(found, name)
          return component === null ? Effect.fail(designErrors.NO_COMPONENT({name})) : Effect.succeed(component)
        })

      const show: CatalogShape['show'] = (name) =>
        Effect.gen(function* () {
          const component = yield* namedComponent(name)
          const records = yield* store.read('node_components', null)
          const nodes = CatalogMachine.componentNodes(records, component.id)
          const {imports: _imports, previewError: _previewError, ...plain} = component
          return {component: plain, nodes}
        })

      const mark: CatalogShape['mark'] = (name, flag) =>
        Effect.gen(function* () {
          const component = yield* namedComponent(name)
          const project = yield* facts.key
          if (flag === 'clear') {
            yield* db
              .delete(componentFlags)
              .where(and(eq(componentFlags.project, project), eq(componentFlags.componentId, component.id)))
              .pipe(Effect.mapError(storeFailed))
            return
          }
          const at = yield* Clock.currentTimeMillis
          const row = {project, componentId: component.id, flag, at}
          yield* db
            .insert(componentFlags)
            .values(row)
            .onConflictDoUpdate({target: [componentFlags.project, componentFlags.componentId], set: row})
            .pipe(Effect.mapError(storeFailed))
        })

      const text = (file: string) => fs.readFileString(file).pipe(Effect.option)

      const packageSheets = (pkg: string, dir: string): Effect.Effect<readonly string[]> =>
        Effect.gen(function* () {
          const raw = yield* text(join(dir, PACKAGE_JSON))
          const manifest = Option.isNone(raw)
            ? Option.none()
            : Schema.decodeUnknownOption(Schema.fromJsonString(PackageExports))(raw.value)
          if (Option.isSome(manifest) && manifest.value.name === pkg)
            return TokenMachine.stylesheetTargets(manifest.value.exports).map((target) => join(dir, target))
          const parent = dirname(dir)
          return parent === dir ? [] : yield* packageSheets(pkg, parent)
        })

      const tokens: CatalogShape['tokens'] = Effect.gen(function* () {
        if (!options.tokens.includes('css')) return []
        const files =
          options.tokenFiles.length > 0
            ? options.tokenFiles.map((file) => resolve(cwd, file))
            : uniq(
                (yield* Effect.forEach(
                  (yield* list({live: [], hidden: false})).filter(
                    (component) => component.tier === KIT && component.pkg !== null,
                  ),
                  (component) => packageSheets(component.pkg ?? '', dirname(resolve(cwd, component.file))),
                )).flat(),
              )
        const read = yield* Effect.forEach(files, (file) =>
          Effect.flatMap(text(file), (css) =>
            Option.isNone(css)
              ? Effect.succeed([])
              : Effect.try(() => TokenMachine.tokensIn(file, css.value)).pipe(
                  Effect.catch((cause) =>
                    Effect.as(Log.warn('design skipped the tokens of a file: it does not parse', {file, cause}), []),
                  ),
                ),
          ),
        )
        return read.flat()
      })

      const resolves: CatalogShape['resolves'] = (from, specifier) =>
        Option.isNone(walk) ? Effect.succeed(false) : walk.value.resolves(from, specifier)

      return {walking, list, show, mark, tokens, resolves} satisfies CatalogShape
    }),
  )
