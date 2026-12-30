import {z} from 'zod'
import {DOCUMENT_SOURCES} from '../model/tree.js'
import {Log} from '@conciv/backend-plugin-api/effect'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {type DesignError, designErrors} from '../errors/errors.js'
import {type Duration, Effect, Ref, type Scope, Semaphore} from 'effect'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'

const DEV_MODE_URL = 'http://127.0.0.1:3845/mcp'

const FIGMA_MCP_URL = 'https://mcp.figma.com/mcp'

export const FIGMA_DESKTOP_DESIGN_SOURCE = DOCUMENT_SOURCES.desktop

const CLIENT = {name: 'conciv-design-experimental', version: '0.0.0'}

const NEARBY_DEADLINE = '3 seconds'

const CALL_MS = 30_000

const CONTEXT_MS = 12_000

export const BUNDLE_HEADER = 'X-Figma-Plugin-Bundle'

export const FIGMA_PLUGIN_BUNDLE = 'figma_prod@2_2_211'

const DEV_MODE_NAME = 'figma dev mode'

const TextPartSchema = z.object({type: z.literal('text'), text: z.string()})

const ImagePartSchema = z.object({type: z.literal('image'), data: z.string(), mimeType: z.string()})

const ReplySchema = z.object({
  content: z.array(z.union([TextPartSchema, ImagePartSchema, z.object({type: z.string()}).loose()])),
  isError: z.boolean().optional(),
})

export type McpTool = 'get_metadata' | 'get_design_context' | 'get_variable_defs' | 'get_screenshot'

const DEV_MODE_TOOLS: readonly McpTool[] = ['get_metadata', 'get_design_context', 'get_variable_defs', 'get_screenshot']

type McpAnswer = Effect.Effect<readonly string[], DesignError>

export type FigmaMcp = {
  readonly designSource: string
  readonly serves: readonly McpTool[]
  readonly call: (tool: McpTool, node: string) => McpAnswer
}

export type FigmaConnection = {
  readonly designSource: string
  readonly server: string
  readonly serves: readonly McpTool[]
  readonly answersTo: string | null
  readonly handshake: Duration.Input
}

export const DEV_MODE_SERVER = DEV_MODE_URL

export const FIGMA_MCP_SERVER = FIGMA_MCP_URL

export const devModeConnection = (server: string): FigmaConnection => ({
  designSource: FIGMA_DESKTOP_DESIGN_SOURCE,
  server,
  serves: DEV_MODE_TOOLS,
  answersTo: DEV_MODE_NAME,
  handshake: NEARBY_DEADLINE,
})

const SESSION_GONE = '-32002'

const CONNECTION_CLOSED = '-32000'

const unreachable = (designSource: string, detail: string) =>
  designErrors.SOURCE_UNREACHABLE({ref: `${designSource}: ${detail}`})

const spoken = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause))

const lostSession = (cause: unknown): boolean => spoken(cause).includes(SESSION_GONE)

const closedConnection = (cause: unknown): boolean => spoken(cause).includes(CONNECTION_CLOSED)

const carried = (part: z.infer<typeof ReplySchema>['content'][number]): readonly string[] => {
  if ('text' in part && typeof part.text === 'string') return [part.text]
  return 'data' in part && typeof part.data === 'string' ? [part.data] : []
}

const texts = (reply: z.infer<typeof ReplySchema>): readonly string[] => reply.content.flatMap(carried)

const readReply = (designSource: string, tool: McpTool, raw: unknown): McpAnswer => {
  const parsed = ReplySchema.safeParse(raw)
  if (!parsed.success)
    return Effect.fail(designErrors.UNPARSED({file: `the ${tool} answer`, detail: z.prettifyError(parsed.error)}))
  if (parsed.data.isError === true)
    return Effect.fail(unreachable(designSource, `${tool} refused: ${texts(parsed.data).join(' ')}`))
  return Effect.succeed(texts(parsed.data))
}

const CALL_BOUNDS: Readonly<Record<McpTool, number>> = {
  get_metadata: CALL_MS,
  get_design_context: CONTEXT_MS,
  get_variable_defs: CALL_MS,
  get_screenshot: CALL_MS,
}

export const readCallBound = (tool: McpTool): number => CALL_BOUNDS[tool]

const nodeArguments = (tool: McpTool, node: string) =>
  tool === 'get_screenshot'
    ? {nodeId: node, clientLanguages: 'typescript', clientFrameworks: 'unknown'}
    : {nodeId: node, clientLanguages: 'typescript', clientFrameworks: 'unknown', excludeScreenshot: true}

const closed = (client: Client) => Effect.promise(() => client.close()).pipe(Effect.ignore)

const LOST_SESSION_CODE = designErrors.FIGMA_SESSION_LOST().code

