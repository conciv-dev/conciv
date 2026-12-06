import {
  Outlet,
  createRootRouteWithContext,
  retainSearchParams,
  stripSearchParams,
  useLocation,
  useMatchRoute,
  useRouterState,
  getRouteApi,
  useRouter,
  type AnyRouter,
} from '@tanstack/solid-router'
import {useQuery} from '@conciv/client'
import {EnvironmentProvider} from '@conciv/ui-kit-system'
import {createClientSettings} from '@conciv/client'
import {createHotkeys} from '@tanstack/solid-hotkeys'
import {Show, createEffect, createMemo, createReaction, createSignal, on, onCleanup, onMount} from 'solid-js'
import {createEventListener, makeEventListener} from '@solid-primitives/event-listener'
import {Deferred, Effect} from 'effect'
import {SYSTEM_MOVE} from '@internal/storage-history'
import type {EngineDefinition, PanelDefinition} from '@conciv/protocol/widget'
import {CONNECTION_CHANGED_EVENT, DOCK_REVEAL_EVENT, PANEL_TOGGLED_EVENT} from '@conciv/types/event-bus'
import type {ConcivRouterContext} from '../router.js'
import {
  AppContext,
  useConnected,
  useLayers,
  useLiveSessions,
  useHostTheme,
  usePreferences,
  useSettings,
  useSuppressed,
  useWarmSession,
  useAppData,
  useAppQueryClient,
  type AppContextValue,
} from '../app/context.js'
import {makeLiveSessions} from '../app/live-sessions.js'
import {createWarmSession, newestSessionId} from '../app/warm-session.js'
import {createAttention} from '../app/attention.js'
import {followCoreAttention} from '../app/attention-sources.js'
import {EngineReachabilityContext, makeEngineReachability} from '../app/reachability.js'
import {LayersContext, makeLayerStack} from '@internal/frontend-app-api/lib/layers'
import {ShellFab} from '../shell/fab.js'
import {engineLocked} from '../app/engine-login.js'
import {NoticeContextProvider, useNotices} from '../shell/notice-context.js'
import {createDraggablePosition, type PanelFrame} from '../lib/draggable-position.js'
import {createElementSize} from '@solid-primitives/resize-observer'
import {toRawHotkey} from '../lib/hotkey.js'
import {hostFocusTarget} from '../lib/host-focus.js'
import {latestQuickExitOptions} from '../lib/quick-search.js'
import {leaveScreen} from '../lib/leave-screen.js'
import {latestSettingsExitLink} from '../lib/view-link.js'
import {sessionPickerSearchSchema} from '../lib/session-search-schemas.js'
import {PanelChromeContext} from '../app/panel-chrome.js'
import {createMediaQuery} from '@solid-primitives/media'
import {SHEET_MEDIA_QUERY} from '@internal/frontend-app-api/lib/media-query'
import {applySchemeClass, applySkinClass, createHostTheme, themeClasses} from '../lib/color-scheme.js'
import {createPreferences} from '../settings/create-preferences.js'
import {DialogProvider} from '@internal/frontend-app-api/plugin/dialog-stack'
import {PluginAttachment, PluginRoot} from '../runtime/plugin/root.js'
import type {ServerBinding} from '@internal/frontend-app-api/plugin/servers'
import {PluginOverlay, PluginPanelKeys} from '../shell/plugin-surfaces.js'
import '../styles.css'
import 'virtual:uno.css'

type MoveState = typeof SYSTEM_MOVE | undefined

function setShutter(router: AnyRouter, open: boolean, state?: MoveState): Promise<void> {
  const value: true | undefined = open ? true : undefined
  return router.navigate({
    to: '.',
    search: (prev: Record<string, unknown>) => ({...prev, open: value}),
    replace: true,
    state,
  })
}

