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

export type OutsideCallOptions = {waitJob?: boolean}

export type OutsideTab = {tab: string; state: string; session?: string}

const OutsideTabSchema: z.ZodType<OutsideTab> = z.object({
  tab: z.string(),
  state: z.string(),
  session: z.string().optional(),
})

const ListedTabsSchema = z.object({structuredContent: z.object({tabs: z.array(OutsideTabSchema)})})

export type Outside = {
  describe: () => Promise<{execute: string; discover: string | null}>
  discover: (toolNames: string[], options?: OutsideCallOptions) => Promise<OutsideReply>
  call: (name: string, input?: unknown, options?: OutsideCallOptions) => Promise<OutsideReply>
  execute: (typescriptCode: string, options?: OutsideCallOptions) => Promise<OutsideReply>
  wait: (jobs?: string[]) => Promise<OutsideReply>
  tabs: () => Promise<OutsideTab[]>
}

const RunningSchema = z.object({job: z.string(), status: z.literal('running')})

const HandedOffSchema = z.union([RunningSchema, z.object({result: RunningSchema})])

const WaitedSchema = z.object({jobs: z.array(z.object({job: z.string(), status: z.string()}))})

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

function replyJson(reply: OutsideReply): unknown {
  const text = reply.content.map((part) => (part.type === 'text' ? part.text : '')).join('')
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

function handedOffJob(reply: OutsideReply): string | null {
  const parsed = HandedOffSchema.safeParse(replyJson(reply))
  if (!parsed.success) return null
  return 'result' in parsed.data ? parsed.data.result.job : parsed.data.job
}

async function followJob(
  reply: OutsideReply,
  waitJobs: (jobs: string[]) => Promise<OutsideReply>,
): Promise<OutsideReply> {
  const job = handedOffJob(reply)
  if (job === null) return reply
  const waited = await waitJobs([job])
  const entry = WaitedSchema.safeParse(replyJson(waited)).data?.jobs.find((each) => each.job === job)
  return entry?.status === 'running' ? followJob(reply, waitJobs) : waited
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
  const waitJobs = (jobs?: string[]) => callTool('wait_jobs', jobs === undefined ? {} : {jobs})
  const followed = async (reply: Promise<OutsideReply>, options: OutsideCallOptions = {}): Promise<OutsideReply> =>
    options.waitJob === true ? followJob(await reply, waitJobs) : reply
  const execute = (typescriptCode: string, options?: OutsideCallOptions): Promise<OutsideReply> =>
    followed(callTool('execute_typescript', {typescriptCode}), options)
  return {
    describe: () =>
      connected(apiBase, token, client, async (mcp) => {
        const {tools} = await mcp.listTools()
        const described = (name: string) => tools.find((tool) => tool.name === name)?.description ?? null
        return {execute: described('execute_typescript') ?? '', discover: described('discover_tools')}
      }),
    discover: (toolNames, options) => followed(callTool('discover_tools', {toolNames}), options),
    call: (name, input, options) =>
      Promise.resolve()
        .then(() => externalCallProgram(name, input))
        .then((program) => execute(program, options)),
    execute,
    wait: waitJobs,
    tabs: () =>
      connected(
        apiBase,
        token,
        client,
        async (mcp) =>
          ListedTabsSchema.parse(await mcp.callTool({name: 'list_tabs', arguments: {}})).structuredContent.tabs,
      ),
  }
}
