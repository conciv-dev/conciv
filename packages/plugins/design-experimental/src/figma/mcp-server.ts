import {Log} from '@conciv/backend-plugin-api/effect'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import {type Duration, Effect, Redacted, Ref, Semaphore, type Scope} from 'effect'
import {z} from 'zod'
import {designErrors, type DesignError} from '../errors/errors.js'

const DEV_MODE_URL = 'http://127.0.0.1:3845/mcp'

const FIGMA_MCP_URL = 'https://mcp.figma.com/mcp'

export const FIGMA_DESKTOP_DOOR = 'the Figma desktop server'

export const FIGMA_MCP_DOOR = 'the Figma MCP'

const CLIENT = {name: 'conciv-design-experimental', version: '0.0.0'}

const NEARBY_DEADLINE = '3 seconds'

const REMOTE_DEADLINE = '10 seconds'

const CALL_MS = 30_000

const CONTEXT_MS = 12_000

const SCRIPT_MS = 60_000

const BUNDLE_HEADER = 'X-Figma-Plugin-Bundle'

const FIGMA_PLUGIN_BUNDLE = 'figma_prod@2_2_211'

const DEV_MODE_NAME = 'figma dev mode'

const TextPartSchema = z.object({type: z.literal('text'), text: z.string()})

const ImagePartSchema = z.object({type: z.literal('image'), data: z.string(), mimeType: z.string()})

const ReplySchema = z.object({
  content: z.array(z.union([TextPartSchema, ImagePartSchema, z.object({type: z.string()}).loose()])),
  isError: z.boolean().optional(),
})

export type McpTool = 'get_metadata' | 'get_design_context' | 'get_variable_defs' | 'get_screenshot' | 'use_figma'

const DEV_MODE_TOOLS: readonly McpTool[] = ['get_metadata', 'get_design_context', 'get_variable_defs', 'get_screenshot']

const FIGMA_MCP_TOOLS: readonly McpTool[] = ['use_figma']

export type FigmaScript = {readonly file: string; readonly code: string; readonly says: string}

export type FigmaMcp = {
  readonly door: string
  readonly serves: readonly McpTool[]
  readonly call: (tool: McpTool, node: string) => Effect.Effect<readonly string[], DesignError>
  readonly run: (script: FigmaScript) => Effect.Effect<readonly string[], DesignError>
}

export type FigmaDoorway = {
  readonly door: string
  readonly server: string
  readonly serves: readonly McpTool[]
  readonly answersTo: string | null
  readonly bundle: string | null
  readonly token: Redacted.Redacted<string> | null
  readonly handshake: Duration.Input
}

export const DEV_MODE_SERVER = DEV_MODE_URL

export const FIGMA_MCP_SERVER = FIGMA_MCP_URL

export const devModeDoorway = (server: string): FigmaDoorway => ({
  door: FIGMA_DESKTOP_DOOR,
  server,
  serves: DEV_MODE_TOOLS,
  answersTo: DEV_MODE_NAME,
  bundle: null,
  token: null,
  handshake: NEARBY_DEADLINE,
})

export const figmaMcpDoorway = (input: {
  readonly server: string
  readonly token: Redacted.Redacted<string>
}): FigmaDoorway => ({
  door: FIGMA_MCP_DOOR,
  server: input.server,
  serves: FIGMA_MCP_TOOLS,
  answersTo: null,
  bundle: FIGMA_PLUGIN_BUNDLE,
  token: input.token,
  handshake: REMOTE_DEADLINE,
})

const SESSION_GONE = '-32002'

const CONNECTION_CLOSED = '-32000'

const unreachable = (door: string, detail: string) => designErrors.SOURCE_UNREACHABLE({ref: `${door}: ${detail}`})

const spoken = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause))

const lostSession = (cause: unknown): boolean => spoken(cause).includes(SESSION_GONE)

const closedConnection = (cause: unknown): boolean => spoken(cause).includes(CONNECTION_CLOSED)

const carried = (part: z.infer<typeof ReplySchema>['content'][number]): readonly string[] => {
  if ('text' in part && typeof part.text === 'string') return [part.text]
  return 'data' in part && typeof part.data === 'string' ? [part.data] : []
}

const texts = (reply: z.infer<typeof ReplySchema>): readonly string[] => reply.content.flatMap(carried)

const readReply = (door: string, tool: McpTool, raw: unknown): Effect.Effect<readonly string[], DesignError> => {
  const parsed = ReplySchema.safeParse(raw)
  if (!parsed.success)
    return Effect.fail(designErrors.UNPARSED({file: `the ${tool} answer`, detail: z.prettifyError(parsed.error)}))
  if (parsed.data.isError === true)
    return Effect.fail(unreachable(door, `${tool} refused: ${texts(parsed.data).join(' ')}`))
  return Effect.succeed(texts(parsed.data))
}

const CALL_BOUNDS: Readonly<Record<McpTool, number>> = {
  get_metadata: CALL_MS,
  get_design_context: CONTEXT_MS,
  get_variable_defs: CALL_MS,
  get_screenshot: CALL_MS,
  use_figma: SCRIPT_MS,
}

export const readCallBound = (tool: McpTool): number => CALL_BOUNDS[tool]

const nodeArguments = (tool: McpTool, node: string) =>
  tool === 'get_screenshot'
    ? {nodeId: node, clientLanguages: 'typescript', clientFrameworks: 'unknown'}
    : {nodeId: node, clientLanguages: 'typescript', clientFrameworks: 'unknown', excludeScreenshot: true}

const scriptArguments = (script: FigmaScript) => ({
  fileKey: script.file,
  code: script.code,
  description: script.says,
})

