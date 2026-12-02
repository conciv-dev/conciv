import {log} from 'evlog'
import {
  batch,
  createMemo,
  createRenderEffect,
  createSignal,
  from,
  getOwner,
  on,
  onCleanup,
  runWithOwner,
  untrack,
  type Accessor,
} from 'solid-js'
import {createStore, produce, type Store} from 'solid-js/store'
import {Effect, Fiber} from 'effect'
import {BrowserTabId} from '@conciv/protocol/schema/browser-tab'
import {BrowserTabUrl} from '@conciv/frontend-plugin-api/page'
import {openBrowserTab} from '../browser-tab/open-browser-tab'
import type {StandardSchemaV1} from '@standard-schema/spec'
import {createORPCClient} from '@orpc/client'
import {z} from 'zod'
import {useLocation, useParams, useRouteContext, useRouter, useRouterState, useSearch} from '@tanstack/solid-router'
import {formatForDisplay} from '@tanstack/solid-hotkeys'
import {useQuery} from '@conciv/client'
import type {EngineClient} from '@conciv/client'
import {writeClipboardText} from '@conciv/ui-kit-system'
import type {ComposerContextValue} from '@conciv/ui-kit-chat'
import {Conciv, type ClientConnectionStatus, type ConcivClient} from '@conciv/client'
import {AbsolutePath} from '@conciv/protocol/schema/schema'
import type {
  AppAddress,
  AttachedSession,
  Layout,
  MountedSession,
  NavigateOptions,
  PanelState,
  ServerRef,
  SessionRef,
  SessionScreen,
  ShellTab,
  Storage,
  StorageScope,
  StoreFrom,
  StoreOptions,
  Tabs,
  ToastOptions,
  ViewSearchOptions,
} from '@conciv/frontend-plugin-api'
import {Style} from '@conciv/frontend-plugin-api'
import {version as appVersion} from '../../../package.json' with {type: 'json'}
import {
  useActiveSession,
  useAnnounce,
  useApiBase,
  useAppData,
  useAttention,
  useAppQueryClient,
  useConnected,
  useGrabProvider,
  useHostTheme,
  useLiveSessions,
  useLocalPersistence,
  useRpc,
} from '../../app/context'
import {createMediaQuery, PHONE_MEDIA_QUERY} from '@internal/frontend-app-api/lib/media-query'
import {quickPaneIds, quickSearchFor} from '../../lib/quick-search'
import type {ComposerInputHandle} from '../../pane/composer-input-adapter'
import {appendDraft, settleKeptSave} from '../../pane/draft-storage'
import {engineOlderThanWidget, engineVersionQueryOptions} from '../../shell/engine-notice'
import {useNotices} from '../../shell/notice-context'
import type {NoticeTone} from '../../shell/notices'
import {Persist, persisted, removePersisted} from '@internal/frontend-app-api/persistence/storage'
import {createServerData} from './server-data'
import {
  createHostApiAttachState,
  selectAttachAttempt,
  selectAttached,
  selectDraining,
  transitionHostApiAttach,
  type HostApiAttachEvent,
} from './attach-machine'
import {usePluginHost, type HostApiFactories} from '@internal/frontend-app-api/plugin/host'
import {createLocatedWrites} from '@internal/frontend-app-api/plugin/located'
import {createMobileViews} from './mobile'
import {mountOverlay} from './overlay'
import {isPluginView, panelKey} from '@internal/frontend-app-api/plugin/panel-keys'
import type {Region} from '@internal/frontend-app-api/plugin/panels'
import {
  deferredHandle,
  globalStoreTarget,
  persistedHandle,
  projectStoreTarget,
  storeImports,
  storeName,
  type StoreLoads,
} from '@internal/frontend-app-api/plugin/stores'
import {ui} from '@internal/frontend-app-api/plugin/ui'
import {createViewSearch, type ViewSearchHost} from '@internal/frontend-app-api/plugin/view-search'
import {
  createViewPage,
  listPages,
  type ViewPageAddress,
  type ViewPageHost,
} from '@internal/frontend-app-api/plugin/view-page'
import {causeFrom, widgetPluginErrors} from '@conciv/errors'
import {APP_SEARCH_KEYS, readViewAddress} from '../../shell/view-address'

