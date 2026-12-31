import {z} from 'zod'
import {minDelay} from '@conciv/client'
import {createManager} from './manager'
import type {ConcivClient} from '@conciv/client'
import type {EngineConnection} from '@conciv/client'
import type {PluginExperimentalSource} from './plugins'
import {type Accessor, observable, untrack} from 'solid-js'
import {causeFrom, widgetPluginErrors} from '@conciv/errors'
import {delay, isEqual, noop, once, uniqBy} from 'es-toolkit'
import type {PluginOptions} from '@conciv/frontend-plugin-api'
import {type Entry, useLog} from '@conciv/frontend-plugin-api/host'
import type {BridgePluginExperimental, BridgePluginExperimentals, InstalledSource} from './startup'
import {type EnableState, type Installed, pluginEnabled, pluginIdAvailable, shipsPluginExperimental} from './installed'
import {
  createHostState,
  type HostCommand,
  type HostEndpoint,
  type HostEvent,
  isCurrentHostWatch,
  transitionHost,
} from './host-machine'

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

type Inventory = {
  readonly server: ReadonlySet<string>
  readonly unreadable: ReadonlyMap<string, string>
  readonly reserved: readonly string[]
  readonly builtinOptions: ReadonlyMap<string, PluginOptions>
  readonly builtinsListed?: ReadonlySet<string>
}

type Listing = Inventory & {
  readonly plugins: ReadonlyMap<string, BridgePluginExperimental>
}

type PluginExperimentalsMessage = Parameters<Parameters<PluginExperimentalSource['on']>[0]>[0]

type InstalledMessage = Parameters<Parameters<InstalledSource['on']>[0]>[0]