const closed = (client: Client) => Effect.promise(() => client.close()).pipe(Effect.ignore)

const LOST_SESSION_CODE = designErrors.FIGMA_SESSION_LOST().code

type Door = {
  readonly doorway: FigmaDoorway
  readonly slot: Ref.Ref<Client>
  readonly alone: Semaphore.Semaphore
}

const replaced = (door: Door, used: Client): Effect.Effect<boolean> =>
  Effect.map(Ref.get(door.slot), (held) => held !== used)

const refused = (door: Door, used: Client, tool: McpTool, cause: unknown): Effect.Effect<never, DesignError> =>
  Effect.flatMap(replaced(door, used), (gone) =>
    Effect.fail(
      lostSession(cause) || (gone && closedConnection(cause))
        ? designErrors.FIGMA_SESSION_LOST()
        : unreachable(door.doorway.door, `${tool} failed: ${spoken(cause)}`),
    ),
  )

const UNSERVED = 'this door does not serve that call, so it was not asked'

const served = (door: Door, tool: McpTool): Effect.Effect<void, DesignError> =>
  door.doorway.serves.includes(tool) ? Effect.void : Effect.fail(unreachable(door.doorway.door, `${tool}: ${UNSERVED}`))

const called = (
  door: Door,
  client: Client,
  tool: McpTool,
  args: Readonly<Record<string, unknown>>,
): Effect.Effect<readonly string[], DesignError> =>
  Effect.flatMap(served(door, tool), () =>
    Effect.tryPromise({
      try: () => client.callTool({name: tool, arguments: args}),
      catch: (cause) => cause,
    }).pipe(
      Effect.catch((cause) => refused(door, client, tool, cause)),
      Effect.timeoutOrElse({
        duration: readCallBound(tool),
        orElse: () => Effect.fail(designErrors.FIGMA_BOUNDED({call: tool, ms: readCallBound(tool)})),
      }),
      Effect.flatMap((raw) => readReply(door.doorway.door, tool, raw)),
    ),
  )

const reopened = (door: Door, stale: Client): Effect.Effect<Client, DesignError> =>
  door.alone.withPermits(1)(
    Effect.gen(function* () {
      const held = yield* Ref.get(door.slot)
      if (held !== stale) return held
      yield* Log.warn('a Figma MCP door dropped the session conciv held, it opens another and calls again', {
        door: door.doorway.door,
        server: door.doorway.server,
      })
      const fresh = yield* opened(door.doorway)
      yield* Ref.set(door.slot, fresh)
      yield* closed(stale)
      return fresh
    }),
  )

const asked = (
  door: Door,
  tool: McpTool,
  args: Readonly<Record<string, unknown>>,
): Effect.Effect<readonly string[], DesignError> =>
  Effect.flatMap(Ref.get(door.slot), (client) =>
    called(door, client, tool, args).pipe(
      Effect.catchIf(
        (error) => error.code === LOST_SESSION_CODE,
        () => Effect.flatMap(reopened(door, client), (fresh) => called(door, fresh, tool, args)),
      ),
    ),
  )

const figmaMcp = (door: Door): FigmaMcp => ({
  door: door.doorway.door,
  serves: door.doorway.serves,
  call: (tool, node) => asked(door, tool, nodeArguments(tool, node)),
  run: (script) => asked(door, 'use_figma', scriptArguments(script)),
})

const named = (client: Client): string => client.getServerVersion()?.name ?? 'a server that gave no name'

const identified = (client: Client, doorway: FigmaDoorway): Effect.Effect<Client, DesignError> => {
  const answered = named(client)
  if (doorway.answersTo === null || answered.toLowerCase().includes(doorway.answersTo)) return Effect.succeed(client)
  return Log.warn('a Figma door was answered by a server that does not name itself the one it names', {
    door: doorway.door,
    server: doorway.server,
    answered,
  }).pipe(Effect.flatMap(() => Effect.fail(unreachable(doorway.door, `${answered} answered, not Figma`))))
}

const requestHeaders = (doorway: FigmaDoorway): Readonly<Record<string, string>> => ({
  ...(doorway.bundle === null ? {} : {[BUNDLE_HEADER]: doorway.bundle}),
  ...(doorway.token === null ? {} : {Authorization: `Bearer ${Redacted.value(doorway.token)}`}),
})

const connected = (doorway: FigmaDoorway) =>
  Effect.tryPromise({
    try: async () => {
      const client = new Client(CLIENT)
      await client.connect(
        new StreamableHTTPClientTransport(new URL(doorway.server), {
          requestInit: {headers: requestHeaders(doorway)},
        }),
      )
      return client
    },
    catch: (cause) => unreachable(doorway.door, spoken(cause)),
  }).pipe(
    Effect.timeoutOrElse({
      duration: doorway.handshake,
      orElse: () => Effect.fail(unreachable(doorway.door, 'it did not answer the handshake')),
    }),
  )

const opened = (doorway: FigmaDoorway): Effect.Effect<Client, DesignError> =>
  Effect.flatMap(connected(doorway), (client) =>
    identified(client, doorway).pipe(Effect.tapError(() => closed(client))),
  )

export const connectFigmaMcp = (doorway: FigmaDoorway): Effect.Effect<FigmaMcp, DesignError, Scope.Scope> =>
  Effect.gen(function* () {
    const client = yield* opened(doorway)
    const door: Door = {doorway, slot: yield* Ref.make(client), alone: yield* Semaphore.make(1)}
    yield* Effect.addFinalizer(() => Effect.flatMap(Ref.get(door.slot), closed))
    return figmaMcp(door)
  })
