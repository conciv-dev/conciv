import {existsSync} from 'node:fs'
import {mkdir} from 'node:fs/promises'
import {isAbsolute, join} from 'node:path'
import {execa} from 'execa'
import {z} from 'zod'
import {
  endHubOperation,
  hubConnections,
  lastHubRevocation,
  markHubOperationChild,
  prepareHome,
  readHomeDb,
  recordHubConnection,
  removeHubConnection,
  takeHubOperation,
  withHomeDb,
  type HubOperation,
  type PreparedHome,
} from '@conciv/home'
import {INIT_HARNESS_IDS, type InitHarnessId} from '@conciv/types/harness-types'
import {initContributions} from './registry.js'

const RUN_TIMEOUT_MS = 30_000
const NPM_ROOT_TIMEOUT_MS = 10_000
const HUB_INSTALL_TIMEOUT_MS = 180_000
const LEASE_CEILING_MS = 10 * 60_000
const BUSY = 'busy'
const ALREADY_EXISTS = /already exists/i
const ALREADY_REMOVED = /not found|no mcp server|no such|does not exist/i
const HarnessIdSchema = z.enum(INIT_HARNESS_IDS)

type HubOutcome = {ok: true; note?: string} | {ok: false; message: string}

type HubConnection = {harness: InitHarnessId; name: string; connectedAt: number}

type RunOutcome = {ok: boolean; output: string; message: string}

type RunOptions = {timeout: number; started: (pid: number) => string | null; signal?: AbortSignal}

type Run = (argv: string[], options: RunOptions) => Promise<RunOutcome>

type LeasedRun = (argv: string[]) => Promise<RunOutcome>

type Hub = {remove?: string[]}

const NPX_PREFIX_DIR = 'npx'
const HUB_DIR = 'hub'
const HUB_CLI = '@conciv/cli@latest'
const HUB_INSTALL_LEASE = 'hub-install'
const HUB_INSTALL_BUSY = 'another conciv process is installing it right now; connect again in a moment'

async function hubBin(home: string, run: Run): Promise<string | null> {
  const root = await run(['npm', 'root', '-g', '--prefix', join(home, HUB_DIR)], {
    timeout: NPM_ROOT_TIMEOUT_MS,
    started: () => null,
  })
  if (!root.ok) return null
  const bins = root.output.split('\n').map((line) => join(line.trim(), '@conciv', 'cli', 'dist', 'bin.js'))
  return bins.find((bin) => isAbsolute(bin) && existsSync(bin)) ?? null
}

async function installHubCli(
  prepared: PreparedHome,
  home: string,
  run: Run,
  signal?: AbortSignal,
): Promise<HubOutcome | typeof BUSY> {
  const argv = ['npm', 'install', '-g', '--prefix', join(home, HUB_DIR), HUB_CLI, '--no-audit', '--no-fund']
  return underLease(prepared, HUB_INSTALL_LEASE, run, {timeout: HUB_INSTALL_TIMEOUT_MS, signal}, async (leased) => {
    const installed = await leased(argv)
    return installed.ok ? {ok: true} : {ok: false, message: installed.message}
  })
}

function hubServeArgv(home: string, harness: InitHarnessId, bin: string | null): string[] {
  const serve = ['mcp', 'serve', '--agent', harness]
  if (bin !== null) return ['node', bin, ...serve]
  return ['npx', '--prefix', join(home, NPX_PREFIX_DIR), '-y', HUB_CLI, ...serve]
}