type Session = {
  readonly connection: FigmaConnection
  readonly slot: Ref.Ref<Client>
  readonly alone: Semaphore.Semaphore
}

const replaced = (session: Session, used: Client): Effect.Effect<boolean> =>
  Effect.map(Ref.get(session.slot), (held) => held !== used)

const refused = (session: Session, used: Client, tool: McpTool, cause: unknown): Effect.Effect<never, DesignError> =>
  Effect.flatMap(replaced(session, used), (gone) =>
    Effect.fail(
      lostSession(cause) || (gone && closedConnection(cause))
        ? designErrors.FIGMA_SESSION_LOST()
        : unreachable(session.connection.designSource, `${tool} failed: ${spoken(cause)}`),
    ),
  )

const UNSERVED = 'this design source does not serve that call, so it was not asked'

const served = (session: Session, tool: McpTool): Effect.Effect<void, DesignError> =>
  session.connection.serves.includes(tool)
    ? Effect.void
    : Effect.fail(unreachable(session.connection.designSource, `${tool}: ${UNSERVED}`))

const called = (session: Session, client: Client, tool: McpTool, args: Readonly<Record<string, unknown>>): McpAnswer =>
  Effect.flatMap(served(session, tool), () =>
    Effect.tryPromise({
      try: () => client.callTool({name: tool, arguments: args}),
      catch: (cause) => cause,
    }).pipe(
      Effect.catch((cause) => refused(session, client, tool, cause)),
      Effect.timeoutOrElse({
        duration: readCallBound(tool),
        orElse: () => Effect.fail(designErrors.FIGMA_BOUNDED({call: tool, ms: readCallBound(tool)})),
      }),
      Effect.flatMap((raw) => readReply(session.connection.designSource, tool, raw)),
    ),
  )

const reopened = (session: Session, stale: Client): Effect.Effect<Client, DesignError> =>
  session.alone.withPermits(1)(
    Effect.gen(function* () {
      const held = yield* Ref.get(session.slot)
      if (held !== stale) return held
      yield* Log.warn('a Figma MCP design source dropped the session conciv held, it opens another and calls again', {
        designSource: session.connection.designSource,
        server: session.connection.server,
      })
      const fresh = yield* opened(session.connection)
      yield* Ref.set(session.slot, fresh)
      yield* closed(stale)
      return fresh
    }),
  )

const asked = (session: Session, tool: McpTool, args: Readonly<Record<string, unknown>>): McpAnswer =>
  Effect.flatMap(Ref.get(session.slot), (client) =>
    called(session, client, tool, args).pipe(
      Effect.catchIf(
        (error) => error.code === LOST_SESSION_CODE,
        () => Effect.flatMap(reopened(session, client), (fresh) => called(session, fresh, tool, args)),
      ),
    ),
  )

const figmaMcp = (session: Session): FigmaMcp => ({
  designSource: session.connection.designSource,
  serves: session.connection.serves,
  call: (tool, node) => asked(session, tool, nodeArguments(tool, node)),
})

const named = (client: Client): string => client.getServerVersion()?.name ?? 'a server that gave no name'

const identified = (client: Client, connection: FigmaConnection): Effect.Effect<Client, DesignError> => {
  const answered = named(client)
  if (connection.answersTo === null || answered.toLowerCase().includes(connection.answersTo))
    return Effect.succeed(client)
  return Log.warn('a Figma design source was answered by a server that does not name itself the one it names', {
    designSource: connection.designSource,
    server: connection.server,
    answered,
  }).pipe(Effect.flatMap(() => Effect.fail(unreachable(connection.designSource, `${answered} answered, not Figma`))))
}

const connected = (connection: FigmaConnection) =>
  Effect.tryPromise({
    try: async () => {
      const client = new Client(CLIENT)
      await client.connect(new StreamableHTTPClientTransport(new URL(connection.server)))
      return client
    },
    catch: (cause) => unreachable(connection.designSource, spoken(cause)),
  }).pipe(
    Effect.timeoutOrElse({
      duration: connection.handshake,
      orElse: () => Effect.fail(unreachable(connection.designSource, 'it did not answer the handshake')),
    }),
  )

const opened = (connection: FigmaConnection): Effect.Effect<Client, DesignError> =>
  Effect.flatMap(connected(connection), (client) =>
    identified(client, connection).pipe(Effect.tapError(() => closed(client))),
  )

export const connectFigmaMcp = (connection: FigmaConnection): Effect.Effect<FigmaMcp, DesignError, Scope.Scope> =>
  Effect.gen(function* () {
    const client = yield* opened(connection)
    const session: Session = {connection, slot: yield* Ref.make(client), alone: yield* Semaphore.make(1)}
    yield* Effect.addFinalizer(() => Effect.flatMap(Ref.get(session.slot), closed))
    return figmaMcp(session)
  })
