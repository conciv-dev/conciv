import {dirname} from 'node:path'
import {keyBy} from 'es-toolkit'
import {Cache, Context, Effect, FileSystem, Layer, Option, Schema} from 'effect'
import type {EvlogError} from 'evlog'
import {getTsconfig, type Cache as TsconfigCache} from 'get-tsconfig'
import {parseSync} from 'oxc-parser'
import {ResolverFactory} from 'oxc-resolver'
import {parse} from 'parse5'
import {causeFrom, designErrors} from '../errors/errors.js'
import type {Component, Scan} from '../model/catalog.js'
import {FrameworksMachine} from './frameworks-machine.js'
import {ParseModuleMachine} from './parse-module-machine.js'
import {ReadmeMachine} from './readme-machine.js'
import {WalkMachine} from './walk-machine.js'

export interface ModuleWalkShape {
  readonly scan: (cwd: string) => Effect.Effect<Scan, EvlogError>
  readonly resolves: (from: string, specifier: string) => Effect.Effect<boolean, EvlogError>
}

export const ModuleWalk = Context.Service<ModuleWalkShape>('@conciv/plugin-design/ModuleWalk')

type Resolvers = {readonly code: ResolverFactory; readonly declarations: ResolverFactory}

type Rooted = {readonly root: WalkMachine.WalkRoot; readonly resolvers: Resolvers}

const CONCURRENCY = 32
const CACHE_CAPACITY = 100_000
const TSCONFIG = 'tsconfig.json'

const PackageFactsJson = Schema.fromJsonString(
  Schema.Struct({
    name: Schema.optional(Schema.NullOr(Schema.String)),
    version: Schema.optional(Schema.NullOr(Schema.String)),
  }),
)

const UNRESOLVED: WalkMachine.Resolution = {}

const NO_FACTS: WalkMachine.PackageFacts = {name: null, version: null}

