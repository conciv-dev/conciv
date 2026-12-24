import {Log} from '@conciv/backend-plugin-api/effect'
import type {Context as PluginContext} from '@conciv/backend-plugin-api/effect/plugin'
import type {PluginOptions} from '@conciv/protocol/options'
import {registerHooks} from 'node:module'
import {extname, isAbsolute, join, resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {Effect, FileSystem, Layer, Result, type Scope} from 'effect'
import {FetchHttpClient} from 'effect/http'
import {z} from 'zod'
import {designErrors, type DesignError} from '../errors/errors.js'
import type {FomNode} from '../model/nodes.js'
import {JUST_READ, keepServed, keepUnreached, type Served, type Tree} from '../model/tree.js'
import {DesignSource, type Exported} from '../services/design-source.js'
import {figmaShoot, unreachedShot} from '../shots/design-shots.js'
import type {DesignRef} from '../tools/schemas.js'
import {cachedFigmaApiLayer, FIGMA_API, FigmaApi, readNodesDocument, refName} from './figma-api.js'
import {declareFigmaKey, FigmaKey, findFigmaKey} from './figma-key.js'
import type {FigmaNodesDocument} from './figma-schema.js'
import {pickFrame, readFomTree} from './fom-reader.js'
import {mcpDesignSource} from './mcp-design-source.js'
import {connectDevMode, DEV_MODE_SERVER} from './mcp-server.js'
import {readDesignThroughStore, readFilledDesign} from '../store/design-cache.js'
import {StoreDb, type StoreDatabase} from '../store/mapping-store.js'
import type {FigmaBrowser} from '../services/figma-browser.js'

const PASTED = 'the pasted design'

const BROWSER_DOOR = 'the Figma editor in a browser'

const UNPICTURED = 'it reads the open document and cannot export a node as an image'

const DESKTOP_OPTION = 'figmaDesktopServer'

const readDetail = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause))

const grow = (
  document: FigmaNodesDocument,
  ref: DesignRef,
  file: string,
): Effect.Effect<Tree<FomNode>, DesignError> => {
  const frame = pickFrame(document, ref.node)
  if (frame === null) return Effect.fail(designErrors.SOURCE_UNREACHABLE({ref: refName(ref)}))
  return Effect.try({
    try: () => readFomTree(frame),
    catch: (cause) => designErrors.UNPARSED({file, detail: readDetail(cause)}),
  })
}

const BROWSER_READ: Served = {door: BROWSER_DOOR, read: 'fresh', age: JUST_READ}

const browserDesignSource = (browser: FigmaBrowser): DesignSource => ({
  read: (input) =>
    'pasted' in input
      ? Effect.fail(designErrors.SOURCE_UNREACHABLE({ref: PASTED}))
      : Effect.flatMap(browser.read(input.ref), (document) =>
          Effect.map(grow(document, input.ref, refName(input.ref)), (tree) => keepServed(tree, BROWSER_READ)),
        ),
  shoot: (input) => unreachedShot({door: BROWSER_DOOR, ref: input.ref, scale: input.scale, reason: UNPICTURED}),
})

const pastedRef: DesignRef = {file: PASTED, node: ''}

const PASTED_READ: Served = {door: PASTED, read: 'fresh', age: JUST_READ}

const figmaDesignSource = (api: FigmaApi, db: StoreDatabase): DesignSource => ({
  shoot: figmaShoot(api),
  read: (input) =>
    'pasted' in input
      ? Effect.flatMap(readNodesDocument(input.pasted, pastedRef), (document) =>
          Effect.map(grow(document, pastedRef, PASTED), (tree) => keepServed(tree, PASTED_READ)),
        )
      : Effect.flatMap(readDesignThroughStore({api, db, ref: input.ref, reread: input.reread === true}), (served) =>
          Effect.map(grow(served.document, input.ref, refName(input.ref)), (tree) =>
            keepServed(keepUnreached(tree, served.unreached), served.served),
          ),
        ),
})

const pictured =
  (local: DesignSource, rest: DesignSource, door: string): DesignSource['shoot'] =>
  (input) =>
    Effect.flatMap(local.shoot(input), (exported) =>
      'shot' in exported
        ? Effect.succeed(exported)
        : Log.warn('a local Figma door could not picture the design node, the REST API is asked instead', {
            door,
            ref: refName(input.ref),
            reason: exported.unreached.reason,
          }).pipe(
            Effect.flatMap(() => rest.shoot(input)),
            Effect.map((served): Exported => ('shot' in served ? served : exported)),
          ),
    )

