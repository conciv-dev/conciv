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
import {z} from 'zod'
import {useLog} from '@conciv/frontend-plugin-api/host'
import {SYSTEM_MOVE} from '@internal/storage-history'
import {
  CONNECTION_CHANGED_EVENT,
  DOCK_REVEAL_EVENT,
  ENGINE_COMMAND_EVENT,
  PANEL_COMMAND_EVENT,
  PANEL_TOGGLED_EVENT,
  type ConcivEventMap,
  type PanelCommand,
} from '@conciv/types/event-bus'
import type {ConcivRouterContext} from '../router.js'
import {
  AppContext,
  useConnected,
  useLayers,
  useLiveSessions,
  useHostTheme,
  useLocalPersistence,
  usePreferences,
  useRpc,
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
import type {EmitterRect} from '@conciv/mascot/solid'
import {createLauncherLayout} from '../shell/launcher/layout.js'
import {seedPlace} from '../shell/launcher/place.js'
import {createPlace} from '../shell/launcher/place-runner.js'
import {createPlaceStores} from '../shell/place-stores.js'
import {createDock} from '../shell/panel/dock.js'
import type {TriggerEdge} from '../shell/launcher/geometry.js'
import {createPanelSize} from '../shell/panel/size.js'
import {type PanelPlace} from '../shell/panel/place.js'
import {toRawHotkey} from '../lib/hotkey.js'
import {hostFocusTarget} from '../lib/host-focus.js'
import {latestQuickExitOptions} from '../lib/quick-search.js'
import {leaveScreen} from '../lib/leave-screen.js'
import {latestSettingsExitLink} from '../lib/view-link.js'
import {sessionPickerSearchSchema} from '../lib/session-search-schemas.js'
import {PanelChromeContext} from '../app/panel-chrome.js'
import {applySchemeClass, applySkinClass, createHostTheme, themeClasses} from '../lib/color-scheme.js'
import {createPreferences} from '../settings/create-preferences.js'
import {DialogProvider} from '@internal/frontend-app-api/plugin/dialog-stack'
import {PluginAttachment, PluginRoot} from '../runtime/plugin/root.js'
import type {ServerBinding} from '@internal/frontend-app-api/plugin/servers'
import {PluginOverlay, PluginPanelKeys} from '../shell/plugin-surfaces.js'
import '../styles.css'
import 'virtual:uno.css'

type MoveState = typeof SYSTEM_MOVE | undefined

const PanelCommandSchema = z.enum(['open', 'close', 'toggle'])

const EngineCommandSchema = z.object({apiBase: z.string()})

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
      state: input.state,
    })
  return router.navigate({to: '/panel', search: {open: true}, state: input.state})
}

type HostCommands = {
  readonly panel: Record<PanelCommand, () => Promise<void>>
  readonly rebind: (apiBase: string) => Promise<void>
}