type Attached = {
  sessions: Accessor<readonly SessionRef[]>
  current: Accessor<MountedSession | undefined>
  attached: Accessor<AttachedSession | undefined>
  tabs: Omit<Tabs, 'move'>
  screen: Accessor<SessionScreen | undefined>
  layout: Pick<Layout, 'open' | 'close' | 'toggle' | 'hide' | 'state'> & {
    stored(plugin: string, session: SessionRef): readonly string[]
  }
  settings: (plugin: string, path?: string) => void
  draft: (plugin: string, input: Parameters<Layout['draft']>[0]) => void
  mode: Accessor<'light' | 'dark'>
  routing: Accessor<boolean>
  path: Accessor<string>
  viewSearch: (view: string) => ReturnType<ViewSearchHost['current']>
  showView: (view: string, next: Parameters<ViewSearchHost['show']>[0], options: ViewSearchOptions | undefined) => void
  viewMarked: (view: string, mark: string) => boolean
  viewPage: (view: string) => ReturnType<ViewPageHost['current']>
  showPage: (view: string, ...rest: Parameters<ViewPageHost['show']>) => void
  navigate: (plugin: string, to: AppAddress, options: NavigateOptions | undefined) => void
  back: () => void
  servers: Accessor<readonly string[]>
  server: (id: string) => ServerRef | undefined
  directory: string
}

export type ComposerBinding = {
  readonly composer: {readonly text: Accessor<string>; readonly setText: (value: string) => void} & Pick<
    ComposerContextValue,
    'items' | 'addItem' | 'updateItem' | 'removeItem'
  >
  readonly input: Accessor<ComposerInputHandle | undefined>
  readonly prompt: {readonly quotable: Accessor<boolean>; readonly focus: () => void; readonly focused: () => boolean}
}

type ComposerBinder = {
  readonly sessionId: Accessor<string>
  readonly bind: (binding: ComposerBinding) => () => void
  readonly bindDraft: (ready: Promise<unknown>) => void
}

const TOAST_TONE: Record<NonNullable<ToastOptions['variant']>, NoticeTone> = {
  default: 'info',
  success: 'success',
  error: 'danger',
  loading: 'info',
}

const HostSettingsTab = z.enum(['general', 'shortcuts', 'plugins', 'advanced'])

function markEntry(
  marks: Readonly<Record<string, string>> | undefined,
  view: string,
  options: ViewSearchOptions | undefined,
) {
  const kept = options?.replace ? marks : undefined

  if (options?.mark === undefined) return kept === undefined ? {} : {viewMarks: kept}

  return {viewMarks: {...kept, [view]: options.mark}}
}

function openInput(file: string, position: {line: number; column?: number} | undefined) {
  if (position === undefined) return {file}
  if (position.column === undefined) return {file, line: position.line}
  return {file, line: position.line, column: position.column}
}

