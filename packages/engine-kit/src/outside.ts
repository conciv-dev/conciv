import {z} from 'zod'
import type {CodeReply} from '@conciv/protocol'
import {externalCallProgram} from './call-tool.js'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {CONCIV_AUTH_TOKEN_QUERY_PARAM} from '@conciv/types/rpc-types'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import {type BrowserTabId, CONCIV_CLIENT_HEADER, CONCIV_ORIGIN_HEADER, type SessionId} from '@conciv/types/chat-types'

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

export type OutsideAgent = {client?: string; tab?: BrowserTabId; session?: SessionId}

export type OutsideReply = CodeReply

export type OutsideCallOptions = {waitJob?: boolean}

export type Outside = {
  describe: () => Promise<{execute: string; discover: string | null}>
  discover: (toolNames: string[], options?: OutsideCallOptions) => Promise<OutsideReply>
  call: (name: string, input?: unknown, options?: OutsideCallOptions) => Promise<OutsideReply>
  execute: (typescriptCode: string, options?: OutsideCallOptions) => Promise<OutsideReply>
  wait: (jobs?: string[]) => Promise<OutsideReply>
  tabs: () => Promise<Record<string, unknown>[]>
}

export type OutsideHandle = Outside & {close: () => Promise<void>}

const TabsSchema = z.object({tabs: z.array(z.record(z.string(), z.unknown()))})

const RunningSchema = z.object({job: z.string(), status: z.literal('running')})

const HandedOffSchema = z.union([RunningSchema, z.object({result: RunningSchema})])

const WaitedSchema = z.object({jobs: z.array(z.object({job: z.string(), status: z.string()}))})

async function connect(apiBase: string, token: string, client: string): Promise<Client> {
  const url = new URL('/api/mcp', apiBase)
  url.searchParams.set(CONCIV_AUTH_TOKEN_QUERY_PARAM, token)
  const mcp = new Client({name: 'conciv-outside', version: '0.0.0'})
  await mcp.connect(
    new StreamableHTTPClientTransport(url, {
      requestInit: {headers: {[CONCIV_ORIGIN_HEADER]: 'hub', [CONCIV_CLIENT_HEADER]: client}},
    }),
  )
  return mcp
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

export function outsideAgent(apiBase: string, token: string, agent: OutsideAgent = {}): OutsideHandle {
  const client = agent.client ?? TERMINAL_CLIENT
  const target = {
    ...(agent.tab === undefined ? {} : {tab: agent.tab}),
    ...(agent.session === undefined ? {} : {session: agent.session}),
  }
  const held: {mcp: Promise<Client> | null} = {mcp: null}
  const connected = (): Promise<Client> => {
    held.mcp ??= connect(apiBase, token, client).catch((error: unknown) => {
      held.mcp = null
      throw error
    })
    return held.mcp
  }
  const callTool = async (name: string, args: Record<string, unknown>) =>
    readReply(await (await connected()).callTool({name, arguments: {...args, ...target}}))
  const waitJobs = (jobs?: string[]) => callTool('wait_jobs', jobs === undefined ? {} : {jobs})
  const followed = async (reply: Promise<OutsideReply>, options: OutsideCallOptions = {}): Promise<OutsideReply> =>
    options.waitJob === true ? followJob(await reply, waitJobs) : reply
  const execute = (typescriptCode: string, options?: OutsideCallOptions): Promise<OutsideReply> =>
    followed(callTool('execute_typescript', {typescriptCode}), options)
  return {
    describe: async () => {
      const {tools} = await (await connected()).listTools()
      const described = (name: string) => tools.find((tool) => tool.name === name)?.description ?? null
      return {execute: described('execute_typescript') ?? '', discover: described('discover_tools')}
    },
    discover: (toolNames, options) => followed(callTool('discover_tools', {toolNames}), options),
    call: (name, input, options) =>
      Promise.resolve()
        .then(() => externalCallProgram(name, input))
        .then((program) => execute(program, options)),
    execute,
    wait: waitJobs,
    tabs: async () => TabsSchema.parse(replyJson(await callTool('list_tabs', {}))).tabs,
    close: async () => {
      const open = held.mcp
      held.mcp = null
      if (open === null) return
      await open.then(
        (mcp) => mcp.close(),
        () => undefined,
      )
    },
  }
}
