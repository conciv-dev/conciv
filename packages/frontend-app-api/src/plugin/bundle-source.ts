import {delay, isEqual, uniqBy} from 'es-toolkit'
import {observable, untrack, type Accessor} from 'solid-js'
import {z} from 'zod'
import type {EngineConnection} from '@conciv/client'
import type {ConcivClient, ConcivEvent} from '@conciv/client'
import {minDelay} from '@conciv/client'
import type {PluginOptions} from '@conciv/frontend-plugin-api'
import type {SettingsScope} from '@conciv/protocol'
import {useLog, type Entry} from '@conciv/frontend-plugin-api/host'
import {pluginEnabled, pluginIdAvailable, shipsPluginExperimental, type EnableState, type Installed} from './installed'
import {
  createHostState,
  isCurrentHostWatch,
  transitionHost,
  type HostCommand,
  type HostEndpoint,
  type HostEvent,
} from './host-machine'
import type {PluginExperimentalSource} from './plugins'
import type {BridgePluginExperimental, BridgePluginExperimentals, InstalledSource} from './startup'
import {widgetPluginErrors} from '@conciv/errors'

const text = (maximum: number) => z.string().min(1).max(maximum)

const id = text(256)

const PluginExperimentalSchema = z.object({
  id,
  revision: text(256),
  file: text(256),
  code: z.string(),
  options: z.record(z.string(), z.json()),
  chunks: z.array(z.object({file: text(256), code: z.string()})),
})

const ReservedSchema = z.array(id)

const EnableRowSchema = z.object({id: z.string().min(1), enabled: z.boolean()})

const ENABLE_STATE: {readonly scope: SettingsScope; readonly namespace: string} = {
  scope: 'global',
  namespace: 'plugin-enable',
}

type Listing = {
  readonly plugins: ReadonlyMap<string, BridgePluginExperimental>
  readonly reserved: readonly string[]
  readonly parts: {readonly server: ReadonlySet<string>; readonly unreadable: ReadonlyMap<string, string>}
  readonly builtinOptions: ReadonlyMap<string, PluginOptions>
  readonly builtinsListed: ReadonlySet<string>
}

type PluginExperimentalsMessage = Parameters<Parameters<PluginExperimentalSource['on']>[0]>[0]

type InstalledMessage = Parameters<Parameters<InstalledSource['on']>[0]>[0]

type BundleSignal =
  | PluginExperimentalsMessage
  | InstalledMessage
  | {readonly type: 'plugin-list-changed'}
  | {readonly type: 'sessions-changed'; readonly sessionId: string | undefined}

type Task = 'credentials' | 'watch' | 'watchRetry' | 'enableFollow' | 'list'

const BuiltinOptionsSchema = z.record(z.string(), z.json())

export type PluginManager = InstalledSource & {
  readonly enable: (id: string) => Promise<void>
  readonly disable: (id: string) => Promise<void>
  readonly reload: (id: string) => Promise<void>
}

export type BundleSource = PluginExperimentalSource & {
  readonly manager: PluginManager
  readonly onPluginListChange: (listener: () => void) => () => void
  readonly onSessionsChanged: (listener: (sessionId: string | undefined) => void) => () => void
  readonly builtinOptions: (pluginId: string) => PluginOptions | undefined
  readonly dispose: () => void
}

function endpointFor(url: string): HostEndpoint | undefined {
  return url === '' ? undefined : {url, authorization: undefined}
}