function openPanelOn(
  router: AnyRouter,
  input: {
    waitingOn: string | undefined
    onPanel: boolean
    warm: string | undefined
    replace: boolean
    state: MoveState
  },
): Promise<void> {
  if (input.waitingOn === undefined && input.onPanel) return setShutter(router, true, input.state)
  const sessionId = input.waitingOn ?? input.warm
  if (sessionId)
    return router.navigate({
      to: '/panel/$sessionId',
      params: {sessionId},
      search: {open: true},
      replace: input.replace,
      state: input.state,
    })
  return router.navigate({to: '/panel', search: {open: true}, replace: input.replace, state: input.state})
}

export const Route = createRootRouteWithContext<ConcivRouterContext>()({
  validateSearch: sessionPickerSearchSchema,
  search: {
    middlewares: [
      stripSearchParams({sessionSearch: '', allProjects: false}),
      retainSearchParams(['open', 'sessionSearch', 'allProjects', 'core', 'settings']),
    ],
  },
  component: RootComponent,
})

function RootComponent() {
  const app = Route.useRouteContext()
  return (
    <NoticeContextProvider localPersistence={app().localPersistence}>
      <AppRoot />
    </NoticeContextProvider>
  )
}

function AppRoot() {
  const app = Route.useRouteContext()()
  const panelParams = getRouteApi('/panel/_authed/$sessionId').useParams({shouldThrow: false})
  const pipParams = getRouteApi('/pip/$sessionId').useParams({shouldThrow: false})
  const quickSearch = getRouteApi('/quick').useSearch({shouldThrow: false})
  const notices = useNotices()

  const [politeMessage, setPoliteMessage] = createSignal('')
  const [assertiveMessage, setAssertiveMessage] = createSignal('')
  const announce = (message: string, assertive = false) =>
    assertive ? setAssertiveMessage(message) : setPoliteMessage(message)

  const layers = makeLayerStack()
  const suppressed = (): '' | undefined => (layers.anyHiding() ? '' : undefined)
  const fab = createDraggablePosition({initial: app.settings.modal.position, storageKey: 'conciv-fab-position'})

  const [arrivedFromConnect, setArrivedFromConnect] = createSignal(false)
  const connectBind = async (server: ServerBinding): Promise<string> => {
    if (app.apiBase() !== server.apiBase) app.bindApiBase?.(server.apiBase, server.token)
    const sessionId = await newestSessionId(app.queryClient, app.data)
    setArrivedFromConnect(true)
    return sessionId
  }

  const sessionFromRoute = (): string | null => {
    const panel = panelParams()
    if (panel) return panel.sessionId
    const pip = pipParams()
    if (pip) return pip.sessionId
    const quick = quickSearch()
    if (!quick) return null
    return quick.panes[Math.min(quick.focus, quick.panes.length - 1)] ?? null
  }
  const warm = createWarmSession(app.data, app.connected, app.queryClient)
  const sessionThisConnection = createMemo(
    on(app.connectionGeneration, () =>
      createMemo<string | null>((previous) => sessionFromRoute() ?? previous ?? warm.sessionId() ?? null, null),
    ),
  )
  const activeSession = (): string | null => sessionThisConnection()()
  app.bindActiveSession?.(() => activeSession())
  const liveSessions = makeLiveSessions({
    active: activeSession,
    rpc: app.rpc,
    connection: app.connection,
    generation: app.connectionGeneration,
    appData: app.data,
    queryClient: app.queryClient,
    announce,
    notify: notices.notify,
    timings: app.timings,
  })
  const rootNode = app.environment.rootNode
  const followingSettings = new AbortController()
  onCleanup(() => followingSettings.abort())
  const preferences = createPreferences({
    settings: createClientSettings(app.rpc, 'conciv', followingSettings.signal),
    data: app.data,
    queryClient: app.queryClient,
    connected: app.connected,
    host: app.settings,
  })
  const theme = createHostTheme(rootNode instanceof ShadowRoot ? rootNode.host : undefined, preferences.stored)

  const value: AppContextValue = {
    rpc: app.rpc,
    settings: app.settings,
    environment: app.environment,
    data: app.data,
    liveSessions,
    warmSession: warm,
    activeSession,
    attention: createAttention(),
    queryClient: app.queryClient,
    announce,
    layers,
    suppressed,
    fabAnchor: fab.anchor,
    panelWidthCap: fab.panelWidthCap,
    connected: app.connected,
    arrivedFromConnect,
    connectBind,
    grabProvider: app.platform.grabProvider,
    connectionGeneration: app.connectionGeneration,
    apiBase: app.apiBase,
    theme,
    preferences,
    localPersistence: app.localPersistence,
  }

  createEffect(() => {
    const node = app.environment.rootNode
    if (!(node instanceof ShadowRoot)) return
    applySchemeClass(node.host, theme().scheme)
    applySkinClass(node.host, theme().skin)
  })

  createEffect(() => {
    const isConnected = app.connected()
    window.dispatchEvent(new CustomEvent(CONNECTION_CHANGED_EVENT, {detail: {connected: isConnected}}))
  })

  const reachability = makeEngineReachability(app.connection, app.timings.engine)

  return (
    <EnvironmentProvider value={() => app.environment.rootNode}>
      <AppContext.Provider value={value}>
        <LayersContext.Provider value={value.layers}>
          <EngineReachabilityContext.Provider value={reachability}>
            <DialogProvider>
              <PluginRoot composed={app.plugins} builtins={app.builtins} servers={app.servers}>
                <PluginAttachment>
                  <PluginPanelKeys />
                  <RootChrome
                    fab={fab}
                    activeSession={activeSession}
                    politeMessage={politeMessage}
                    assertiveMessage={assertiveMessage}
                  />
                  <PluginOverlay />
                </PluginAttachment>
              </PluginRoot>
            </DialogProvider>
          </EngineReachabilityContext.Provider>
        </LayersContext.Provider>
      </AppContext.Provider>
    </EnvironmentProvider>
  )
}

