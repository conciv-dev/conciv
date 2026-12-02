import {z} from 'zod'
import {Client, StreamableHTTPClientTransport, type CallToolResult} from '@modelcontextprotocol/client'
import {checkEngines, HUB_PROTOCOL, type EngineRow} from '@conciv/home'
import {makeRpcClient, type EngineClient} from '@conciv/client'
import {LIST_TABS_TOOL_NAME} from '@conciv/protocol/execute-schemas'
import type {BrowserTabList} from '@conciv/protocol/schema/browser-tab'
import {CONCIV_CLIENT_HEADER, CONCIV_ORIGIN_HEADER, type SessionId} from '@conciv/types/chat-types'
import {INIT_HARNESS_IDS} from '@conciv/types/harness-types'
import cliManifest from '../package.json' with {type: 'json'}
import {serveArgv} from './serve-argv.js'
import {causeFrom, cliErrors} from '@conciv/errors'

const PROTOCOL_VERSION = '2026-07-28'

const LOOPBACK_HOSTS = ['127.0.0.1', 'localhost', '[::1]']

const ListedTabsSchema = z.object({structuredContent: z.object({tabs: z.array(z.unknown())})})

export const ENGINE_READ_MS = 2_000

export const PROBE_MS = 300

const TOO_OLD = 'engine too old; upgrade its @conciv packages'

export type Checked = Awaited<ReturnType<typeof checkEngines>>

export type Silent = Checked['unreachable']

type TabOpen = {open: boolean; instructions: string | null}

export type TabAsk<Row = EngineRow> = {row: Row; answer: TabOpen | null; failure: unknown}

export type Usable = {id: string; root: string; mcpUrl: string}

type Unreachable = {root: string; error: string}

type Engines = {usable: Usable[]; unreachable: Unreachable[]}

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

function homeRead(home: string, reading: Promise<Checked>): Promise<Checked> {
  return reading.catch((error: unknown) => {
    throw cliErrors.HOME_UNREADABLE({home, reason: errorText(error), ...causeFrom(error)})
  })
}

function readState(rpc: EngineClient, sessionId: SessionId, options: Signal): Promise<BrowserTabList> {
  return rpc.tabs.list({sessionId}, options)
}

function askTab<Row extends {apiBase: string; token: string}>(
  row: Row,
  tab: SessionId,
  timeoutMs: number,
): Promise<TabAsk<Row>> {
  const rpc = makeRpcClient(row.apiBase, {token: row.token})
  const options = {signal: AbortSignal.timeout(timeoutMs)}
  return Promise.all([readState(rpc, tab, options), rpc.meta.project(undefined, options)]).then(
    ([state, project]): TabAsk<Row> => ({
      row,
      answer: {open: state.tabs.length > 0, instructions: project.instructions},
      failure: null,
    }),
    (failure: unknown): TabAsk<Row> => ({row, answer: null, failure}),
  )
}

export function askTabs(rows: EngineRow[], tab: SessionId, timeoutMs: number): Promise<TabAsk[]> {
  return Promise.all(rows.map((row) => askTab(row, tab, timeoutMs)))
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function unreachableText(entry: Unreachable): string {
  return `${entry.root} (${entry.error})`
}

function resultText(result: CallToolResult): string {
  return result.content.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('\n')
}

export function makeEngineReach(home: string, agent: string) {
  const headers = {[CONCIV_ORIGIN_HEADER]: 'hub', [CONCIV_CLIENT_HEADER]: agent}
  const update = serveArgv(INIT_HARNESS_IDS.find((id) => id === agent) ?? '<agent>').join(' ')
  const clients = new Map<string, Promise<Client>>()

  async function readEngines(): Promise<Engines> {
    const checked = await runningEngines(home)
    const rows = checked.live.map((row) => usableRow(row, update))
    return {
      usable: rows.flatMap((row) => (typeof row === 'string' ? [] : [row])),
      unreachable: [
        ...checked.unreachable,
        ...checked.live.flatMap((row, index) => {
          const refused = rows[index]
          return typeof refused === 'string' ? [{root: row.root, error: refused}] : []
        }),
      ],
    }
  }

  function clientFor(engine: Usable): Promise<Client> {
    const held = clients.get(engine.id)
    if (held !== undefined) return held
    const connecting = connect(engine.mcpUrl, headers)
    clients.set(engine.id, connecting)
    connecting.catch(() => dropClient(engine.id, connecting))
    return connecting
  }

  function dropClient(id: string, dropped: Promise<Client>): void {
    if (clients.get(id) === dropped) clients.delete(id)
  }

  async function tabsOn(engine: Usable, args: {tab?: SessionId}): Promise<unknown[]> {
    const held = clientFor(engine)
    try {
      const listed = await (
        await held
      ).callTool({name: LIST_TABS_TOOL_NAME, arguments: args}, {timeout: ENGINE_READ_MS})
      const tabs = ListedTabsSchema.safeParse(listed)
      if (!tabs.success) throw cliErrors.PROBE_FAILED({text: resultText(listed)})
      return tabs.data.structuredContent.tabs
    } catch (error) {
      dropClient(engine.id, held)
      throw error
    }
  }

  async function listAllTabs(): Promise<TabsListing> {
    const engines = await readEngines()
    const listed = await Promise.all(
      engines.usable.map((engine) =>
        tabsOn(engine, {}).then(
          (tabs) => ({tabs, unreachable: []}),
          (error: unknown) => ({tabs: [], unreachable: [{root: engine.root, error: errorText(error)}]}),
        ),
      ),
    )
    return {
      tabs: listed.flatMap((answer) => answer.tabs),
      unreachable: [...engines.unreachable, ...listed.flatMap((answer) => answer.unreachable)],
    }
  }

  async function close(): Promise<void> {
    await Promise.all([...clients.values()].map((held) => held.then((client) => client.close()).catch(() => undefined)))
  }

  return {readEngines, clientFor, dropClient, tabsOn, listAllTabs, close}
}

function usableRow(row: EngineRow, update: string): Usable | string {
  if (row.mcpUrl === null) return TOO_OLD
  if (!URL.canParse(row.mcpUrl)) return cliErrors.HUB_ENGINE_OFF_MACHINE({host: row.mcpUrl}).message
  const address = new URL(row.mcpUrl)
  if (!LOOPBACK_HOSTS.includes(address.hostname)) return cliErrors.HUB_ENGINE_OFF_MACHINE({host: address.host}).message
  const health = URL.canParse(row.apiBase) ? new URL(row.apiBase).origin : row.apiBase
  if (address.origin !== health) {
    return cliErrors.HUB_ENGINE_ADDRESS_MISMATCH({mcp: address.origin, health}).message
  }
  const protocol = row.hubProtocol ?? HUB_PROTOCOL
  if (protocol > HUB_PROTOCOL) {
    return cliErrors.HUB_ENGINE_NEWER_PROTOCOL({engine: protocol, hub: HUB_PROTOCOL, update}).message
  }
  return {id: row.id, root: row.root, mcpUrl: row.mcpUrl}
}

async function connect(mcpUrl: string, headers: Record<string, string>): Promise<Client> {
  const client = new Client(
    {name: 'conciv-hub', version: cliManifest.version},
    {versionNegotiation: {mode: {pin: PROTOCOL_VERSION}}},
  )
  await client.connect(new StreamableHTTPClientTransport(new URL(mcpUrl), {requestInit: {headers}}))
  return client
}
