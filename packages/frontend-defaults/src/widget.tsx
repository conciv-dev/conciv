import {Suspense, onCleanup, untrack, type JSX} from 'solid-js'
import {CatchBoundary, useRouterState} from '@tanstack/solid-router'
import {render} from 'solid-js/web'
import {makeEventListener} from '@solid-primitives/event-listener'
import {once} from 'es-toolkit'
import {QueryClient, QueryClientProvider, type EngineClient} from '@conciv/client'
import {EnvironmentProvider} from '@conciv/ui-kit-system'
import {IconRegistryProvider} from '@conciv/ui-kit-chat'
import {CHAT_FONTS} from '@conciv/ui-kit-chat/theme/fonts'
import {WidgetLogContext} from '@conciv/frontend-plugin-api/host'
import type {GrabProvider} from '@conciv/grab'
import type {EngineDefinition, PanelDefinition, WidgetApi} from '@conciv/protocol/widget'
import type {ConcivSettingsInit, ConcivSurface} from '@conciv/types/config-types'
import {startWidgetLog} from '@internal/log/client'
import {DialogProvider} from '@internal/frontend-app-api/plugin/dialog-stack'
import {
  QueryContext,
  WidgetHostContext,
  useEngine,
  useLocalPersistence,
  type WidgetHost,
  type WidgetTimings,
} from './app/context.js'
import {EngineProvider, type WidgetEngine} from './app/engine-login.js'
import {SessionsProvider} from './app/sessions.js'
import {PersistenceProvider} from './data/app-data.js'
import {parseConcivSettings, type ConcivSettings} from './data/settings.js'
import {WIDGET_LAYER} from './lib/widget-layer.js'
import {registerFonts, registerWind4Properties, widgetSheet} from './lib/widget-styles.js'
import {WidgetRouter, defaultErrorComponent, type WidgetNavigation} from './router.js'
import {PendingPane} from './shell/pending.js'
import {BrowserTabProvider} from './runtime/browser-tab/tab-claim.js'
import type {DraftStore} from './runtime/persistence/drafts.js'
import {withShellBuiltins, type BuiltinPlugins} from './runtime/plugin/builtins.js'
import {
  PluginAttachment,
  PluginHostProvider,
  reserveComposedPlugins,
  type ComposedPlugin,
} from './runtime/plugin/root.js'
import {UiAgentProvider} from './agent/ui-agent.js'
import {PreferencesProvider} from './settings/create-preferences.js'
import {NoticeContextProvider} from './shell/notice-context.js'
import {ShellChrome, ShellProvider} from './shell/shell.js'
import './styles.css'
import 'virtual:uno.css'

export type WidgetOptions = {
  readonly engine: WidgetEngine
  readonly navigation: WidgetNavigation
  readonly settings?: ConcivSettingsInit
  readonly plugins?: readonly ComposedPlugin[]
  readonly builtins?: BuiltinPlugins
  readonly grabProvider?: GrabProvider
  readonly loginCode?: string
  readonly timings?: WidgetTimings
  readonly draftStore?: (writable: () => boolean) => DraftStore | undefined
}

export type WidgetTarget =
  | {readonly page: HTMLElement}
  | {readonly shadow: ShadowRoot}
  | {readonly document: HTMLElement}

export type WidgetMount = {readonly parts: Promise<WidgetApi>; readonly unmount: () => void}

type HostElement = {readonly root: ShadowRoot | Document; readonly container: HTMLElement; readonly remove: () => void}

const KEYBOARD_EVENTS = ['keydown', 'keypress', 'keyup'] as const

const EDITABLE_TAGS: readonly string[] = ['INPUT', 'TEXTAREA', 'SELECT']

const SELECTING_ATTRIBUTE = 'data-conciv-selecting'