export function createHubConnections(home: string, run: Run = makeChildRun()) {
  const list = async (): Promise<HubConnection[]> =>
    ((await readHomeDb(home, hubConnections)) ?? []).flatMap((row) => {
      const parsed = HarnessIdSchema.safeParse(row.harness)
      const hub = parsed.success ? initContributions[parsed.data].hub : undefined
      if (!parsed.success || hub === undefined) return []
      return [{harness: parsed.data, name: hub.name, connectedAt: row.connectedAt}]
    })
  return {
    list,
    connect: async (harness: InitHarnessId): Promise<HubOutcome> => {
      const hub = initContributions[harness].hub
      if (hub === undefined) return {ok: false, message: `${harness} cannot connect to the conciv hub`}
      const prepared = await reachHome(home)
      if (!prepared.ok) return prepared
      const current = readGeneration(prepared.home)
      if (!current.ok) return current
      const installing = await installHubCli(prepared.home, home, run)
      const installed = installing === BUSY ? {ok: false, message: HUB_INSTALL_BUSY} : installing
      const bin = await hubBin(home, run)
      const install = (leased: LeasedRun) =>
        installHub(hub, hub.add(hubServeArgv(home, harness, bin), {CONCIV_HOME: home}), leased, () =>
          recordSince(prepared.home, harness, hub.name, current.generation),
        )
      const outcome = await underLease(prepared.home, harness, run, {timeout: RUN_TIMEOUT_MS}, install)
      if (outcome === BUSY) return {ok: false, message: `${busy(hub.name)}; try again in a moment`}
      if (!outcome.ok || installed.ok || bin !== null) return outcome
      return {
        ok: true,
        note: `${hub.name} starts conciv through npx, which is slower, because conciv could not install it: ${installed.message}`,
      }
    },
    refresh: async (signal: AbortSignal): Promise<HubOutcome> => {
      if ((await hubBin(home, run)) === null) return {ok: true}
      const prepared = await reachHome(home)
      if (!prepared.ok) return prepared
      const installed = await installHubCli(prepared.home, home, run, signal)
      return installed === BUSY ? {ok: true} : installed
    },
    disconnect: async (harness: InitHarnessId): Promise<HubOutcome> => {
      const hub = initContributions[harness].hub
      if (hub === undefined) return {ok: false, message: `${harness} cannot connect to the conciv hub`}
      const prepared = await reachHome(home)
      if (!prepared.ok) return prepared
      const forgotten = forget(prepared.home, harness)
      if (!forgotten.ok) return forgotten
      const remove = hub.remove
      if (remove === undefined) {
        return {
          ok: true,
          note: `${hub.name} keeps its conciv entry in opencode.json; conciv refuses it until you reconnect.`,
        }
      }
      const outcome = await underLease(prepared.home, harness, run, {timeout: RUN_TIMEOUT_MS}, (leased) =>
        uninstallHub(hub.name, remove, leased),
      )
      if (outcome !== BUSY) return outcome
      return {
        ok: true,
        note: `${busy(hub.name)}, so its conciv entry stays for now; conciv refuses it until you reconnect.`,
      }
    },
    refusal: async (client: string | null): Promise<string | null> => {
      const parsed = HarnessIdSchema.safeParse(client)
      if (!parsed.success) return null
      const hub = initContributions[parsed.data].hub
      if (hub === undefined) return null
      const known = await readable(list)
      if (!known.ok) return `conciv could not read its home folder ${home} to check ${hub.name}: ${known.message}`
      if (known.connections.some((connection) => connection.harness === parsed.data)) return null
      return `${hub.name} is disconnected from conciv; reconnect it from the conciv widget or run \`conciv mcp connect ${parsed.data}\``
    },
  }
}

async function installHub(hub: Hub, add: string[], run: LeasedRun, record: () => HubOutcome): Promise<HubOutcome> {
  const added = await run(add)
  if (added.ok) return record()
  if (!ALREADY_EXISTS.test(added.output)) return {ok: false, message: added.message}
  if (hub.remove === undefined) return record()
  const removed = await run(hub.remove)
  if (!removed.ok) return {ok: false, message: removed.message}
  const replaced = await run(add)
  if (!replaced.ok) return {ok: false, message: replaced.message}
  return record()
}

async function uninstallHub(name: string, remove: string[], run: LeasedRun): Promise<HubOutcome> {
  const removed = await run(remove)
  if (removed.ok || ALREADY_REMOVED.test(removed.output)) return {ok: true}
  return {
    ok: true,
    note: `${name} could not remove its conciv entry (${removed.message}); conciv refuses it until you reconnect.`,
  }
}

async function reachHome(home: string): Promise<{ok: true; home: PreparedHome} | {ok: false; message: string}> {
  try {
    const prepared = await prepareHome(home)
    await mkdir(join(home, NPX_PREFIX_DIR), {recursive: true})
    return {ok: true, home: prepared}
  } catch (error) {
    return {ok: false, message: `conciv could not reach its home db: ${errorText(error)}`}
  }
}

