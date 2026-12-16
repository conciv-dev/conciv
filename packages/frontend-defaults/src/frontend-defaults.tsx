import {untrack, type JSX} from 'solid-js'
import {RouterProvider} from '@tanstack/solid-router'
import {createConcivRouter} from './router.js'
import {PlatformProvider, type Platform} from './app/platform.js'
import {BrowserTabProvider} from './runtime/browser-tab/browser-tab-provider.js'
import {WidgetLogProvider} from './app/widget-log-provider.js'
import {SetupErrorsProvider} from './app/setup-errors.js'
import {PageHostProvider} from './app/page-host-provider.js'
import {EngineProvider} from './app/engine-provider.js'
import {LoginProvider} from './app/login-provider.js'
import {NoticesProvider} from './shell/notice-context.js'
import {PreferencesProvider} from './app/preferences-provider.js'
import {DraftsProvider} from './app/drafts-provider.js'
import {QueryProvider} from './app/query-provider.js'
import {HistoryProvider} from './app/history-provider.js'
import {SessionsProvider} from './app/sessions-provider.js'

export {createDraftStore, type DraftStore} from './runtime/persistence/drafts.js'
export {WIDGET_LAYER} from './lib/widget-layer.js'
export type {BuiltinPlugins, DeclaredToolGroup} from './runtime/plugin/builtins.js'
export type {ComposedPlugin} from './runtime/plugin/root.js'
export type {ConnectedEngine, EngineSource, Platform} from './app/platform.js'

function WidgetApp(): JSX.Element {
  const router = createConcivRouter()
  return <RouterProvider router={router} />
}

export function ConcivApp(props: {platform: Platform}): JSX.Element {
  return (
    <PlatformProvider value={untrack(() => props.platform)}>
      <QueryProvider>
        <PageHostProvider>
          <SetupErrorsProvider>
            <BrowserTabProvider>
              <EngineProvider>
                <WidgetLogProvider>
                  <LoginProvider>
                    <NoticesProvider>
                      <PreferencesProvider>
                        <DraftsProvider>
                          <SessionsProvider>
                            <HistoryProvider>
                              <WidgetApp />
                            </HistoryProvider>
                          </SessionsProvider>
                        </DraftsProvider>
                      </PreferencesProvider>
                    </NoticesProvider>
                  </LoginProvider>
                </WidgetLogProvider>
              </EngineProvider>
            </BrowserTabProvider>
          </SetupErrorsProvider>
        </PageHostProvider>
      </QueryProvider>
    </PlatformProvider>
  )
}
