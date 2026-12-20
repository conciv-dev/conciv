import {Outlet, createRootRouteWithContext, retainSearchParams, stripSearchParams} from '@tanstack/solid-router'
import {EnvironmentProvider} from '@conciv/ui-kit-system'
import {Show, createSignal, onCleanup, onMount} from 'solid-js'
import type {ConcivRouterContext} from '../router.js'
import {reportPanelToHost, usePlatform} from '../app/platform.js'
import {usePageHost} from '../app/page-host-provider.js'
import {useHostTheme, usePreferences} from '../app/preferences-provider.js'
import {LiveSessionsProvider} from '../app/live-sessions.js'
import {useConnected, useEngine} from '../app/engine-provider.js'
import {followActingNotice} from '../app/acting-notice.js'
import {LayersContext, makeLayerStack} from '@internal/frontend-app-api/lib/layers'
import {ShellFab} from '../shell/fab.js'
import {createPlacement} from '../shell/placement.js'
import {createShellShortcuts} from '../shell/shortcuts.js'
import {PanelProvider, usePanel, usePanelOpen} from '../lib/panel-address.js'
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
                <PanelProvider>
                  <RootChrome />
                </PanelProvider>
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
  const theme = useHostTheme()
  const connected = useConnected()
  const preferences = usePreferences()
  const panel = usePanel()
  const panelOpen = usePanelOpen()
  const [panelElement, setPanelElement] = createSignal<HTMLElement>()
  const placement = createPlacement({panel: panelElement, widget: () => rootEl})

  let rootEl: HTMLDivElement | undefined
  reportPanelToHost({
    host: platform.host,
    id: platform.id,
    open: panelOpen,
    connected,
    launcherShown: placement.launcherShown,
    boxes: placement.boxes,
    fab: panel.fab,
    launcher: preferences.launcher,
  })
  followActingNotice({
    active: panel.routed,
    panelOpen,
    open: (sessionId) => panel.openPanel(undefined, sessionId),
  })
  onMount(() => onCleanup(platform.panel.setTarget(panel.verbs)))

  createShellShortcuts({placement})

  return (
    <div
      class={theme().scheme}
      data-theme={theme().skin}
      data-chat-width={preferences.read('chatWidth')}
      ref={(el) => {
        rootEl = el
        panel.holdWidget(el)
      }}
    >
      <PanelChromeContext.Provider
        value={{
          close: () => void panel.verbs.close(),
          frame: setPanelElement,
          panel: panelElement,
          widget: () => rootEl,
          place: placement,
        }}
      >
        <Outlet />
      </PanelChromeContext.Provider>
      <Show when={placement.launcherShown()}>
        <ShellFab place={placement} />
      </Show>
    </div>
  )
}
