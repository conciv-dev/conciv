import {z} from 'zod'
import {execa} from 'execa'
import type {EvlogError} from 'evlog'
import {isAbsolute, join} from 'node:path'
import {initContributions} from './registry.js'
import {evlogLoggerLayer, Log} from '@internal/log/effect'
import {Deferred, Effect, FileSystem, Result, Scope} from 'effect'
import {catalogError, causeFrom, engineErrors} from '@conciv/errors'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {INIT_HARNESS_IDS, type InitHarnessId} from '@conciv/types/harness-types'
import {
  acquireHomeDb,
  endHubOperation,
  type HomeDb,
  hubConnections,
  type HubOperation,
  lastHubRevocation,
  markHubOperationChild,
  type PreparedHome,
  prepareRegistry,
  readHomeDb,
  recordHubConnection,
  removeHubConnection,
  takeHubOperation,
} from '@conciv/home'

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

type RunOutcome = {ok: boolean; output: string; message: string; code?: string}

type RunOptions = {timeout: number; started: (pid: number) => string | null; signal?: AbortSignal}

type Run = (argv: string[], options: RunOptions) => Promise<RunOutcome>

type ChildRun = (argv: string[], options: RunOptions) => Effect.Effect<RunOutcome, EvlogError>
type LeasedRun = (argv: string[]) => Effect.Effect<RunOutcome, EvlogError>

type Hub = {remove?: string[]}

const NPX_PREFIX_DIR = 'npx'
const HUB_DIR = 'hub'
const HUB_CLI = '@conciv/cli@latest'
const HUB_INSTALL_LEASE = 'hub-install'
const HUB_INSTALL_BUSY = 'another conciv process is installing it right now; connect again in a moment'

const hubBin = Effect.fn('core.hub.hubBin')(function* (
  home: string,
  run: ChildRun,
): Effect.fn.Return<string | null, EvlogError, FileSystem.FileSystem> {
  const root = yield* run(['npm', 'root', '-g', '--prefix', join(home, HUB_DIR)], {
    timeout: NPM_ROOT_TIMEOUT_MS,
    started: () => null,
  })
  if (!root.ok)
    return yield* Effect.fail(engineErrors.HUB_BIN_FAILED({reason: root.message, internal: {npmCode: root.code}}))
  const bins = root.output.split('\n').map((line) => join(line.trim(), '@conciv', 'cli', 'dist', 'bin.js'))
  const fs = yield* FileSystem.FileSystem
  for (const bin of bins) {
    if (
      isAbsolute(bin) &&
      (yield* fs
        .exists(bin)
        .pipe(
          Effect.mapError((cause) => engineErrors.HUB_BIN_FAILED({reason: cause.reason._tag, ...causeFrom(cause)})),
        ))
    )
      return bin
  }
  return null
}, Effect.provide(NodeFileSystem.layer))

const installHubCli = Effect.fn('core.hub.installHubCli')(function* (
  prepared: PreparedHome,
  home: string,
  run: ChildRun,
  signal?: AbortSignal,
): Effect.fn.Return<HubOutcome | typeof BUSY, EvlogError> {
  const argv = ['npm', 'install', '-g', '--prefix', join(home, HUB_DIR), HUB_CLI, '--no-audit', '--no-fund']
  return yield* underLease(
    prepared,
    HUB_INSTALL_LEASE,
    run,
    {timeout: HUB_INSTALL_TIMEOUT_MS, signal},
    Effect.fnUntraced(function* (leased: LeasedRun): Effect.fn.Return<HubOutcome, EvlogError> {
      const installed = yield* leased(argv)
      return installed.ok ? {ok: true} : {ok: false, message: installed.message}
    }),
  )
})

function hubServeArgv(home: string, harness: InitHarnessId, bin: string | null): string[] {
  const serve = ['mcp', 'serve', '--agent', harness]
  if (bin !== null) return ['node', bin, ...serve]
  return ['npx', '--prefix', join(home, NPX_PREFIX_DIR), '-y', HUB_CLI, ...serve]
}

