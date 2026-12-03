import {Duration, Effect, Exit, RcMap, Scope} from 'effect'
import {differenceBy, partition} from 'es-toolkit'
import {createMCPClient, type MCPClient, type TypedCallToolResult} from '@tanstack/ai-mcp'
import {checkEngines, HUB_PROTOCOL, type EngineRow} from '@conciv/home'
import {LIST_TABS_TOOL_NAME} from '@conciv/protocol/execute-schemas'
import {CONCIV_CLIENT_HEADER, CONCIV_ORIGIN_HEADER, type SessionId} from '@conciv/types/chat-types'
import {INIT_HARNESS_IDS} from '@conciv/types/harness-types'
import {initContributions} from '@conciv/harness/init/registry'
import {hubServeCommand} from '@conciv/harness/init/hub'
import cliManifest from '../package.json' with {type: 'json'}
import {causeFrom, cliErrors} from '@conciv/errors'

const TERMINAL_CLIENT = 'terminal'

const LOOPBACK_HOSTS = ['127.0.0.1', 'localhost', '[::1]']

export const ENGINE_READ_MS = 2_000

export const PROBE_MS = 300

const CLIENT_IDLE = Duration.minutes(5)

export type Checked = Awaited<ReturnType<typeof checkEngines>>

type Silent = Checked['unreachable']

export type Usable = {id: string; root: string; mcpUrl: string}

export type ToolResult = TypedCallToolResult<unknown>

type ContentBlock = ToolResult['content'][number]

type Unreachable = {root: string; error: string | Error}

type Engines = {usable: Usable[]; unreachable: Unreachable[]}

type TabAnswer = {row: EngineRow; engine: Usable | null; open: boolean; failure: string | Error | null}

type TabOwner = {row: EngineRow; engine: Usable}

export function askAgain(home: string, silent: Silent): Promise<Checked> {
  return checkEngines(home, {timeoutMs: ENGINE_READ_MS, roots: silent.map((entry) => entry.root)})
}

export function silence(silent: readonly Unreachable[]): string {
  return silent.map((entry) => `${entry.root} did not answer (${errorText(entry.error)})`).join('; ')
}

async function runningEngines(home: string): Promise<Checked> {
  const checked = await checkEngines(home, {timeoutMs: PROBE_MS}).catch((error: unknown) => {
    throw cliErrors.HOME_UNREADABLE({home, reason: errorText(error), ...causeFrom(error)})
  })
  if (checked.live.length > 0 || checked.unreachable.length > 0) return checked
  throw cliErrors.NO_ENGINE_RUNNING({home})
}