function keepEditableKeysOffTheHostPage(root: ShadowRoot): Array<() => void> {
  const guard = (event: KeyboardEvent) => {
    const target = event.composedPath()[0]
    if (!(target instanceof HTMLElement) || !root.contains(target)) return
    if (EDITABLE_TAGS.includes(target.tagName) || target.isContentEditable) event.stopPropagation()
  }
  return KEYBOARD_EVENTS.map((type) => makeEventListener(document, type, guard))
}

function registerSelectionContainment(): void {
  if (document.querySelector('style[data-conciv-selection]')) return
  const style = document.createElement('style')
  style.setAttribute('data-conciv-selection', '')
  style.textContent = `html[${SELECTING_ATTRIBUTE}],html[${SELECTING_ATTRIBUTE}] *{user-select:none !important}`
  document.head.appendChild(style)
}

function keepSelectionInsideTheWidget(host: HTMLElement, root: ShadowRoot): Array<() => void> {
  const release = () => {
    document.documentElement.removeAttribute(SELECTING_ATTRIBUTE)
    host.style.removeProperty('user-select')
  }
  return [
    makeEventListener(root, 'pointerdown', () => {
      host.style.setProperty('user-select', 'text', 'important')
      document.documentElement.setAttribute(SELECTING_ATTRIBUTE, '')
    }),
    makeEventListener(document, 'pointerup', release),
    makeEventListener(document, 'pointercancel', release),
    makeEventListener(document, 'dragstart', release),
    makeEventListener(window, 'blur', release),
    release,
  ]
}

function styleShadow(root: ShadowRoot): HTMLElement {
  registerWind4Properties()
  root.adoptedStyleSheets = [widgetSheet()]
  const container = document.createElement('div')
  root.appendChild(container)
  return container
}

function createWidgetHost(target: WidgetTarget, surface: ConcivSurface): HostElement {
  registerFonts(CHAT_FONTS)
  if ('document' in target) return {root: document, container: target.document, remove: () => undefined}
  if ('shadow' in target) {
    const container = styleShadow(target.shadow)
    return {root: target.shadow, container, remove: () => container.remove()}
  }
  registerSelectionContainment()
  const host = document.createElement('div')
  host.setAttribute('data-conciv-root', '')
  target.page.appendChild(host)
  Object.assign(host.style, {
    pointerEvents: 'none',
    ...(surface === 'dock'
      ? {position: 'relative', width: '100%', height: '100%', contain: 'layout'}
      : {position: 'fixed', inset: '0', zIndex: String(WIDGET_LAYER)}),
  })
  const root = host.attachShadow({mode: 'open'})
  const releases = [...keepEditableKeysOffTheHostPage(root), ...keepSelectionInsideTheWidget(host, root)]
  const container = styleShadow(root)
  return {
    root,
    container,
    remove: () => {
      for (const release of releases) release()
      host.remove()
    },
  }
}

function WidgetLogProvider(props: {client: Promise<EngineClient>; batchIntervalMs?: number; children: JSX.Element}) {
  const logs = new AbortController()
  onCleanup(() => logs.abort())
  const client = untrack(() => props.client)
  const widgetLog = startWidgetLog(
    {logs: {write: async (input, options) => (await client).logs.write(input, options)}},
    logs.signal,
    {batchIntervalMs: untrack(() => props.batchIntervalMs)},
  )
  return <WidgetLogContext.Provider value={widgetLog}>{props.children}</WidgetLogContext.Provider>
}

function QueryProvider(props: {retryDelay?: number; children: JSX.Element}) {
  const retryDelay = untrack(() => props.retryDelay)
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {staleTime: Infinity, refetchOnWindowFocus: 'always', ...(retryDelay === undefined ? {} : {retryDelay})},
    },
  })
  onCleanup(() => queryClient.clear())
  return (
    <QueryContext.Provider value={queryClient}>
      <QueryClientProvider client={queryClient}>{props.children}</QueryClientProvider>
    </QueryContext.Provider>
  )
}

