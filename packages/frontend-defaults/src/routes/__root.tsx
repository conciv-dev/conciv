import {
  Outlet,
  createRootRouteWithContext,
  retainSearchParams,
  stripSearchParams,
  useRouter,
} from '@tanstack/solid-router'
import {EnvironmentProvider} from '@conciv/ui-kit-system'
import {createHotkeys} from '@tanstack/solid-hotkeys'
import {Show} from 'solid-js'
import type {ConcivRouterContext} from '../router.js'
import {usePlatform} from '../app/platform.js'
import {usePageHost} from '../app/page-host-provider.js'
import {useHostTheme, usePreferences, useSettings} from '../app/preferences-provider.js'
import {LiveSessionsProvider} from '../app/live-sessions.js'
import {useEngine} from '../app/engine-provider.js'
import {useLogin} from '../app/login-provider.js'
import {LayersContext, makeLayerStack, useLayers} from '@internal/frontend-app-api/lib/layers'
import {ShellFab} from '../shell/fab.js'
import {engineLock} from '../app/reachability.js'
import {toRawHotkey} from '../lib/hotkey.js'
import {latestQuickExitOptions} from '../lib/quick-search.js'
import {sessionPickerSearchSchema} from '../lib/session-search-schemas.js'
import {PanelChromeProvider, usePanelChrome} from '../app/panel-chrome.js'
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
                <PanelChromeProvider>
                  <RootChrome />
                </PanelChromeProvider>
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
  const chrome = usePanelChrome()
  const theme = useHostTheme()
  const layers = useLayers()
  const preferences = usePreferences()
  const settings = useSettings()
  const router = useRouter()
  const locked = createLoginLocked()
  const switchQuick = () => {
    const revealed = chrome.revealDock()
    if (chrome.screen() === 'quick') {
      if (!revealed) void router.navigate(latestQuickExitOptions(router))
      return
    }
    void router.navigate({to: '/quick', search: {panes: [], focus: 0, from: router.latestLocation.href}})
  }
  createHotkeys(() => [
    ...preferences.shortcut('togglePanel').map((binding) => ({hotkey: toRawHotkey(binding), callback: chrome.toggle})),
    ...(settings.quickTerminal.enabled
      ? preferences.shortcut('quickTerminal').map((binding) => ({hotkey: toRawHotkey(binding), callback: switchQuick}))
      : []),
    ...(chrome.shown()
      ? preferences.shortcut('toggleMagnetic').map((binding) => ({
          hotkey: toRawHotkey(binding),
          callback: chrome.place.toggleMagnetic,
          options: {ignoreInputs: true},
        }))
      : []),
  ])

  return (
    <div
      class={theme().scheme}
      data-theme={theme().skin}
      data-chat-width={preferences.stored().chatWidth}
      ref={chrome.shell}
    >
      <Outlet />
      <Show when={chrome.shown()}>
        <ShellFab
          ref={chrome.fab}
          tabRef={chrome.tab}
          open={chrome.open}
          working={chrome.working}
          avoid={chrome.avoid}
          suppressed={() => (layers.anyHiding() ? '' : undefined)}
          locked={() => locked() && !chrome.open()}
          waiting={chrome.waiting}
          onToggle={chrome.toggle}
          layout={chrome.place.layout}
          api={chrome.place.api}
          boxes={chrome.place.boxes}
          band={chrome.place.band}
          dock={chrome.place.dock}
          magnetic={chrome.place.magnetic}
        />
      </Show>
    </div>
  )
}

function createLoginLocked(): () => boolean {
  const login = useLogin()
  return () => login !== undefined && engineLock(login.status()) !== null
}