function listenForHostCommands(element: HTMLElement, commands: HostCommands): void {
  const {panel, rebind} = commands
  const log = useLog()
  makeEventListener<ConcivEventMap, typeof PANEL_COMMAND_EVENT>(element, PANEL_COMMAND_EVENT, (event) => {
    const command = PanelCommandSchema.safeParse(event.detail)
    if (!command.success) {
      log.warn({
        message: 'the host sent a panel command the widget does not know',
        action: 'panel',
        error: command.error,
      })
      return
    }
    panel[command.data]().catch((error: unknown) => {
      log.error({message: 'the panel command failed', action: 'panel', command: command.data, error})
    })
  })
  makeEventListener<ConcivEventMap, typeof ENGINE_COMMAND_EVENT>(element, ENGINE_COMMAND_EVENT, (event) => {
    const command = EngineCommandSchema.safeParse(event.detail)
    if (!command.success) {
      log.warn({
        message: 'the host sent an engine command the widget cannot read',
        action: 'rebind',
        error: command.error,
      })
      return
    }
    rebind(command.data.apiBase).catch((error: unknown) => {
      log.error({message: 'the rebind the host asked for failed', action: 'rebind', error})
    })
  })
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
    app.platform.element.dispatchEvent(new CustomEvent(CONNECTION_CHANGED_EVENT, {detail: {connected: isConnected}}))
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
  const layout = createLauncherLayout()
  const phone = layout.narrow
  const sheet = () => settings.surface !== 'dock' && phone()
  const shutterOpen = useLocation({select: (location) => location.search.open === true})
  const href = useLocation({select: (location) => location.href})
  const leaveQuick = () => void router.navigate(latestQuickExitOptions(router))
  const locked = () => login !== undefined && engineLocked(login.status())
  const panelOpen = () => (Boolean(panelMatch()) || Boolean(connectMatch())) && shutterOpen()
  const launcherShown = () => preferences.launcher() === 'mascot' && settings.modal.enabled
  const [panelElement, setPanelElement] = createSignal<HTMLElement>()
  const rpc = useRpc()
  const localPersistence = useLocalPersistence()
  const seed = seedPlace({position: settings.modal.position, viewport: layout.viewport()})
  const kept = createPlaceStores({rpc, local: localPersistence, seed})
  const dockAllowed = () => launcherShown() && settings.surface !== 'dock'
  const drawer = (): TriggerEdge | null => {
    const {drag, value} = launcherPlace.api()
    return !drag?.broke && value.kind === 'docked' && dockAllowed() && !phone() ? value.edge : null
  }
  const dock = createDock({
    drawer,
    viewport: layout.viewport,
    stored: {width: kept.dockWidth, height: kept.dockHeight},
  })
  const launcherPlace = createPlace({
    stored: {
      value: kept.place.value,
      save: (value) => {
        const prior = kept.place.value()
        kept.place.save(value)
        if (!panelOpen() && dockAllowed() && prior.kind !== value.kind) {
          focusWhenShown(() => (value.kind === 'docked' ? tabShown() : launcherVisible()))
        }
      },
    },
    seed,
    open: panelOpen,
    sheet,
    launcherShown,
    dockAllowed,
    magnetic: kept.magnetic.value,
    panel: panelElement,
    sizes: () => ({
      viewport: layout.viewport(),
      panel: kept.size.value(),
      sheet: kept.sheet.value(),
      drawerWidth: dock.size('left'),
      drawerHeight: dock.size('top'),
      phone: phone(),
    }),
    setOpen: (open) => void (open ? panel.open() : panel.close()),
  })
  const tabShown = createMemo(() => launcherPlace.boxes().tab?.shown === true)
  const launcherVisible = createMemo(() => launcherPlace.boxes().launcher.shown)
  const focusWhenShown = createReaction(() => (tabShown() ? tabEl : fabEl)?.focus())
  const panelSize = createPanelSize({
    layout,
    boxes: launcherPlace.boxes,
    sheet,
    dock,
    stored: {size: kept.size, sheet: kept.sheet, dockWidth: kept.dockWidth, dockHeight: kept.dockHeight},
    isOpen: panelOpen,
    open: () => void panel.open(),
    close: () => void panel.close(),
  })
  const place: PanelPlace = {
    layout,
    dock,
    size: panelSize,
    api: launcherPlace.api,
    boxes: launcherPlace.boxes,
    band: launcherPlace.band,
    morphing: launcherPlace.morphing,
    sheet,
    positionable: () => dockAllowed() && !phone(),
    movable: () => panelOpen() && !phone() && settings.surface !== 'dock',
    reset: () => {
      kept.reset()
      launcherPlace.api().reset()
    },
  }
  const digitObstacle = createMemo((): EmitterRect | undefined => {
    if (!panelOpen() || settings.surface === 'dock') return undefined
    const box = launcherPlace.boxes().panel.box
    return {top: box.top, left: box.left, right: box.left + box.width, bottom: box.top + box.height}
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
  let tabEl: HTMLButtonElement | undefined
  let pendingFabFocus = false
  let hostRestoreTarget: HTMLElement | null = null

  const mascotRect = (): {x: number; y: number; width: number; height: number} | null => {
    if (preferences.launcher() !== 'mascot' || (fabEl && getComputedStyle(fabEl).visibility === 'hidden')) return null
    const rect = fabEl?.getBoundingClientRect()
    return rect ? {x: rect.x, y: rect.y, width: rect.width, height: rect.height} : null
  }
  const reportPanelState = () => {
    const open = panelOpen()
    context.platform.element.dispatchEvent(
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
      if (tabEl?.isConnected) {
        tabEl.focus()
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
    settings.surface === 'dock' &&
    !context.platform.element.dispatchEvent(new CustomEvent(DOCK_REVEAL_EVENT, {cancelable: true}))
  const panel: Record<PanelCommand, () => Promise<void>> = {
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
  listenForHostCommands(context.platform.element, {panel, rebind: context.rebind})

  createEffect(() => {
    panelOpen()
    connected()
    launcherShown()
    launcherPlace.boxes()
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
  })

  let layerTookEscape = false
  createEventListener(
    () => rootEl,
    'keydown',
    (event) => (layerTookEscape = event.defaultPrevented),
    {capture: true},
  )
  const onKeyDown = (event: KeyboardEvent & {currentTarget: HTMLDivElement; target: Element}) => {
    if (event.key !== 'Escape' || layerTookEscape || layers.anyOpen()) return
    if (panelSize.resizing()) {
      panelSize.cancelResize(event)
      return
    }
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
  const toggleMagnetic = () => {
    kept.magnetic.set(!kept.magnetic.value())
    kept.magnetic.save()
  }
  createHotkeys(() => [
    ...preferences
      .shortcut('togglePanel')
      .map((binding) => ({hotkey: toRawHotkey(binding), callback: () => void panel.toggle()})),
    ...(settings.quickTerminal.enabled
      ? preferences.shortcut('quickTerminal').map((binding) => ({hotkey: toRawHotkey(binding), callback: switchQuick}))
      : []),
    ...(launcherShown()
      ? preferences.shortcut('toggleMagnetic').map((binding) => ({
          hotkey: toRawHotkey(binding),
          callback: toggleMagnetic,
          options: {ignoreInputs: true},
        }))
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
        value={{
          close: () => void panel.close(),
          frame: setPanelElement,
          panel: panelElement,
          widget: () => rootEl,
          place,
        }}
      >
        <Outlet />
      </PanelChromeContext.Provider>
      <Show when={launcherShown()}>
        <ShellFab
          ref={(el) => {
            fabEl = el
            if (!pendingFabFocus) return
            pendingFabFocus = false
            el.focus()
          }}
          tabRef={(el) => (tabEl = el)}
          open={panelOpen}
          working={working}
          avoid={digitObstacle}
          suppressed={suppressed}
          locked={() => locked() && !panelOpen()}
          waiting={waiting}
          onToggle={() => void panel.toggle()}
          layout={layout}
          api={launcherPlace.api}
          boxes={launcherPlace.boxes}
          band={launcherPlace.band}
          dock={dock}
          magnetic={kept.magnetic.value}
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