async function underLease(
  home: PreparedHome,
  key: string,
  run: Run,
  limits: Pick<RunOptions, 'timeout' | 'signal'>,
  change: (leased: LeasedRun) => Promise<HubOutcome>,
): Promise<HubOutcome | typeof BUSY> {
  const operation = {harness: key, pid: process.pid, childPid: null, startedAt: Date.now()}
  const taken = takeLease(home, operation)
  if (!taken.ok) return taken.outcome
  const started =
    (bin: string | undefined) =>
    (pid: number): string | null => {
      const name = bin ?? 'agent CLI'
      try {
        if (withHomeDb(home, (db) => markHubOperationChild(db, operation, pid))) return null
        return `conciv lost the ${name} lease to another connect or disconnect; try again`
      } catch (error) {
        return `conciv could not record the ${name} process in its home db: ${errorText(error)}`
      }
    }
  try {
    return await change((argv) => run(argv, {...limits, started: started(argv[0])}))
  } finally {
    release(home, operation)
  }
}

function release(home: PreparedHome, operation: HubOperation): void {
  try {
    withHomeDb(home, (db) => endHubOperation(db, operation))
  } catch {
    return
  }
}

function takeLease(
  home: PreparedHome,
  operation: HubOperation,
): {ok: true} | {ok: false; outcome: HubOutcome | typeof BUSY} {
  try {
    if (withHomeDb(home, (db) => takeHubOperation(db, operation, staleFor(operation.startedAt)))) return {ok: true}
    return {ok: false, outcome: BUSY}
  } catch (error) {
    return {ok: false, outcome: {ok: false, message: `conciv could not reach its home db: ${errorText(error)}`}}
  }
}

function staleFor(now: number): (held: HubOperation) => boolean {
  return (held) =>
    now - held.startedAt > LEASE_CEILING_MS || (!alive(held.pid) && (held.childPid === null || !alive(held.childPid)))
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error instanceof Error && 'code' in error && error.code === 'EPERM'
  }
}

function busy(name: string): string {
  return `${name} is still being (dis)connected`
}

async function readable(
  list: () => Promise<HubConnection[]>,
): Promise<{ok: true; connections: HubConnection[]} | {ok: false; message: string}> {
  try {
    return {ok: true, connections: await list()}
  } catch (error) {
    return {ok: false, message: errorText(error)}
  }
}

export function makeChildRun(env?: NodeJS.ProcessEnv): Run {
  return (argv, options) => runFile(argv, options, env)
}

async function runFile(argv: string[], options: RunOptions, env: NodeJS.ProcessEnv | undefined): Promise<RunOutcome> {
  const [bin, ...args] = argv
  if (bin === undefined) return {ok: false, output: '', message: 'the harness gave no command to run'}
  const child = execa(bin, args, {
    timeout: options.timeout,
    cancelSignal: options.signal,
    killSignal: 'SIGKILL',
    env: env ?? process.env,
    extendEnv: false,
    reject: false,
  })
  const refused = child.pid === undefined ? null : options.started(child.pid)
  if (refused !== null) {
    child.kill('SIGKILL')
    await child
    return {ok: false, output: '', message: refused}
  }
  const result = await child
  const message = result.stderr.trim() || result.stdout.trim() || result.originalMessage || result.shortMessage || ''
  return {ok: !result.failed, output: `${result.stdout}\n${result.stderr}`, message}
}

function readGeneration(home: PreparedHome): {ok: true; generation: number} | {ok: false; message: string} {
  try {
    return {ok: true, generation: withHomeDb(home, lastHubRevocation)}
  } catch (error) {
    return {ok: false, message: `conciv could not reach its home db: ${errorText(error)}`}
  }
}

function recordSince(home: PreparedHome, harness: InitHarnessId, name: string, generation: number): HubOutcome {
  try {
    if (withHomeDb(home, (db) => recordHubConnection(db, harness, Date.now(), generation))) return {ok: true}
    return {ok: false, message: `${name} was disconnected while connecting; connect again`}
  } catch (error) {
    return {ok: false, message: `conciv could not record the connection: ${errorText(error)}`}
  }
}

function forget(home: PreparedHome, harness: InitHarnessId): HubOutcome {
  try {
    withHomeDb(home, (db) => removeHubConnection(db, harness))
    return {ok: true}
  } catch (error) {
    return {ok: false, message: `conciv could not forget the connection: ${errorText(error)}`}
  }
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
