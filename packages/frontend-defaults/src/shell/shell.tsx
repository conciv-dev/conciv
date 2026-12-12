import {Show, createEffect, createMemo, createReaction, createSignal, on, untrack, type JSX} from 'solid-js'
import {getRouteApi, useLocation, useRouter, useRouterState, type AnyRouter} from '@tanstack/solid-router'
import {createEventListener, makeEventListener} from '@solid-primitives/event-listener'
import {createHotkeys} from '@tanstack/solid-hotkeys'
import {useQuery} from '@conciv/client'
import {SYSTEM_MOVE} from '@internal/storage-history'
import type {PanelDefinition} from '@conciv/protocol/widget'
import {CONNECTION_CHANGED_EVENT, DOCK_REVEAL_EVENT, PANEL_TOGGLED_EVENT} from '@conciv/types/event-bus'
import type {EmitterRect} from '@conciv/mascot/solid'
import {LayersContext, makeLayerStack} from '@internal/frontend-app-api/lib/layers'
import type {ServerBinding} from '@internal/frontend-app-api/plugin/servers'
import {
  ShellContext,
  useShell,
  useWarmSession,
  useAppData,
  useAppQueryClient,
  useEngine,
  useHostTheme,
  useLocalPersistence,
  usePreferences,
  useSettings,
  useTimings,
} from '../app/context.js'
import {makeLiveSessions} from '../app/live-sessions.js'
import {createWarmSession, newestSessionId} from '../app/warm-session.js'
import {createAttention} from '../app/attention.js'
import {followCoreAttention} from '../app/attention-sources.js'
import {engineLocked} from '../app/engine-login.js'
import {PanelChromeContext} from '../app/panel-chrome.js'
import {useNotices} from './notice-context.js'
import {ShellFab} from './fab.js'
import {createLauncherLayout} from './launcher/layout.js'
import {seedPlace} from './launcher/place.js'
import {createPlace} from './launcher/place-runner.js'
import type {TriggerEdge} from './launcher/geometry.js'
import {createPlaceStores} from './place-stores.js'
import {createDock} from './panel/dock.js'
import {createPanelSize} from './panel/size.js'
import type {PanelPlace} from './panel/place.js'
import {toRawHotkey} from '../lib/hotkey.js'
import {hostFocusTarget} from '../lib/host-focus.js'
import {latestQuickExitOptions} from '../lib/quick-search.js'
import {leaveScreen} from '../lib/leave-screen.js'
import {latestSettingsExitLink} from '../lib/view-link.js'
import {themeClasses} from '../lib/color-scheme.js'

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
  input: {waitingOn: string | undefined; onPanel: boolean; warm: string | undefined; state: MoveState},
): Promise<void> {
  if (input.waitingOn === undefined && input.onPanel) return setShutter(router, true, input.state)
  const sessionId = input.waitingOn ?? input.warm
  if (sessionId)
    return router.navigate({to: '/panel/$sessionId', params: {sessionId}, search: {open: true}, state: input.state})
  return router.navigate({to: '/panel', search: {open: true}, state: input.state})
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

function createActiveSession(warm: () => string | undefined): () => string | null {
  const engine = useEngine()
  const panelParams = getRouteApi('/panel/_authed/$sessionId').useParams({shouldThrow: false})
  const pipParams = getRouteApi('/pip/$sessionId').useParams({shouldThrow: false})
  const quickSearch = getRouteApi('/quick').useSearch({shouldThrow: false})
  const sessionFromRoute = (): string | null => {
    const panel = panelParams()
    if (panel) return panel.sessionId
    const pip = pipParams()
    if (pip) return pip.sessionId
    const quick = quickSearch()
    if (!quick) return null
    return quick.panes[Math.min(quick.focus, quick.panes.length - 1)] ?? null
  }
  const sessionThisConnection = createMemo(
    on(engine.connectionGeneration, () =>
      createMemo<string | null>((previous) => sessionFromRoute() ?? previous ?? warm() ?? null, null),
    ),
  )
  const activeSession = (): string | null => sessionThisConnection()()
  engine.bindActiveSession(activeSession)
  return activeSession
}

function createAnnouncer() {
  const [polite, setPolite] = createSignal('')
  const [assertive, setAssertive] = createSignal('')
  const announce = (message: string, loud = false) => (loud ? setAssertive(message) : setPolite(message))
  return {polite, assertive, announce}
}

function whenFirstTrue(condition: () => boolean, run: () => void): () => boolean {
  return createMemo((done: boolean) => {
    if (done || !condition()) return done
    untrack(run)
    return true
  }, false)
}

function useLatestRoutes(): (id: '/panel' | '/panel/connect' | '/quick' | '/' | '/login') => boolean {
  const router = useRouter()
  const pathname = useLocation({select: (location) => location.pathname})
  const ids = createMemo(() => router.getMatchedRoutes(pathname())[0].map((route) => route.id))
  return (id) => ids().includes(id)
}

function openShell() {
  const engine = useEngine()
  const data = useAppData()
  const queryClient = useAppQueryClient()
  const notices = useNotices()
  const announcer = createAnnouncer()
  const layers = makeLayerStack()
  const suppressed = (): '' | undefined => (layers.anyHiding() ? '' : undefined)
  const [arrivedFromConnect, setArrivedFromConnect] = createSignal(false)
  const connectBind = async (server: ServerBinding): Promise<string> => {
    if (engine.apiBase() !== server.apiBase) engine.bindApiBase?.(server.apiBase, server.token)
    const sessionId = await newestSessionId(queryClient, data)
    setArrivedFromConnect(true)
    return sessionId
  }
  const warm = createWarmSession(data, engine.connected, queryClient)
  const activeSession = createActiveSession(warm.sessionId)
  const liveSessions = makeLiveSessions({
    active: activeSession,
    rpc: engine.rpc,
    connection: engine.connection,
    generation: engine.connectionGeneration,
    appData: data,
    queryClient,
    announce: announcer.announce,
    notify: notices.notify,
    timings: useTimings(),
  })
  const attention = createAttention()
  createEffect(() => {
    const isConnected = engine.connected()
    window.dispatchEvent(new CustomEvent(CONNECTION_CHANGED_EVENT, {detail: {connected: isConnected}}))
  })

  return {
    liveSessions,
    warmSession: warm,
    activeSession,
    attention,
    announce: announcer.announce,
    layers,
    suppressed,
    arrivedFromConnect,
    connectBind,
    messages: {polite: announcer.polite, assertive: announcer.assertive},
  }
}

export type Shell = ReturnType<typeof openShell>

export function ShellProvider(props: {children: JSX.Element}): JSX.Element {
  const shell = openShell()
  return (
    <ShellContext.Provider value={shell}>
      <LayersContext.Provider value={shell.layers}>{props.children}</LayersContext.Provider>
    </ShellContext.Provider>
  )
}

export function ShellChrome(props: {expose: (panel: PanelDefinition) => void; children: JSX.Element}): JSX.Element {
  const {liveSessions, activeSession, attention, layers, suppressed, messages} = useShell()
  const warm = useWarmSession()
  const engine = useEngine()
  const settings = useSettings()
  const preferences = usePreferences()
  const theme = useHostTheme()
  const router = useRouter()
  const latestRoutes = useLatestRoutes()
  const panelRoute = () => latestRoutes('/panel')
  const connectMatch = () => latestRoutes('/panel/connect')
  const quickMatch = () => latestRoutes('/quick')
  const closedMatch = () => latestRoutes('/')
  const loginMatch = () => latestRoutes('/login')
  const panelMatch = (): boolean => panelRoute() && !connectMatch()
  const layout = createLauncherLayout()
  const phone = layout.narrow
  const sheet = () => settings.surface !== 'dock' && phone()
  const shutterOpen = useLocation({select: (location) => location.search.open === true})
  const href = useLocation({select: (location) => location.href})
  const leaveQuick = () => void router.navigate(latestQuickExitOptions(router))
  const locked = () => engine.login !== undefined && engineLocked(engine.login.status())
  const panelOpen = () => panelRoute() && shutterOpen()
  const launcherShown = () => preferences.launcher() === 'mascot' && settings.modal.enabled
  const [panelElement, setPanelElement] = createSignal<HTMLElement>()
  const seed = seedPlace({position: settings.modal.position, viewport: layout.viewport()})
  const kept = createPlaceStores({rpc: engine.rpc, local: useLocalPersistence(), seed})
  const dockAllowed = () => launcherShown() && settings.surface !== 'dock'
  const drawer = (): TriggerEdge | null => {
    const {drag, value} = launcherPlace.api()
    return !drag?.broke && value.kind === 'docked' && dockAllowed() && !phone() ? value.edge : null
  }
  const dock = createDock({drawer, viewport: layout.viewport, stored: {width: kept.dockWidth, height: kept.dockHeight}})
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

  const activeRowRunning = createStoredRunning(activeSession, engine.connected)
  const working = () => {
    const activity = liveSessions.activityIn(activeSession())
    if (activity === 'unmounted') return activeRowRunning()
    return activity === 'running'
  }
  const waiting = followCoreAttention({attention, liveSessions, active: activeSession, panelOpen, working})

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
    window.dispatchEvent(
      new CustomEvent(PANEL_TOGGLED_EVENT, {
        detail: {open, connected: engine.connected(), mascotRect: open ? null : mascotRect()},
      }),
    )
  }
  const showPanel = (state?: MoveState): Promise<void> => {
    if (!panelOpen()) hostRestoreTarget = rootEl ? hostFocusTarget(rootEl) : null
    return openPanelOn(router, {
      waitingOn: waiting().at(-1)?.sessionId,
      onPanel: panelRoute(),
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
  const loaded = useRouterState({select: (state) => state.resolvedLocation !== undefined})
  whenFirstTrue(
    () => loaded() && preferences.status() === 'success',
    () => {
      if (!settings.fromHost.defaultOpen && preferences.openOnLoad() && closedMatch()) void showPanel(SYSTEM_MOVE)
    },
  )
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

  createEffect(on([panelOpen, engine.connected, launcherShown, launcherPlace.boxes], reportPanelState))

  const expose = untrack(() => props.expose)
  whenFirstTrue(loaded, () => {
    const opensOnLoad = () =>
      (settings.surface === 'dock' && panelMatch() && !shutterOpen()) || (settings.defaultOpen && closedMatch())
    if (opensOnLoad()) void showPanel(SYSTEM_MOVE)
    expose(panel)
  })
  makeEventListener(window, 'resize', reportPanelState)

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
    leaveScreen(router, activeSession())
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
        {props.children}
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
        {messages.polite()}
      </div>
      <div class="sr-only" role="alert" aria-live="assertive" aria-label="conciv alerts">
        {messages.assertive()}
      </div>
    </div>
  )
}
