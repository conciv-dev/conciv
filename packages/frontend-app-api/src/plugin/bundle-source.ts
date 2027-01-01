import {z} from 'zod'
import {createManager} from './manager'
import type {ConcivClient} from '@conciv/client'
import type {EngineConnection} from '@conciv/client'
import type {PluginExperimentalSource} from './plugins'
import {type Accessor, observable, untrack} from 'solid-js'
import {causeFrom, widgetPluginErrors} from '@conciv/errors'
import {type Entry, Scope, useLog} from '@conciv/frontend-plugin-api/host'
import {delay, isEqual, noop, once, attempt as tryLog, uniqBy} from 'es-toolkit'
import {MIN_DELAY, minDelay, type PluginOptions} from '@conciv/frontend-plugin-api'
import type {BridgePluginExperimental, BridgePluginExperimentals, InstalledSource} from './startup'
import {type EnableState, type Installed, pluginEnabled, pluginIdAvailable, shipsPluginExperimental} from './installed'
import {
  createHostState,
  type HostCommand,
  type HostEndpoint,
  type HostEvent,
  isCurrentHostWatch,
  sameFailure,
  transitionHost,
} from './host-machine'

const SCOPE_CLOSE_MS = 3_000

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

type Fork = 'credentials' | 'reachability' | 'watch' | 'listing'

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

