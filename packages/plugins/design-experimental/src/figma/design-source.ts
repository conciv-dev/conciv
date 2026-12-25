import {Log} from '@conciv/backend-plugin-api/effect'
import type {Context as PluginContext} from '@conciv/backend-plugin-api/effect/plugin'
import type {PluginOptions} from '@conciv/protocol/options'
import {readFile} from 'node:fs/promises'
import {isAbsolute, join, resolve} from 'node:path'
import {Effect, FileSystem, Layer, type Redacted, Result, type Scope} from 'effect'
import {FetchHttpClient} from 'effect/http'
import {z} from 'zod'
import {designErrors, type DesignError} from '../errors/errors.js'
import {countRungs} from '../model/naming.js'
import type {FomNode} from '../model/nodes.js'
import {
  JUST_READ,
  keepServed,
  keepUnread,
  keepUnreached,
  type Served,
  type Tree,
  type Unread,
  type UnreadFact,
} from '../model/tree.js'
import {DesignSource, type Exported} from '../services/design-source.js'
import {figmaShoot, FIGMA_REST_DOOR, unreachedShot} from '../shots/design-shots.js'
import {paintedShoot} from '../shots/painted-shots.js'
import type {DesignRef, Pasted} from '../tools/schemas.js'
import {
  cachedFigmaApiLayer,
  FIGMA_API,
  FIGMA_NODES_CALL,
  FIGMA_VARIABLES_CALL,
  FigmaApi,
  readNodesDocument,
  refName,
} from './figma-api.js'
import {declareFigmaKey, declareFigmaMcpKey, FigmaKey, findFigmaKey, findFigmaMcpKey} from './figma-key.js'
import {figmaReadScript, FIGMA_SCRIPT_SAYS, namesAFigmaNode, readScriptAnswer} from './figma-mcp-script.js'
import {FigmaNodesDocumentSchema, NO_VARIABLE_NAMES, type FigmaNodesDocument} from './figma-schema.js'
import {pickFrame, pickStyleNames, readFomTree, type BoundNames} from './fom-reader.js'
import {mcpDesignSource, readNodeId} from './mcp-design-source.js'
import {
  connectFigmaMcp,
  DEV_MODE_SERVER,
  devModeDoorway,
  FIGMA_DESKTOP_DOOR,
  FIGMA_MCP_DOOR,
  FIGMA_MCP_SERVER,
  figmaMcpDoorway,
  type FigmaMcp,
} from './mcp-server.js'
import {readDesignThroughStore, readFilledDesign} from '../store/design-cache.js'
import {StoreDb, type StoreDatabase} from '../store/mapping-store.js'
import type {FigmaBrowser} from '../services/figma-browser.js'

const PASTED = 'the pasted design'

const BROWSER_DOOR = 'the Figma editor in a browser'

const BROWSER_VARIABLES_CALL = 'figma.variables.getVariableById'

const UNPICTURED = 'it reads the open document and cannot export a node as an image'

const DESKTOP_OPTION = 'figmaDesktopServer'

const readDetail = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause))

const namesInTheFile = (door: string, call: string): BoundNames => ({
  names: NO_VARIABLE_NAMES,
  door,
  call,
  refused: null,
})

const carriesNoVariablesTable = (door: string, call: string, why: string): BoundNames => ({
  names: NO_VARIABLE_NAMES,
  door,
  call,
  refused: why,
})