function RootChrome(props: {
  fab: ReturnType<typeof createDraggablePosition>
  activeSession: () => string | null
  politeMessage: () => string
  assertiveMessage: () => string
}) {
  const context = Route.useRouteContext()()
  const login = context.login
  const settings = useSettings()
  const theme = useHostTheme()
  const layers = useLayers()
  const suppressed = useSuppressed()
  const connected = useConnected()
  const liveSessions = useLiveSessions()
  const preferences = usePreferences()
  const router = useRouter()
  const matchRoute = useMatchRoute()
  const routerPending = useRouterState({select: (state) => state.status === 'pending'})
  const latest =
    <T,>(pending: () => T, settled: () => T) =>
    (): T =>
      routerPending() ? pending() : settled()
  const sessionMatch = latest(
    matchRoute({to: '/panel/$sessionId', fuzzy: true, pending: true}),
    matchRoute({to: '/panel/$sessionId', fuzzy: true}),
  )
  const panelIndexMatch = latest(matchRoute({to: '/panel', pending: true}), matchRoute({to: '/panel'}))
  const panelMatch = (): boolean => Boolean(sessionMatch()) || Boolean(panelIndexMatch())
  const connectMatch = latest(matchRoute({to: '/panel/connect', pending: true}), matchRoute({to: '/panel/connect'}))
  const quickMatch = latest(matchRoute({to: '/quick', pending: true}), matchRoute({to: '/quick'}))
  const closedMatch = latest(matchRoute({to: '/', pending: true}), matchRoute({to: '/'}))
  const loginMatch = latest(matchRoute({to: '/login', pending: true}), matchRoute({to: '/login'}))
  const sheetViewport = createMediaQuery(SHEET_MEDIA_QUERY)
  const shutterOpen = useLocation({select: (location) => location.search.open === true})
  const href = useLocation({select: (location) => location.href})
  const leaveQuick = () => void router.navigate(latestQuickExitOptions(router))
  const locked = () => login !== undefined && engineLocked(login.status())
  const panelOpen = () => (Boolean(panelMatch()) || Boolean(connectMatch())) && shutterOpen()
  const launcherVisible = () =>
    preferences.launcher() === 'mascot' && settings.modal.enabled && !(sheetViewport() && panelOpen())
  const [panelElement, setPanelElement] = createSignal<HTMLElement>()
  const panelSize = createElementSize(panelElement)
  const digitObstacle = createMemo((): PanelFrame | undefined => {
    if (!panelOpen() || sheetViewport() || settings.surface === 'dock') return undefined
    const width = panelSize.width
    const height = panelSize.height
    if (width === null || height === null || width === 0 || height === 0) return undefined
    return props.fab.panelFrame({width, height})
  })

  const warm = useWarmSession()
  const activeRowRunning = createStoredRunning(() => props.activeSession(), connected)
  const working = () => {
    const activity = liveSessions.activityIn(props.activeSession())
    if (activity === 'unmounted') return activeRowRunning()
    return activity === 'running'
  }
  const waiting = followCoreAttention({
    liveSessions,
    active: () => props.activeSession(),
    panelOpen,
    working,
  })

  let rootEl: HTMLDivElement | undefined
  let fabEl: HTMLButtonElement | undefined
  let pendingFabFocus = false
  let hostRestoreTarget: HTMLElement | null = null

  const mascotRect = (): {x: number; y: number; width: number; height: number} | null => {
    if (preferences.launcher() !== 'mascot') return null
    const rect = fabEl?.getBoundingClientRect()
    return rect ? {x: rect.x, y: rect.y, width: rect.width, height: rect.height} : null
  }
  const reportPanelState = () => {
    const open = panelOpen()
    window.dispatchEvent(
      new CustomEvent(PANEL_TOGGLED_EVENT, {
        detail: {open, connected: connected(), mascotRect: open ? null : mascotRect()},
      }),
    )
  }
  const showPanel = (state?: MoveState): Promise<void> => {
    if (!panelOpen()) hostRestoreTarget = rootEl ? hostFocusTarget(rootEl) : null
    return openPanelOn(router, {
      waitingOn: waiting().at(-1)?.sessionId,
      onPanel: Boolean(panelMatch() || connectMatch()),
      warm: warm.sessionId(),
      replace: Boolean(quickMatch()),
      state,
    })
  }
  const closePanel = (restoreFocus = true): Promise<void> => {
    if (settings.surface === 'dock') return Promise.resolve()
    const captured = hostRestoreTarget
    hostRestoreTarget = null
    return setShutter(router, false).then(() => {
      if (!restoreFocus) return
      if (captured?.isConnected) {
        captured.focus()
        return
      }
      if (fabEl?.isConnected) {
        fabEl.focus()
        return
      }
      pendingFabFocus = true
    })
  }
  const openStoredOnLoad = createReaction(() => {
    if (!settings.fromHost.defaultOpen && preferences.openOnLoad() && closedMatch()) void showPanel(SYSTEM_MOVE)
  })
  openStoredOnLoad(() => preferences.status() === 'success')
  makeEventListener(document, 'pointerdown', (event: PointerEvent) => {
    if (!preferences.stored().closeOnOutsideClick || !panelOpen() || settings.surface === 'dock') return
    const root = rootEl?.getRootNode()
    const widget = root instanceof ShadowRoot ? root.host : rootEl
    if (widget && !event.composedPath().includes(widget)) void closePanel(false)
  })
  const revealDock = (): boolean =>
    settings.surface === 'dock' && !window.dispatchEvent(new CustomEvent(DOCK_REVEAL_EVENT, {cancelable: true}))
  const panel: PanelDefinition = {
    open: () => {
      revealDock()
      return showPanel()
    },
    close: () => {
      if (loginMatch()) return router.navigate({to: '/', search: {open: undefined}})
      return panelOpen() || (closedMatch() && shutterOpen()) ? closePanel() : Promise.resolve()
    },
    toggle: () => (revealDock() || !panelOpen() ? showPanel() : closePanel()),
  }
  const engine: EngineDefinition = {rebind: ({apiBase}) => context.rebind(apiBase)}

  createEffect(() => {
    panelOpen()
    connected()
    launcherVisible()
    props.fab.anchor()
    let lastKey = ''
    let stableFrames = 0
    let frame = 0
    const tick = () => {
      const rect = mascotRect()
      const key = panelOpen() ? 'open' : rect ? [rect.x, rect.y, rect.width, rect.height].join(':') : 'none'
      if (key === lastKey) {
        stableFrames += 1
      }
      if (key !== lastKey) {
        lastKey = key
        stableFrames = 0
        reportPanelState()
      }
      if (stableFrames < 6) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    onCleanup(() => cancelAnimationFrame(frame))
  })

  onMount(() => {
    const opensOnLoad = () =>
      (settings.surface === 'dock' && panelMatch() && !shutterOpen()) || (settings.defaultOpen && closedMatch())
    if (opensOnLoad()) void showPanel(SYSTEM_MOVE)
    makeEventListener(window, 'resize', reportPanelState)
    Effect.runSync(Deferred.succeed(context.platform.widget, {panel, engine}))
  })

  let layerTookEscape = false
  createEventListener(
    () => rootEl,
    'keydown',
    (event) => (layerTookEscape = event.defaultPrevented),
    {capture: true},
  )
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || layerTookEscape || layers.anyOpen()) return
    const settingsExit = latestSettingsExitLink(router)
    if (settingsExit) {
      event.preventDefault()
      void router.navigate(settingsExit)
      return
    }
    if (panelMatch()) {
      if (!shutterOpen()) return
      event.preventDefault()
      void panel.close()
      return
    }
    if (closedMatch()) return
    event.preventDefault()
    if (quickMatch()) return leaveQuick()
    leaveScreen(router, props.activeSession())
  }

  const switchQuick = () => {
    const revealed = revealDock()
    if (quickMatch()) {
      if (!revealed) leaveQuick()
      return
    }
    void router.navigate({to: '/quick', search: {panes: [], focus: 0, from: href()}})
  }
  createHotkeys(() => [
    ...preferences
      .shortcut('togglePanel')
      .map((binding) => ({hotkey: toRawHotkey(binding), callback: () => void panel.toggle()})),
    ...(settings.quickTerminal.enabled
      ? preferences.shortcut('quickTerminal').map((binding) => ({hotkey: toRawHotkey(binding), callback: switchQuick}))
      : []),
  ])

  return (
    <div
      class={themeClasses(theme())}
      data-chat-width={preferences.stored().chatWidth}
      ref={(el) => (rootEl = el)}
      onKeyDown={onKeyDown}
    >
      <PanelChromeContext.Provider
        value={{close: () => void panel.close(), frame: setPanelElement, panel: panelElement, widget: () => rootEl}}
      >
        <Outlet />
      </PanelChromeContext.Provider>
      <Show when={launcherVisible()}>
        <ShellFab
          ref={(el) => {
            fabEl = el
            if (!pendingFabFocus) return
            pendingFabFocus = false
            el.focus()
          }}
          open={panelOpen}
          working={working}
          avoid={digitObstacle}
          suppressed={suppressed}
          fab={props.fab}
          locked={() => locked() && !panelOpen()}
          waiting={waiting}
          onToggle={() => void panel.toggle()}
        />
      </Show>
      <div class="sr-only" role="status" aria-live="polite" aria-label="conciv announcements">
        {props.politeMessage()}
      </div>
      <div class="sr-only" role="alert" aria-live="assertive" aria-label="conciv alerts">
        {props.assertiveMessage()}
      </div>
    </div>
  )
}

function createStoredRunning(activeSession: () => string | null, connected: () => boolean): () => boolean {
  const appData = useAppData()
  const queryClient = useAppQueryClient()
  const activeRow = useQuery(
    () => {
      const sessionId = activeSession()
      return {
        ...appData.utils.sessions.get.queryOptions({input: {sessionId: sessionId ?? ''}}),
        enabled: sessionId !== null && connected(),
      }
    },
    () => queryClient,
  )
  return () => (activeRow.isSuccess ? activeRow.data.running : false)
}
