import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import {z} from 'zod'
import type {CodeReply} from '@conciv/protocol'
import {DISCOVER_TOOL_NAME, EXECUTE_TOOL_NAME} from '@conciv/protocol/execute-schemas'
import {CONCIV_CLIENT_HEADER, CONCIV_ORIGIN_HEADER, SessionId} from '@conciv/types/chat-types'
import {externalCallProgram, mcpUrl} from './call-tool.js'
import {testKitErrors} from '@conciv/errors'

const TERMINAL_CLIENT = 'terminal'

const ReplySchema = z.object({
  content: z.array(
    z.discriminatedUnion('type', [
      z.object({type: z.literal('text'), text: z.string()}),
      z.object({type: z.literal('image'), data: z.string(), mimeType: z.string()}),
    ]),
  ),
  isError: z.boolean().optional(),
})

export type OutsideAgent = {client?: string; tab?: string}

export type OutsideReply = CodeReply

export type Outside = {
  describe: () => Promise<{execute: string; discover: string | null}>
  discover: (toolNames: string[]) => Promise<OutsideReply>
  call: (name: string, input?: unknown) => Promise<OutsideReply>
}

export function outsideAgent(apiBase: string, token: string, agent: OutsideAgent = {}): Outside {
  const headers = {[CONCIV_ORIGIN_HEADER]: 'hub', [CONCIV_CLIENT_HEADER]: agent.client ?? TERMINAL_CLIENT}
  const tab = agent.tab === undefined ? {} : {tab: SessionId.parse(agent.tab)}
  const connected = async <T>(use: (client: Client) => Promise<T>): Promise<T> => {
    const client = new Client({name: 'conciv-test-outside', version: '0.0.0'})
    await client.connect(new StreamableHTTPClientTransport(mcpUrl(apiBase, token), {requestInit: {headers}}))
    try {
      return await use(client)
    } finally {
      await client.close()
    }
  }
  const called = (name: string, args: Record<string, unknown>): Promise<OutsideReply> =>
    connected(async (client) => {
      const reply = ReplySchema.parse(await client.callTool({name, arguments: {...args, ...tab}}))
      return reply.isError === true ? {content: reply.content, isError: true} : {content: reply.content}
    })
  return {
    describe: () =>
      connected(async (client) => {
        const {tools} = await client.listTools()
        const described = (name: string) => tools.find((tool) => tool.name === name)?.description ?? null
        const execute = described(EXECUTE_TOOL_NAME)
        if (execute === null) throw testKitErrors.TOOL_FAILED({text: `the engine serves no ${EXECUTE_TOOL_NAME}`})
        return {execute, discover: described(DISCOVER_TOOL_NAME)}
      }),
    discover: (toolNames) => called(DISCOVER_TOOL_NAME, {toolNames}),
    call: (name, input) =>
      Promise.resolve()
        .then(() => externalCallProgram(name, input))
        .then((typescriptCode) => called(EXECUTE_TOOL_NAME, {typescriptCode})),
  }
}
