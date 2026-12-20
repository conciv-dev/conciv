import {Log} from '@conciv/backend-plugin-api/effect'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import {Effect, type Scope} from 'effect'
import {z} from 'zod'
import {designErrors, type DesignError} from '../errors/errors.js'

const DEV_MODE_URL = 'http://127.0.0.1:3845/mcp'

const CLIENT = {name: 'conciv-design-experimental', version: '0.0.0'}

const CONNECT_DEADLINE = '3 seconds'

const CALL_DEADLINE = '30 seconds'

const OPTIONAL_DEADLINE = '5 seconds'

const TextPartSchema = z.object({type: z.literal('text'), text: z.string()})

const ReplySchema = z.object({
  content: z.array(z.union([TextPartSchema, z.object({type: z.string()}).loose()])),
  isError: z.boolean().optional(),
})

export type McpTool = 'get_metadata' | 'get_design_context' | 'get_variable_defs'

export type FigmaMcp = {
  readonly call: (tool: McpTool, node: string) => Effect.Effect<readonly string[], DesignError>
}

export const DEV_MODE_SERVER = DEV_MODE_URL

const unreachable = (detail: string) => designErrors.SOURCE_UNREACHABLE({ref: `the Figma desktop server: ${detail}`})

const spoken = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause))

const texts = (reply: z.infer<typeof ReplySchema>): readonly string[] =>
  reply.content.flatMap((part) => ('text' in part && typeof part.text === 'string' ? [part.text] : []))

const readReply = (tool: McpTool, raw: unknown): Effect.Effect<readonly string[], DesignError> => {
  const parsed = ReplySchema.safeParse(raw)
  if (!parsed.success)
    return Effect.fail(designErrors.UNPARSED({file: `the ${tool} answer`, detail: z.prettifyError(parsed.error)}))
  if (parsed.data.isError === true) return Effect.fail(unreachable(`${tool} refused: ${texts(parsed.data).join(' ')}`))
  return Effect.succeed(texts(parsed.data))
}

const callArguments = (node: string) => ({
  nodeId: node,
  clientLanguages: 'typescript',
  clientFrameworks: 'unknown',
  excludeScreenshot: true,
})

const devModeMcp = (client: Client): FigmaMcp => ({
  call: (tool, node) =>
    Effect.tryPromise({
      try: () => client.callTool({name: tool, arguments: callArguments(node)}),
      catch: (cause) => unreachable(`${tool} failed: ${spoken(cause)}`),
    }).pipe(
      Effect.timeoutOrElse({
        duration: tool === 'get_design_context' ? OPTIONAL_DEADLINE : CALL_DEADLINE,
        orElse: () => Effect.fail(unreachable(`${tool} did not answer`)),
      }),
      Effect.flatMap((raw) => readReply(tool, raw)),
    ),
})

const DEV_MODE_NAME = 'figma dev mode'

const named = (client: Client): string => client.getServerVersion()?.name ?? 'a server that gave no name'

const isDevMode = (client: Client): boolean => named(client).toLowerCase().includes(DEV_MODE_NAME)

const identified = (client: Client): Effect.Effect<Client, DesignError> => {
  if (isDevMode(client)) return Effect.succeed(client)
  const answered = named(client)
  return Log.warn('something other than Figma holds the Dev Mode port, it is not read as a design source', {
    server: DEV_MODE_URL,
    answered,
  }).pipe(Effect.flatMap(() => Effect.fail(unreachable(`${answered} answered, not Figma`))))
}

export const connectDevMode: Effect.Effect<FigmaMcp, DesignError, Scope.Scope> = Effect.acquireRelease(
  Effect.tryPromise({
    try: async () => {
      const client = new Client(CLIENT)
      await client.connect(new StreamableHTTPClientTransport(new URL(DEV_MODE_URL)))
      return client
    },
    catch: (cause) => unreachable(spoken(cause)),
  }).pipe(
    Effect.timeoutOrElse({
      duration: CONNECT_DEADLINE,
      orElse: () => Effect.fail(unreachable('it did not answer the handshake')),
    }),
  ),
  (client) => Effect.promise(() => client.close()).pipe(Effect.ignore),
).pipe(Effect.flatMap(identified), Effect.map(devModeMcp))
