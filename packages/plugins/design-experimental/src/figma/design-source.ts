import {z} from 'zod'
import {readFile} from 'node:fs/promises'
import {FetchHttpClient} from 'effect/http'
import {countRungs} from '../model/naming.js'
import type {FomNode} from '../model/nodes.js'
import {isAbsolute, join, resolve} from 'node:path'
import {FIGMA_AGENT_MCP_NAME} from './agent-mcp.js'
import {Log} from '@conciv/backend-plugin-api/effect'
import {paintedShoot} from '../shots/painted-shots.js'
import {mcpDesignSource} from './mcp-design-source.js'
import type {DesignRef, Pasted} from '../tools/schemas.js'
import type {PluginOptions} from '@conciv/protocol/options'
import type {FigmaBrowser} from '../services/figma-browser.js'
import {type StoreDatabase, StoreDb} from '../store/database.js'
import {type DesignError, designErrors} from '../errors/errors.js'
import {figmaShoot, unreachedShot} from '../shots/design-shots.js'
import {Effect, FileSystem, Layer, Result, type Scope} from 'effect'
import {declareFigmaKey, FigmaKey, findFigmaKey} from './figma-key.js'
import {DesignSource, type Exported} from '../services/design-source.js'
import {readDesignThroughStore, readFilledDesign} from '../store/design-cache.js'
import type {Context as PluginContext} from '@conciv/backend-plugin-api/effect/plugin'
import {type BoundNames, pickFrame, pickPage, pickStyleNames, readFomTree} from './fom-reader.js'
import {connectFigmaMcp, DEV_MODE_SERVER, devModeConnection, FIGMA_DESKTOP_DESIGN_SOURCE} from './mcp-server.js'
import {type FigmaNode, type FigmaNodesDocument, FigmaNodesDocumentSchema, NO_VARIABLE_NAMES} from './figma-schema.js'
import {
  figmaMcpPayloadSource,
  PASTED_FIELD,
  readHandedInAnswers,
  THE_THREE_CALLS,
  THE_TOOLS_THAT_TAKE_IT,
} from './mcp-payload.js'
import {
  DOCUMENT_SOURCES,
  freshlyRead,
  type Instead,
  keepServed,
  keepUnreached,
  type Tree,
  type Unreached,
} from '../model/tree.js'
import {
  cachedFigmaApiLayer,
  FIGMA_API,
  FIGMA_NODES_CALL,
  FIGMA_REST_DESIGN_SOURCE,
  FIGMA_VARIABLES_CALL,
  FigmaApi,
  readNodesDocument,
  refName,
} from './figma-api.js'

const PASTED = DOCUMENT_SOURCES.pasted

const BROWSER_DESIGN_SOURCE = DOCUMENT_SOURCES.browser

const BROWSER_VARIABLES_CALL = 'figma.variables.getVariableById'

const UNPICTURED = 'it reads the open document and cannot export a node as an image'

const DESKTOP_OPTION = 'figmaDesktopServer'

const readDetail = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause))

const namesInTheFile = (designSource: string, call: string): BoundNames => ({
  names: NO_VARIABLE_NAMES,
  designSource,
  call,
  refused: null,
})

const carriesNoVariablesTable = (designSource: string, call: string, why: string): BoundNames => ({
  names: NO_VARIABLE_NAMES,
  designSource,
  call,
  refused: why,
})

const theAgentFetchesIt = (ref: DesignRef): Instead => ({
  mcp: FIGMA_AGENT_MCP_NAME,
  calls: [...THE_THREE_CALLS],
  file: ref.file,
  node: ref.node,
  pass: PASTED_FIELD,
  tools: [...THE_TOOLS_THAT_TAKE_IT],
})

const THE_DOCUMENT_ROOT = 'DOCUMENT'

const namedAPage = (page: FigmaNode): string =>
  page.type === THE_DOCUMENT_ROOT
    ? `the document root ${page.id}, which holds every page of the file rather than a frame`
    : `the canvas ${page.id}, the page named ${page.name}, which holds frames rather than being one`

