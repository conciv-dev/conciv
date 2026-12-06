import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import {z} from 'zod'
import type {CodeReply} from '@conciv/protocol'
import {CONCIV_CLIENT_HEADER, CONCIV_ORIGIN_HEADER} from '@conciv/types/chat-types'
import {CONCIV_AUTH_TOKEN_QUERY_PARAM} from '@conciv/types/rpc-types'
import {externalCallProgram} from './call-tool.js'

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
  execute: (typescriptCode: string) => Promise<OutsideReply>
  wait: (jobs?: string[]) => Promise<OutsideReply>
}

async function connected<Value>(
  apiBase: string,
  token: string,
  client: string,
  run: (mcp: Client) => Promise<Value>,
): Promise<Value> {
  const url = new URL('/api/mcp', apiBase)
  url.searchParams.set(CONCIV_AUTH_TOKEN_QUERY_PARAM, token)
  const mcp = new Client({name: 'conciv-outside', version: '0.0.0'})
  await mcp.connect(
    new StreamableHTTPClientTransport(url, {
      requestInit: {headers: {[CONCIV_ORIGIN_HEADER]: 'hub', [CONCIV_CLIENT_HEADER]: client}},
    }),
  )
  try {
    return await run(mcp)
  } finally {
    await mcp.close()
  }
}

function readReply(raw: unknown): OutsideReply {
  const reply = ReplySchema.parse(raw)
  return reply.isError === true ? {content: reply.content, isError: true} : {content: reply.content}
}

export function outsideAgent(apiBase: string, token: string, agent: OutsideAgent = {}): Outside {
  const client = agent.client ?? TERMINAL_CLIENT
  const tab = agent.tab === undefined ? {} : {tab: agent.tab}
  const callTool = (name: string, args: Record<string, unknown>) =>
    connected(apiBase, token, client, async (mcp) =>
      readReply(await mcp.callTool({name, arguments: {...args, ...tab}})),
    )
  const execute = (typescriptCode: string): Promise<OutsideReply> => callTool('execute_typescript', {typescriptCode})
  return {
    describe: () =>
      connected(apiBase, token, client, async (mcp) => {
        const {tools} = await mcp.listTools()
        const described = (name: string) => tools.find((tool) => tool.name === name)?.description ?? null
        return {execute: described('execute_typescript') ?? '', discover: described('discover_tools')}
      }),
    discover: (toolNames) => callTool('discover_tools', {toolNames}),
    call: (name, input) =>
      Promise.resolve()
        .then(() => externalCallProgram(name, input))
        .then(execute),
    execute,
    wait: (jobs) => callTool('wait_jobs', jobs === undefined ? {} : {jobs}),
  }
}