export function createHostApis() {
  const rpc = useRpc()
  const storeLoads: StoreLoads = new WeakMap()
  const localPersistence = useLocalPersistence()
  const apiBase = useApiBase()
  const connected = useConnected()
  const notices = useNotices()
  const attention = useAttention()
  const announce = useAnnounce()
  const theme = useHostTheme()
  const systemDark = createMediaQuery('(prefers-color-scheme: dark)')
  const [attachState, setAttachState] = createSignal(createHostApiAttachState<Attached>())
  const attached = createMemo(() => selectAttached(attachState()))
  const memory = new Map<string, ReturnType<Storage['memory']>>()
  const pageLists = new Map<string, () => readonly string[]>()
  const current = () => attached()
  const located = createLocatedWrites()
  const appData = useAppData()
  const client = appData.client
  const data = createServerData(appData.utils)
  const unavailable = Conciv.make(
    createORPCClient<EngineClient>({call: () => Promise.reject(widgetPluginErrors.SERVER_UNAVAILABLE())}),
    {
      server: () => widgetPluginErrors.SERVER_UNAVAILABLE.message,
    },
  )

  const connection = useRouteContext({strict: false, select: (context) => context.connection})
  const engineVersion = useQuery(() => engineVersionQueryOptions(apiBase(), connection()?.(), connected()))
  const engineStream = from<ClientConnectionStatus>((set) => {
    set(client.connection.status())
    return client.connection.on(set)
  })

  const engine: ServerRef = {
    id: 'engine',
    name: 'conciv',
    get url() {
      return apiBase()
    },
    client,
    data,
    local: true,
    builtin: true,
    get compatible() {
      return !(engineVersion.isSuccess && engineOlderThanWidget(engineVersion.data))
    },
    get connected() {
      return engineStream() === 'connected'
    },
  }

  const dispatchAttach = (event: HostApiAttachEvent<Attached>) => {
    const next = transitionHostApiAttach(untrack(attachState), event)

    setAttachState(next.state)
    next.effects.forEach((effect) => {
      if (effect.type === 'schedule.drain') return queueMicrotask(() => drain(effect.attempt))

      if (effect.type === 'drop') return effect.items.forEach((item) => item.onDrop?.())

      void Promise.try(() => effect.run(effect.attached)).catch((cause: unknown) =>
        log.error({action: 'plugin', message: 'a drop effect failed', error: cause}),
      )
    })

    return next.queued
  }

  const drain = (attempt: number) =>
    batch(() => {
      while (selectDraining(untrack(attachState), attempt)) dispatchAttach({type: 'drain.next', attempt})
    })

  const write = (run: (value: Attached) => void, onDrop?: () => void) => {
    const id = dispatchAttach({type: 'write', run, onDrop})

    return () => {
      if (id !== undefined) dispatchAttach({type: 'cancel', id})
    }
  }

  if (getOwner()) onCleanup(() => dispatchAttach({type: 'disposed'}))

  const target = (
    plugin: string,
    key: string,
    scope: Exclude<StorageScope, 'global'>,
    from: StoreFrom | readonly StoreFrom[] | undefined,
    connected: Attached,
  ) => {
    const name = storeName(plugin, key)

    if (scope === 'project') return projectStoreTarget(plugin, key, from, connected.directory)

    if ('session' in scope) {
      const location = scope.session.location

      if (!location) throw widgetPluginErrors.SESSION_LOCATION_MISSING()

      return {...Persist.session(scope.session.id, name), copyFrom: storeImports(from)}
    }

    if (!connected.server(scope.server)) throw widgetPluginErrors.NAMED_SERVER_UNAVAILABLE({server: scope.server})

    return {...Persist.server(name), copyFrom: storeImports(from)}
  }

  const apis: HostApiFactories = {
    storage: (plugin, owner) => ({
      store<S extends StandardSchemaV1<unknown, object>>(key: string, options: StoreOptions<S>) {
        const open = (at: Parameters<typeof persisted>[0]) => {
          const pair = persisted(at, options.schema, options.initial, rpc, localPersistence, options.encode)

          return persistedHandle({store: pair[0], set: pair[1], init: pair[3].promise}, storeLoads)
        }

        const scope = options.scope

        return runWithOwner(getOwner() ?? owner, () => {
          if (!scope || scope === 'global') return open(globalStoreTarget(plugin, key, options.from))

          const scoped = (connected: Attached | undefined) =>
            connected && open(target(plugin, key, scope, options.from, connected))

          if (scope === 'project' || !('session' in scope))
            return deferredHandle(createMemo(on(attached, scoped)), storeLoads)

          const directory = createMemo(() => scope.session.location?.directory)

          return deferredHandle(
            createMemo(
              on([attached, directory], ([connected, value]) => (value === undefined ? undefined : scoped(connected))),
            ),
            storeLoads,
          )
        })!
      },
      memory<T extends object>(key: string, options: {readonly initial: T}) {
        const name = `${plugin}.${key}`
        const existing = memory.get(name)

        if (existing) {
          return existing as readonly [Store<T>, (mutation: (draft: T) => void) => void]
        }

        const [store, setStore] = createStore(options.initial)
        const value = [store, (mutation: (draft: T) => void) => setStore(produce(mutation))] as const

        memory.set(name, value)

        return value
      },
      remove(key, options) {
        const scope = options?.scope

        if (!scope || scope === 'global')
          return removePersisted(globalStoreTarget(plugin, key, options?.from), rpc, localPersistence)

        const run = (connected: Attached) =>
          removePersisted(target(plugin, key, scope, options?.from, connected), rpc, localPersistence)

        write((connected) => {
          if (
            scope === 'project' ||
            !('session' in scope) ||
            (scope.session.location && !located.pending(scope.session.key))
          )
            return run(connected)
          located.hold(scope.session, () => write(run))
        })
      },
    }),
    system: () => ({
      copy: (text) =>
        writeClipboardText(text).catch((cause: unknown) =>
          Promise.reject(widgetPluginErrors.CLIPBOARD_REFUSED(causeFrom(cause))),
        ),
      async save(file) {
        const url = URL.createObjectURL(new Blob([file.content], {type: 'application/octet-stream'}))
        const link = document.createElement('a')
        link.href = url
        link.download = file.name
        link.click()
        URL.revokeObjectURL(url)

        return true
      },
      openExternal(value) {
        if (!URL.canParse(value)) return
        const url = new URL(value)

        if (url.protocol !== 'http:' && url.protocol !== 'https:' && url.protocol !== 'mailto:') return
        window.open(url.href, '_blank', 'noopener,noreferrer')
      },
    }),
    desktop: () => ({
      launch: (path, position) =>
        rpc.plugin.invoke({rpcId: 'server', method: 'open', input: openInput(path, position)}).then(() => undefined),
      reveal: undefined,
      installed: undefined,
      pick: undefined,
    }),
    app: () => ({
      name: 'conciv',
      version: appVersion,
      channel: import.meta.env.DEV ? 'dev' : 'prod',
      platform: 'web',
      packaged: false,
    }),
    appearance: () => ({
      font: () => 'var(--chat-mono)',
      mode: () => current()?.mode() ?? (systemDark() ? 'dark' : 'light'),
    }),
    overlay: (_plugin, _owner, context, register) => (options) => {
      const mounted = mountOverlay(theme, options?.styles, () => context.list(Style))

      return {element: mounted.element, dispose: register(mounted.dispose)}
    },
    router: (plugin, _owner, _context, register) => ({
      routing: () => current()?.routing() ?? false,
      path: () => current()?.path() ?? '',
      search: (tab, schema) => {
        const view = panelKey(plugin, tab)

        return createViewSearch(view, schema, {
          reserved: APP_SEARCH_KEYS,
          current: () => current()?.viewSearch(view),
          show: (next, options) => write((value) => value.showView(view, next, options)),
          marked: (mark) => current()?.viewMarked(view, mark) ?? false,
        })
      },
      pages: (tab, pages) => {
        const view = panelKey(plugin, tab)

        pageLists.set(view, pages)
        register(() => {
          if (pageLists.get(view) === pages) pageLists.delete(view)
        })

        return createViewPage(view, pages, {
          current: () => current()?.viewPage(view),
          show: (page, options) => write((value) => value.showPage(view, page, options)),
        })
      },
      navigate: (to, options) => write((value) => value.navigate(plugin, to, options)),
      back: () => write((value) => value.back()),
    }),
    keybinds: () => ({
      keybind: () => [],
      keys: (bind) => (!bind || bind === 'none' ? [] : formatForDisplay(bind, {parts: true})),
      matches: () => false,
    }),
    servers: () => ({
      list: () => current()?.servers() ?? [],
      get: (id) => current()?.server(id),
    }),
    sessions: () => ({
      list: () => current()?.sessions() ?? [],
      current: () => current()?.current(),
      attached: () => current()?.attached(),
    }),
    tabs: () => ({
      list: () => current()?.tabs.list() ?? [],
      open: (session, options) => write((value) => value.tabs.open(session, options)),
      focus: (key) => write((value) => value.tabs.focus(key)),
      move: undefined,
      close: (key) => write((value) => value.tabs.close(key)),
    }),
    toast: (_plugin, owner, _context, register) => ({
      show(options) {
        const shown = notices.notify(options.title, {
          description: options.description,
          tone: TOAST_TONE[options.variant ?? 'default'],
          loading: options.variant === 'loading',
          icon: options.icon,
          duration: options.duration,
          persist: options.persistent,
          actions: options.actions?.map((action) => ({
            label: action.label,
            run: () =>
              void Promise.try(() => action.run()).catch((cause: unknown) =>
                log.error({action: 'plugin', message: 'a notice action failed', error: cause}),
              ),
          })),
        })

        const dismiss = () => shown.dismiss()

        return {dismiss: runWithOwner(owner, () => register(dismiss)) ?? dismiss}
      },
    }),
    attention: (plugin, owner, _context, register) => {
      const noticeId = (id: string) => `${plugin}:${id}`

      return {
        notify(options) {
          const id = noticeId(options.id ?? crypto.randomUUID())
          attention.notify({id, title: options.title, sessionId: options.session?.id, until: 'seen'})
          announce(`conciv: ${options.title}`)
          runWithOwner(owner, () => register(() => attention.clear(id)))

          return Promise.resolve({notification: true, sound: false})
        },
        clear: (id) => attention.clear(noticeId(id)),
      }
    },
    commands: () => undefined,
    screen: () => ({
      current: () => {
        const attached = current()

        return attached?.current() ? attached.screen() : undefined
      },
    }),
    layout: (plugin) => ({
      narrow: undefined,
      ready: () => true,
      open: (key, session, options) => write((value) => value.layout.open(key, session, options)),
      close: (key, session) => write((value) => value.layout.close(key, session)),
      toggle: (key, session) => write((value) => value.layout.toggle(key, session)),
      hide: (key, session) => write((value) => value.layout.hide(key, session)),
      state: (key, session) => current()?.layout.state(key, session) ?? 'closed',
      stored: (session) => current()?.layout.stored(plugin, session) ?? [],
      scroll: undefined,
      settings: (path) => write((value) => value.settings(plugin, path)),
      draft: (input) => write((value) => value.draft(plugin, input)),
    }),
    ui: () => ui,
  }

  return {
    apis,
    storeLoads,
    engine,
    grabProvider: useGrabProvider(),
    unavailableClient: (): ConcivClient => unavailable,
    queryClient: useAppQueryClient(),
    whenMounted: (run: () => void) => write(() => run()),
    pages: (view: string): readonly string[] => {
      const pages = pageLists.get(view)

      return pages ? listPages(pages) : []
    },
    attach(value: Attached) {
      dispatchAttach({type: 'attach', attached: value})
      const attempt = selectAttachAttempt(untrack(attachState))

      return () => void dispatchAttach({type: 'detach', attempt})
    },
  }
}