const localFirst = (local: DesignSource, rest: DesignSource, door: string): DesignSource => ({
  shoot: pictured(local, rest, door),
  read: (input) =>
    'pasted' in input
      ? rest.read(input)
      : local.read(input).pipe(
          Effect.tapError((cause) =>
            Log.warn('a local Figma door could not serve the design, the REST API answers instead', {
              door,
              ref: refName(input.ref),
              cause,
            }),
          ),
          Effect.catch((cause) =>
            rest.read(input).pipe(
              Effect.map((tree) => keepUnreached(tree, [{door, reason: cause.message}])),
              Effect.catch(() => Effect.fail(cause)),
            ),
          ),
        ),
})

const filledFromStore = (source: DesignSource, db: StoreDatabase): DesignSource => ({
  shoot: source.shoot,
  read: (input) =>
    'pasted' in input
      ? source.read(input)
      : Effect.flatMap(source.read(input), (tree) => readFilledDesign({db, ref: input.ref, tree})),
})

const DesignOptionsSchema = z.looseObject({
  designSource: z.string().min(1).optional(),
  figmaApiUrl: z.url().optional(),
  figmaDesktopServer: z.boolean().optional(),
  figmaDesktopServerUrl: z.url().optional(),
  figmaBrowser: z.boolean().optional(),
  figmaBrowserProfile: z.string().min(1).optional(),
})

const ProjectSourceSchema = z.object({
  read: z.custom<DesignSource['read']>((value) => typeof value === 'function', {error: 'read must be a function'}),
  shoot: z.custom<DesignSource['shoot']>((value) => typeof value === 'function', {error: 'shoot must be a function'}),
})

const ModuleSchema = z.looseObject({default: z.unknown().optional()})

const sourceExport = (module: unknown): unknown => {
  const parsed = ModuleSchema.safeParse(module)
  return parsed.success ? (parsed.data.default ?? parsed.data) : module
}

const withinProject = (specifier: string): boolean => specifier.startsWith('.') || isAbsolute(specifier)

const moduleUrl = (specifier: string, project: string): string =>
  withinProject(specifier) ? pathToFileURL(resolve(project, specifier)).href : specifier

const UnresolvedModule = z.object({code: z.literal('ERR_MODULE_NOT_FOUND')})

const typescriptSiblings = (specifier: string): readonly string[] => {
  const javascript = /\.([cm]?)js$/.exec(specifier)
  if (javascript !== null) return [`${specifier.slice(0, -javascript[0].length)}.${javascript[1] ?? ''}ts`]
  return extname(specifier) === '' && withinProject(specifier) ? [`${specifier}.ts`] : []
}

const resolvingTypescriptSiblings = (served: string[]) =>
  registerHooks({
    resolve: (specifier, context, nextResolve) => {
      try {
        return nextResolve(specifier, context)
      } catch (cause) {
        if (!UnresolvedModule.safeParse(cause).success) throw cause
        for (const sibling of typescriptSiblings(specifier)) {
          try {
            const resolved = nextResolve(sibling, context)
            served.push(specifier)
            return resolved
          } catch {
            continue
          }
        }
        throw cause
      }
    },
  })

const SERVED_EXAMPLES = 3

const importProjectSource = (input: {
  readonly specifier: string
  readonly project: string
}): Effect.Effect<unknown, DesignError> =>
  Effect.gen(function* () {
    const served: string[] = []
    const module = yield* Effect.acquireUseRelease(
      Effect.sync(() => resolvingTypescriptSiblings(served)),
      (): Effect.Effect<unknown, DesignError> =>
        Effect.tryPromise({
          try: (): Promise<unknown> => import(moduleUrl(input.specifier, input.project)),
          catch: (cause) => designErrors.DESIGN_SOURCE_REFUSED({specifier: input.specifier, detail: readDetail(cause)}),
        }),
      (hooks) => Effect.sync(() => hooks.deregister()),
    )
    if (served.length > 0)
      yield* Log.info(
        'the design source imports TypeScript by the JavaScript specifier Node cannot resolve, each was served by the TypeScript file beside it',
        {
          option: DESIGN_SOURCE_OPTION,
          specifier: input.specifier,
          served: served.length,
          examples: served.slice(0, SERVED_EXAMPLES),
        },
      )
    return module
  })