export function callingAgent(env: NodeJS.ProcessEnv): string {
  const shellEnv = (id: (typeof INIT_HARNESS_IDS)[number]) => initContributions[id].hub?.shellEnv
  return (
    INIT_HARNESS_IDS.find((id) => {
      const variable = shellEnv(id)
      return variable !== undefined && Boolean(env[variable])
    }) ?? TERMINAL_CLIENT
  )
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function unreachableText(entry: Unreachable): string {
  return `${entry.root} (${errorText(entry.error)})`
}

function unreachableBlock(entry: Unreachable): ContentBlock {
  return {type: 'text', text: `unreachable: ${unreachableText(entry)}`}
}

function isOpen(answer: TabAnswer): boolean {
  return answer.open
}

export function makeEngineReach(home: string, agent: string) {
  const headers = {[CONCIV_ORIGIN_HEADER]: 'hub', [CONCIV_CLIENT_HEADER]: agent}
  const update = hubServeCommand(INIT_HARNESS_IDS.find((id) => id === agent) ?? '<agent>').join(' ')
  const scope = Effect.runSync(Scope.make())
  const clients = Effect.runSync(
    Scope.provide(
      RcMap.make({
        lookup: (mcpUrl: string) =>
          Effect.acquireRelease(
            Effect.tryPromise({try: (signal) => connect(mcpUrl, headers, signal), catch: (error) => error}),
            (client) => Effect.promise(() => client.close().catch(() => undefined)),
          ),
        idleTimeToLive: CLIENT_IDLE,
      }),
      scope,
    ),
  )

  function use<Value>(
    engine: Usable,
    run: (client: MCPClient, signal: AbortSignal) => Promise<Value>,
  ): Effect.Effect<Value, unknown> {
    return RcMap.get(clients, engine.mcpUrl).pipe(
      Effect.flatMap((client) => Effect.tryPromise({try: (signal) => run(client, signal), catch: (error) => error})),
      Effect.scoped,
      Effect.tapError(() => RcMap.invalidate(clients, engine.mcpUrl)),
    )
  }

  function usable(row: EngineRow): Usable | Error {
    return usableRow(row, update)
  }

  async function readEngines(): Promise<Engines> {
    const checked = await runningEngines(home)
    const rows = checked.live.map((row) => ({row, engine: usable(row)}))
    return {
      usable: rows.flatMap((entry) => (entry.engine instanceof Error ? [] : [entry.engine])),
      unreachable: [
        ...checked.unreachable,
        ...rows.flatMap((entry) =>
          entry.engine instanceof Error ? [{root: entry.row.root, error: entry.engine}] : [],
        ),
      ],
    }
  }

  async function firstEngine(): Promise<Usable> {
    const engines = await readEngines()
    const [first] = engines.usable
    if (first !== undefined) return first
    throw cliErrors.NO_USABLE_RUNNER({named: engines.unreachable.map(unreachableText).join('; ')})
  }

  function listTabsOn(engine: Usable, args: {tab?: SessionId}, timeoutMs: number): Promise<ToolResult> {
    return Effect.runPromise(
      use(engine, (client, signal) =>
        client.callTool(LIST_TABS_TOOL_NAME, args, {signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])}),
      ),
    )
  }

  function askOwners(rows: EngineRow[], tab: SessionId, timeoutMs: number): Promise<TabAnswer[]> {
    return Promise.all(
      rows.map((row) => {
        const engine = usable(row)
        if (engine instanceof Error) return {row, engine: null, open: false, failure: engine}
        return listTabsOn(engine, {tab}, timeoutMs).then(
          (result) => ({row, engine, open: result.isError !== true, failure: null}),
          (error: unknown) => ({row, engine, open: false, failure: errorText(error)}),
        )
      }),
    )
  }

  async function tabOwner(tab: SessionId): Promise<TabOwner> {
    const first = await checkEngines(home, {timeoutMs: PROBE_MS})
    if (first.live.length === 0 && first.unreachable.length === 0) throw cliErrors.NO_ENGINE_FOR_TAB({home})
    const answers = await askOwners(first.live, tab, PROBE_MS)
    const [settled, unsettled] = partition(answers, (answer) => answer.failure === null)
    if (answers.some(isOpen) || (first.unreachable.length === 0 && unsettled.length === 0)) {
      return ownerAmong(tab, answers, first.unreachable)
    }
    const [second, retried] = await Promise.all([
      askAgain(home, first.unreachable),
      askOwners(
        unsettled.map((answer) => answer.row),
        tab,
        ENGINE_READ_MS,
      ),
    ])
    const later = await askOwners(
      differenceBy(second.live, first.live, (row) => row.id),
      tab,
      ENGINE_READ_MS,
    )
    return ownerAmong(tab, [...settled, ...retried, ...later], second.unreachable)
  }

  async function listAllTabs(): Promise<ContentBlock[]> {
    const engines = await readEngines()
    const listed = await Promise.all(
      engines.usable.map((engine) =>
        listTabsOn(engine, {}, ENGINE_READ_MS).then(
          (result) => result.content,
          (error: unknown) => [unreachableBlock({root: engine.root, error: errorText(error)})],
        ),
      ),
    )
    return [...listed.flat(), ...engines.unreachable.map(unreachableBlock)]
  }

  function close(): Promise<void> {
    return Effect.runPromise(Scope.close(scope, Exit.void))
  }

  return {use, firstEngine, tabOwner, listAllTabs, close, [Symbol.asyncDispose]: close}
}

function ownerAmong(tab: SessionId, answers: TabAnswer[], silent: Silent): TabOwner {
  const owners = answers.flatMap((answer) =>
    answer.open && answer.engine !== null ? [{row: answer.row, engine: answer.engine}] : [],
  )
  const [owner, ...others] = owners
  if (owner !== undefined && others.length === 0) return owner
  if (owner !== undefined) {
    const roots = owners.map((found) => found.row.root).join(', ')
    throw cliErrors.TAB_ON_MANY_ENGINES({tab, count: owners.length, roots})
  }
  if (answers.length === 0) throw cliErrors.TAB_NOT_FOUND({tab, silent: silence(silent)})
  const failed = [
    ...answers.flatMap((answer) => (answer.failure === null ? [] : [{root: answer.row.root, error: answer.failure}])),
    ...silent,
  ]
  const unanswered = failed.length === 0 ? '' : `; ${silence(failed)}`
  throw cliErrors.TAB_NOT_OPEN({tab, count: answers.length, unanswered})
}

function usableRow(row: EngineRow, update: string): Usable | Error {
  if (row.mcpUrl === null) return cliErrors.HUB_ENGINE_TOO_OLD()
  if (!URL.canParse(row.mcpUrl)) return cliErrors.HUB_ENGINE_OFF_MACHINE({host: row.mcpUrl})
  const address = new URL(row.mcpUrl)
  if (!LOOPBACK_HOSTS.includes(address.hostname)) return cliErrors.HUB_ENGINE_OFF_MACHINE({host: address.host})
  const health = URL.canParse(row.apiBase) ? new URL(row.apiBase).origin : row.apiBase
  if (address.origin !== health) return cliErrors.HUB_ENGINE_ADDRESS_MISMATCH({mcp: address.origin, health})
  const protocol = row.hubProtocol ?? HUB_PROTOCOL
  if (protocol > HUB_PROTOCOL) return cliErrors.HUB_ENGINE_NEWER_PROTOCOL({engine: protocol, hub: HUB_PROTOCOL, update})
  return {id: row.id, root: row.root, mcpUrl: row.mcpUrl}
}

function connect(mcpUrl: string, headers: Record<string, string>, signal: AbortSignal): Promise<MCPClient> {
  return createMCPClient({
    transport: {type: 'http', url: mcpUrl, headers},
    name: 'conciv-hub',
    version: cliManifest.version,
    signal: AbortSignal.any([signal, AbortSignal.timeout(ENGINE_READ_MS)]),
  })
}