const grow = (
  document: FigmaNodesDocument,
  ref: DesignRef,
  file: string,
  bound: BoundNames,
): Effect.Effect<Tree<FomNode>, DesignError> => {
  const frame = pickFrame(document, ref.node)
  if (frame === null) return Effect.fail(designErrors.SOURCE_UNREACHABLE({ref: refName(ref)}))
  return Effect.tap(
    Effect.try({
      try: () => readFomTree(frame, pickStyleNames(document, ref.node), bound),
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
          Effect.map(
            grow(document, input.ref, refName(input.ref), namesInTheFile(BROWSER_DOOR, BROWSER_VARIABLES_CALL)),
            (tree) => keepServed(tree, BROWSER_READ),
          ),
        ),
  shoot: (input) => unreachedShot({door: BROWSER_DOOR, ref: input.ref, scale: input.scale, reason: UNPICTURED}),
})

const FIGMA_MCP_READ: Served = {door: FIGMA_MCP_DOOR, read: 'fresh', age: JUST_READ}

const MCP_UNPICTURED =
  'it runs a read of the document through use_figma and serves no image call, so the REST API is asked for the picture'

const UNEXPRESSED_FACTS: readonly UnreadFact[] = ['reflow']

const UNEXPRESSED =
  'the Figma plugin API states no reflow rule on a node, so neither this door nor any other Figma door reads one: a stack, wrap or scroll statement is conciv\u2019s own and only a design document the project names states it'

const USE_FIGMA_CALL = 'use_figma'

const uncarriedByTheFigmaMcp: Unread = {
  facts: [...UNEXPRESSED_FACTS],
  how: 'uncarried',
  door: FIGMA_MCP_DOOR,
  call: USE_FIGMA_CALL,
  reason: UNEXPRESSED,
}

const UNSCRIPTED =
  'the design names a node this door will not put in a script, because it is not spelled the way a Figma node id is'

const readThroughFigmaMcp = (mcp: FigmaMcp, ref: DesignRef): Effect.Effect<Tree<FomNode>, DesignError> =>
  Effect.gen(function* () {
    const node = readNodeId(ref)
    if (!namesAFigmaNode(node))
      return yield* Effect.fail(designErrors.SOURCE_UNREACHABLE({ref: `${FIGMA_MCP_DOOR}: ${UNSCRIPTED}`}))
    const answered = yield* mcp.run({file: ref.file, code: figmaReadScript(node), says: FIGMA_SCRIPT_SAYS})
    const read = readScriptAnswer(answered)
    if ('missed' in read)
      return yield* Effect.fail(
        read.missed === 'nothing'
          ? designErrors.ANSWERED_NOTHING({call: USE_FIGMA_CALL})
          : designErrors.UNPARSED({file: `the ${USE_FIGMA_CALL} answer`, detail: read.detail}),
      )
    const tree = yield* grow(
      read.document,
      {file: ref.file, node},
      refName(ref),
      namesInTheFile(FIGMA_MCP_DOOR, USE_FIGMA_CALL),
    )
    yield* Log.info('a design was read through the Figma MCP, which runs the read in the file itself', {
      door: FIGMA_MCP_DOOR,
      ref: refName(ref),
      nodes: Object.keys(tree.byKey).length,
    })
    return keepServed(keepUnread(tree, [uncarriedByTheFigmaMcp]), FIGMA_MCP_READ)
  })

const figmaMcpDesignSource = (mcp: FigmaMcp): DesignSource => ({
  read: (input) =>
    'pasted' in input
      ? Effect.fail(designErrors.SOURCE_UNREACHABLE({ref: PASTED}))
      : readThroughFigmaMcp(mcp, input.ref),
  shoot: (input) => unreachedShot({door: FIGMA_MCP_DOOR, ref: input.ref, scale: input.scale, reason: MCP_UNPICTURED}),
})

const pastedRef: DesignRef = {file: PASTED, node: ''}

const PASTED_READ: Served = {door: PASTED, read: 'fresh', age: JUST_READ}

const PASTED_CARRIES_NO_TABLE =
  'the design was pasted in as a nodes payload on its own, and no variables table was pasted with it'

const readPasted = (pasted: Pasted): Effect.Effect<Tree<FomNode>, DesignError> =>
  Effect.flatMap(readNodesDocument(pasted, pastedRef), (document) =>
    Effect.map(
      grow(document, pastedRef, PASTED, carriesNoVariablesTable(PASTED, FIGMA_NODES_CALL, PASTED_CARRIES_NO_TABLE)),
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
        {names: read.success, door: FIGMA_REST_DOOR, call: FIGMA_VARIABLES_CALL, refused: null} satisfies BoundNames,
      )
    return Effect.as(
      Log.info(
        'the Figma REST API would not spell the variables of this design file, so a bound variable it states by id is read as a binding this door cannot name',
        {ref: refName(ref), call: FIGMA_VARIABLES_CALL, reason: read.failure.message},
      ),
      carriesNoVariablesTable(FIGMA_REST_DOOR, FIGMA_VARIABLES_CALL, `it answered ${read.failure.message}`),
    )
  })

const figmaDesignSource = (api: FigmaApi, db: StoreDatabase): DesignSource => ({
  shoot: figmaShoot(api),
  read: (input) =>
    'pasted' in input
      ? readPasted(input.pasted)
      : Effect.flatMap(readDesignThroughStore({api, db, ref: input.ref, reread: input.reread === true}), (served) =>
          Effect.flatMap(restBoundNames(api, input.ref), (bound) =>
            Effect.map(grow(served.document, input.ref, refName(input.ref), bound), (tree) =>
              keepServed(keepUnreached(tree, served.unreached), served.served),
            ),
          ),
        ),
})

const DESIGN_FILE_DOOR = 'the design document on disk'