const projectDesignSource = (input: {
  readonly specifier: string
  readonly project: string
}): Effect.Effect<DesignSource, DesignError> =>
  Effect.flatMap(importProjectSource(input), (module) => {
    const parsed = ProjectSourceSchema.safeParse(sourceExport(module))
    return parsed.success
      ? Effect.succeed<DesignSource>({read: parsed.data.read, shoot: parsed.data.shoot})
      : Effect.fail(
          designErrors.DESIGN_SOURCE_REFUSED({specifier: input.specifier, detail: z.prettifyError(parsed.error)}),
        )
  })

export const browserProfile = (options: unknown): string | null =>
  DesignOptionsSchema.safeParse(options ?? {}).data?.figmaBrowserProfile ?? null

const BROWSER_OPTION = 'figmaBrowser'

const DESIGN_SOURCE_OPTION = 'designSource'

const designSourceSpecifier = (options: unknown): string | null =>
  DesignOptionsSchema.safeParse(options ?? {}).data?.designSource ?? null

const figmaApiUrl = (options: unknown): string =>
  DesignOptionsSchema.safeParse(options ?? {}).data?.figmaApiUrl ?? FIGMA_API

export const asksForBrowser = (options: unknown): boolean =>
  DesignOptionsSchema.safeParse(options ?? {}).data?.figmaBrowser === true

const asksForDesktopServer = (options: unknown): boolean =>
  DesignOptionsSchema.safeParse(options ?? {}).data?.figmaDesktopServer === true

const desktopServer = (options: unknown): string =>
  DesignOptionsSchema.safeParse(options ?? {}).data?.figmaDesktopServerUrl ?? DEV_MODE_SERVER

const chosenDesignSource = (input: {
  readonly rest: DesignSource
  readonly options: PluginOptions
  readonly browser: FigmaBrowser | null
  readonly project: string
}): Effect.Effect<DesignSource, DesignError, Scope.Scope> =>
  Effect.gen(function* () {
    const {browser, options, rest} = input
    const specifier = designSourceSpecifier(options)
    if (specifier !== null) {
      const source = yield* projectDesignSource({specifier, project: input.project})
      yield* Log.info('the project asked for a design source of its own, it is the design source', {
        option: DESIGN_SOURCE_OPTION,
        specifier,
      })
      return source
    }
    if (browser !== null && asksForBrowser(options)) {
      yield* Log.info('the project asked for the Figma editor in a browser, it is the design source', {
        option: BROWSER_OPTION,
      })
      return localFirst(browserDesignSource(browser), rest, 'the Figma editor in a browser')
    }
    if (!asksForDesktopServer(options)) {
      yield* Log.info('the project did not ask for the Figma desktop server, the REST API is the design source', {
        option: DESKTOP_OPTION,
      })
      return rest
    }
    const server = desktopServer(options)
    const local = yield* Effect.result(connectDevMode(server))
    if (Result.isFailure(local)) {
      yield* Log.info('the Figma desktop server did not answer, the REST API is the design source', {
        server,
        cause: local.failure,
      })
      return rest
    }
    yield* Log.info('the Figma desktop server answered, it is the design source for the open document', {
      server,
    })
    return localFirst(mcpDesignSource(local.success), rest, 'the Figma desktop server')
  })

export const figmaApiLayerFor = (
  ctx: Pick<PluginContext, 'integration' | 'options' | 'storage'>,
): Layer.Layer<FigmaApi, never, StoreDatabase | FileSystem.FileSystem> =>
  cachedFigmaApiLayer({directory: join(ctx.storage.directory, 'store'), apiUrl: figmaApiUrl(ctx.options)}).pipe(
    Layer.provide(Layer.merge(Layer.succeed(FigmaKey)({read: findFigmaKey(ctx)}), FetchHttpClient.layer)),
  )

export const figmaDesignSourceLayer = (
  ctx: Pick<PluginContext, 'integration' | 'location' | 'options' | 'storage'>,
  browser: FigmaBrowser | null = null,
): Layer.Layer<DesignSource, never, StoreDatabase | FigmaApi> =>
  Layer.effect(DesignSource)(
    Effect.gen(function* () {
      yield* Effect.orDie(declareFigmaKey(ctx))
      const api = yield* FigmaApi
      const db = yield* StoreDb
      const chosen = yield* Effect.orDie(
        chosenDesignSource({
          rest: figmaDesignSource(api, db),
          options: ctx.options,
          browser,
          project: ctx.location.project.directory,
        }),
      )
      return filledFromStore(chosen, db)
    }),
  )
