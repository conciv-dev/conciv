import {Log} from '@conciv/backend-plugin-api/effect'
import type {Context as PluginContext} from '@conciv/backend-plugin-api/effect/plugin'
import {join} from 'node:path'
import {Effect, FileSystem, Layer, Result} from 'effect'
import {FetchHttpClient} from 'effect/http'
import {z} from 'zod'
import {designErrors, type DesignError} from '../errors/errors.js'
import type {FomNode} from '../model/nodes.js'
import {JUST_READ, keepServed, keepUnreached, type Served, type Tree} from '../model/tree.js'
import {DesignSource, type Exported} from '../services/design-source.js'
import {figmaShoot, unreachedShot} from '../shots/design-shots.js'
import type {DesignRef} from '../tools/schemas.js'
import {cachedFigmaApiLayer, FigmaApi, readNodesDocument, refName} from './figma-api.js'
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

export const localFirst = (local: DesignSource, rest: DesignSource, door: string): DesignSource => ({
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

const DesktopOptionsSchema = z.looseObject({
  figmaDesktopServer: z.boolean().optional(),
  figmaDesktopServerUrl: z.url().optional(),
  figmaBrowser: z.boolean().optional(),
  figmaBrowserProfile: z.string().min(1).optional(),
})

export const browserProfile = (options: unknown): string | null =>
  DesktopOptionsSchema.safeParse(options ?? {}).data?.figmaBrowserProfile ?? null

const BROWSER_OPTION = 'figmaBrowser'

export const asksForBrowser = (options: unknown): boolean =>
  DesktopOptionsSchema.safeParse(options ?? {}).data?.figmaBrowser === true

const asksForDesktopServer = (options: unknown): boolean =>
  DesktopOptionsSchema.safeParse(options ?? {}).data?.figmaDesktopServer === true

const desktopServer = (options: unknown): string =>
  DesktopOptionsSchema.safeParse(options ?? {}).data?.figmaDesktopServerUrl ?? DEV_MODE_SERVER

const chosenDesignSource = (rest: DesignSource, options: unknown, browser: FigmaBrowser | null) =>
  Effect.gen(function* () {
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
  ctx: Pick<PluginContext, 'integration' | 'storage'>,
): Layer.Layer<FigmaApi, never, StoreDatabase | FileSystem.FileSystem> =>
  cachedFigmaApiLayer(join(ctx.storage.directory, 'store')).pipe(
    Layer.provide(Layer.merge(Layer.succeed(FigmaKey)({read: findFigmaKey(ctx)}), FetchHttpClient.layer)),
  )

export const figmaDesignSourceLayer = (
  ctx: Pick<PluginContext, 'integration' | 'options' | 'storage'>,
  browser: FigmaBrowser | null = null,
): Layer.Layer<DesignSource, never, StoreDatabase | FigmaApi> =>
  Layer.effect(DesignSource)(
    Effect.gen(function* () {
      yield* Effect.orDie(declareFigmaKey(ctx))
      const api = yield* FigmaApi
      const db = yield* StoreDb
      const chosen = yield* chosenDesignSource(figmaDesignSource(api, db), ctx.options, browser)
      return filledFromStore(chosen, db)
    }),
  )