type BundleSignal =
  | PluginExperimentalsMessage
  | InstalledMessage
  | {readonly type: 'plugin-list-changed'}
  | {readonly type: 'sessions-changed'; readonly sessionId: string | undefined}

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
  const local = input.builtins.map((definition) => definition.id)
  const enableStore = createManager(input.client, local)
  const plugins = new Map<string, BridgePluginExperimental>()
  const listeners = new Set<(signal: BundleSignal) => void>()
  const firstListing = Promise.withResolvers<void>()
  const loaded = Promise.withResolvers<readonly EnableState[]>()
  const events: HostEvent<Listing>[] = []
  const failures = new Map<string | undefined, number>()
  let state = createHostState()
  let rows: readonly EnableState[] | undefined
  let inventory: Inventory = {reserved: [], server: new Set(), unreadable: new Map(), builtinOptions: new Map()}
  let addresses: {unsubscribe(): void} | undefined
  let reachability: AbortController | undefined
  let watch: AbortController | undefined
  let listing: AbortController | undefined
  let retries = 0

  const following = () => state.status === 'following' && state.endpoint !== undefined

  function dispatch(event: HostEvent<Listing>) {
    events.push(event)
    if (events.length > 1) return
    for (const pending of events) {
      const next = transitionHost(state, pending)
      state = next.state
      for (const command of next.commands) {
        try {
          perform(command)
        } catch (error) {
          log.error({message: '[plugin] plugin host command failed', command: command.type, error})
        }
      }
    }
    events.length = 0
  }

  function recordFailure(error: unknown, pluginId?: string) {
    const count = failures.get(pluginId) ?? 0
    failures.set(pluginId, count + 1)
    if (count > 0) return
    if (pluginId === undefined) log.error({message: '[plugin] plugin listing failed', error})
    else log.error({message: '[plugin] plugin bundle read failed', pluginId, error})
  }

  function finishFailures(pluginId?: string) {
    const count = failures.get(pluginId)
    failures.delete(pluginId)
    if (count && count > 1) log.warn({message: '[plugin] repeated plugin read failures', pluginId, count})
  }

  function schedule(event: HostEvent<Listing>, delayMs: number, signal: AbortSignal) {
    void delay(delayMs, {signal}).then(
      () => dispatch(event),
      (error: unknown) => {
        if (!signal.aborted) log.error({message: '[plugin] plugin host timer failed', event: event.type, error})
      },
    )
  }

  function perform(command: HostCommand<Listing>) {
    switch (command.type) {
      case 'subscribe-credentials':
        addresses = observable(input.apiBase).subscribe(followEndpoint)
        return
      case 'unsubscribe-credentials':
        addresses?.unsubscribe()
        reachability?.abort()
        return
      case 'start-watch': {
        watch?.abort()
        watch = new AbortController()
        const {signal} = watch
        const unsubscribe = enableStore.on((next) => {
          if (signal.aborted) return
          const before = rows === undefined ? [] : installed()
          rows = next
          if (!isEqual(before, installed())) changed()
          loaded.resolve(next)
        }, loaded.reject)
        signal.addEventListener('abort', unsubscribe, {once: true})
        void watchPlugins(command.attempt, signal)
        return
      }
      case 'schedule-watch-retry':
        if (watch)
          schedule({type: 'watch.retry-due', attempt: command.attempt, quitting: false}, command.delayMs, watch.signal)
        return
      case 'cancel-watch':
        watch?.abort()
        return
      case 'start-list':
        listing?.abort()
        listing = new AbortController()
        void listPlugins(command.attempt, command.timeoutMs, listing)
        return
      case 'cancel-list':
        listing?.abort()
        return
      case 'apply-listing':
        finishFailures()
        applyPlugins(command.listing)
        firstListed(false)
        return
      case 'log-list-error':
        recordFailure(command.cause)
        firstListed(true)
        return
    }
  }

  function followEndpoint(url: string) {
    reachability?.abort()
    const endpoint = endpointFor(url)
    if (state.status !== 'following') return
    if (state.endpoint?.url !== endpoint?.url) dispatch({type: 'endpoint.changed', endpoint, quitting: false})
    if (!endpoint) return
    reachability = new AbortController()
    const {signal} = reachability
    const unsubscribe = input.connection()?.subscribeReachability((reachable) => {
      if (!signal.aborted)
        dispatch({type: 'endpoint.changed', endpoint: reachable ? endpoint : undefined, quitting: false})
    })
    if (unsubscribe) signal.addEventListener('abort', unsubscribe, {once: true})
  }

  async function watchPlugins(attempt: number, signal: AbortSignal) {
    let failure: unknown
    try {
      for await (const event of input.client.event.subscribe({
        types: ['session.deleted', 'session.renamed', 'plugin.updated'],
        signal,
      })) {
        if (signal.aborted || !isCurrentHostWatch(state, attempt)) return
        if (event.type === 'session.deleted' || event.type === 'session.renamed') {
          publish({type: 'sessions-changed', sessionId: event.data.sessionID})
          continue
        }
        if (event.type === 'server.connected') {
          if (retries > 1) log.info({message: '[plugin] plugin watch reconnected', retries})
          retries = 0
          publish({type: 'sessions-changed', sessionId: undefined})
        }
        publish({type: 'plugin-list-changed'})
        dispatch({type: 'relist.requested', watchAttempt: attempt, quitting: false})
      }
    } catch (error) {
      failure = error
    }
    if (signal.aborted) return
    if (!retries) log.warn({message: '[plugin] plugin watch ended, retrying', attempt, error: failure})
    retries++
    dispatch({type: 'watch.ended', attempt, quitting: false})
  }

  async function listPlugins(attempt: number, timeoutMs: number, controller: AbortController) {
    const {signal} = controller
    schedule({type: 'list.timed-out', attempt, quitting: false}, timeoutMs, signal)
    try {
      const result = await readListing(signal)
      if (!signal.aborted) dispatch({type: 'list.succeeded', attempt, listing: result, quitting: false})
    } catch (cause) {
      if (!signal.aborted) dispatch({type: 'list.failed', attempt, cause, quitting: false})
    } finally {
      controller.abort()
    }
  }

  async function readListing(signal: AbortSignal): Promise<Listing> {
    const {data: listed} = await input.client.plugin.list(undefined, {signal})
    signal.throwIfAborted()
    const shipped = listed.filter(shipsPluginExperimental)
    const builtinOptions = new Map<string, PluginOptions>()
    const builtinsListed = new Set<string>()
    for (const plugin of listed) {
      if (plugin.source.type !== 'builtin' || plugin.id === undefined) continue
      builtinsListed.add(plugin.id)
      if (plugin.options === undefined) continue
      const options = BuiltinOptionsSchema.safeParse(plugin.options)
      if (options.success) builtinOptions.set(plugin.id, options.data)
      else log.warn({message: '[plugin] ignored invalid built-in options', pluginId: plugin.id, error: options.error})
    }
    const reserved = ReservedSchema.safeParse(
      shipped.flatMap((plugin) => (pluginIdAvailable(plugin.id, input.builtins) ? [] : [plugin.id])),
    )
    if (!reserved.success) throw widgetPluginErrors.EXPERIMENTALS_NOT_LISTED(causeFrom(reserved.error))
    const unreadable = new Map<string, string>()
    const read = await Promise.all(
      shipped
        .filter((plugin) => !reserved.data.includes(plugin.id))
        .map((plugin) => readPlugin(plugin.id, unreadable, signal)),
    )
    return {
      plugins: new Map(read.flatMap((entry) => (entry ? [entry] : []))),
      reserved: reserved.data,
      server: new Set(shipped.flatMap((plugin) => (plugin.features.server ? [plugin.id] : []))),
      unreadable,
      builtinOptions,
      builtinsListed,
    }
  }

  async function readPlugin(
    pluginId: string,
    unreadable: Map<string, string>,
    signal: AbortSignal,
  ): Promise<[string, BridgePluginExperimental] | undefined> {
    const previous = plugins.get(pluginId)
    try {
      const {data} = await minDelay(input.client.plugin.experimental({id: pluginId}, {signal}))
      signal.throwIfAborted()
      const bundle = PluginExperimentalSchema.safeParse({...data, id: pluginId})
      if (!bundle.success)
        throw widgetPluginErrors.BUNDLE_NOT_PLUGIN({problem: bundle.error.message, ...causeFrom(bundle.error)})
      finishFailures(pluginId)
      return [pluginId, previous?.revision === bundle.data.revision ? previous : bundle.data]
    } catch (error) {
      if (signal.aborted) throw error
      recordFailure(error, pluginId)
      if (previous) return [pluginId, previous]
      unreadable.set(pluginId, error instanceof Error ? error.message : String(error))
      return undefined
    }
  }

  function applyPlugins({plugins: listed, ...next}: Listing) {
    const removed = [...plugins.keys()].filter((pluginId) => !listed.has(pluginId))
    const changes = [...listed].filter(([pluginId, plugin]) => plugins.get(pluginId) !== plugin)
    const previous = inventory
    inventory = next
    for (const pluginId of failures.keys()) {
      if (pluginId !== undefined && !listed.has(pluginId) && !next.unreadable.has(pluginId)) finishFailures(pluginId)
    }
    if (
      removed.length === 0 &&
      changes.length === 0 &&
      isEqual(next.reserved, previous.reserved) &&
      isEqual(next.server, previous.server) &&
      isEqual(next.unreadable, previous.unreadable) &&
      isEqual(next.builtinsListed, previous.builtinsListed)
    )
      return
    removed.forEach((pluginId) => plugins.delete(pluginId))
    changes.forEach(([pluginId, plugin]) => plugins.set(pluginId, plugin))
    changed()
    publish({type: 'pluginExperimentals', ...pluginExperimentals()})
  }

  const firstListed = once((failed: boolean) => {
    firstListing.resolve()
    if (failed) publish({type: 'pluginExperimentals', ...pluginExperimentals()})
  })

  const pluginExperimentals = (): BridgePluginExperimentals => ({
    plugins: [...plugins.values()],
    reserved: inventory.reserved,
  })

  const enabled = (pluginId: string) => pluginEnabled({id: pluginId, builtin: local.includes(pluginId)}, rows ?? [])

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

  function publish(signal: BundleSignal) {
    const snapshot = [...listeners]
    for (const listener of snapshot) {
      if (!listeners.has(listener)) continue
      try {
        listener(signal)
      } catch (error) {
        log.error({message: '[plugin] a plugin source listener failed', error})
      }
    }
  }

  function listen(listener: (signal: BundleSignal) => void) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }

  function changed() {
    if (rows !== undefined) publish({type: 'installed', list: installed()})
  }

  async function setEnabled(pluginId: string, value: boolean) {
    if (!known(pluginId)) throw widgetPluginErrors.NOT_FOUND()
    await loaded.promise
    if (state.status === 'stopped') throw widgetPluginErrors.SOURCE_DISPOSED()
    const previous = rows
    rows = uniqBy([{id: pluginId, enabled: value}, ...(previous ?? [])], (row) => row.id)
    changed()
    try {
      await enableStore.setEnabled(pluginId, value)
    } catch (error) {
      log.error({message: '[plugin] reverted the plugin enable state', pluginId, error})
      rows = previous
      changed()
      throw error
    }
  }

  firstListing.promise.catch(noop)
  loaded.promise.catch((error: unknown) =>
    log.warn({message: 'the stored plugin enable state did not load', action: 'plugin', error}),
  )
  dispatch({type: 'started', endpoint: endpointFor(untrack(input.apiBase)), quitting: false})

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
      initial: following() ? loaded.promise : Promise.resolve(undefined),
      async list() {
        if (following()) await loaded.promise
        if (state.status === 'stopped') throw widgetPluginErrors.SOURCE_DISPOSED()
        return installed()
      },
      on: (listener) =>
        listen((signal) => {
          if (signal.type === 'installed') listener(signal)
        }),
      enable: (pluginId) => setEnabled(pluginId, true),
      disable: (pluginId) => setEnabled(pluginId, false),
      async reload(pluginId) {
        if (!known(pluginId)) throw widgetPluginErrors.NOT_FOUND()
        changed()
      },
    },
    dispose() {
      listeners.clear()
      for (const pluginId of failures.keys()) finishFailures(pluginId)
      dispatch({type: 'stopped'})
      loaded.reject(widgetPluginErrors.SOURCE_DISPOSED())
      firstListing.reject(widgetPluginErrors.TRUST_ENDED_BEFORE_LISTING())
    },
  }
}