export const moduleWalkLayer = (cwd: string) =>
  Layer.effect(ModuleWalk)(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem

      const readText = (file: string) =>
        fs.readFileString(file).pipe(
          Effect.catchReason('PlatformError', 'NotFound', () => Effect.succeed(null)),
          Effect.catch((cause) =>
            Effect.as(Effect.logDebug('design walk skipped an unreadable file', file, cause), null),
          ),
        )

      const parseCode = (file: string, source: string) =>
        Effect.try({
          try: () => parseSync(file, source, {sourceType: 'module'}),
          catch: (cause) => designErrors.UNPARSED({file, detail: String(cause), ...causeFrom(cause)}),
        }).pipe(
          Effect.map((parsed) =>
            ParseModuleMachine.readModule({file, program: parsed.program, comments: parsed.comments, source}),
          ),
          Effect.catch((cause) =>
            Effect.as(Effect.logDebug('design walk skipped an unparsed file', file, cause), null),
          ),
        )

      const htmlScripts = (file: string, html: string) =>
        Effect.try({
          try: () => parse(html),
          catch: (cause) => designErrors.UNPARSED({file, detail: String(cause), ...causeFrom(cause)}),
        }).pipe(
          Effect.map(WalkMachine.moduleScripts),
          Effect.catch((cause) => Effect.as(Effect.logDebug('design walk skipped an unparsed page', file, cause), [])),
        )

      const resolve = (
        resolver: ResolverFactory,
        directory: string,
        request: string,
      ): Effect.Effect<WalkMachine.Resolution> =>
        Effect.tryPromise({
          try: () => resolver.async(directory, request),
          catch: (cause) => designErrors.WALK({detail: `${request} from ${directory}: ${String(cause)}`}),
        }).pipe(
          Effect.catch((cause) =>
            Effect.as(Effect.logDebug('design walk could not resolve', request, directory, cause), UNRESOLVED),
          ),
        )

      const nearestTsconfig = (directory: string) =>
        Effect.findFirst(WalkMachine.tsconfigCandidates(directory), (file) =>
          fs.exists(file).pipe(Effect.orElseSucceed(() => false)),
        ).pipe(Effect.map(Option.getOrNull))

      const makeResolvers = (tsconfig: string | null) =>
        Effect.try({
          try: () => ({
            code: new ResolverFactory(WalkMachine.resolveOptions(tsconfig)),
            declarations: new ResolverFactory(WalkMachine.declarationOptions(tsconfig)),
          }),
          catch: (cause) => designErrors.WALK({detail: `the resolver could not start: ${String(cause)}`}),
        })

      const readRooted = (directory: string) =>
        Effect.gen(function* () {
          const configs = yield* fs
            .glob(WalkMachine.CONFIG_GLOB, {root: directory, exclude: WalkMachine.IGNORED_GLOBS, dot: true})
            .pipe(Effect.mapError((cause) => designErrors.WALK({detail: cause.message})))
          const index =
            configs.length === 0 &&
            (yield* fs.exists(WalkMachine.indexFile(directory)).pipe(Effect.orElseSucceed(() => false)))
          const roots = WalkMachine.readRoots({cwd: directory, configs, index})
          return yield* Effect.forEach(roots, (root) =>
            Effect.map(Effect.flatMap(nearestTsconfig(root.root), makeResolvers), (resolvers) => ({root, resolvers})),
          )
        })

      const scan = (project: string) =>
        Effect.gen(function* () {
          const rooted = yield* readRooted(project)
          const packageRoots = yield* Cache.make({
            capacity: CACHE_CAPACITY,
            lookup: (packageDir: string) => fs.realPath(packageDir).pipe(Effect.orElseSucceed(() => packageDir)),
          })
          const packageFacts = yield* Cache.make({
            capacity: CACHE_CAPACITY,
            lookup: (file: string) =>
              Effect.flatMap(readText(file), (text) =>
                text === null
                  ? Effect.succeed(NO_FACTS)
                  : Schema.decodeUnknownEffect(PackageFactsJson)(text).pipe(
                      Effect.map((facts) => ({name: facts.name ?? null, version: facts.version ?? null})),
                      Effect.orElseSucceed(() => NO_FACTS),
                    ),
              ),
          })

          const readCode = (item: WalkMachine.WalkItem) =>
            Effect.gen(function* () {
              const packageDir = WalkMachine.packageDirectory(item)
              const packageRoot = packageDir === null ? null : yield* Cache.get(packageRoots, packageDir)
              const built = WalkMachine.isBuilt(item, packageRoot)
              const typed = WalkMachine.declarationPath(item.file, built)
              const typedSource = typed === null ? null : yield* readText(typed)
              const choice = WalkMachine.sourceChoice({file: item.file, built, typed, typedSource})
              if (choice.kind === 'skip') return {parsed: null, built, requests: []}
              const source = choice.kind === 'parse' ? choice.source : yield* readText(item.file)
              if (source === null) return {parsed: null, built, requests: []}
              const parsed = yield* parseCode(choice.kind === 'parse' ? choice.file : item.file, source)
              return {parsed, built, requests: parsed === null ? [] : WalkMachine.readRequests(parsed, built)}
            })

          const readItem = (item: WalkMachine.WalkItem) =>
            Effect.gen(function* () {
              const kind = WalkMachine.readKind(item.file)
              if (kind === 'code') return yield* readCode(item)
              if (kind === 'other') return {parsed: null, built: false, requests: []}
              const html = yield* readText(item.file)
              return {parsed: null, built: false, requests: html === null ? [] : yield* htmlScripts(item.file, html)}
            })

          const visitItem = (item: WalkMachine.WalkItem, resolvers: Resolvers) =>
            Effect.gen(function* () {
              const read = yield* readItem(item)
              const resolver = read.built ? resolvers.declarations : resolvers.code
              const directory = WalkMachine.requestDirectory(item)
              const results = yield* Effect.forEach(read.requests, (request) =>
                Effect.map(resolve(resolver, directory, WalkMachine.rooted(request)), (result) => ({request, result})),
              )
              return WalkMachine.toVisit({item, parsed: read.parsed, built: read.built, results})
            })

          const crawl = (
            frontier: readonly WalkMachine.WalkItem[],
            visited: WalkMachine.Visited,
            resolvers: Resolvers,
          ): Effect.Effect<WalkMachine.Visited> =>
            Effect.gen(function* () {
              const fresh = WalkMachine.freshItems(frontier, visited)
              if (fresh.length === 0) return visited
              const visits = yield* Effect.forEach(fresh, (item) => visitItem(item, resolvers), {
                concurrency: CONCURRENCY,
              })
              const next = {...visited, ...keyBy(visits, (visit) => visit.file)}
              return yield* crawl(WalkMachine.nextFrontier(project, visits), next, resolvers)
            })

          const visited = yield* Effect.reduce(
            rooted,
            (): WalkMachine.Visited => ({}),
            (walked, {root, resolvers}: Rooted) =>
              Effect.gen(function* () {
                const starts = yield* Effect.forEach(root.entries, (entry) => resolve(resolvers.code, root.root, entry))
                return yield* crawl(WalkMachine.startItems(root, starts), walked, resolvers)
              }),
          )

          const tsconfigs: TsconfigCache = new Map()
          const readJsxConfig = (file: string): Effect.Effect<FrameworksMachine.FileJsx> =>
            Effect.try({
              try: () => getTsconfig(file, TSCONFIG, tsconfigs, true)?.config.compilerOptions,
              catch: (cause) => designErrors.WALK({detail: `${file} tsconfig: ${String(cause)}`}),
            }).pipe(
              Effect.map((options) => ({
                file,
                config:
                  options === undefined
                    ? null
                    : {jsxImportSource: options.jsxImportSource ?? null, jsx: options.jsx ?? null},
              })),
              Effect.catch((cause) =>
                Effect.as(Effect.logDebug('design walk could not read a tsconfig', file, cause), {file, config: null}),
              ),
            )
          const configs = yield* Effect.forEach(FrameworksMachine.unframed(visited), readJsxConfig)
          const frameworks = FrameworksMachine.readFrameworks(visited, configs)
          const resolversFor = Object.fromEntries(rooted.map(({root, resolvers}) => [root.root, resolvers]))

          const importedProps = (visit: WalkMachine.Visit, plan: WalkMachine.ImportPlan) =>
            Effect.gen(function* () {
              const resolvers = ParseModuleMachine.lookupOwn(resolversFor, visit.root)
              const target =
                resolvers === undefined ? UNRESOLVED : yield* resolve(resolvers.code, dirname(visit.file), plan.request)
              return WalkMachine.importedProps(visited, target.path ?? null, plan.imported)
            })

          const component = (found: WalkMachine.Found): Effect.Effect<Component> =>
            Effect.gen(function* () {
              const {visit, definition} = found
              const facts = visit.packageJson === null ? null : yield* Cache.get(packageFacts, visit.packageJson)
              const origin = WalkMachine.origin(visit, facts)
              const stories = yield* Effect.forEach(WalkMachine.storyFiles(visit.file), (file) =>
                Effect.map(readText(file), (source) => ({file, source})),
              )
              const told = WalkMachine.pickStory(stories)
              const story = told === null ? null : {file: told.file, parsed: yield* parseCode(told.file, told.source)}
              const readme =
                WalkMachine.ownDoc(visit, definition.local) === null
                  ? ReadmeMachine.readmeLine(
                      (yield* Effect.forEach(WalkMachine.readmeFiles(visit.file, origin.packageDir), readText)).filter(
                        (text) => text !== null,
                      ),
                      definition.names,
                    )
                  : null
              const plan = WalkMachine.propsPlan(visit, definition.local)
              const props = plan.kind === 'done' ? plan.props : yield* importedProps(visit, plan)
              return WalkMachine.toComponent({
                cwd: project,
                found,
                visited,
                origin,
                story,
                readme,
                props,
                framework: ParseModuleMachine.lookupOwn(frameworks, visit.file) ?? null,
              })
            })

          const components = yield* Effect.forEach(WalkMachine.definitions(visited), component, {
            concurrency: CONCURRENCY,
          })
          return WalkMachine.toScan(project, visited, components)
        })

      const projectResolvers = yield* Effect.cached(readRooted(cwd))

      const resolves = (from: string, specifier: string) =>
        Effect.gen(function* () {
          const rooted = yield* projectResolvers
          const results = yield* Effect.forEach(rooted, ({resolvers}) => resolve(resolvers.code, from, specifier))
          return results.some((result) => result.path !== undefined)
        })

      return {scan, resolves} satisfies ModuleWalkShape
    }),
  )
