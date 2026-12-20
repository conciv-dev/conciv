import {
  Outlet,
  createRootRouteWithContext,
  retainSearchParams,
  stripSearchParams,
  useMatchRoute,
  useRouterState,
} from '@tanstack/solid-router'
import {EnvironmentProvider} from '@conciv/ui-kit-system'
import {Show, createReaction, createSignal, onCleanup, onMount} from 'solid-js'
import {makeEventListener} from '@solid-primitives/event-listener'
import {SYSTEM_MOVE} from '@internal/storage-history'
import type {ConcivRouterContext} from '../router.js'
import {reportPanelToHost, usePlatform} from '../app/platform.js'
import {usePageHost} from '../app/page-host-provider.js'
import {useHostTheme, usePreferences, useSettings} from '../app/preferences-provider.js'
import {LiveSessionsProvider, useLiveSessions} from '../app/live-sessions.js'
import {useConnected, useEngine} from '../app/engine-provider.js'
import {followActingNotice} from '../app/acting-notice.js'
import {followCoreAttention} from '../app/attention-sources.js'
import {LayersContext, makeLayerStack} from '@internal/frontend-app-api/lib/layers'
import {ShellFab} from '../shell/fab.js'
import {createPlacement} from '../shell/placement.js'
import {createShellShortcuts} from '../shell/shortcuts.js'
import {createFocusReturn} from '../lib/host-focus.js'
import {usePanelCommands, usePanelOpen, usePanelShutterOpen} from '../lib/panel-address.js'
import {useRoutedSessions} from '../lib/routed-sessions.js'
import {sessionPickerSearchSchema} from '../lib/session-search-schemas.js'
import {PanelChromeContext} from '../app/panel-chrome.js'
import {DialogProvider} from '@internal/frontend-app-api/plugin/dialog-stack'
import {PluginAttachment, PluginRoot} from '../runtime/plugin/root.js'
import {withShellBuiltins} from '../runtime/plugin/builtins.js'
import {PluginOverlay, PluginPanelKeys} from '../shell/plugin-surfaces.js'
import '../styles.css'
import 'virtual:uno.css'

export const Route = createRootRouteWithContext<ConcivRouterContext>()({
  validateSearch: sessionPickerSearchSchema,
  search: {
    middlewares: [
      stripSearchParams({sessionSearch: '', allProjects: false}),
      retainSearchParams(['open', 'sessionSearch', 'allProjects', 'core', 'settings']),
    ],
  },
  component: AppRoot,
})

function AppRoot() {
  const {servers} = useEngine()
  const platform = usePlatform()
  const rootNode = usePageHost().root
  const layers = makeLayerStack()

  return (
    <EnvironmentProvider value={() => rootNode}>
      <LiveSessionsProvider>
        <LayersContext.Provider value={layers}>
          <DialogProvider>
            <PluginRoot
              composed={platform.plugins ?? []}
              builtins={withShellBuiltins(platform.builtins)}
              servers={servers}
            >
              <PluginAttachment>
                <PluginPanelKeys />
                <RootChrome />
                <PluginOverlay />
              </PluginAttachment>
            </PluginRoot>
          </DialogProvider>
        </LayersContext.Provider>
      </LiveSessionsProvider>
    </EnvironmentProvider>
  )
}

function RootChrome() {
  const platform = usePlatform()
  const settings = useSettings()
  const theme = useHostTheme()
  const connected = useConnected()
  const liveSessions = useLiveSessions()
  const routedSessions = useRoutedSessions()
  const preferences = usePreferences()
  const panelOpen = usePanelOpen()
  const addressOpen = usePanelShutterOpen()
  const matchRoute = useMatchRoute()
  const routerPending = useRouterState({select: (state) => state.status === 'pending'})
  const closedPending = matchRoute({to: '/', pending: true})
  const closedSettled = matchRoute({to: '/'})
  const onClosed = () => Boolean(routerPending() ? closedPending() : closedSettled())
  const [panelElement, setPanelElement] = createSignal<HTMLElement>()
  const placement = createPlacement({
    panel: panelElement,
    widget: () => rootEl,
    setOpen: (open) => void (open ? verbs.open() : verbs.close()),
    onKindChanged: (docked) => focus.whenPartShows(docked),
  })

  const routed = () => routedSessions().routed
  const working = () => liveSessions.activityIn(routed()) === 'running'
  const waiting = followCoreAttention({
    liveSessions,
    active: routed,
    panelOpen,
    working,
  })

  let rootEl: HTMLDivElement | undefined
  let fabEl: HTMLButtonElement | undefined
  const focus = createFocusReturn({
    widget: () => rootEl,
    tab: placement.tab,
    fab: () => fabEl,
    boxes: placement.boxes,
  })

  const {revealDock} = reportPanelToHost({
    host: platform.host,
    id: platform.id,
    open: panelOpen,
    connected,
    launcherShown: placement.launcherShown,
    boxes: placement.boxes,
    fab: () => fabEl,
    launcher: preferences.launcher,
  })
  const {openPanel, closePanel, verbs} = usePanelCommands({focus, revealDock, waiting})
  followActingNotice({
    active: routed,
    panelOpen,
    open: (sessionId) => openPanel(undefined, sessionId),
  })
  const openOnLoad = () => {
    if (!settings.fromHost.defaultOpen && onClosed() && preferences.openOnLoad()) void openPanel(SYSTEM_MOVE)
  }
  const armOpenOnLoad = createReaction(openOnLoad)
  onMount(() => {
    if (settings.surface === 'dock' && !addressOpen()) void openPanel(SYSTEM_MOVE)
    if (settings.fromHost.defaultOpen) {
      if (onClosed() && settings.defaultOpen) void openPanel(SYSTEM_MOVE)
    }
    if (preferences.status() === 'success') openOnLoad()
    else armOpenOnLoad(() => preferences.status() === 'success')
  })
  makeEventListener(document, 'pointerdown', (event: PointerEvent) => {
    if (!preferences.read('closeOnOutsideClick') || !panelOpen() || settings.surface === 'dock') return
    const root = rootEl?.getRootNode()
    const widget = root instanceof ShadowRoot ? root.host : rootEl
    if (widget && !event.composedPath().includes(widget)) void closePanel(false)
  })
  onMount(() => onCleanup(platform.panel.setTarget(verbs)))

  createShellShortcuts({verbs, placement, revealDock})

  return (
    <div
      class={theme().scheme}
      data-theme={theme().skin}
      data-chat-width={preferences.read('chatWidth')}
      ref={(el) => (rootEl = el)}
    >
      <PanelChromeContext.Provider
        value={{
          close: () => void verbs.close(),
          frame: setPanelElement,
          panel: panelElement,
          widget: () => rootEl,
          place: placement,
        }}
      >
        <Outlet />
      </PanelChromeContext.Provider>
      <Show when={placement.launcherShown()}>
        <ShellFab
          ref={(el) => {
            fabEl = el
            focus.focusPart()
          }}
          place={placement}
          working={working}
          waiting={waiting}
          onToggle={() => void verbs.toggle()}
        />
      </Show>
    </div>
  )
}
