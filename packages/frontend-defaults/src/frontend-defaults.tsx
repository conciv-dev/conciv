import {Show, createResource, onCleanup, untrack, type JSX} from 'solid-js'
import {RouterProvider} from '@tanstack/solid-router'
import {useLog} from '@conciv/frontend-plugin-api/host'
import type {Log} from 'evlog'
import {createConcivRouter} from './router.js'
import {PlatformProvider, type Platform} from './app/platform.js'
import {BrowserTabProvider} from './runtime/browser-tab/browser-tab-provider.js'
import {UrlRedactorsProvider} from './app/url-redactors-provider.js'
import {WidgetLogProvider} from './app/widget-log-provider.js'
import {SetupErrorsProvider} from './app/setup-errors.js'
import {PageHostProvider} from './app/page-host-provider.js'
import {EngineProvider} from './app/engine-provider.js'
import {LoginProvider} from './app/login-provider.js'
import {NoticesProvider} from './shell/notice-context.js'
import {PreferencesProvider} from './app/preferences-provider.js'
import {DraftsProvider} from './app/drafts-provider.js'
import {QueryProvider} from './app/query-provider.js'
import {HistoryProvider, useHistory} from './app/history-provider.js'
import {SessionsProvider} from './app/sessions-provider.js'

export {createDraftStore, type DraftStore} from './runtime/persistence/drafts.js'
export {WIDGET_LAYER} from './lib/widget-layer.js'
export type {BuiltinPlugins, DeclaredToolGroup} from './runtime/plugin/builtins.js'
export type {ComposedPlugin} from './runtime/plugin/root.js'
export type {ConnectedEngine, EngineSource, Platform} from './app/platform.js'

type ConcivRouter = ReturnType<typeof createConcivRouter>

function loadKnownLocation(
  router: ConcivRouter,
  settled: Promise<void>,
  unmounted: AbortSignal,
  log: Log,
): Promise<void> {
  return settled.then(() => {
    if (unmounted.aborted) return
    router.load().catch((error: unknown) => {
      log.error({
        message: 'the router did not load the widget’s first location',
        action: 'widget',
        error,
      })
    })
  })
}

function RouterView(props: {router: ConcivRouter}): JSX.Element {
  const router = untrack(() => props.router)
  const {settled} = useHistory()
  const log = useLog()
  const unmounted = new AbortController()
  onCleanup(() => {
    unmounted.abort()
    router._tx?.[0].abort()
  })
  const [known] = createResource(() => loadKnownLocation(router, settled, unmounted.signal, log))
  return (
    <Show when={known.state === 'ready'}>
      <RouterProvider router={router} />
    </Show>
  )
}

function WidgetApp(): JSX.Element {
  const router = createConcivRouter()
  return <RouterView router={router} />
}

export function ConcivApp(props: {platform: Platform}): JSX.Element {
  return (
    <PlatformProvider value={untrack(() => props.platform)}>
      <QueryProvider>
        <PageHostProvider>
          <SetupErrorsProvider>
            <UrlRedactorsProvider>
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
            </UrlRedactorsProvider>
          </SetupErrorsProvider>
        </PageHostProvider>
      </QueryProvider>
    </PlatformProvider>
  )
}
