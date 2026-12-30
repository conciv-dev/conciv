import {onCleanup, Show} from 'solid-js'
import {ShellFab} from '../shell/fab.js'
import {usePlatform} from '../app/platform.js'
import {useEngine} from '../app/engine-provider.js'
import type {ConcivRouterContext} from '../router.js'
import {PanelProvider, usePanel} from '../lib/panel.js'
import {AddressNotFound} from '../shell/route-error.js'
import {usePageHost} from '../app/page-host-provider.js'
import {createHostReport} from '../shell/host-report.js'
import {EnvironmentProvider} from '@conciv/ui-kit-system'
import {refuseStolenFocus} from '../shell/focus-theft.js'
import {createShellShortcuts} from '../shell/shortcuts.js'
import {LiveSessionsProvider} from '../app/live-sessions.js'
import {withShellBuiltins} from '../runtime/plugin/builtins.js'
import {PlacementProvider, usePlacement} from '../shell/placement.js'
import {PluginAttachment, PluginRoot} from '../runtime/plugin/root.js'
import {sessionPickerSearchSchema} from '../lib/session-search-schemas.js'
import {PluginOverlay, PluginPanelKeys} from '../shell/plugin-surfaces.js'
import {useHostTheme, usePreferences} from '../app/preferences-provider.js'
import {DialogProvider} from '@internal/frontend-app-api/plugin/dialog-stack'
import {LayersContext, makeLayerStack} from '@internal/frontend-app-api/lib/layers'
import {createRootRouteWithContext, Outlet, retainSearchParams, stripSearchParams} from '@tanstack/solid-router'
import '../styles.css'
import 'virtual:uno.css'

export const Route = createRootRouteWithContext<ConcivRouterContext>()({
  validateSearch: sessionPickerSearchSchema,
  search: {
    middlewares: [
      stripSearchParams({open: false, sessionSearch: '', allProjects: false}),
      retainSearchParams(['open', 'sessionSearch', 'allProjects', 'core', 'settings']),
    ],
  },
  component: AppRoot,
  notFoundComponent: AddressNotFound,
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
                  <PlacementProvider>
                    <RootChrome />
                  </PlacementProvider>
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
  const theme = useHostTheme()
  const preferences = usePreferences()
  const panel = usePanel()
  const placement = usePlacement()
  createHostReport()
  createShellShortcuts()
  refuseStolenFocus()

  return (
    <div
      class={theme().scheme}
      data-theme={theme().skin}
      data-chat-width={preferences.read('chatWidth')}
      ref={(element) => {
        panel.holdWidget(element)
        onCleanup(() => panel.holdWidget(undefined))
      }}
    >
      <Outlet />
      <Show when={placement.launcherShown()}>
        <ShellFab />
      </Show>
    </div>
  )
}
