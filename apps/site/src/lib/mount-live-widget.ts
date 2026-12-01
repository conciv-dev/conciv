import type {ParsedLocation, RegisteredRouter} from '@tanstack/react-router'
import type {ConcivHandle, Panel, PluginEntry} from '@conciv/app'
import {
  CONNECTION_CHANGED_EVENT,
  PANEL_TOGGLED_EVENT,
  type WidgetConnectionChangedDetail,
  type WidgetPanelToggledDetail,
} from '@conciv/types/event-bus'
import {rootSearchSchema} from './search-schemas'
import {dismissTry, getTrySession} from './try-session.functions'
import {readPanelToggle, shouldAutoOpen} from './try-state'
import {siteErrors} from '@conciv/errors'

declare global {
  interface WindowEventMap {
    [PANEL_TOGGLED_EVENT]: CustomEvent<WidgetPanelToggledDetail>
    [CONNECTION_CHANGED_EVENT]: CustomEvent<WidgetConnectionChangedDetail>
  }
}

type PanelApi = (typeof Panel)['T']

export type LiveWidgetState = {
  readonly starting: boolean
  readonly panel: PanelApi | undefined
  readonly connected: boolean
}

type MountOptions = {
  readonly host: HTMLElement
  readonly router: RegisteredRouter
  readonly report: (state: LiveWidgetState) => void
}

function tryRequested(location: ParsedLocation | undefined): boolean {
  if (location === undefined) return false
  return rootSearchSchema.parse(location.search).try === 1
}

function widgetRequested(router: RegisteredRouter): boolean {
  const {location} = router.state
  const requested = rootSearchSchema.parse(location.search).widget
  return requested ?? router.matchRoutes(location).some((match) => match.routeId === '/')
}

function followTryParam(router: RegisteredRouter, panel: PanelApi, signal: AbortSignal): void {
  const unsubscribe = router.subscribe('onResolved', ({fromLocation, toLocation}) => {
    const isRequested = tryRequested(toLocation)
    if (isRequested === tryRequested(fromLocation)) return
    const command = isRequested ? panel.open() : panel.close()
    command.catch((error: unknown) => console.error('conciv panel did not follow the try param', error))
  })
  signal.addEventListener('abort', unsubscribe, {once: true})
}

function clearTryParam(router: RegisteredRouter): void {
  if (!tryRequested(router.state.location)) return
  void router
    .navigate({to: '.', search: (previous) => ({...previous, try: undefined}), replace: true, resetScroll: false})
    .catch((error: unknown) => console.error('conciv try param could not be cleared', error))
}

function insideCaptureFrame(): boolean {
  try {
    return window.frameElement?.hasAttribute('data-conciv-capture') === true
  } catch {
    return false
  }
}

function dismissWhenClosedUnconnected(router: RegisteredRouter, conciv: ConcivHandle, signal: AbortSignal): void {
  const seen = {open: false}
  window.addEventListener(
    PANEL_TOGGLED_EVENT,
    (event) => {
      const detail = event.detail
      if (detail.instance !== conciv.instance()) return
      const action = readPanelToggle({wasOpen: seen.open, open: detail.open, connected: detail.connected})
      seen.open = detail.open
      if (action === 'none') return
      clearTryParam(router)
      if (action === 'dismiss') void dismissTry().catch(() => {})
    },
    {signal},
  )
}

async function startWidget(options: MountOptions, signal: AbortSignal): Promise<ConcivHandle | undefined> {
  if (insideCaptureFrame()) return undefined
  const {token, dismissed} = await getTrySession()
  const [embed, tryIt, host] = await Promise.all([
    import('@conciv/app'),
    import('@conciv/plugin-try-it'),
    import('@conciv/frontend-plugin-api/host'),
  ])
  if (signal.aborted) return undefined
  const tryParam = tryRequested(options.router.state.location)
  const widgetOpen = widgetRequested(options.router)
  const defaultOpen = shouldAutoOpen({widgetOpen, tryParam, dismissed, widgetPresent: false}) || tryParam
  const setup = tryIt.default.setup
  if (setup === undefined) throw siteErrors.TRY_IT_NO_SETUP()
  const plugins = host
    .compose({
      'try-it': {...tryIt.default, windowEntry: async () => ({default: setup})},
    })
    .map((entry): PluginEntry => [entry, {token}])
  const conciv = embed.createConciv({plugins, settings: {defaultOpen}, apiBase: ''})
  const panel = conciv.rpc(embed.Panel)
  const state = {ready: false, connected: false}
  const report = (): void =>
    options.report({
      starting: !state.ready,
      panel: state.ready ? panel : undefined,
      connected: state.connected,
    })
  window.addEventListener(
    CONNECTION_CHANGED_EVENT,
    (event) => {
      if (event.detail.instance !== conciv.instance()) return
      state.connected = event.detail.connected
      report()
    },
    {signal},
  )
  dismissWhenClosedUnconnected(options.router, conciv, signal)
  followTryParam(options.router, panel, signal)
  await conciv.mount(options.host)
  if (signal.aborted) return conciv
  state.ready = true
  report()
  return conciv
}

const NO_WIDGET: LiveWidgetState = {starting: false, panel: undefined, connected: false}

export function mountLiveWidget(options: MountOptions): () => void {
  const lifetime = new AbortController()
  options.report({...NO_WIDGET, starting: true})
  const started = startWidget(options, lifetime.signal).catch((error: unknown) => {
    console.error('conciv live widget mount failed', error)
    return undefined
  })
  void started.then((conciv) => {
    if (conciv === undefined && !lifetime.signal.aborted) options.report(NO_WIDGET)
  })
  return () => {
    lifetime.abort()
    options.report(NO_WIDGET)
    void started.then((conciv) => conciv?.unmount())
  }
}
