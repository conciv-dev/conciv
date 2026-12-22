import {Log} from '@conciv/backend-plugin-api/effect'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import {Effect, Ref, Semaphore, type Scope} from 'effect'
import {z} from 'zod'
import {designErrors, type DesignError} from '../errors/errors.js'

const DEV_MODE_URL = 'http://127.0.0.1:3845/mcp'

export const FIGMA_DESKTOP_DOOR = 'the Figma desktop server'

const CLIENT = {name: 'conciv-design-experimental', version: '0.0.0'}

const CONNECT_DEADLINE = '3 seconds'

const CALL_MS = 30_000

export const CONTEXT_MS = 12_000

const TextPartSchema = z.object({type: z.literal('text'), text: z.string()})

const ImagePartSchema = z.object({type: z.literal('image'), data: z.string(), mimeType: z.string()})

const ReplySchema = z.object({
  content: z.array(z.union([TextPartSchema, ImagePartSchema, z.object({type: z.string()}).loose()])),
  isError: z.boolean().optional(),
})

export type McpTool = 'get_metadata' | 'get_design_context' | 'get_variable_defs' | 'get_screenshot'

export type FigmaMcp = {
  readonly call: (tool: McpTool, node: string) => Effect.Effect<readonly string[], DesignError>
}

export const DEV_MODE_SERVER = DEV_MODE_URL

const SESSION_GONE = '-32002'

const CONNECTION_CLOSED = '-32000'

const unreachable = (detail: string) => designErrors.SOURCE_UNREACHABLE({ref: `${FIGMA_DESKTOP_DOOR}: ${detail}`})

const spoken = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause))

const lostSession = (cause: unknown): boolean => spoken(cause).includes(SESSION_GONE)

const closedConnection = (cause: unknown): boolean => spoken(cause).includes(CONNECTION_CLOSED)

const carried = (part: z.infer<typeof ReplySchema>['content'][number]): readonly string[] => {
  if ('text' in part && typeof part.text === 'string') return [part.text]
  return 'data' in part && typeof part.data === 'string' ? [part.data] : []
}

const texts = (reply: z.infer<typeof ReplySchema>): readonly string[] => reply.content.flatMap(carried)

const readReply = (tool: McpTool, raw: unknown): Effect.Effect<readonly string[], DesignError> => {
  const parsed = ReplySchema.safeParse(raw)
  if (!parsed.success)
    return Effect.fail(designErrors.UNPARSED({file: `the ${tool} answer`, detail: z.prettifyError(parsed.error)}))
  if (parsed.data.isError === true) return Effect.fail(unreachable(`${tool} refused: ${texts(parsed.data).join(' ')}`))
  return Effect.succeed(texts(parsed.data))
}

export const readCallBound = (tool: McpTool): number => (tool === 'get_design_context' ? CONTEXT_MS : CALL_MS)

const callArguments = (tool: McpTool, node: string) =>
  tool === 'get_screenshot'
    ? {nodeId: node, clientLanguages: 'typescript', clientFrameworks: 'unknown'}
    : {nodeId: node, clientLanguages: 'typescript', clientFrameworks: 'unknown', excludeScreenshot: true}

const closed = (client: Client) => Effect.promise(() => client.close()).pipe(Effect.ignore)

const LOST_SESSION_CODE = designErrors.FIGMA_SESSION_LOST().code

type Door = {readonly server: string; readonly slot: Ref.Ref<Client>; readonly alone: Semaphore.Semaphore}

const replaced = (door: Door, used: Client): Effect.Effect<boolean> =>
  Effect.map(Ref.get(door.slot), (held) => held !== used)

const refused = (door: Door, used: Client, tool: McpTool, cause: unknown): Effect.Effect<never, DesignError> =>
  Effect.flatMap(replaced(door, used), (gone) =>
    Effect.fail(
      lostSession(cause) || (gone && closedConnection(cause))
        ? designErrors.FIGMA_SESSION_LOST()
        : unreachable(`${tool} failed: ${spoken(cause)}`),
    ),
  )

const called = (
  door: Door,
  client: Client,
  tool: McpTool,
  node: string,
): Effect.Effect<readonly string[], DesignError> =>
  Effect.tryPromise({
    try: () => client.callTool({name: tool, arguments: callArguments(tool, node)}),
    catch: (cause) => cause,
  }).pipe(
    Effect.catch((cause) => refused(door, client, tool, cause)),
    Effect.timeoutOrElse({
      duration: readCallBound(tool),
      orElse: () => Effect.fail(designErrors.FIGMA_BOUNDED({call: tool, ms: readCallBound(tool)})),
    }),
    Effect.flatMap((raw) => readReply(tool, raw)),
  )

const reopened = (door: Door, stale: Client): Effect.Effect<Client, DesignError> =>
  door.alone.withPermits(1)(
    Effect.gen(function* () {
      const held = yield* Ref.get(door.slot)
      if (held !== stale) return held
      yield* Log.warn('the Figma desktop server dropped the session conciv held, it opens another and calls again', {
        server: door.server,
      })
      const fresh = yield* opened(door.server)
      yield* Ref.set(door.slot, fresh)
      yield* closed(stale)
      return fresh
    }),
  )

const devModeMcp = (door: Door): FigmaMcp => ({
  call: (tool, node) =>
    Effect.flatMap(Ref.get(door.slot), (client) =>
      called(door, client, tool, node).pipe(
        Effect.catchIf(
          (error) => error.code === LOST_SESSION_CODE,
          () => Effect.flatMap(reopened(door, client), (fresh) => called(door, fresh, tool, node)),
        ),
      ),
    ),
})

const DEV_MODE_NAME = 'figma dev mode'

const named = (client: Client): string => client.getServerVersion()?.name ?? 'a server that gave no name'

const isDevMode = (client: Client): boolean => named(client).toLowerCase().includes(DEV_MODE_NAME)

const identified = (client: Client, server: string): Effect.Effect<Client, DesignError> => {
  if (isDevMode(client)) return Effect.succeed(client)
  const answered = named(client)
  return Log.warn('something other than Figma holds the Dev Mode port, it is not read as a design source', {
    server,
    answered,
  }).pipe(Effect.flatMap(() => Effect.fail(unreachable(`${answered} answered, not Figma`))))
}

const connected = (server: string) =>
  Effect.tryPromise({
    try: async () => {
      const client = new Client(CLIENT)
      await client.connect(new StreamableHTTPClientTransport(new URL(server)))
      return client
    },
    catch: (cause) => unreachable(spoken(cause)),
  }).pipe(
    Effect.timeoutOrElse({
      duration: CONNECT_DEADLINE,
      orElse: () => Effect.fail(unreachable('it did not answer the handshake')),
    }),
  )

const opened = (server: string): Effect.Effect<Client, DesignError> =>
  Effect.flatMap(connected(server), (client) => identified(client, server).pipe(Effect.tapError(() => closed(client))))

export const connectDevMode = (server: string): Effect.Effect<FigmaMcp, DesignError, Scope.Scope> =>
  Effect.gen(function* () {
    const client = yield* opened(server)
    const door: Door = {server, slot: yield* Ref.make(client), alone: yield* Semaphore.make(1)}
    yield* Effect.addFinalizer(() => Effect.flatMap(Ref.get(door.slot), closed))
    return devModeMcp(door)
  })
