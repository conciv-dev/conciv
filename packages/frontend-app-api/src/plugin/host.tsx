import {abort} from './abort'
import {useDialog} from './dialog-stack'
import {PluginArea} from './plugin-area'
import {createStore} from 'solid-js/store'
import {PluginLoader} from './plugin-loader'
import {widgetPluginErrors} from '@conciv/errors'
import {useIconRegistry} from '@conciv/ui-kit-chat'
import {createInstanceClient} from './instance-client'
import {assertStoreDefinition} from '../persistence/schema'
import {createSimpleContext} from '@internal/frontend-utils'
import {type ConcivClient, QueryClient} from '@conciv/client'
import {createStartupGate, type InstalledSource} from './startup'
import {selectDisabled, selectHostReady, selectInstalled, selectServersReady} from './machine'
import {createSessionStore, loadedHandle, type StoreLoads, storeName, whenLoaded} from './stores'
import {PluginAlertDialog, PluginConfirmDialog, PluginPromptDialog, PluginSelectDialog} from './dialogs'
import {
  createPluginDialogState,
  type PluginDialogEffect,
  type PluginDialogEvent,
  transitionPluginDialog,
} from './dialog-machine'
import {
  createPluginQuery,
  type Entry,
  LifetimeContext,
  liveAccessor,
  PluginContext,
  useLog,
} from '@conciv/frontend-plugin-api/host'
import {
  type Accessor,
  batch,
  catchError,
  createMemo,
  createRenderEffect,
  createRoot,
  createSignal,
  ErrorBoundary,
  getOwner,
  type JSX,
  onCleanup,
  onMount,
  type Owner,
  runWithOwner,
  Suspense,
  untrack,
  useContext,
} from 'solid-js'
import {
  createPluginHostState,
  type PluginHostEffect,
  type PluginHostEvent,
  selectPluginDefinitions,
  selectPluginFailure,
  selectPluginInstance,
  selectPluginInstances,
  selectPluginSettled,
  selectPluginStatus,
  transitionPluginHost,
} from './instance-machine'
import {
  type BaseContext,
  type Cleanup,
  type Context,
  type Contract,
  type DialogHandle,
  type Dialogs,
  type Link,
  LinkHandler,
  type Links,
  type Live,
  type Persisted,
  type PluginIconName,
  type PluginOptions,
  type Registry,
  type SelectOptions,
  type SessionRef,
  type SetupContext,
  type Token,
  type TokenValue,
} from '@conciv/frontend-plugin-api'

type Contribution = {key: string; registry: string; plugin: string; value: Accessor<unknown>}

export type Item<T> = {readonly key: string; readonly plugin: string; readonly value: T}

type InstanceContext = SetupContext<Entry>

type Instance = {
  definition: Entry
  context: InstanceContext
  session: ReturnType<typeof createInstanceClient>['session']
  root: Owner | null
  dispose: () => Promise<void>
  own(fn: Cleanup): Cleanup
  prepare(): Promise<readonly void[]>
  preload(session: SessionRef): void
}

export type PluginInput = {readonly options: PluginOptions; readonly client: () => ConcivClient | undefined}

type HostApis = Omit<Context, keyof BaseContext | 'provide' | 'use'>

type HostApiFactory<T> = (
  plugin: string,
  owner: Owner | null,
  context: Context,
  register: (fn: Cleanup) => Cleanup,
  builtin: boolean,
) => T

export type HostApiFactories = {
  readonly [K in Exclude<keyof HostApis, 'links' | 'dialogs'>]: HostApiFactory<HostApis[K]>
}

type Absent = Exclude<Live<never>, {readonly status: 'active'}>

type HostState = {
  entries: Record<string, Contribution[] | undefined>
  contracts: Record<string, number | undefined>
}

const activationTimeout = 30_000

type Stores = Record<
  string,
  Persisted<object, object> | ((session: SessionRef) => Persisted<object, object | undefined>)
>

function createOnFirstRead<T>(create: <K extends keyof T>(name: K) => T[K]) {
  const created: {-readonly [K in keyof T]?: {readonly value: T[K]}} = {}

  return <K extends keyof T>(name: K): T[K] => {
    const existing = created[name]

    if (existing) return existing.value

    const made = {value: create(name)}

    created[name] = made

    return made.value
  }
}

function pluginIconName(id: string): PluginIconName
function pluginIconName(id: string): string {
  return id
}

const pending: Absent = {status: 'pending'}