export function createHubConnections(home: string, run?: Run) {
  const hub = hubOperations(
    home,
    run
      ? (argv, options) =>
          Effect.tryPromise({
            try: () => run(argv, options),
            catch: (cause) => catalogError(cause) ?? engineErrors.HUB_CONNECT_FAILED(causeFrom(cause)),
          })
      : makeChildRun(),
  )
  const hostLogs = Effect.provide(evlogLoggerLayer())
  return {
    list: () => Effect.runPromise(hub.list().pipe(hostLogs)),
    connect: (id: InitHarnessId) => Effect.runPromise(hub.connect(id).pipe(hostLogs)),
    disconnect: (id: InitHarnessId) => Effect.runPromise(hub.disconnect(id).pipe(hostLogs)),
    refresh: (signal: AbortSignal) => Effect.runPromise(hub.refresh(signal).pipe(hostLogs)),
    refusal: (client: string | null) => Effect.runPromise(hub.refusal(client).pipe(hostLogs)),
  }
}

const prepareHubBin = Effect.fnUntraced(function* (prepared: PreparedHome, home: string, run: ChildRun) {
  const installing = yield* installHubCli(prepared, home, run)
  const lookup = yield* Effect.result(hubBin(home, run))
  if (Result.isFailure(lookup)) {
    const npmCode = lookup.failure.internal?.npmCode
    yield* Log.warn('Could not check for an installed hub, using npx', {code: lookup.failure.code, npmCode})
    const reason = npmCode === 'ENOENT' ? 'npm was not found on PATH' : 'conciv could not check for an installed hub'
    return {bin: null, note: `is configured to start conciv through npx because ${reason}.`}
  }
  const bin = lookup.success
  if (bin !== null || (installing !== BUSY && installing.ok)) return {bin, note: null}
  const reason = installing === BUSY ? HUB_INSTALL_BUSY : installing.message
  return {bin, note: `starts conciv through npx, which is slower, because conciv could not install it: ${reason}`}
})

export function hubOperations(home: string, run: ChildRun) {
  const list = Effect.fn('core.hub.list')(function* (): Effect.fn.Return<HubConnection[], EvlogError> {
    return ((yield* readHomeDb(home, hubConnections)) ?? []).flatMap((row) => {
      const parsed = HarnessIdSchema.safeParse(row.harness)
      const hub = parsed.success ? initContributions[parsed.data].hub : undefined
      if (!parsed.success || hub === undefined) return []
      return [{harness: parsed.data, name: hub.name, connectedAt: row.connectedAt}]
    })
  })
  return {
    list,
    connect: Effect.fn('core.hub.connect')(function* (
      harness: InitHarnessId,
    ): Effect.fn.Return<HubOutcome, EvlogError> {
      const hub = initContributions[harness].hub
      if (hub === undefined) return {ok: false, message: `${harness} cannot connect to the conciv hub`}
      const prepared = yield* reachHome(home)
      if (!prepared.ok) return prepared
      const current = yield* readGeneration(prepared.home)
      if (!current.ok) return current
      const {bin, note} = yield* prepareHubBin(prepared.home, home, run)
      const install = (leased: LeasedRun) =>
        installHub(hub, hub.add(hubServeArgv(home, harness, bin), {CONCIV_HOME: home}), leased, () =>
          recordSince(prepared.home, harness, hub.name, current.generation),
        )
      const outcome = yield* underLease(prepared.home, harness, run, {timeout: RUN_TIMEOUT_MS}, install)
      if (outcome === BUSY) return {ok: false, message: `${busy(hub.name)}; try again in a moment`}
      return outcome.ok && note ? {ok: true, note: `${hub.name} ${note}`} : outcome
    }),
    refresh: Effect.fn('core.hub.refresh')(function* (signal?: AbortSignal): Effect.fn.Return<HubOutcome, EvlogError> {
      const bin = yield* Effect.result(hubBin(home, run))
      if (Result.isFailure(bin)) return {ok: false, message: bin.failure.message}
      if (bin.success === null) return {ok: true}
      const prepared = yield* reachHome(home)
      if (!prepared.ok) return prepared
      const installed = yield* installHubCli(prepared.home, home, run, signal)
      return installed === BUSY ? {ok: true} : installed
    }),
    disconnect: Effect.fn('core.hub.disconnect')(function* (
      harness: InitHarnessId,
    ): Effect.fn.Return<HubOutcome, EvlogError> {
      const hub = initContributions[harness].hub
      if (hub === undefined) return {ok: false, message: `${harness} cannot connect to the conciv hub`}
      const prepared = yield* reachHome(home)
      if (!prepared.ok) return prepared
      const forgotten = yield* forget(prepared.home, harness)
      if (!forgotten.ok) return forgotten
      const remove = hub.remove
      if (remove === undefined) {
        return {
          ok: true,
          note: `${hub.name} keeps its conciv entry in opencode.json; conciv refuses it until you reconnect.`,
        }
      }
      const outcome = yield* underLease(prepared.home, harness, run, {timeout: RUN_TIMEOUT_MS}, (leased) =>
        uninstallHub(hub.name, remove, leased),
      )
      if (outcome !== BUSY) return outcome
      return {
        ok: true,
        note: `${busy(hub.name)}, so its conciv entry stays for now; conciv refuses it until you reconnect.`,
      }
    }),
    refusal: Effect.fn('core.hub.refusal')(function* (client: string | null) {
      const parsed = HarnessIdSchema.safeParse(client)
      if (!parsed.success) return null
      const hub = initContributions[parsed.data].hub
      if (hub === undefined) return null
      const known = yield* Effect.result(list())
      if (Result.isFailure(known)) {
        yield* Log.error('The hub connection registry could not be read.', {home, cause: known.failure})
        return `conciv could not read its home folder ${home} to check ${hub.name}: ${known.failure.message}`
      }
      if (known.success.some((connection) => connection.harness === parsed.data)) return null
      return `${hub.name} is disconnected from conciv; reconnect it from the conciv widget or run \`conciv mcp connect ${parsed.data}\``
    }),
  }
}

