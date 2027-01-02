import {z} from 'zod'
import {type EvlogError, log} from 'evlog'
import {isDefinedError, safe} from '@orpc/client'
import {checkEngines, type EngineRow} from '@conciv/home'
import {aiErrors, causeFrom, cliErrors} from '@conciv/errors'
import {type EngineClient, makeRpcClient} from '@conciv/client'
import {createMCPClient, type MCPClient} from '@tanstack/ai-mcp'
import {ListedServer} from '@conciv/protocol/schema/browser-tab'
import type {BrowserTabId, SessionId} from '@conciv/types/chat-types'

export const ENGINE_READ_MS = 2_000

export const PROBE_MS = 300

const LOOPBACK_HOSTS: readonly string[] = ['127.0.0.1', '[::1]', 'localhost']

const TabRowSchema = z
  .object({
    tab: z.string().optional(),
    session: z.string().optional(),
    state: z.string().optional(),
    project: z.string().optional(),
    branch: z.string().optional(),
    address: z.string().optional(),
  })
  .loose()

export type TabRow = z.infer<typeof TabRowSchema>

const TabsAnswerSchema = z.object({
  structuredContent: z.object({tabs: z.array(TabRowSchema), server: ListedServer.optional()}),
})

const AnswerTextSchema = z.object({content: z.array(z.unknown())})

const TextPartSchema = z.object({type: z.literal('text'), text: z.string()})

export type Checked = Awaited<ReturnType<typeof checkEngines>>

export type Silent = Checked['unreachable']

type TabOpen = {open: boolean; instructions: string | null}

export type TabAsk<Row = EngineRow> = {row: Row; answer: TabOpen | null; failure: unknown}

const UnreachableSchema = z.object({root: z.string(), error: z.string()})

export type Unreachable = z.infer<typeof UnreachableSchema>

type ServerRow = ListedServer

export const TabsListingSchema = z.object({
  tabs: z.array(TabRowSchema),
  servers: z.array(ListedServer),
  unreachable: z.array(UnreachableSchema),
  guidance: z.string().optional(),
})

export type TabsListing = z.infer<typeof TabsListingSchema>

function serverScrapedFromRows(root: string, rows: readonly TabRow[]): ServerRow {
  const named = rows.find((row) => row.project !== undefined || row.branch !== undefined)
  return {
    root,
    ...(named?.project === undefined ? {} : {project: named.project}),
    ...(named?.branch === undefined ? {} : {branch: named.branch}),
    address: rows.find((row) => row.address !== undefined)?.address ?? null,
    pages: rows.filter((row) => row.tab !== undefined).length,
    unauthorized: rows.filter((row) => row.state === 'unauthorized').length,
  }
}

export function serverRow(read: {root: string; rows: readonly TabRow[]; server: ListedServer | null}): ServerRow {
  const {root, rows, server} = read
  if (server === null) return serverScrapedFromRows(root, rows)
  return {...server, root}
}

const PICK_ONE_SERVER =
  'More than one dev server is listed, and a call that names neither tab nor session is refused while that is so: the hub picks a server only when exactly one is running. Pass tab, a tab id of the server you mean, or session, one of its session ids. If that server has no page open, ask the user to open its app at the address it lists, then call list_tabs again for its tab.'

function listingGuidance(listing: {tabs: readonly TabRow[]; servers: readonly ServerRow[]}): string[] {
  const noPageOpen = listing.tabs.length === 0 && listing.servers.length > 0 ? [aiErrors.NO_PAGE_OPEN.fix] : []
  return [...noPageOpen, ...(listing.servers.length > 1 ? [PICK_ONE_SERVER] : [])]
}

export function gatherTabs(reads: readonly TabsListing[], unreachable: readonly Unreachable[]): TabsListing {
  const tabs = reads.flatMap((read) => read.tabs)
  const servers = reads.flatMap((read) => read.servers)
  const guidance = listingGuidance({tabs, servers})
  return {
    tabs,
    servers,
    unreachable: [...unreachable, ...reads.flatMap((read) => read.unreachable)],
    ...(guidance.length === 0 ? {} : {guidance: guidance.join(' ')}),
  }
}

type Signal = {signal: AbortSignal}

export function askAgain(home: string, silent: Silent): Promise<Checked> {
  return checkEngines(home, {timeoutMs: ENGINE_READ_MS, roots: silent.map((entry) => entry.root)})
}

export function silence(silent: Silent): string {
  return silent.map((entry) => `${entry.root} did not answer (${entry.error})`).join('; ')
}

function liveEngines(home: string): Promise<Checked> {
  return homeRead(home, checkEngines(home, {timeoutMs: PROBE_MS}))
}

async function runningEngines(home: string): Promise<Checked> {
  const checked = await liveEngines(home)
  if (checked.live.length > 0 || checked.unreachable.length > 0) return checked
  throw cliErrors.NO_ENGINE_RUNNING({home})
}