function emptyInventory(): Inventory {
  return {reserved: [], server: new Set(), unreadable: new Map(), builtinOptions: new Map()}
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
  const failures = new Map<string, {cause: unknown; count: number}>()
  const machine = {state: createHostState()}
  const scope = Scope.make('plugin-host', {timeout: SCOPE_CLOSE_MS})
  const forks = new Map<Fork, Scope>()

  const current: {rows: readonly EnableState[] | undefined; inventory: Inventory} = {
    rows: undefined,
    inventory: emptyInventory(),
  }

  const following = () => machine.state.status === 'following' && machine.state.endpoint !== undefined

  function fork(name: Fork) {
    stop(name)
    const forked = scope.fork(name)
    forks.set(name, forked)

    return forked
  }

  function stop(name: Fork) {
    const forked = forks.get(name)
    forks.delete(name)
    void forked?.close()
  }

  function dispatch(event: HostEvent<Listing>) {
    events.push(event)
    if (events.length > 1) return
    try {
      while (events.length > 0) {
        const pending = events[0]
        if (pending === undefined) break
        const next = transitionHost(machine.state, pending)
        machine.state = next.state
        for (const command of next.commands) {
          try {
            perform(command)
          } catch (error) {
            tryLog(() => log.error({message: '[plugin] plugin host command failed', command: command.type, error}))
          }
        }
        events.shift()
      }
    } finally {
      events.length = 0
    }
  }

  function recordFailure(error: unknown, pluginId: string) {
    const previous = failures.get(pluginId)
    if (previous && sameFailure(previous.cause, error)) {
      previous.count++
      return
    }
    finishFailures(pluginId)
    failures.set(pluginId, {cause: error, count: 1})
    tryLog(() => log.error({message: '[plugin] plugin bundle read failed', pluginId, error}))
  }

  function finishFailures(pluginId: string) {
    const count = failures.get(pluginId)?.count
    failures.delete(pluginId)
    if (count && count > 1) tryLog(() => log.warn({message: '[plugin] repeated plugin read failures', pluginId, count}))
  }

  function schedule(event: HostEvent<Listing>, delayMs: number, signal: AbortSignal) {
    void delay(delayMs, {signal}).then(() => dispatch(event), noop)
  }

  function guardSubscriber<T>(signal: AbortSignal, receive: (value: T) => void) {
    return (value: T) => {
      if (signal.aborted) return
      try {
        receive(value)
      } catch (error) {
        tryLog(() => log.error({message: '[plugin] plugin host subscription failed', error}))
      }
    }
  }

  function perform(command: HostCommand<Listing>) {
    switch (command.type) {
      case 'subscribe-credentials': {
        const credentials = fork('credentials')
        const addresses = observable(input.apiBase).subscribe(guardSubscriber(credentials.signal, followEndpoint))
        const unsubscribeAddresses = () => addresses.unsubscribe()
        credentials.addFinalizer(unsubscribeAddresses)
        return
      }
      case 'unsubscribe-credentials':
        stop('credentials')
        stop('reachability')
        return
      case 'start-watch': {
        const {signal} = fork('watch')
        void enableStore
          .follow(signal, (next) => {
            const before = current.rows === undefined ? [] : installed()
            current.rows = next
            if (!isEqual(before, installed())) changed()
            loaded.resolve(next)
          })
          .catch((error: unknown) => {
            if (signal.aborted) return
            loaded.reject(error)
            tryLog(() => log.error({message: 'following the plugin enable state failed', action: 'plugins', error}))
          })
        void watchPlugins(command.attempt, signal)
        return
      }
      case 'schedule-watch-retry': {
        const watch = forks.get('watch')
        if (watch)
          schedule({type: 'watch.retry-due', attempt: command.attempt, quitting: false}, command.delayMs, watch.signal)
        return
      }
      case 'cancel-watch':
        stop('watch')
        return
      case 'start-list':
        void listPlugins(command.attempt, command.timeoutMs, fork('listing'))
        return
      case 'cancel-list':
        stop('listing')
        return
      case 'apply-listing':
        applyPlugins(command.listing)
        return
      case 'release-first-listing':
        firstListed(command.failed)
        return
      case 'log-list-error':
        tryLog(() => log.error({message: '[plugin] plugin listing failed', error: command.cause}))
        return
      case 'log-repeated-list-failures':
        tryLog(() => log.warn({message: '[plugin] repeated plugin listing failures', count: command.failures}))
        return
      case 'log-watch-retry':
        tryLog(() =>
          log.debug({message: '[plugin] plugin watch failed', attempt: command.attempt, error: command.cause}),
        )
        return
      case 'log-watch-reconnected':
        tryLog(() => log.debug({message: '[plugin] plugin watch reconnected', retries: command.retries}))
        return
    }
  }

  function followEndpoint(url: string) {
    stop('reachability')
    const endpoint = endpointFor(url)
    const state = machine.state
    if (state.status !== 'following') return
    if (state.endpoint?.url !== endpoint?.url) dispatch({type: 'endpoint.changed', endpoint, quitting: false})
    if (!endpoint) return
    const reachability = fork('reachability')
    const unsubscribe = input.connection()?.subscribeReachability(
      guardSubscriber(reachability.signal, (reachable) => {
        dispatch({type: 'endpoint.changed', endpoint: reachable ? endpoint : undefined, quitting: false})
      }),
    )
    if (unsubscribe) reachability.addFinalizer(unsubscribe)
  }

  async function watchPlugins(attempt: number, signal: AbortSignal) {
    const cause = await streamPlugins(attempt, signal)
    if (signal.aborted) return
    dispatch({type: 'watch.ended', attempt, cause, quitting: false})
  }

  async function streamPlugins(attempt: number, signal: AbortSignal): Promise<unknown> {
    try {
      for await (const event of input.client.event.subscribe({
        types: ['session.deleted', 'session.renamed', 'plugin.updated'],
        signal,
      })) {
        if (signal.aborted || !isCurrentHostWatch(machine.state, attempt)) return undefined
        if (event.type === 'session.deleted' || event.type === 'session.renamed') {
          publish({type: 'sessions-changed', sessionId: event.data.sessionID})
          continue
        }
        if (event.type === 'server.connected') {
          dispatch({type: 'watch.connected', attempt, quitting: false})
          publish({type: 'sessions-changed', sessionId: undefined})
        }
        publish({type: 'plugin-list-changed'})
        dispatch({type: 'relist.requested', watchAttempt: attempt, quitting: false})
      }
    } catch (error) {
      return error
    }

    return undefined
  }

  async function listPlugins(attempt: number, timeoutMs: number, listing: Scope) {
    const {signal} = listing
    try {
      schedule({type: 'list.timed-out', attempt, quitting: false}, timeoutMs, signal)
      const result = await readListing(signal)
      if (!signal.aborted) dispatch({type: 'list.succeeded', attempt, listing: result, quitting: false})
    } catch (cause) {
      if (!signal.aborted) dispatch({type: 'list.failed', attempt, cause, quitting: false})
    } finally {
      if (forks.get('listing') === listing) stop('listing')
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
    }
    const reserved = ReservedSchema.safeParse(
      shipped.flatMap((plugin) => (pluginIdAvailable(plugin.id, input.builtins) ? [] : [plugin.id])),
    )
    if (!reserved.success) throw widgetPluginErrors.EXPERIMENTALS_NOT_LISTED(causeFrom(reserved.error))
    const candidates = shipped.filter((plugin) => !reserved.data.includes(plugin.id))
    const ids = new Set(candidates.map((plugin) => plugin.id))
    for (const pluginId of failures.keys()) {
      if (!ids.has(pluginId)) finishFailures(pluginId)
    }
    const unreadable = new Map<string, string>()
    const read = await Promise.all(candidates.map((plugin) => readPlugin(plugin.id, unreadable, signal)))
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
      const {data} = await minDelay(input.client.plugin.experimental({id: pluginId}, {signal}), {...MIN_DELAY, signal})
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
    const previous = current.inventory
    current.inventory = next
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
    reserved: current.inventory.reserved,
  })

  const enabled = (pluginId: string) =>
    pluginEnabled({id: pluginId, builtin: local.includes(pluginId)}, current.rows ?? [])

  const known = (pluginId: string) => local.includes(pluginId) || plugins.has(pluginId)

  const installed = (): readonly Installed[] => [
    ...local.map((pluginId) => ({
      id: pluginId,
      builtin: true,
      enabled: enabled(pluginId),
      ...(input.serverBuiltins.includes(pluginId) && current.inventory.builtinsListed
        ? {server: current.inventory.builtinsListed.has(pluginId)}
        : {}),
    })),
    ...[...plugins.keys()].map((pluginId) => ({
      id: pluginId,
      builtin: false,
      enabled: enabled(pluginId),
      server: current.inventory.server.has(pluginId),
    })),
    ...[...current.inventory.unreadable].map(([pluginId, error]) => ({
      id: pluginId,
      builtin: false,
      enabled: enabled(pluginId),
      server: current.inventory.server.has(pluginId),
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
        tryLog(() => log.error({message: '[plugin] a plugin source listener failed', error}))
      }
    }
  }

  function listen(listener: (signal: BundleSignal) => void) {
    if (scope.signal.aborted || machine.state.status === 'stopped') return noop
    listeners.add(listener)
    return () => listeners.delete(listener)
  }

  function changed() {
    if (current.rows !== undefined) publish({type: 'installed', list: installed()})
  }

  async function setEnabled(pluginId: string, value: boolean) {
    if (!known(pluginId)) throw widgetPluginErrors.NOT_FOUND()
    await loaded.promise
    if (machine.state.status === 'stopped') throw widgetPluginErrors.SOURCE_DISPOSED()
    const previous = current.rows
    const next = {id: pluginId, enabled: value}
    current.rows = uniqBy([next, ...(previous ?? [])], (row) => row.id)
    changed()
    if (scope.signal.aborted) throw widgetPluginErrors.SOURCE_DISPOSED()
    try {
      await enableStore.setEnabled(next, scope.signal)
    } catch (error) {
      if (scope.signal.aborted) throw error
      current.rows = previous
      changed()
      throw error
    }
  }

  firstListing.promise.catch(noop)
  loaded.promise.catch((error: unknown) =>
    tryLog(() => log.warn({message: 'the stored plugin enable state did not load', action: 'plugin', error})),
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
    builtinOptions: (pluginId) => current.inventory.builtinOptions.get(pluginId),
    manager: {
      initial: following() ? loaded.promise : Promise.resolve(undefined),
      async list() {
        if (following()) await loaded.promise
        if (machine.state.status === 'stopped') throw widgetPluginErrors.SOURCE_DISPOSED()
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
      dispatch({type: 'stopped'})
      loaded.reject(widgetPluginErrors.SOURCE_DISPOSED())
      firstListing.reject(widgetPluginErrors.TRUST_ENDED_BEFORE_LISTING())
      void scope.close()
      plugins.clear()
      current.rows = undefined
      current.inventory = emptyInventory()
      for (const pluginId of failures.keys()) finishFailures(pluginId)
    },
  }
}