export type HostApis = ReturnType<typeof createHostApis>

export {PluginAttachmentProvider} from './attachment'

function useRoutedSessions() {
  const params = useParams({strict: false})
  const search = useSearch({strict: false})

  return createMemo(() => {
    const id = params().sessionId

    if (id !== undefined)
      return {
        shown: [id],
        routed: id,
        view: params().view,
        address: {page: params().page, param: params().param},
        quick: false,
      }
    const panes = search().panes

    if (panes === undefined)
      return {shown: [], routed: undefined, view: undefined, address: {page: undefined, param: undefined}, quick: false}
    const shown = quickPaneIds({panes, focus: search().focus ?? 0})

    return {
      shown,
      routed: shown[search().focus ?? 0],
      view: undefined,
      address: {page: undefined, param: undefined},
      quick: true,
    }
  })
}

export function createPluginAttachment(apis: HostApis) {
  const host = usePluginHost()
  const rpc = useRpc()
  const appData = useAppData()
  const {keepDraft} = useLiveSessions()
  const queryClient = useAppQueryClient()
  const connection = useConnected()
  const theme = useHostTheme()
  const router = useRouter()
  const route = useRoutedSessions()
  const search = useLocation({select: (location) => location.search})
  const viewMarks = useLocation({select: (location) => location.state.viewMarks})
  const active = useActiveSession()
  const engine = apis.engine
  const [screen, setScreen] = createSignal<SessionScreen>()
  const [routedView, setRoutedView] = createSignal<Accessor<MountedSession | undefined>>()
  const [composer, setComposer] = createSignal<ComposerBinder>()
  const refs = new Map<string, SessionRef>()

  const project = useQuery(() => ({...appData.utils.meta.project.queryOptions(), enabled: connection()}))

  const sessionKey = (id: string) => `${engine.id}\n${id}`

  const sessions = createMemo(() => {
    const shown = new Set(route().shown.map(sessionKey))
    Array.from(refs).forEach(([key]) => {
      if (!shown.has(key)) refs.delete(key)
    })
    route().shown.forEach((id) => {
      const key = sessionKey(id)

      if (refs.has(key)) return
      refs.set(key, {
        key,
        id,
        tab: id,
        server: engine,
        pending: false,
        get location() {
          const root = project.isSuccess ? project.data?.root : undefined

          return root === undefined ? undefined : {directory: AbsolutePath.make(root)}
        },
      })
    })

    return Array.from(refs.values())
  })

  const routed = createMemo(() => {
    const id = route().routed

    return id === undefined ? undefined : sessionKey(id)
  })

  const current = createMemo(() => {
    const key = routed()
    const view = routedView()?.()

    return key && view?.key === key ? view : undefined
  })

  const browserTab = Object.freeze({
    id: BrowserTabId.parse(`tab_${crypto.randomUUID()}`),
    connectionId: crypto.randomUUID(),
  })
  const notices = useNotices()
  const redact = (href: string) => host.list(BrowserTabUrl).reduce((url, entry) => entry.redact(url), href)

  const attachedRoot = () => (project.isSuccess ? project.data?.root : undefined)

  const attached = createMemo((): AttachedSession | undefined => {
    const id = active()

    if (id === null) return undefined

    return {
      key: sessionKey(id),
      id,
      tab: id,
      server: engine,
      pending: false,
      browserTab,
      get location() {
        const root = attachedRoot()

        return root === undefined ? undefined : {directory: AbsolutePath.make(root)}
      },
    }
  })

  createRenderEffect(
    on([attached, connection, attachedRoot], ([session, connected, root]) => {
      if (!session || !connected || root === undefined || !session.server.compatible) return
      const held = Effect.runFork(
        openBrowserTab({
          client: session.server.client,
          sessionId: session.id,
          browserTab,
          redact: (href) => untrack(() => redact(href)),
          refused: (title) => void notices.notify(title, {tone: 'danger'}),
        }).pipe(Effect.andThen(Effect.never), Effect.scoped),
      )
      onCleanup(() => void Effect.runFork(Fiber.interrupt(held)))
    }),
  )

  const phone = createMediaQuery(PHONE_MEDIA_QUERY)
  const mobileViews = createMobileViews()

  const mobileView = createMemo(() => {
    const view = route().view

    return phone() && view !== undefined && mobileViews.find(view) ? view : 'session'
  })

  const located = createLocatedWrites()

  const shownView = (session: SessionRef) => (route().routed === session.id ? route().view : undefined)

  const [region, setRegion] = createSignal<Region>()

  const mountedRegion = (session: SessionRef) => (current()?.key === session.key ? region() : undefined)

  const state = (key: string, session: SessionRef): PanelState => {
    const mounted = mountedRegion(session)
    const shown = mounted ? mounted.active() : shownView(session)

    return shown === key ? 'visible' : 'closed'
  }

  const showAt = (
    sessionId: string,
    view: string,
    address: ViewPageAddress & {
      readonly search: (current: Readonly<Record<string, unknown>>) => Readonly<Record<string, unknown>>
    },
    options: ViewSearchOptions | undefined,
  ) =>
    void router
      .navigate({
        to: '/panel/$sessionId/$view/{-$page}/{-$param}',
        params: {sessionId, view, page: address.page, param: address.param},
        search: address.search,
        state: (previous) => markEntry(previous.viewMarks, view, options),
        replace: options?.replace,
      })
      .catch((cause: unknown) => log.error({action: 'plugin', message: 'the tab did not open', view, error: cause}))

  const show = (key: string, session: SessionRef) => {
    const remembered = readViewAddress(session.id, key)

    showAt(
      session.id,
      key,
      {page: remembered?.page, param: remembered?.param, search: () => remembered?.search ?? {}},
      undefined,
    )
  }

  const chat = (session: SessionRef) => void router.navigate({to: '/panel/$sessionId', params: {sessionId: session.id}})

  const open = (key: string, session: SessionRef) => located.hold(session, () => show(key, session))

  const hide = (key: string, session: SessionRef) =>
    located.hold(session, () => {
      if (state(key, session) === 'visible') chat(session)
    })

  const closeAt = (key: string, session: SessionRef) => {
    const mounted = mountedRegion(session)

    if (mounted) return mounted.close(key)

    if (state(key, session) === 'visible') chat(session)
  }

  const close = (key: string, session: SessionRef) => located.hold(session, () => closeAt(key, session))

  const toggle = (key: string, session: SessionRef) =>
    located.hold(session, () => (state(key, session) === 'visible' ? closeAt(key, session) : show(key, session)))

  const shellTabs = createMemo((): readonly ShellTab[] =>
    sessions().map((session) => ({key: session.tab, session, active: session.id === route().routed})),
  )

  const openSession: Tabs['open'] = (session, options) => {
    if (session.server !== engine.id || !options?.focus) return
    void router.navigate({to: '/panel/$sessionId', params: {sessionId: session.id}})
  }

  const shell: Omit<Tabs, 'move'> = {
    list: shellTabs,
    open: openSession,
    focus(key) {
      const shown = untrack(route)
      const index = shown.shown.indexOf(key)

      if (index === -1) return

      if (!shown.quick) return void router.navigate({to: '/panel/$sessionId', params: {sessionId: key}})
      void router.navigate({to: '/quick', search: quickSearchFor(shown.shown, index), replace: true})
    },
    close: () => undefined,
  }

  const draft = (plugin: string, input: Parameters<Layout['draft']>[0]) =>
    void queryClient
      .ensureQueryData(appData.utils.meta.project.queryOptions())
      .then(async (listed) => {
        if (input.server !== engine.id || input.directory !== listed.root)
          return log.error({
            action: 'plugin',
            message: `a draft runs in ${listed.root} on the server "${engine.id}", not in ${input.directory} on "${input.server}"`,
            plugin,
          })
        const {sessionId} = await rpc.sessions.create(undefined)
        settleKeptSave(appData, keepDraft, sessionId, await appendDraft(appData, keepDraft, sessionId, input.prompt))
        void appData.invalidateSession(sessionId)
        await router.navigate({to: '/panel/$sessionId', params: {sessionId}})
      })
      .catch((cause: unknown) => log.error({action: 'plugin', message: 'the draft did not open', plugin, error: cause}))

  const mounted: Omit<Attached, 'directory'> = {
    sessions,
    current,
    attached,
    tabs: shell,
    mode: () => theme().scheme,
    screen,
    draft,
    routing: useRouterState({select: (value) => value.status === 'pending'}),
    path: useLocation({select: (location) => `${location.pathname}${location.searchStr}`}),
    viewSearch: (view) => (route().view === view ? search() : undefined),
    showView(view, next, options) {
      const shown = untrack(route)
      const sessionId = shown.routed

      if (sessionId === undefined) return
      if (shown.view === view) return showAt(sessionId, view, {...shown.address, search: next}, options)
      const remembered = readViewAddress(sessionId, view)

      showAt(
        sessionId,
        view,
        {page: remembered?.page, param: remembered?.param, search: () => next(remembered?.search)},
        options,
      )
    },
    viewMarked: (view, mark) => route().view === view && viewMarks()?.[view] === mark,
    viewPage: (view) => (route().view === view ? route().address : undefined),
    showPage(view, address, options) {
      const shown = untrack(route)
      const sessionId = shown.routed

      if (sessionId === undefined) return
      const kept = (current: Readonly<Record<string, unknown>>) =>
        shown.view === view ? current : (readViewAddress(sessionId, view)?.search ?? {})

      showAt(sessionId, view, {...address, search: options?.search === 'clear' ? () => ({}) : kept}, options)
    },
    navigate(plugin, to, options) {
      if (to.session.server !== engine.id) return
      void router
        .navigate({
          to: '/panel/$sessionId/at/$messageId/{-$toolCallId}',
          params: {sessionId: to.session.id, messageId: to.messageId, toolCallId: to.toolCallId},
          replace: options?.replace,
        })
        .catch((cause: unknown) =>
          log.error({action: 'plugin', message: 'the chat did not open at the message', plugin, error: cause}),
        )
    },
    back() {
      if (!router.history.canGoBack()) return
      router.history.back()
    },
    servers: () => [engine.id],
    server: (id) => (id === engine.id ? engine : undefined),
    settings(plugin, path) {
      const sessionId = untrack(route).routed

      if (sessionId === undefined) return
      const [requested = 'general', ...rest] = (path ?? 'general').split('.')
      const setting = rest.length === 0 ? undefined : rest.join('.')
      const search = {setting}
      const state = {revealSetting: setting === undefined ? undefined : crypto.randomUUID()}
      const tab = HostSettingsTab.safeParse(requested)
      const navigated = tab.success
        ? router.navigate({to: `/panel/$sessionId/settings/${tab.data}`, params: {sessionId}, search, state})
        : router.navigate({
            to: '/panel/$sessionId/settings/plugins/$page',
            params: {sessionId, page: panelKey(plugin, requested)},
            search,
            state,
          })

      void navigated.catch((cause: unknown) =>
        log.error({action: 'plugin', message: 'settings did not open', plugin, error: cause}),
      )
    },
    layout: {
      open,
      close,
      toggle,
      hide,
      state,
      stored(plugin, session) {
        const prefix = `${plugin}:`
        const view = shownView(session)

        return view?.startsWith(prefix) ? [view.slice(prefix.length)] : []
      },
    },
  }

  const recheckPluginView = () => {
    const location = router.state.location
    const views = router
      .matchRoutes(location.pathname, location.search)
      .flatMap((match) => (match.routeId === '/panel/$sessionId/$view' ? [match.params.view] : []))

    if (!views.some(isPluginView)) return
    void router
      .invalidate()
      .catch((cause: unknown) => log.error({action: 'plugin', message: 'Route check failed', error: cause}))
  }

  return {
    engine,
    browserTab,
    pages: apis.pages,
    root: () => (project.isSuccess ? project.data?.root : undefined),
    attach: (directory: string) => {
      const detach = apis.attach({...mounted, directory})

      recheckPluginView()

      return detach
    },
    current,
    mobile: {
      current: mobileView,
      select(view: string) {
        const session = current()

        if (!session) return
        if (view === 'session') return chat(session)
        show(view, session)
      },
    },
    screen(value: SessionScreen) {
      setScreen(() => value)

      return () => {
        if (screen() === value) setScreen(undefined)
      }
    },
    shownRegion: region,
    shownScreen: screen,
    composer,
    bindComposer(value: ComposerBinder) {
      setComposer(() => value)

      return () => {
        if (composer() === value) setComposer(undefined)
      }
    },
    region(value: Region) {
      setRegion(() => value)
      recheckPluginView()

      return () => {
        if (region() === value) setRegion(undefined)
      }
    },
    mount(view: Accessor<MountedSession | undefined>) {
      setRoutedView(() => view)

      return () => {
        if (routedView() === view) setRoutedView(undefined)
      }
    },
    preload(view: MountedSession) {
      untrack(() => host.preload(view))
    },
  }
}