const grow = (
  document: FigmaNodesDocument,
  ref: DesignRef,
  file: string,
  bound: BoundNames,
): Effect.Effect<Tree<FomNode>, DesignError> => {
  const page = pickPage(document, ref.node)
  if (page !== null) return Effect.fail(designErrors.LINK_UNREAD({design: refName(ref), named: namedAPage(page)}))
  const frame = pickFrame(document, ref.node)
  if (frame === null) return Effect.fail(designErrors.SOURCE_UNREACHABLE({ref: refName(ref)}))
  const named = {...bound, instead: theAgentFetchesIt(ref)}
  return Effect.tap(
    Effect.try({
      try: () => readFomTree(frame, pickStyleNames(document, ref.node), named),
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

const BROWSER_READ = freshlyRead(BROWSER_DESIGN_SOURCE)

const browserDesignSource = (browser: FigmaBrowser): DesignSource => ({
  read: (input) =>
    'pasted' in input
      ? Effect.fail(designErrors.SOURCE_UNREACHABLE({ref: PASTED}))
      : Effect.flatMap(browser.read(input.ref), (document) =>
          Effect.map(
            grow(
              document,
              input.ref,
              refName(input.ref),
              namesInTheFile(BROWSER_DESIGN_SOURCE, BROWSER_VARIABLES_CALL),
            ),
            (tree) => keepServed(tree, BROWSER_READ),
          ),
        ),
  shoot: (input) =>
    unreachedShot({designSource: BROWSER_DESIGN_SOURCE, ref: input.ref, scale: input.scale, reason: UNPICTURED}),
})

const PASTED_READ = freshlyRead(PASTED)

const PASTED_CARRIES_NO_TABLE =
  'the design was pasted in as a nodes payload on its own, and no variables table was pasted with it'

const readPasted = (pasted: Pasted, ref: DesignRef): Effect.Effect<Tree<FomNode>, DesignError> =>
  Effect.flatMap(readNodesDocument(pasted, ref), (document) =>
    Effect.map(
      grow(document, ref, PASTED, carriesNoVariablesTable(PASTED, FIGMA_NODES_CALL, PASTED_CARRIES_NO_TABLE)),
      (tree) => keepServed(tree, PASTED_READ),
    ),
  )

const restBoundNames = (api: FigmaApi, ref: DesignRef): Effect.Effect<BoundNames> =>
  Effect.flatMap(Effect.result(api.variables(ref)), (read) => {
    if (Result.isSuccess(read))
      return Effect.as(
        Log.debug('the Figma REST API spelled the variables this design file defines', {
          ref: refName(ref),
          call: FIGMA_VARIABLES_CALL,
          spelled: Object.keys(read.success).length,
        }),
        {
          names: read.success,
          designSource: FIGMA_REST_DESIGN_SOURCE,
          call: FIGMA_VARIABLES_CALL,
          refused: null,
        } satisfies BoundNames,
      )
    return Effect.as(
      Log.info(
        'the Figma REST API would not spell the variables of this design file, so a bound variable it states by id is read as a binding this design source cannot name',
        {ref: refName(ref), call: FIGMA_VARIABLES_CALL, reason: read.failure.message},
      ),
      carriesNoVariablesTable(FIGMA_REST_DESIGN_SOURCE, FIGMA_VARIABLES_CALL, `it answered ${read.failure.message}`),
    )
  })

const figmaDesignSource = (api: FigmaApi, db: StoreDatabase): DesignSource => ({
  shoot: figmaShoot(api),
  read: (input) =>
    'pasted' in input
      ? readPasted(input.pasted, input.ref)
      : Effect.flatMap(readDesignThroughStore({api, db, ref: input.ref, reread: input.reread === true}), (served) =>
          Effect.flatMap(restBoundNames(api, input.ref), (bound) =>
            Effect.map(grow(served.document, input.ref, refName(input.ref), bound), (tree) =>
              keepServed(keepUnreached(tree, served.unreached), served.served),
            ),
          ),
        ),
})

const FILE_DESIGN_SOURCE = DOCUMENT_SOURCES.file

const FILE_READ = freshlyRead(FILE_DESIGN_SOURCE)

const FILE_CARRIES_NO_TABLE =
  'the design is read from a saved nodes document, and a nodes document holds no variables table to spell a variable id with'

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
        ? readPasted(asked.pasted, asked.ref)
        : Effect.flatMap(document, (read) =>
            Effect.map(
              grow(read, asked.ref, path, carriesNoVariablesTable(FILE_DESIGN_SOURCE, path, FILE_CARRIES_NO_TABLE)),
              (tree) => keepServed(tree, FILE_READ),
            ),
          ),
    shoot: paintedShoot({designSource: FILE_DESIGN_SOURCE, document}),
  }
}

const neitherPictured = (local: Unreached, rest: Unreached): Exported => ({
  unreached: {
    designSource: `${local.designSource}, then ${rest.designSource}`,
    reason: `${local.reason}; and then ${rest.reason}`,
  },
})

const neitherServed = (input: {
  readonly ref: DesignRef
  readonly designSource: string
  readonly local: string
  readonly behind: string
}): DesignError =>
  designErrors.SOURCE_UNREACHABLE({
    ref: `${refName(input.ref)}: ${input.designSource} said ${input.local}; and then the design source behind it said ${input.behind}`,
  })

const unanswered = (designSource: string, cause: DesignError): DesignSource => ({
  read: () => Effect.fail(cause),
  shoot: (input) => unreachedShot({designSource, ref: input.ref, scale: input.scale, reason: cause.message}),
})

const pictured =
  (local: DesignSource, rest: DesignSource, designSource: string): DesignSource['shoot'] =>
  (input) =>
    Effect.flatMap(local.shoot(input), (exported) =>
      'shot' in exported
        ? Effect.succeed(exported)
        : Log.warn('a Figma design source could not picture the design node, the one behind it is asked instead', {
            designSource,
            ref: refName(input.ref),
            reason: exported.unreached.reason,
          }).pipe(
            Effect.flatMap(() => rest.shoot(input)),
            Effect.map((served): Exported =>
              'shot' in served ? served : neitherPictured(exported.unreached, served.unreached),
            ),
          ),
    )

const localFirst = (local: DesignSource, rest: DesignSource, designSource: string): DesignSource => ({
  shoot: pictured(local, rest, designSource),
  read: (input) =>
    'pasted' in input
      ? rest.read(input)
      : local.read(input).pipe(
          Effect.tapError((cause) =>
            Log.warn('a Figma design source could not serve the design, the one behind it answers instead', {
              designSource,
              ref: refName(input.ref),
              cause,
            }),
          ),
          Effect.catch((cause) =>
            rest.read(input).pipe(
              Effect.map((tree) => keepUnreached(tree, [{designSource, reason: cause.message}])),
              Effect.catch((behind) =>
                Effect.fail(
                  neitherServed({ref: input.ref, designSource, local: cause.message, behind: behind.message}),
                ),
              ),
            ),
          ),
        ),
})

const handedIn = (source: DesignSource): DesignSource => ({
  shoot: source.shoot,
  read: (input) => {
    if (!('pasted' in input)) return source.read(input)
    const handed = readHandedInAnswers(input.pasted)
    return handed === null ? source.read(input) : figmaMcpPayloadSource(handed).read(input)
  },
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
  figmaMcp: z.boolean().optional(),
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

export const asksForFigmaMcp = (options: unknown): boolean =>
  DesignOptionsSchema.safeParse(options ?? {}).data?.figmaMcp === true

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
      return localFirst(browserDesignSource(browser), rest, BROWSER_DESIGN_SOURCE)
    }
    if (!asksForDesktopServer(options)) {
      yield* Log.info('the project did not ask for the Figma desktop server, the design source behind it answers', {
        option: DESKTOP_OPTION,
      })
      return rest
    }
    const server = desktopServer(options)
    const local = yield* Effect.result(connectFigmaMcp(devModeConnection(server)))
    if (Result.isFailure(local)) {
      yield* Log.info('the Figma desktop server did not answer, the design source behind it answers', {
        server,
        cause: local.failure,
      })
      return localFirst(unanswered(FIGMA_DESKTOP_DESIGN_SOURCE, local.failure), rest, FIGMA_DESKTOP_DESIGN_SOURCE)
    }
    yield* Log.info('the Figma desktop server answered, it is the design source for the open document', {
      server,
      serves: [...local.success.serves],
    })
    return localFirst(mcpDesignSource(local.success), rest, FIGMA_DESKTOP_DESIGN_SOURCE)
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
      return handedIn(filledFromStore(chosen, db))
    }),
  )
