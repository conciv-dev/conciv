import {errorMessage} from '@conciv/errors'
import {useLog} from '@conciv/frontend-plugin-api/host'
import {createSignal, onCleanup, untrack} from 'solid-js'
import type {PluginOptions} from '@conciv/frontend-plugin-api'
import type {EnableState, Installed, PluginChunk} from './installed'
import {
  createStartupGateState,
  type StartupGateEffect,
  type StartupGateEvent,
  type StartupGateTimer,
  transitionStartupGate,
} from './machine'

export type BridgePluginExperimental = {
  readonly id: string
  readonly revision: string
  readonly file: string
  readonly code: string
  readonly options: PluginOptions
  readonly chunks: readonly PluginChunk[]
}

export type BridgePluginExperimentals = {
  readonly plugins: readonly BridgePluginExperimental[]
  readonly reserved: readonly string[]
}

export type InstalledSource = {
  readonly initial?: Promise<readonly EnableState[] | undefined>
  readonly list: () => Promise<readonly Installed[]>
  readonly on: (
    listener: (message: {readonly type: 'installed'; readonly list: readonly Installed[]}) => void,
  ) => () => void
}

const timeouts: Record<StartupGateTimer, number> = {preferences: 5_000, activation: 10_000, servers: 20_000}

export function createStartupGate(input: {
  readonly installed: InstalledSource | undefined
  readonly plugins: readonly string[]
  readonly servers: boolean
}) {
  const log = useLog()
  const installed = input.installed

  const initial = createStartupGateState({
    bridge: !!installed,
    preload: !!installed?.initial,
    plugins: input.plugins,
    servers: input.servers,
  })

  const [state, setState] = createSignal(initial.state)
  const lifetime = {disposed: false}
  const timers = new Set<ReturnType<typeof setTimeout>>()
  const queue: StartupGateEvent[] = []

  const drain = () => {
    const event = queue[0]

    if (!event) return

    const next = transitionStartupGate(untrack(state), event)

    setState(next.state)
    next.effects.forEach(run)
    queue.shift()
    drain()
  }

  const dispatch = (event: StartupGateEvent) => {
    if (lifetime.disposed) return

    queue.push(event)

    if (queue.length === 1) drain()
  }

  const run = (effect: StartupGateEffect) => {
    if (effect.type === 'preload.read')
      return void installed?.initial?.then(
        (rows) => dispatch(rows ? {type: 'preload.resolved', rows} : {type: 'preload.unavailable'}),
        () => dispatch({type: 'preload.unavailable'}),
      )

    if (effect.type === 'list.fetch')
      return void Promise.try(() => installed?.list() ?? []).then(
        (list) => dispatch({type: 'list.resolved', list}),
        (cause: unknown) => {
          log.error({message: 'failed to load installed plugin list', action: 'plugin', error: cause})
          dispatch({type: 'list.failed', error: errorMessage(cause)})
        },
      )

    stopTimers()

    if (effect.type === 'timer.start')
      timers.add(setTimeout(() => dispatch({type: 'timeout', timer: effect.timer}), timeouts[effect.timer]))
  }

  const stopTimers = () => {
    timers.forEach(clearTimeout)
    timers.clear()
  }

  if (installed)
    onCleanup(
      installed.on((message) => {
        if (message.type === 'installed') dispatch({type: 'installed.pushed', list: message.list})
      }),
    )

  onCleanup(() => {
    lifetime.disposed = true
    stopTimers()
    queue.length = 0
  })

  initial.effects.forEach(run)

  return {state, dispatch}
}