const inactive = {
  disabled: {status: 'inactive', reason: 'disabled'},
  failed: {status: 'inactive', reason: 'failed'},
} as const satisfies Record<string, Absent>

type HostInput = {
  definitions: Accessor<readonly Entry[]>
  disabled?: Accessor<ReadonlySet<string>>
  installed?: InstalledSource
  builtins?: ReadonlySet<string>
  servers?: boolean
  apis: HostApiFactories
  storeLoads: StoreLoads
  whenMounted: (run: () => void) => () => void
  plugin?: (id: string) => PluginInput | undefined
  options?: (id: string) => PluginOptions | undefined
  unavailableClient: () => ConcivClient
  queryClient: QueryClient
}

export const {use: usePluginHost, provider: PluginHostProvider} = createSimpleContext({
  name: 'PluginHost',
  gate: false,
  init: createHost,
})

function createHost(input: HostInput) {
  const iconRegistry = useIconRegistry()
  const log = useLog()
  const owner = getOwner()
  const clearing = new Map<string, Promise<void>>()
  const provided = new Map<string, {live: Live<unknown> & {readonly status: 'active'}}>()
  const generations = new Map<string, number>()

  const [state, setState] = createStore<HostState>({entries: {}, contracts: {}})

  const [machine, setMachine] = createSignal(createPluginHostState<Instance>())
  const queue: PluginHostEvent<Instance>[] = []
  const timers = new Map<string, ReturnType<typeof setTimeout>>()

  const memos = new Map<string, Accessor<readonly Item<unknown>[]>>()
  const sequence = {value: 0}

  const providers = new Map<string, string | undefined>()

  const all = input.definitions

  const startup = createStartupGate({
    installed: input.installed,
    plugins: untrack(all).flatMap((definition) => (definition.windowEntry ? [definition.id] : [])),
    servers: input.servers ?? false,
  })

  const disabled = createMemo(
    () =>
      input.disabled?.() ??
      selectDisabled(
        startup.state(),
        all().map((definition) => definition.id),
        input.builtins ?? new Set<string>(),
      ),
    undefined,
    {equals: (a, b) => a === b || (!!a && !!b && a.size === b.size && [...a].every((id) => b.has(id)))},
  )

  const providerOf = (id: string) => {
    const current = providers.get(id)

    if (current) return current

    const definitions = all()

    const found = definitions.find((definition) => owns(definition.id, id))

    if (found) providers.set(id, found.id)

    return found?.id
  }

  const absent = (id: string): Absent => {
    const plugin = providerOf(id)

    if (!plugin) return inactive.disabled

    const status = selectPluginStatus(machine(), plugin)

    if (status === 'disabled') return inactive.disabled

    if (status === 'failed') return inactive.failed

    if (status === 'active') return inactive.disabled

    return pending
  }

  const contractLive = (token: Contract<unknown>): Live<unknown> => {
    void state.contracts[token.id]

    return provided.get(token.id)?.live ?? absent(token.id)
  }

  const rankPlugins = createMemo(() => {
    const ids = all().map((definition) => definition.id)

    return (plugin: string) => {
      const index = ids.indexOf(plugin)

      return index === -1 ? ids.length : index
    }
  })

  const createItems = (id: string) => {
    const cache = new Map<string, Item<unknown>>()

    const created = runWithOwner(owner, () =>
      createMemo(() => {
        const rank = rankPlugins()
        const ordered = (state.entries[id] ?? []).toSorted((a, b) => rank(a.plugin) - rank(b.plugin))
        const next = ordered.flatMap((entry) => {
          const value = entry.value()

          if (value === undefined) return []

          const previous = cache.get(entry.key)

          if (previous?.value === value) return [previous]

          const item = {key: entry.key, plugin: entry.plugin, value}

          cache.set(entry.key, item)

          return [item]
        })

        if (cache.size > next.length) {
          const live = new Set(next.map((item) => item.key))

          cache.forEach((_, key) => {
            if (!live.has(key)) cache.delete(key)
          })
        }

        return next
      }),
    )

    const memo = created ?? (() => [])

    memos.set(id, memo)

    return memo
  }

  const items = <T,>(registry: Registry<T>) => {
    const memo = memos.get(registry.id) ?? createItems(registry.id)

    return memo() as readonly Item<T>[]
  }

  const list = <T,>(registry: Registry<T>) => items(registry).map((item) => item.value)

  const pickLinkHandler = (link: Link) =>
    list(LinkHandler)
      .filter((item) => item.match(link))
      .reduce<LinkHandler | undefined>(
        (best, item) => (!best || (item.priority ?? 0) > (best.priority ?? 0) ? item : best),
        undefined,
      )

  const links: Links = {
    open(link) {
      const handler = untrack(() => pickLinkHandler(link))

      if (!handler) return false

      handler.open(link)

      return true
    },
    exists: (link) => untrack(() => pickLinkHandler(link)?.exists?.(link) ?? false),
  }

  const dialog = useDialog()

  const factories: {readonly [K in keyof HostApis]: HostApiFactory<HostApis[K]>} = {
    ...input.apis,
    links: () => links,
    dialogs: (plugin, _, context, register): Dialogs => {
      const open = (
        render: (dialog: DialogHandle) => JSX.Element,
        options?: {readonly replace?: boolean},
        ended?: () => void,
      ): DialogHandle => {
        const id = `plugin:${plugin}:${sequence.value++}`
        const opening = new AbortController()
        const edge = {state: createPluginDialogState(), cancel: () => {}, release: () => {}}
        const queue: PluginDialogEvent[] = []

        const dispatch = (event: PluginDialogEvent) => {
          queue.push(event)

          if (queue.length === 1) drain()
        }

        const drain = () => {
          const event = queue[0]

          if (!event) return

          const next = transitionPluginDialog(edge.state, event)

          edge.state = next.state
          next.effects.forEach(run)
          queue.shift()
          drain()
        }

        const handle = {close: () => dispatch({type: 'close'})}

        const run = (effect: PluginDialogEffect) => {
          if (effect.type === 'register') return void (edge.release = register(handle.close))

          if (effect.type === 'wait') return void (edge.cancel = input.whenMounted(() => dispatch({type: 'mounted'})))

          if (effect.type === 'cancel') return edge.cancel()

          if (effect.type === 'release') return void edge.release()

          if (effect.type === 'abort') return abort(opening)

          if (effect.type === 'close') return dialog.close(id)

          if (effect.type === 'ended') return ended?.()

          void dialog[options?.replace ? 'show' : 'push'](
            () => {
              onCleanup(() => dispatch({type: 'dismissed'}))

              return (
                <PluginArea plugin={plugin}>
                  <ErrorBoundary
                    fallback={(error) => {
                      onMount(() => {
                        handle.close()
                        fail(plugin, error)
                      })

                      return null
                    }}
                  >
                    <PluginContext.Provider value={context}>
                      <Suspense fallback={<PluginLoader />}>{untrack(() => render(handle))}</Suspense>
                    </PluginContext.Provider>
                  </ErrorBoundary>
                </PluginArea>
              )
            },
            () => dispatch({type: 'dismissed'}),
            id,
            AbortSignal.any([opening.signal, context.signal]),
          )
        }

        dispatch({type: 'open', aborted: context.signal.aborted})

        return handle
      }

      const ask = <T,>(fallback: T, content: (answer: (value: T) => void) => JSX.Element) =>
        new Promise<T>((resolve) => {
          open(
            (handle) =>
              content((value) => {
                resolve(value)
                handle.close()
              }),
            undefined,
            () => resolve(fallback),
          )
        })

      return {
        open: (render, options) => open(render, options),
        active: () => !!dialog.active,
        confirm: (options) => ask(false, (answer) => <PluginConfirmDialog options={options} done={answer} />),
        alert: (options) =>
          ask(undefined, (answer) => <PluginAlertDialog options={options} done={() => answer(undefined)} />),
        prompt: (options) =>
          ask<string | undefined>(undefined, (answer) => <PluginPromptDialog options={options} done={answer} />),
        select: <T,>(options: SelectOptions<T>) =>
          ask<T | undefined>(undefined, (answer) => <PluginSelectDialog options={options} done={answer} />),
      }
    },
  }

  const dispatch = (event: PluginHostEvent<Instance>) => {
    queue.push(event)

    if (queue.length === 1) untrack(drain)
  }

  const drain = () => {
    const event = queue[0]

    if (!event) return

    const next = transitionPluginHost(machine(), event)

    void Promise.try(() => setMachine(next.state)).catch((cause: unknown) =>
      log.error({message: 'the plugin host state update failed', action: 'plugin', error: cause}),
    )
    next.effects.forEach(
      (effect) => void Promise.try(() => run(effect)).catch((cause: unknown) => crashed(effect, cause)),
    )
    queue.shift()
    drain()
  }

  const crashed = (effect: PluginHostEffect<Instance>, cause: unknown) => {
    if ('attempt' in effect) return dispatch({type: 'failed', id: effect.id, attempt: effect.attempt, cause})

    log.error({
      message: 'a plugin host step failed',
      action: 'plugin',
      plugin: 'id' in effect ? effect.id : effect.instance.definition.id,
      error: cause,
    })
  }

  const run = (effect: PluginHostEffect<Instance>) => {
    if (effect.type === 'load')
      return void Promise.all([Promise.try(effect.load), clearing.get(effect.id)]).then(
        ([module]) => dispatch({type: 'loaded', id: effect.id, attempt: effect.attempt, setup: module.default}),
        (cause: unknown) => dispatch({type: 'failed', id: effect.id, attempt: effect.attempt, cause}),
      )

    if (effect.type === 'create')
      return void runWithOwner(owner, () =>
        createRoot((dispose) => {
          const root = getOwner()

          try {
            const instance = createInstance(effect.definition, dispose, root)

            if (root) root.context = {...root.context, [PluginContext.id]: instance.context}

            dispatch({type: 'created', id: effect.id, attempt: effect.attempt, instance, setup: effect.setup})
          } catch (cause) {
            dispose()
            dispatch({type: 'failed', id: effect.id, attempt: effect.attempt, cause})
          }
        }),
      )

    if (effect.type === 'prepare')
      return void Promise.try(effect.instance.prepare).then(
        () => dispatch({type: 'prepared', id: effect.id, attempt: effect.attempt}),
        (cause: unknown) => dispatch({type: 'failed', id: effect.id, attempt: effect.attempt, cause}),
      )

    if (effect.type === 'start') return runWithOwner(effect.instance.root, () => start(effect))

    if (effect.type === 'dispose') return effect.instance.dispose()

    if (effect.type === 'timer.start') {
      clearTimeout(timers.get(effect.id))
      timers.set(
        effect.id,
        setTimeout(() => dispatch({type: 'timeout', id: effect.id, attempt: effect.attempt}), activationTimeout),
      )

      return
    }

    if (effect.type === 'timer.stop') {
      clearTimeout(timers.get(effect.id))
      timers.delete(effect.id)

      return
    }

    if (effect.type === 'forget')
      return providers.forEach((plugin, token) => {
        if (plugin === effect.id) providers.delete(token)
      })

    log.error({message: 'plugin failed', action: 'plugin', plugin: effect.id, error: effect.cause})
  }

  const start = (effect: Extract<PluginHostEffect<Instance>, {type: 'start'}>) => {
    const failed = (cause: unknown) => dispatch({type: 'failed', id: effect.id, attempt: effect.attempt, cause})
    const sync = {running: true}
    const setup = effect.setup as (ctx: InstanceContext) => Cleanup | void

    catchError(
      () =>
        untrack(() => {
          const returned = setup(effect.instance.context)

          if (typeof returned === 'function') return void effect.instance.own(returned)

          if (!isPromiseLike(returned)) return

          void Promise.resolve(returned).catch((cause: unknown) =>
            log.error({message: 'the window setup failed', action: 'plugin', plugin: effect.id, error: cause}),
          )
          throw widgetPluginErrors.SETUP_NOT_SYNCHRONOUS()
        }),
      (cause) => (sync.running ? failed(cause) : queueMicrotask(() => failed(cause))),
    )

    sync.running = false
    dispatch({type: 'started', id: effect.id, attempt: effect.attempt})
  }

  const createInstance = (definition: Entry, dispose: () => void, root: Owner | null): Instance => {
    const plugin = definition.id
    const controller = new AbortController()
    const bound = createInstanceClient(plugin, controller.signal)
    const queries = createPluginCache(input.queryClient)
    const cleanups = new Set<Cleanup>()
    const scopes = new WeakMap<Owner, Set<Cleanup>>()

    const release = (fn: Cleanup) =>
      void Promise.try(fn).catch((cause: unknown) =>
        log.error({message: 'a plugin cleanup failed', action: 'plugin', plugin, error: cause}),
      )

    const own = (fn: Cleanup, scoped?: Set<Cleanup>): Cleanup => {
      if (controller.signal.aborted) {
        release(fn)

        return () => {}
      }

      const cleanup = () => {
        if (!cleanups.delete(cleanup)) return
        scoped?.delete(cleanup)
        return fn()
      }

      cleanups.add(cleanup)
      scoped?.add(cleanup)

      return cleanup
    }

    const late = () => controller.signal.aborted || !!useContext(LifetimeContext)?.ended

    const scopeCleanups = (scope: Owner) => {
      const existing = scopes.get(scope)
      if (existing) return existing

      const pending = new Set<Cleanup>()
      scopes.set(scope, pending)
      onCleanup(() => {
        scopes.delete(scope)
        Array.from(pending).toReversed().forEach(release)
      })
      return pending
    }

    const register = (fn: Cleanup): Cleanup => {
      if (late()) {
        release(fn)

        return () => {}
      }

      const scope = getOwner()

      return own(fn, scope && scope !== root ? scopeCleanups(scope) : undefined)
    }

    const lives = new Map<string, Accessor<Live<unknown>>>()

    function liveOf<T extends Token>(token: T): Accessor<Live<TokenValue<T>>>
    function liveOf(token: Token): Accessor<Live<unknown>> {
      const existing = lives.get(token.id)

      if (existing) return existing

      const read = liveAccessor(() => contractLive(token))

      lives.set(token.id, read)

      return read
    }

    const stores: Stores = {}

    const declared = Object.entries(definition.icons ?? {}).map(([name, source]) => ({
      name,
      id: `${plugin}:${name}`,
      source,
    }))

    const icons = Object.fromEntries(declared.map((icon) => [icon.name, pluginIconName(icon.id)]))

    own(iconRegistry.registerIcons(Object.fromEntries(declared.map((icon) => [icon.id, icon.source]))))

    const experimental = input.plugin?.(plugin)

    const apis: typeof factories = {
      ...factories,
      sessions: (...args) => bound.sessions(factories.sessions(...args)),
      servers: (...args) => bound.servers(factories.servers(...args)),
      tabs: (...args) => bound.tabs(factories.tabs(...args)),
    }
    const api = createOnFirstRead<HostApis>((name) => apis[name](plugin, root, context, register, !experimental))

    const context: InstanceContext = {
      id: plugin,
      query: createPluginQuery(plugin, queries),
      get options() {
        return experimental?.options ?? input.options?.(plugin) ?? {}
      },
      get client() {
        return bound.client(experimental?.client() ?? input.unavailableClient())
      },
      signal: controller.signal,
      log,
      add<T>(registry: Registry<T>, item: T | (() => T | undefined)) {
        if (late()) return () => {}

        const read =
          typeof item === 'function'
            ? runWithOwner(getOwner() ?? root, () => createMemo(item as () => T | undefined))
            : () => item

        const key = `${plugin}/${++sequence.value}`

        setState('entries', registry.id, (entries = []) => [
          ...entries,
          {key, registry: registry.id, plugin, value: read ?? (() => undefined)},
        ])

        return register(() =>
          setState('entries', registry.id, (entries = []) => entries.filter((entry) => entry.key !== key)),
        )
      },
      list,
      provide<T>(token: Contract<T>, impl: T) {
        if (!owns(plugin, token.id)) throw widgetPluginErrors.FOREIGN_CONTRACT({plugin, contract: token.id})

        if (late()) return () => {}

        const generation = (generations.get(token.id) ?? 0) + 1

        generations.set(token.id, generation)

        const entry = {live: {status: 'active', value: impl, generation} as const}

        provided.set(token.id, entry)
        setState('contracts', token.id, (version = 0) => version + 1)

        return register(() => {
          if (provided.get(token.id) !== entry) return

          provided.delete(token.id)
          setState('contracts', token.id, (version = 0) => version + 1)
        })
      },
      use: liveOf,
      stores,
      icons,
      get layout() {
        return api('layout')
      },
      get sessions() {
        return api('sessions')
      },
      get screen() {
        return api('screen')
      },
      get storage() {
        return api('storage')
      },
      get system() {
        return api('system')
      },
      get desktop() {
        return api('desktop')
      },
      get dialogs() {
        return api('dialogs')
      },
      get toast() {
        return api('toast')
      },
      get tabs() {
        return api('tabs')
      },
      get attention() {
        return api('attention')
      },
      get commands() {
        return api('commands')
      },
      get links() {
        return api('links')
      },
      get ui() {
        return api('ui')
      },
      get app() {
        return api('app')
      },
      get appearance() {
        return api('appearance')
      },
      get overlay() {
        return api('overlay')
      },
      get router() {
        return api('router')
      },
      get keybinds() {
        return api('keybinds')
      },
      get servers() {
        return api('servers')
      },
      get browserTab() {
        return api('browserTab')
      },
    }

    const sessions: ReturnType<typeof createSessionStore<object>>[] = []

    return {
      definition,
      context,
      session: bound.session,
      root,
      own,
      prepare() {
        const storage = context.storage

        const loaded = windowStores(definition).flatMap(([name, declaration]) => {
          assertStoreDefinition(storeName(plugin, name), declaration.schema, declaration.initial, declaration.encode)
          const options = {
            schema: declaration.schema,
            initial: declaration.initial,
            from: declaration.from,
            encode: declaration.encode,
          }

          if (declaration.scope === 'global' || declaration.scope === 'project') {
            const handle = storage.store(name, {...options, scope: declaration.scope})

            stores[name] = loadedHandle(handle, declaration.initial)

            return [whenLoaded(handle, input.storeLoads)]
          }

          const store = createSessionStore({
            open: (session) => storage.store(name, {...options, scope: {session}}),
            owner: root,
            sessions: context.sessions,
            loads: input.storeLoads,
          })

          stores[name] = store.get
          sessions.push(store)

          return []
        })

        if (sessions.length > 0) own(() => sessions.forEach((store) => store.dispose()))

        return Promise.all(loaded)
      },
      preload: (session) => sessions.forEach((store) => store.get(session)),
      dispose() {
        abort(controller)
        batch(() => {
          Array.from(cleanups).toReversed().forEach(release)
          cleanups.clear()
          Object.entries(state.entries).forEach(([registry, entries]) => {
            if (!entries?.some((entry) => entry.plugin === plugin)) return

            setState('entries', registry, (list = []) => list.filter((entry) => entry.plugin !== plugin))
          })
        })
        release(dispose)
        const cleared = clearPluginQueries(queries, plugin)
        clearing.set(plugin, cleared)
        return cleared.finally(() => clearing.delete(plugin))
      },
    }
  }

  const fail = (id: string, cause: unknown) => dispatch({type: 'render.failed', id, cause})

  createMemo(() => dispatch({type: 'reconcile', definitions: all(), disabled: disabled()}))

  createRenderEffect(() => {
    const gate = startup.state()

    if (gate.status !== 'activating') return

    const current = machine()

    gate.pending.forEach((id) => {
      if (selectPluginSettled(current, id)) startup.dispatch({type: 'plugin.settled', id})
    })
  })

  onCleanup(() => dispatch({type: 'disposed'}))

  return {
    state,
    ready: createMemo(() => selectHostReady(startup.state())),
    serversReady: createMemo(() => selectServersReady(startup.state())),
    installed: createMemo(() => selectInstalled(startup.state())),
    gate: startup.dispatch,
    list,
    items,
    links,
    definitions: () => selectPluginDefinitions(machine(), all()),
    status: (id: string) => selectPluginStatus(machine(), id),
    failure: (id: string) => selectPluginFailure(machine(), id),
    context: (id: string): Context | undefined => selectPluginInstance(machine(), id)?.context,
    session: <T extends SessionRef>(plugin: string, session: T | undefined) =>
      selectPluginInstance(machine(), plugin)?.session(session),
    fail,
    preload(session: SessionRef) {
      selectPluginInstances(untrack(machine)).forEach((instance) => instance.preload(session))
    },
    reload: (id: string, next?: Entry) => dispatch({type: 'reload', id, next}),
  }
}

function createPluginCache(parent: QueryClient) {
  const client = new QueryClient({defaultOptions: parent.getDefaultOptions()})
  client.mount()
  onCleanup(() => {
    client.unmount()
    for (const mutation of client.getMutationCache().getAll()) mutation.destroy()
    client.getMutationCache().clear()
  })
  return client
}

async function clearPluginQueries(client: QueryClient, plugin: string) {
  const cache = client.getQueryCache()
  const queries = cache.findAll({queryKey: ['plugin', {pluginId: plugin}]})

  await Promise.all(queries.map((query) => query.cancel({silent: true})))
  for (const query of queries) cache.remove(query)
}

function windowStores(definition: Entry) {
  return Object.entries(definition.stores ?? {})
}

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return (
    (typeof value === 'object' || typeof value === 'function') &&
    value !== null &&
    'then' in value &&
    typeof value.then === 'function'
  )
}

function owns(plugin: string, id: string) {
  return id === plugin || id.startsWith(`${plugin}.`)
}