const installHub = Effect.fn('core.hub.installHub')(function* (
  hub: Hub,
  add: string[],
  run: LeasedRun,
  record: () => Effect.Effect<HubOutcome>,
): Effect.fn.Return<HubOutcome, EvlogError> {
  const added = yield* run(add)
  if (added.ok) return yield* record()
  if (!ALREADY_EXISTS.test(added.output)) return {ok: false, message: added.message}
  if (hub.remove === undefined) return yield* record()
  const removed = yield* run(hub.remove)
  if (!removed.ok) return {ok: false, message: removed.message}
  const replaced = yield* run(add)
  if (!replaced.ok) return {ok: false, message: replaced.message}
  return yield* record()
})

const uninstallHub = Effect.fn('core.hub.uninstallHub')(function* (
  name: string,
  remove: string[],
  run: LeasedRun,
): Effect.fn.Return<HubOutcome, EvlogError> {
  const removed = yield* run(remove)
  if (removed.ok || ALREADY_REMOVED.test(removed.output)) return {ok: true}
  return {
    ok: true,
    note: `${name} could not remove its conciv entry (${removed.message}); conciv refuses it until you reconnect.`,
  }
})

const reachHome = Effect.fn('core.hub.reachHome')(function* (
  home: string,
): Effect.fn.Return<{ok: true; home: PreparedHome} | {ok: false; message: string}, never, FileSystem.FileSystem> {
  const fs = yield* FileSystem.FileSystem
  const result = yield* Effect.result(
    prepareRegistry(home).pipe(Effect.tap(() => fs.makeDirectory(join(home, NPX_PREFIX_DIR), {recursive: true}))),
  )
  if (Result.isSuccess(result)) return {ok: true, home: result.success}
  yield* Log.error('The hub could not prepare the home folder.', {home, cause: result.failure})
  return {ok: false, message: `conciv could not reach its home db: ${errorText(result.failure)}`}
}, Effect.provide(NodeFileSystem.layer))

const underLease = Effect.fn('core.hub.underLease')(function* (
  home: PreparedHome,
  key: string,
  run: ChildRun,
  limits: Pick<RunOptions, 'timeout' | 'signal'>,
  change: (leased: LeasedRun) => Effect.Effect<HubOutcome, EvlogError>,
): Effect.fn.Return<HubOutcome | typeof BUSY, EvlogError, Scope.Scope> {
  const operation = {harness: key, pid: process.pid, childPid: null, startedAt: Date.now()}
  const opened = yield* Effect.result(acquireHomeDb(home))
  if (Result.isFailure(opened))
    return {ok: false, message: `conciv could not reach its home db: ${errorText(opened.failure)}`}
  const db = opened.success
  const taken = yield* Effect.acquireRelease(
    Effect.sync(() => takeLease(db, operation)),
    (lease) =>
      lease.ok
        ? Effect.try({
            try: () => endHubOperation(db, operation),
            catch: (cause) => catalogError(cause) ?? engineErrors.HOME_REGISTRY_FAILED(causeFrom(cause)),
          }).pipe(Effect.catch((cause) => Log.error('The hub operation lease could not be released.', {key, cause})))
        : Effect.void,
  )
  if (!taken.ok) return taken.outcome
  const started =
    (bin: string | undefined) =>
    (pid: number): string | null => {
      const name = bin ?? 'agent CLI'
      try {
        if (markHubOperationChild(db, operation, pid)) return null
        return `conciv lost the ${name} lease to another connect or disconnect; try again`
      } catch (error) {
        return `conciv could not record the ${name} process in its home db: ${errorText(error)}`
      }
    }
  return yield* change((argv) => run(argv, {...limits, started: started(argv[0])}))
}, Effect.scoped)