export function createBundleSource(input: {
  readonly client: ConcivClient
  readonly apiBase: Accessor<string>
  readonly builtins: readonly Entry[]
  readonly serverBuiltins: readonly string[]
  readonly connection: () => EngineConnection | undefined
}): BundleSource {
  const log = useLog()
  const client = input.client
  const local = input.builtins.map((definition) => definition.id)
  const disposed = new AbortController()
  const plugins = new Map<string, BridgePluginExperimental>()
  const inventory: {
    reserved: readonly string[]
    server: ReadonlySet<string>
    unreadable: ReadonlyMap<string, string>
    builtinOptions: ReadonlyMap<string, PluginOptions>
    builtinsListed: ReadonlySet<string> | undefined
    rows: readonly EnableState[] | undefined
    machine: ReturnType<typeof createHostState>
    firstListed: boolean
  } = {
    reserved: [],
    server: new Set(),
    unreadable: new Map(),
    builtinOptions: new Map(),
    builtinsListed: undefined,
    rows: undefined,
    machine: createHostState(),
    firstListed: false,
  }
  const listeners = new Set<(signal: BundleSignal) => void>()
  const tasks = new Map<Task, AbortController>()
  const queue: HostEvent<Listing>[] = []
  const firstListing = Promise.withResolvers<void>()
  const loaded = Promise.withResolvers<readonly EnableState[]>()
  firstListing.promise.catch(() => undefined)
  loaded.promise.catch(() => undefined)

  const followed = () => (inventory.machine.status === 'following' ? inventory.machine.endpoint : undefined)

  const publish = (signal: BundleSignal) =>
    listeners.forEach((listener) => {
      try {
        listener(signal)
      } catch (error) {
        log.error({message: '[plugin] a plugin source listener failed', action: 'plugin', error})
      }
    })

  const clear = (task: Task) => {
    tasks.get(task)?.abort()
    tasks.delete(task)
  }

  const start = (task: Task, run: (signal: AbortSignal) => Promise<void> | void) => {
    clear(task)
    const controller = new AbortController()
    tasks.set(task, controller)
    void Promise.try(() => run(controller.signal)).catch((error: unknown) => {
      if (!controller.signal.aborted)
        log.error({message: '[plugin] plugin host command failed', action: 'plugin', command: task, error})
    })
  }

  const dispatch = (event: HostEvent<Listing>) => {
    queue.push(event)
    if (queue.length > 1) return
    while (queue.length > 0) {
      const next = transitionHost(inventory.machine, queue[0] ?? event)
      inventory.machine = next.state
      next.commands.forEach(perform)
      queue.shift()
    }
  }

  const perform = (command: HostCommand<Listing>) => {
    try {
      if (command.type === 'subscribe-credentials') return start('credentials', followEndpoint)
      if (command.type === 'unsubscribe-credentials') return clear('credentials')
      if (command.type === 'start-watch') {
        start('enableFollow', followEnableState)
        return start('watch', (signal) => watchPlugins(command.attempt, signal))
      }
      if (command.type === 'schedule-watch-retry')
        return start('watchRetry', async (signal) => {
          await delay(command.delayMs, {signal})
          dispatch({type: 'watch.retry-due', attempt: command.attempt, quitting: false})
        })
      if (command.type === 'cancel-watch') return (['enableFollow', 'watch', 'watchRetry'] as const).forEach(clear)
      if (command.type === 'start-list')
        return start('list', (signal) => listPlugins(command.attempt, command.timeoutMs, signal))
      if (command.type === 'cancel-list') return clear('list')
      if (command.type === 'apply-listing') {
        applyPlugins(command.listing)
        return listedFirst()
      }
      log.error({message: '[plugin] plugin listing failed', action: 'plugin', error: command.cause})
      listedFirst()
    } catch (error) {
      log.error({message: '[plugin] plugin host command failed', action: 'plugin', command: command.type, error})
    }
  }

  const followEndpoint = (signal: AbortSignal) => {
    const reach = {stop: () => {}}
    const subscription = observable(input.apiBase).subscribe((url) => {
      reach.stop()
      reach.stop = () => {}
      if (followed()?.url !== endpointFor(url)?.url)
        dispatch({type: 'endpoint.changed', endpoint: endpointFor(url), quitting: false})
      if (url === '') return
      reach.stop =
        input
          .connection()
          ?.subscribeReachability((reachable) =>
            dispatch({type: 'endpoint.changed', endpoint: reachable ? endpointFor(url) : undefined, quitting: false}),
          ) ?? reach.stop
    })
    signal.addEventListener(
      'abort',
      () => {
        subscription.unsubscribe()
        reach.stop()
      },
      {once: true},
    )
  }

  const followEnableState = async (signal: AbortSignal) => {
    try {
      for await (const snapshot of await client.settings.changes(ENABLE_STATE, {signal})) {
        const rows = Object.entries(snapshot.value).flatMap(([plugin, enabled]) => {
          const row = EnableRowSchema.safeParse({id: plugin, enabled})
          if (row.success) return [row.data]
          log.error({message: 'dropped the stored enable state', action: 'plugins', plugin, error: row.error})
          return []
        })
        settle(rows)
        loaded.resolve(rows)
      }
      throw widgetPluginErrors.ENABLE_STREAM_ENDED()
    } catch (error) {
      if (signal.aborted) return
      log.error({message: 'following the plugin enable state failed', action: 'plugins', error})
      loaded.reject(error)
    }
  }

  const writeEnabled = async (pluginId: string, value: boolean) => {
    if (local.includes(pluginId)) throw widgetPluginErrors.BUILTIN()
    await client.settings.set({...ENABLE_STATE, key: pluginId, value})
  }

  const followEvent = (event: ConcivEvent, attempt: number) => {
    if (event.type === 'session.deleted' || event.type === 'session.renamed')
      publish({type: 'sessions-changed', sessionId: event.data.sessionID})
    if (event.type === 'server.connected') publish({type: 'sessions-changed', sessionId: undefined})
    if (event.type !== 'server.connected' && event.type !== 'plugin.updated') return
    publish({type: 'plugin-list-changed'})
    dispatch({type: 'relist.requested', watchAttempt: attempt, quitting: false})
  }

  const watchPlugins = async (attempt: number, signal: AbortSignal) => {
    if (isCurrentHostWatch(inventory.machine, attempt))
      try {
        for await (const event of client.event.subscribe({signal})) followEvent(event, attempt)
      } catch {}
    if (!signal.aborted) dispatch({type: 'watch.ended', attempt, quitting: false})
  }

  const listPlugins = async (attempt: number, timeoutMs: number, signal: AbortSignal) => {
    const timer = new AbortController()
    const outcome = await Promise.race([
      readListing(signal).then(
        (listing): HostEvent<Listing> => ({type: 'list.succeeded', attempt, listing, quitting: false}),
        (cause: unknown): HostEvent<Listing> => ({type: 'list.failed', attempt, cause, quitting: false}),
      ),
      delay(timeoutMs, {signal: AbortSignal.any([signal, timer.signal])}).then(() => 'timed out' as const),
    ]).finally(() => timer.abort())
    if (signal.aborted) return
    dispatch(outcome === 'timed out' ? {type: 'list.timed-out', attempt, quitting: false} : outcome)
  }

  const readListing = async (signal: AbortSignal): Promise<Listing> => {
    const listed = (await client.plugin.list(undefined, {signal})).data
    const shipped = listed.filter(shipsPluginExperimental)
    const builtinOptions = new Map(
      listed.flatMap((plugin) => {
        const options = BuiltinOptionsSchema.safeParse(plugin.options)
        return plugin.source.type === 'builtin' && plugin.id !== undefined && options.success
          ? [[plugin.id, options.data] as const]
          : []
      }),
    )
    const reserved = ReservedSchema.parse(
      shipped.flatMap((plugin) => (pluginIdAvailable(plugin.id, input.builtins) ? [] : [plugin.id])),
    )
    const parts = {
      server: new Set(shipped.flatMap((plugin) => (plugin.features.server ? [plugin.id] : []))),
      unreadable: new Map<string, string>(),
    }
    const read = await Promise.all(
      shipped
        .filter((plugin) => !reserved.includes(plugin.id))
        .map((plugin) => readPlugin(plugin.id, parts.unreadable, signal)),
    )
    const builtinsListed = new Set(
      listed.flatMap((plugin) => (plugin.source.type === 'builtin' && plugin.id !== undefined ? [plugin.id] : [])),
    )

    return {
      plugins: new Map(read.flatMap((entry) => (entry ? [entry] : []))),
      reserved,
      parts,
      builtinOptions,
      builtinsListed,
    }
  }

  const readPlugin = async (pluginId: string, unreadable: Map<string, string>, signal: AbortSignal) => {
    const previous = plugins.get(pluginId)

    try {
      const data = (await minDelay(client.plugin.experimental({id: pluginId}, {signal}))).data
      const bundle = PluginExperimentalSchema.parse({id: pluginId, ...data})

      return previous?.revision === bundle.revision ? ([pluginId, previous] as const) : ([pluginId, bundle] as const)
    } catch (error) {
      if (signal.aborted) throw error
      log.error({message: '[plugin] plugin bundle read failed', action: 'plugin', plugin: pluginId, error})
      if (!previous) unreadable.set(pluginId, error instanceof Error ? error.message : String(error))

      return previous && ([pluginId, previous] as const)
    }
  }

  const applyPlugins = (next: Listing) => {
    inventory.builtinOptions = next.builtinOptions
    const removed = [...plugins.keys()].filter((pluginId) => !next.plugins.has(pluginId))
    const changes = [...next.plugins].filter(([pluginId, plugin]) => plugins.get(pluginId) !== plugin)

    if (
      removed.length === 0 &&
      changes.length === 0 &&
      next.reserved.join('\n') === inventory.reserved.join('\n') &&
      [...next.parts.server].join('\n') === [...inventory.server].join('\n') &&
      [...next.parts.unreadable].join('\n') === [...inventory.unreadable].join('\n') &&
      [...next.builtinsListed].join('\n') === [...(inventory.builtinsListed ?? [])].join('\n')
    )
      return
    removed.forEach((pluginId) => plugins.delete(pluginId))
    changes.forEach(([pluginId, plugin]) => plugins.set(pluginId, plugin))
    inventory.reserved = next.reserved
    inventory.server = next.parts.server
    inventory.unreadable = next.parts.unreadable
    inventory.builtinsListed = next.builtinsListed
    changed()
    publish({type: 'pluginExperimentals', ...pluginExperimentals()})
  }

  const listedFirst = () => {
    const first = !inventory.firstListed && !disposed.signal.aborted
    inventory.firstListed = true
    firstListing.resolve()
    if (first && plugins.size === 0) publish({type: 'pluginExperimentals', ...pluginExperimentals()})
  }

  const pluginExperimentals = (): BridgePluginExperimentals => ({
    plugins: [...plugins.values()],
    reserved: inventory.reserved,
  })

  const enabled = (pluginId: string) =>
    pluginEnabled({id: pluginId, builtin: local.includes(pluginId)}, inventory.rows ?? [])

  const known = (pluginId: string) => local.includes(pluginId) || plugins.has(pluginId)

  const installed = (): readonly Installed[] => [
    ...local.map((pluginId) => ({
      id: pluginId,
      builtin: true,
      enabled: enabled(pluginId),
      ...(input.serverBuiltins.includes(pluginId) && inventory.builtinsListed
        ? {server: inventory.builtinsListed.has(pluginId)}
        : {}),
    })),
    ...[...plugins.keys()].map((pluginId) => ({
      id: pluginId,
      builtin: false,
      enabled: enabled(pluginId),
      server: inventory.server.has(pluginId),
    })),
    ...[...inventory.unreadable].map(([pluginId, error]) => ({
      id: pluginId,
      builtin: false,
      enabled: enabled(pluginId),
      server: inventory.server.has(pluginId),
      error,
    })),
  ]

  const changed = () => {
    if (inventory.rows !== undefined) publish({type: 'installed', list: installed()})
  }

  const settle = (rows: readonly EnableState[]) => {
    const before = inventory.rows === undefined ? [] : installed()
    inventory.rows = rows
    if (!isEqual(before, installed())) changed()
  }

  const setEnabled = async (pluginId: string, value: boolean) => {
    if (!known(pluginId)) throw widgetPluginErrors.NOT_FOUND()

    await loaded.promise
    const previous = inventory.rows
    inventory.rows = uniqBy([{id: pluginId, enabled: value}, ...(previous ?? [])], (row) => row.id)
    changed()
    await writeEnabled(pluginId, value).catch((error: unknown) => {
      inventory.rows = previous
      changed()
      throw error
    })
  }

  const listen = (handle: (signal: BundleSignal) => void) => {
    listeners.add(handle)

    return () => void listeners.delete(handle)
  }

  dispatch({type: 'started', endpoint: endpointFor(untrack(input.apiBase)), quitting: false})

  const following = followed() !== undefined
  loaded.promise.catch((error: unknown) =>
    log.warn({message: 'the stored plugin enable state did not load', action: 'plugin', error}),
  )

  return {
    pluginExperimentals: () => firstListing.promise.then(pluginExperimentals),
    on: (listener) =>
      listen((signal) => {
        if (signal.type === 'pluginExperimentals') listener(signal)
      }),
    onPluginListChange: (listener) =>
      listen((signal) => {
        if (signal.type === 'plugin-list-changed') listener()
      }),
    onSessionsChanged: (listener) =>
      listen((signal) => {
        if (signal.type === 'sessions-changed') listener(signal.sessionId)
      }),
    builtinOptions: (pluginId) => inventory.builtinOptions.get(pluginId),
    manager: {
      initial: following ? loaded.promise : Promise.resolve(undefined),
      list: async () => {
        if (followed() !== undefined) await loaded.promise
        return installed()
      },
      on: (listener) =>
        listen((signal) => {
          if (signal.type === 'installed') listener(signal)
        }),
      enable: (pluginId) => setEnabled(pluginId, true),
      disable: (pluginId) => setEnabled(pluginId, false),
      reload: async (pluginId) => {
        if (!known(pluginId)) throw widgetPluginErrors.NOT_FOUND()
        changed()
      },
    },
    dispose: () => {
      loaded.reject(widgetPluginErrors.SOURCE_DISPOSED())
      firstListing.reject(widgetPluginErrors.TRUST_ENDED_BEFORE_LISTING())
      dispatch({type: 'stopped'})
      disposed.abort()
      tasks.forEach((controller) => controller.abort())
      tasks.clear()
      listeners.clear()
    },
  }
}