const FILE_READ: Served = {door: DESIGN_FILE_DOOR, read: 'fresh', age: JUST_READ}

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
        ? readPasted(asked.pasted)
        : Effect.flatMap(document, (read) =>
            Effect.map(
              grow(read, asked.ref, path, carriesNoVariablesTable(DESIGN_FILE_DOOR, path, FILE_CARRIES_NO_TABLE)),
              (tree) => keepServed(tree, FILE_READ),
            ),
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
        : Log.warn('a Figma door could not picture the design node, the door behind it is asked instead', {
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
            Log.warn('a Figma door could not serve the design, the door behind it answers instead', {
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
  figmaMcp: z.boolean().optional(),
  figmaMcpUrl: z.url().optional(),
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

const FIGMA_MCP_OPTION = 'figmaMcp'

const MCP_TOKEN_ASKED =
  'save a Figma MCP access token in the design settings, or export FIGMA_MCP_TOKEN for the engine; it is an OAuth access token for https://mcp.figma.com/mcp with the mcp:connect scope, and a figd_ personal access token is refused by that server'

const asksForFigmaMcp = (options: unknown): boolean =>
  DesignOptionsSchema.safeParse(options ?? {}).data?.figmaMcp === true

const figmaMcpServer = (options: unknown): string =>
  DesignOptionsSchema.safeParse(options ?? {}).data?.figmaMcpUrl ?? FIGMA_MCP_SERVER

const figmaMcpBehind = (input: {
  readonly rest: DesignSource
  readonly options: PluginOptions
  readonly token: Redacted.Redacted<string> | null
}): Effect.Effect<DesignSource, DesignError, Scope.Scope> =>
  Effect.gen(function* () {
    const {options, rest, token} = input
    if (!asksForFigmaMcp(options)) return rest
    if (token === null) {
      yield* Log.warn(
        'the project asked for the Figma MCP and no access token is saved, the REST API answers instead',
        {
          option: FIGMA_MCP_OPTION,
          asked: MCP_TOKEN_ASKED,
        },
      )
      return rest
    }
    const server = figmaMcpServer(options)
    const cloud = yield* Effect.result(connectFigmaMcp(figmaMcpDoorway({server, token})))
    if (Result.isFailure(cloud)) {
      yield* Log.info('the Figma MCP did not answer, the REST API answers behind the local doors instead', {
        option: FIGMA_MCP_OPTION,
        server,
        cause: cloud.failure,
      })
      return rest
    }
    yield* Log.info('the Figma MCP answered, it reads the saved document behind whichever local door is asked first', {
      option: FIGMA_MCP_OPTION,
      server,
      serves: [...cloud.success.serves],
    })
    return localFirst(figmaMcpDesignSource(cloud.success), rest, FIGMA_MCP_DOOR)
  })

const chosenDesignSource = (input: {
  readonly rest: DesignSource
  readonly options: PluginOptions
  readonly browser: FigmaBrowser | null
  readonly project: string
  readonly mcpToken: Redacted.Redacted<string> | null
}): Effect.Effect<DesignSource, DesignError, Scope.Scope> =>
  Effect.gen(function* () {
    const {browser, options} = input
    const path = designSourcePath(options)
    if (path !== null) {
      yield* Log.info('the project named a design document to read, it is the design source', {
        option: DESIGN_SOURCE_OPTION,
        path,
      })
      return fileDesignSource({path, project: input.project})
    }
    const rest = yield* figmaMcpBehind({rest: input.rest, options, token: input.mcpToken})
    if (browser !== null && asksForBrowser(options)) {
      yield* Log.info('the project asked for the Figma editor in a browser, it is the design source', {
        option: BROWSER_OPTION,
      })
      return localFirst(browserDesignSource(browser), rest, BROWSER_DOOR)
    }
    if (!asksForDesktopServer(options)) {
      yield* Log.info('the project did not ask for the Figma desktop server, the door behind it is the design source', {
        option: DESKTOP_OPTION,
      })
      return rest
    }
    const server = desktopServer(options)
    const local = yield* Effect.result(connectFigmaMcp(devModeDoorway(server)))
    if (Result.isFailure(local)) {
      yield* Log.info('the Figma desktop server did not answer, the door behind it is the design source', {
        server,
        cause: local.failure,
      })
      return rest
    }
    yield* Log.info('the Figma desktop server answered, it is the design source for the open document', {
      server,
      serves: [...local.success.serves],
    })
    return localFirst(mcpDesignSource(local.success), rest, FIGMA_DESKTOP_DOOR)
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
      yield* Effect.orDie(declareFigmaMcpKey(ctx))
      const api = yield* FigmaApi
      const db = yield* StoreDb
      const mcpToken = yield* Effect.orDie(findFigmaMcpKey(ctx))
      const chosen = yield* Effect.orDie(
        chosenDesignSource({
          rest: figmaDesignSource(api, db),
          options: ctx.options,
          browser,
          project: ctx.location.project.directory,
          mcpToken,
        }),
      )
      return filledFromStore(chosen, db)
    }),
  )