function takeLease(db: HomeDb, operation: HubOperation): {ok: true} | {ok: false; outcome: HubOutcome | typeof BUSY} {
  try {
    if (takeHubOperation(db, operation, staleFor(operation.startedAt))) return {ok: true}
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

export function makeChildRun(env?: NodeJS.ProcessEnv): ChildRun {
  return Effect.fn('core.hub.runCommand')(function* (argv: string[], options: RunOptions) {
    const [bin, ...args] = argv
    if (bin === undefined) return {ok: false, output: '', message: 'the harness gave no command to run'}
    const exited = yield* Deferred.make<void>()
    const failed = (cause: unknown) =>
      catalogError(cause) ?? engineErrors.HUB_COMMAND_FAILED({bin, ...causeFrom(cause)})
    return yield* Effect.callback<RunOutcome, EvlogError>((resume) => {
      const start = () =>
        execa(bin, args, {
          timeout: options.timeout,
          cancelSignal: options.signal,
          killSignal: 'SIGKILL',
          env: env ?? process.env,
          extendEnv: false,
          reject: false,
        })
      let proc: ReturnType<typeof start>
      try {
        proc = start()
      } catch (cause) {
        return resume(Effect.fail(failed(cause)))
      }
      const refused = proc.pid === undefined ? null : options.started(proc.pid)
      if (refused !== null) proc.kill('SIGKILL')
      proc.then(
        (result) => {
          Deferred.doneUnsafe(exited, Effect.void)
          if (refused !== null) return resume(Effect.succeed({ok: false, output: '', message: refused}))
          const message =
            result.stderr.trim() || result.stdout.trim() || result.originalMessage || result.shortMessage || ''
          resume(
            Effect.succeed({
              ok: !result.failed,
              output: `${result.stdout}\n${result.stderr}`,
              message,
              ...(result.code ? {code: result.code} : {}),
            }),
          )
        },
        (cause: unknown) => {
          Deferred.doneUnsafe(exited, Effect.void)
          resume(Effect.fail(failed(cause)))
        },
      )
      return Effect.sync(() => proc.kill('SIGKILL')).pipe(Effect.andThen(Deferred.await(exited)))
    })
  })
}

const registryFailure = (cause: unknown) => catalogError(cause) ?? engineErrors.HOME_REGISTRY_FAILED(causeFrom(cause))

const readGeneration = Effect.fn('core.hub.readGeneration')(
  function* (home: PreparedHome) {
    const db = yield* acquireHomeDb(home)
    const generation = yield* Effect.try({try: () => lastHubRevocation(db), catch: registryFailure})
    return {ok: true as const, generation}
  },
  Effect.scoped,
  Effect.catch((cause) =>
    Effect.succeed({ok: false as const, message: `conciv could not reach its home db: ${errorText(cause)}`}),
  ),
)

const recordSince = Effect.fn('core.hub.recordSince')(
  function* (
    home: PreparedHome,
    harness: InitHarnessId,
    name: string,
    generation: number,
  ): Effect.fn.Return<HubOutcome, EvlogError, Scope.Scope> {
    const db = yield* acquireHomeDb(home)
    if (
      yield* Effect.try({try: () => recordHubConnection(db, harness, Date.now(), generation), catch: registryFailure})
    )
      return {ok: true}
    return {ok: false, message: `${name} was disconnected while connecting; connect again`}
  },
  Effect.scoped,
  Effect.catch((cause) =>
    Effect.succeed({ok: false as const, message: `conciv could not record the connection: ${errorText(cause)}`}),
  ),
)

const forget = Effect.fn('core.hub.forget')(
  function* (home: PreparedHome, harness: InitHarnessId) {
    const db = yield* acquireHomeDb(home)
    yield* Effect.try({try: () => removeHubConnection(db, harness), catch: registryFailure})
    return {ok: true as const}
  },
  Effect.scoped,
  Effect.catch((cause) =>
    Effect.succeed({ok: false as const, message: `conciv could not forget the connection: ${errorText(cause)}`}),
  ),
)

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
