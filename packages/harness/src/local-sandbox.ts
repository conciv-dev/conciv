import {Effect, Schedule, Option} from 'effect'
import {causeFrom, harnessErrors} from '@conciv/errors'
import {RUN_CANCEL_REASON} from '@tanstack/ai'
import type {SandboxHandle, SandboxProvider, SpawnHandle} from '@tanstack/ai-sandbox'
import {localProcessSandbox} from '@tanstack/ai-sandbox-local-process'

export const GROUP_EXIT_TIMEOUT_MS = 5_000

export const NATIVE_FILE_WATCH = process.platform !== 'linux'

const GROUP_POLL_MS = 100

type Minted = {handle: SandboxHandle; signal: AbortSignal | undefined; spawned: SpawnHandle[]}

export function localSandbox({
  dir,
  groupExitTimeoutMs = GROUP_EXIT_TIMEOUT_MS,
}: {
  dir: string
  groupExitTimeoutMs?: number
}): SandboxProvider {
  const provider = localProcessSandbox({dir})
  const groups = new Set<number>()
  const killGroups = () =>
    groups.forEach((pid) => {
      try {
        process.kill(-pid, 'SIGKILL')
      } catch {
        groups.delete(pid)
      }
    })
  const killOnExit = (spawned: SpawnHandle): void => {
    if (process.platform === 'win32' || spawned.pid <= 0) return
    if (groups.size === 0) process.once('exit', killGroups)
    groups.add(spawned.pid)
    const forget = () => {
      groups.delete(spawned.pid)
      if (groups.size === 0) process.off('exit', killGroups)
    }
    spawned.wait().then(forget, forget)
  }
  let minted: Minted[] = []
  const track = (handle: SandboxHandle, signal: AbortSignal | undefined): SandboxHandle => {
    const entry: Minted = {handle, signal, spawned: []}
    const remember = () => {
      if (!minted.includes(entry)) minted = [...minted.filter((earlier) => !finished(earlier)), entry]
    }
    const tracked: SandboxHandle['process'] = {
      exec: (command, options) => {
        remember()
        return handle.process.exec(command, options).finally(() => {
          if (entry.spawned.length === 0) minted = minted.filter((other) => other !== entry)
        })
      },
      spawn: async (command, options) => {
        options?.signal?.throwIfAborted()
        remember()
        const spawned = await handle.process.spawn(command, options).catch((cause: unknown) => {
          if (entry.spawned.length === 0) minted = minted.filter((other) => other !== entry)
          throw cause
        })
        entry.spawned.push(spawned)
        killOnExit(spawned)
        return spawned
      },
    }
    return new Proxy(handle, {
      get: (target, key, receiver) => (key === 'process' ? tracked : Reflect.get(target, key, receiver)),
    })
  }
  return {
    name: provider.name,
    capabilities: () => provider.capabilities(),
    create: async (input) => track(await provider.create(input), input.signal),
    resume: async (input) => {
      const handle = await provider.resume(input)
      return handle === null ? null : track(handle, input.signal)
    },
    destroy: async (input) => {
      const entry = pickForDestroy(minted, input.id)
      if (entry === undefined) return provider.destroy(input)
      minted = minted.filter((other) => other !== entry)
      await Effect.runPromise(
        Effect.gen(function* () {
          const destroyed = yield* Effect.result(
            Effect.tryPromise({try: () => entry.handle.destroy(), catch: groupFailed}),
          )
          const stopped = yield* Effect.forEach(
            entry.spawned,
            (spawned) =>
              Effect.result(
                killLeftovers(
                  spawned.pid,
                  Effect.tryPromise({try: () => spawned.kill('SIGKILL'), catch: groupFailed}),
                  groupExitTimeoutMs,
                ),
              ),
            {concurrency: 'unbounded'},
          )
          yield* Effect.fromResult(destroyed)
          for (const result of stopped) yield* Effect.fromResult(result)
        }),
      )
    },
  }
}

function pickForDestroy(minted: Minted[], id: string): Minted | undefined {
  const forId = minted.filter((entry) => entry.handle.id === id)
  return forId.find((entry) => entry.signal?.reason === RUN_CANCEL_REASON) ?? forId[0]
}

function finished(entry: Minted): boolean {
  if (entry.signal?.reason === RUN_CANCEL_REASON || entry.spawned.length === 0) return false
  return entry.spawned.every((spawned) => !groupAlive(spawned.pid))
}

function groupFailed(cause: unknown) {
  return harnessErrors.CLI_STOP_FAILED(causeFrom(cause))
}

export function killLeftovers<E>(pid: number, kill: Effect.Effect<unknown, E>, timeout = GROUP_EXIT_TIMEOUT_MS) {
  const exited = Effect.sync(() => !groupAlive(pid)).pipe(
    Effect.repeat({until: (done) => done, schedule: Schedule.spaced(GROUP_POLL_MS)}),
    Effect.timeoutOption(timeout),
  )
  return Effect.gen(function* () {
    if (Option.isSome(yield* exited)) return
    yield* kill
    yield* exited
  })
}

function groupAlive(group: number): boolean {
  if (group <= 0) return false
  try {
    process.kill(-group, 0)
    return true
  } catch {
    return false
  }
}
