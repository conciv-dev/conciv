import {log} from 'evlog'
import {checkEngines, type EngineRow} from '@conciv/home'
import {z} from 'zod'
import {createMCPClient, type MCPClient} from '@tanstack/ai-mcp'
import type {BrowserTabId} from '@conciv/protocol/schema/browser-tab'
import {SessionId} from '@conciv/types/chat-types'
import {causeFrom, cliErrors} from '@conciv/errors'

export const ENGINE_READ_MS = 2_000

export const PROBE_MS = 300

const LOOPBACK_HOSTS: readonly string[] = ['127.0.0.1', '[::1]', 'localhost']

const TabsAnswerSchema = z.object({structuredContent: z.object({tabs: z.array(z.unknown())})})

const AnswerTextSchema = z.object({content: z.array(z.unknown())})

const TextPartSchema = z.object({type: z.literal('text'), text: z.string()})

export type Checked = Awaited<ReturnType<typeof checkEngines>>

export type Silent = Checked['unreachable']

type TabOpen = {open: boolean; sessionId: SessionId | null; instructions: string | null}

export type TabAsk<Row = EngineRow> = {row: Row; answer: TabOpen | null; failure: unknown}

type Unreachable = {root: string; error: string}

export type TabsListing = {tabs: unknown[]; unreachable: Unreachable[]}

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

async function askTab(row: EngineRow, tab: BrowserTabId, timeoutMs: number): Promise<TabAsk> {
  const mcp = loopbackMcpUrl(row)
  if (mcp.url === null) return {row, answer: null, failure: mcp.failure}
  const signal = AbortSignal.timeout(timeoutMs)
  try {
    const answer = await withEngineMcp(mcp.url, {}, signal, (client) =>
      client.request({method: 'tools/call', params: {name: 'list_tabs', arguments: {tab}}}, {signal}),
    )
    const read = readTabsAnswer(answer)
    if (read.tabs === null) return {row, answer: null, failure: read.failure}
    const [listed] = z
      .array(
        z.object({
          state: z.string(),
          session: z.object({id: SessionId}).optional(),
          instructions: z.string().optional(),
        }),
      )
      .parse(read.tabs)
    return {
      row,
      answer: {
        open: listed?.state === 'visible' || listed?.state === 'hidden',
        sessionId: listed?.session?.id ?? null,
        instructions: listed?.instructions ?? null,
      },
      failure: null,
    }
  } catch (failure) {
    return {row, answer: null, failure}
  }
}

export function askTabs(rows: EngineRow[], tab: BrowserTabId, timeoutMs: number): Promise<TabAsk[]> {
  return Promise.all(rows.map((row) => askTab(row, tab, timeoutMs)))
}

export async function listTabs(home: string, closed: boolean): Promise<TabsListing> {
  const checked = await runningEngines(home)
  const listings = await Promise.all(checked.live.map((row) => engineTabs(row, {closed})))
  return {
    tabs: listings.flatMap((listing) => listing.tabs),
    unreachable: [...checked.unreachable, ...listings.flatMap((listing) => listing.unreachable)],
  }
}

async function engineTabs(row: EngineRow, args: Record<string, unknown>): Promise<TabsListing> {
  const mcp = loopbackMcpUrl(row)
  if (mcp.url === null) return {tabs: [], unreachable: [{root: row.root, error: mcp.failure}]}
  const signal = AbortSignal.timeout(ENGINE_READ_MS)
  try {
    const answer = await withEngineMcp(mcp.url, {}, signal, (client) =>
      client.request({method: 'tools/call', params: {name: 'list_tabs', arguments: args}}, {signal}),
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
