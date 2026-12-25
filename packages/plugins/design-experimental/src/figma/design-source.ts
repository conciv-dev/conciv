import {Log} from '@conciv/backend-plugin-api/effect'
import type {Context as PluginContext} from '@conciv/backend-plugin-api/effect/plugin'
import type {PluginOptions} from '@conciv/protocol/options'
import {readFile} from 'node:fs/promises'
import {isAbsolute, join, resolve} from 'node:path'
import {Effect, FileSystem, Layer, Result, type Scope} from 'effect'
import {FetchHttpClient} from 'effect/http'
import {z} from 'zod'
import {designErrors, type DesignError} from '../errors/errors.js'
import {countRungs} from '../model/naming.js'
import type {FomNode} from '../model/nodes.js'
import {JUST_READ, keepServed, keepUnreached, type Served, type Tree} from '../model/tree.js'
import {DesignSource, type Exported} from '../services/design-source.js'
import {figmaShoot, unreachedShot} from '../shots/design-shots.js'
import {paintedShoot} from '../shots/painted-shots.js'
import type {DesignRef, Pasted} from '../tools/schemas.js'
import {cachedFigmaApiLayer, FIGMA_API, FigmaApi, readNodesDocument, refName} from './figma-api.js'
import {declareFigmaKey, FigmaKey, findFigmaKey} from './figma-key.js'
import {FigmaNodesDocumentSchema, type FigmaNodesDocument} from './figma-schema.js'
import {pickFrame, pickStyleNames, readFomTree} from './fom-reader.js'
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
  return Effect.tap(
    Effect.try({
      try: () => readFomTree(frame, pickStyleNames(document, ref.node)),
      catch: (cause) => designErrors.UNPARSED({file, detail: readDetail(cause)}),
    }),
    (tree) => {
      const rungs = countRungs(tree.root)
      return Log.info('a design was read, and these are the rungs its nodes state a name on', {
        ref: refName(ref),
        nodes: rungs.nodes,
        binding: rungs.binding,
        styled: rungs.styled,
        bare: rungs.bare,
      })
    },
  )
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

const readPasted = (pasted: Pasted): Effect.Effect<Tree<FomNode>, DesignError> =>
  Effect.flatMap(readNodesDocument(pasted, pastedRef), (document) =>
    Effect.map(grow(document, pastedRef, PASTED), (tree) => keepServed(tree, PASTED_READ)),
  )

const figmaDesignSource = (api: FigmaApi, db: StoreDatabase): DesignSource => ({
  shoot: figmaShoot(api),
  read: (input) =>
    'pasted' in input
      ? readPasted(input.pasted)
      : Effect.flatMap(readDesignThroughStore({api, db, ref: input.ref, reread: input.reread === true}), (served) =>
          Effect.map(grow(served.document, input.ref, refName(input.ref)), (tree) =>
            keepServed(keepUnreached(tree, served.unreached), served.served),
          ),
        ),
})

const DESIGN_FILE_DOOR = 'the design document on disk'

const FILE_READ: Served = {door: DESIGN_FILE_DOOR, read: 'fresh', age: JUST_READ}

const designDocumentPath = (path: string, project: string): string => (isAbsolute(path) ? path : resolve(project, path))

const parseDesignDocument = (input: {
  readonly path: string
  readonly body: string
}): Effect.Effect<FigmaNodesDocument, DesignError> =>
  Effect.flatMap(
    Effect.try({
      try: (): unknown => JSON.parse(input.body),
      catch: (cause) => designErrors.DESIGN_SOURCE_REFUSED({path: input.path, detail: readDetail(cause)}),
    }),
    (body) => {
      const parsed = FigmaNodesDocumentSchema.safeParse(body)
      return parsed.success
        ? Effect.succeed(parsed.data)
        : Effect.fail(designErrors.DESIGN_SOURCE_REFUSED({path: input.path, detail: z.prettifyError(parsed.error)}))
    },
  )

const readDesignDocument = (path: string): Effect.Effect<FigmaNodesDocument, DesignError> =>
  Effect.flatMap(
    Effect.tryPromise({
      try: () => readFile(path, 'utf8'),
      catch: (cause) => designErrors.DESIGN_SOURCE_REFUSED({path, detail: readDetail(cause)}),
    }),
    (body) => parseDesignDocument({path, body}),
  )

const fileDesignSource = (input: {readonly path: string; readonly project: string}): DesignSource => {
  const path = designDocumentPath(input.path, input.project)
  const document = readDesignDocument(path)
  return {
    read: (asked) =>
      'pasted' in asked
        ? readPasted(asked.pasted)
        : Effect.flatMap(document, (read) =>
            Effect.map(grow(read, asked.ref, path), (tree) => keepServed(tree, FILE_READ)),
          ),
    shoot: paintedShoot({door: DESIGN_FILE_DOOR, document}),
  }
}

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

export const browserProfile = (options: unknown): string | null =>
  DesignOptionsSchema.safeParse(options ?? {}).data?.figmaBrowserProfile ?? null

const BROWSER_OPTION = 'figmaBrowser'

const DESIGN_SOURCE_OPTION = 'designSource'

const designSourcePath = (options: unknown): string | null =>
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
    const path = designSourcePath(options)
    if (path !== null) {
      yield* Log.info('the project named a design document to read, it is the design source', {
        option: DESIGN_SOURCE_OPTION,
        path,
      })
      return fileDesignSource({path, project: input.project})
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