function Widget(props: {
  options: WidgetOptions
  settings: ConcivSettings
  root: ShadowRoot | Document
  expose: (made: Partial<WidgetApi>) => void
}): JSX.Element {
  const {options, root, expose, settings} = untrack(() => ({...props}))
  const builtins = withShellBuiltins(options.builtins)
  const plugins = reserveComposedPlugins(options.plugins ?? [], builtins)
  const timings = options.timings ?? {}
  const navigation = options.navigation
  const named = navigation !== 'browser' && 'widget' in navigation ? navigation : undefined
  const engineClient = Promise.withResolvers<EngineClient>()
  const host: WidgetHost = {
    settings,
    environment: {rootNode: root, document},
    grabProvider: options.grabProvider,
    timings,
  }
  function InnerWrap(wrap: {children: JSX.Element}): JSX.Element {
    const shown = useRouterState({select: (state) => state.resolvedLocation?.href})
    return (
      <Suspense fallback={<PendingPane />}>
        <CatchBoundary getResetKey={shown} errorComponent={defaultErrorComponent}>
          <ShellProvider>
            <SessionsProvider>
              <DialogProvider>
                <IconRegistryProvider>
                  <UiAgentProvider>
                    <PluginHostProvider composed={plugins} builtins={builtins} servers={useEngine().servers}>
                      <PluginAttachment>
                        <ShellChrome expose={(panel: PanelDefinition) => expose({panel})}>{wrap.children}</ShellChrome>
                      </PluginAttachment>
                    </PluginHostProvider>
                  </UiAgentProvider>
                </IconRegistryProvider>
              </DialogProvider>
            </SessionsProvider>
          </ShellProvider>
        </CatchBoundary>
      </Suspense>
    )
  }
  return (
    <WidgetLogProvider client={engineClient.promise} batchIntervalMs={timings.logBatchMs}>
      <QueryProvider retryDelay={timings.queryRetryDelayMs}>
        <WidgetHostContext.Provider value={host}>
          <EnvironmentProvider value={() => root}>
            <EngineProvider
              engine={options.engine}
              timings={timings.engine}
              loginCode={options.loginCode}
              onClient={engineClient.resolve}
            >
              <BrowserTabProvider widget={named?.widget} tab={named?.tab}>
                <PersistenceProvider draftStore={options.draftStore}>
                  <PreferencesProvider>
                    <NoticeContextProvider localPersistence={useLocalPersistence()}>
                      <WidgetRouter
                        navigation={navigation}
                        builtins={builtins}
                        innerWrap={InnerWrap}
                        expose={(engine: EngineDefinition) => expose({engine})}
                      />
                    </NoticeContextProvider>
                  </PreferencesProvider>
                </PersistenceProvider>
              </BrowserTabProvider>
            </EngineProvider>
          </EnvironmentProvider>
        </WidgetHostContext.Provider>
      </QueryProvider>
    </WidgetLogProvider>
  )
}

export function mountWidget(target: WidgetTarget, options: WidgetOptions): WidgetMount {
  const hostRouter = window.__TSR_ROUTER__
  const settings = parseConcivSettings(JSON.stringify(options.settings ?? {}))
  const host = createWidgetHost(target, settings.surface)
  const parts: Partial<WidgetApi> = {}
  const ready = Promise.withResolvers<WidgetApi>()
  const expose = (made: Partial<WidgetApi>): void => {
    Object.assign(parts, made)
    if (parts.panel !== undefined && parts.engine !== undefined)
      ready.resolve({panel: parts.panel, engine: parts.engine})
  }
  const leave = (): void => {
    host.remove()
    window.__TSR_ROUTER__ = hostRouter
  }
  try {
    const view = () => <Widget options={options} settings={settings} root={host.root} expose={expose} />
    const disposeTree = render(view, host.container)
    window.__TSR_ROUTER__ = hostRouter
    const unmount = once((): void => {
      try {
        disposeTree()
      } finally {
        leave()
      }
    })
    return {parts: ready.promise, unmount}
  } catch (error) {
    leave()
    throw error
  }
}
