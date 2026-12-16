import {log} from 'evlog'
import {checkEngines, type EngineRow} from '@conciv/home'
import {z} from 'zod'
import {createMCPClient, type MCPClient} from '@tanstack/ai-mcp'
import {ORPCError} from '@orpc/client'
import {makeRpcClient, type EngineClient} from '@conciv/client'
import type {BrowserTabId, SessionId} from '@conciv/types/chat-types'
import {causeFrom, cliErrors} from '@conciv/errors'

export const ENGINE_READ_MS = 2_000

export const PROBE_MS = 300

const LOOPBACK_HOSTS: readonly string[] = ['127.0.0.1', '[::1]', 'localhost']

const TabsAnswerSchema = z.object({structuredContent: z.object({tabs: z.array(z.unknown())})})

const AnswerTextSchema = z.object({content: z.array(z.unknown())})

const TextPartSchema = z.object({type: z.literal('text'), text: z.string()})

export type Checked = Awaited<ReturnType<typeof checkEngines>>

export type Silent = Checked['unreachable']

type Holds = {holds: boolean; instructions: string | null}

export type TabAsk<Row = EngineRow> = {row: Row; answer: Holds | null; failure: unknown}

type Unreachable = {root: string; error: string}

export type TabsListing = {tabs: unknown[]; unreachable: Unreachable[]}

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

function readHolds(rpc: EngineClient, named: Named, options: Signal): Promise<boolean> {
  if ('tabId' in named) return rpc.tabs.list(named, options).then((state) => state.tabs.length > 0)
  return rpc.sessions.get(named, options).then(
    () => true,
    (error: unknown) => {
      if (error instanceof ORPCError && error.code === 'NOT_FOUND') return false
      throw error
    },
  )
}

function askTab<Row extends {apiBase: string; token: string}>(
  row: Row,
  named: Named,
  timeoutMs: number,
): Promise<TabAsk<Row>> {
  const rpc = makeRpcClient(row.apiBase, {token: row.token})
  const options = {signal: AbortSignal.timeout(timeoutMs)}
  return Promise.all([readHolds(rpc, named, options), rpc.meta.project(undefined, options)]).then(
    ([holds, project]): TabAsk<Row> => ({
      row,
      answer: {holds, instructions: project.instructions},
      failure: null,
    }),
    (failure: unknown): TabAsk<Row> => ({row, answer: null, failure}),
  )
}

export function askTabs(rows: EngineRow[], named: Named, timeoutMs: number): Promise<TabAsk[]> {
  return Promise.all(rows.map((row) => askTab(row, named, timeoutMs)))
}

export async function listTabs(home: string): Promise<TabsListing> {
  const checked = await runningEngines(home)
  const listings = await Promise.all(checked.live.map(engineTabs))
  return {
    tabs: listings.flatMap((listing) => listing.tabs),
    unreachable: [...checked.unreachable, ...listings.flatMap((listing) => listing.unreachable)],
  }
}

async function engineTabs(row: EngineRow): Promise<TabsListing> {
  const mcp = loopbackMcpUrl(row)
  if (mcp.url === null) return {tabs: [], unreachable: [{root: row.root, error: mcp.failure}]}
  const signal = AbortSignal.timeout(ENGINE_READ_MS)
  try {
    const answer = await withEngineMcp(mcp.url, {}, signal, (client) =>
      client.request({method: 'tools/call', params: {name: 'list_tabs', arguments: {}}}, {signal}),
    )
    const read = readTabsAnswer(answer)
    return read.tabs === null
      ? {tabs: [], unreachable: [{root: row.root, error: read.failure}]}
      : {tabs: read.tabs, unreachable: []}
  } catch (error) {
    return {tabs: [], unreachable: [{root: row.root, error: errorText(error)}]}
  }
}

export function loopbackMcpUrl(row: EngineRow): {url: string; failure: null} | {url: null; failure: string} {
  const url = row.mcpUrl
  if (url === null) return {url: null, failure: cliErrors.NO_MCP_URL({root: row.root}).message}
  if (!URL.canParse(url) || !LOOPBACK_HOSTS.includes(new URL(url).hostname))
    return {url: null, failure: cliErrors.MCP_NOT_LOOPBACK({root: row.root}).message}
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

export function readTabsAnswer(answer: unknown): {tabs: unknown[]; failure: null} | {tabs: null; failure: string} {
  const tabs = TabsAnswerSchema.safeParse(answer)
  return tabs.success
    ? {tabs: tabs.data.structuredContent.tabs, failure: null}
    : {tabs: null, failure: answerText(answer)}
}

function answerText(answer: unknown): string {
  const parts = AnswerTextSchema.safeParse(answer).data?.content ?? []
  const text = parts.flatMap((part) => TextPartSchema.safeParse(part).data?.text ?? []).join('\n')
  return text.length > 0 ? text : 'an unreadable answer'
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