export function homeRead(home: string, reading: Promise<Checked>): Promise<Checked> {
  return reading.catch((error: unknown) => {
    throw cliErrors.HOME_UNREADABLE({home, reason: errorText(error), ...causeFrom(error)})
  })
}

export type Named = {tabId: BrowserTabId} | {sessionId: SessionId}

async function holds(rpc: EngineClient, named: Named, options: Signal): Promise<boolean> {
  if ('tabId' in named) return (await rpc.tabs.list(named, options)).tabs.length > 0
  const result = await safe(rpc.sessions.get(named, options))
  if (result.isSuccess) return !result.data.hidden
  if (isDefinedError(result.error) && result.error.code === 'NOT_FOUND') return false
  throw result.error
}

function askTab<Row extends {apiBase: string; token: string}>(
  row: Row,
  named: Named,
  timeoutMs: number,
): Promise<TabAsk<Row>> {
  const rpc = makeRpcClient(row.apiBase, {token: row.token})
  const options = {signal: AbortSignal.timeout(timeoutMs)}
  return Promise.all([holds(rpc, named, options), rpc.meta.project(undefined, options)]).then(
    ([open, project]): TabAsk<Row> => ({row, answer: {open, instructions: project.instructions}, failure: null}),
    (failure: unknown): TabAsk<Row> => ({row, answer: null, failure}),
  )
}

export function askTabs(rows: EngineRow[], named: Named, timeoutMs: number): Promise<TabAsk[]> {
  return Promise.all(rows.map((row) => askTab(row, named, timeoutMs)))
}

export async function listTabs(home: string): Promise<TabsListing> {
  const checked = await runningEngines(home)
  const listings = await Promise.all(checked.live.map(engineTabs))
  return gatherTabs(listings, checked.unreachable)
}

function unreadEngine(root: string, error: string): TabsListing {
  return {tabs: [], servers: [], unreachable: [{root, error}]}
}

async function engineTabs(row: EngineRow): Promise<TabsListing> {
  const mcp = loopbackMcpUrl(row)
  if (mcp.url === null) return unreadEngine(row.root, mcp.failure.message)
  const signal = AbortSignal.timeout(ENGINE_READ_MS)
  try {
    const answer = await withEngineMcp(mcp.url, {}, signal, (client) =>
      client.request({method: 'tools/call', params: {name: 'list_tabs', arguments: {}}}, {signal}),
    )
    const read = readTabsAnswer(answer)
    return read.tabs === null
      ? unreadEngine(row.root, read.failure)
      : {
          tabs: read.tabs,
          servers: [serverRow({root: row.root, rows: read.tabs, server: read.server})],
          unreachable: [],
        }
  } catch (error) {
    return unreadEngine(row.root, errorText(error))
  }
}

export function loopbackMcpUrl(row: EngineRow): {url: string; failure: null} | {url: null; failure: EvlogError} {
  const url = row.mcpUrl
  if (url === null) return {url: null, failure: cliErrors.NO_MCP_URL({root: row.root})}
  if (!URL.canParse(url) || !LOOPBACK_HOSTS.includes(new URL(url).hostname))
    return {url: null, failure: cliErrors.MCP_NOT_LOOPBACK({root: row.root})}
  return {url, failure: null}
}

export async function withEngineMcp<Value>(
  url: string,
  headers: Record<string, string>,
  signal: AbortSignal | undefined,
  run: (client: MCPClient) => Promise<Value>,
): Promise<Value> {
  const fetchOver = signal === undefined ? {} : {fetch: fetchUntil(signal)}
  const client = await createMCPClient({transport: {type: 'http', url, headers, ...fetchOver}})
  try {
    return await run(client)
  } finally {
    await client
      .close()
      .catch((error: unknown) =>
        log.error({message: 'closing the engine MCP client failed', action: 'engine mcp', error}),
      )
  }
}

function fetchUntil(signal: AbortSignal): typeof fetch {
  return (input, init) =>
    fetch(input, {...init, signal: AbortSignal.any(init?.signal ? [signal, init.signal] : [signal])})
}

export function readTabsAnswer(
  answer: unknown,
): {tabs: TabRow[]; server: ListedServer | null; failure: null} | {tabs: null; server: null; failure: string} {
  const read = TabsAnswerSchema.safeParse(answer)
  if (!read.success) return {tabs: null, server: null, failure: answerText(answer)}
  const {tabs, server} = read.data.structuredContent
  return {tabs, server: server ?? null, failure: null}
}

function answerText(answer: unknown): string {
  const parts = AnswerTextSchema.safeParse(answer).data?.content ?? []
  const text = parts.flatMap((part) => TextPartSchema.safeParse(part).data?.text ?? []).join('\n')
  return text.length > 0 ? text : 'an unreadable answer'
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
