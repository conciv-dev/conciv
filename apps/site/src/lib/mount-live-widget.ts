import type {ParsedLocation, RegisteredRouter} from '@tanstack/react-router'
import type {QueryClient} from '@tanstack/react-query'
import type {PluginEntry} from '@conciv/app'
import {
  CONNECTION_CHANGED_EVENT,
  PANEL_COMMAND_EVENT,
  PANEL_TOGGLED_EVENT,
  type PanelCommand,
  type WidgetConnectionChangedDetail,
  type WidgetPanelToggledDetail,
} from '@conciv/types/event-bus'
import {rootSearchSchema} from './search-schemas'
import {dismissTry, getTrySession} from './try-session.functions'
import {CONNECTED_KEY, readPanelToggle, shouldAutoOpen} from './try-state'
import {siteErrors} from '@conciv/errors'

type MountOptions = {
  readonly host: HTMLElement
  readonly router: RegisteredRouter
  readonly queryClient: QueryClient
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

function followTryParam(router: RegisteredRouter, host: HTMLElement): () => void {
  return router.subscribe('onResolved', ({fromLocation, toLocation}) => {
    const isRequested = tryRequested(toLocation)
    if (isRequested === tryRequested(fromLocation)) return
    const command: PanelCommand = isRequested ? 'open' : 'close'
    host.dispatchEvent(new CustomEvent(PANEL_COMMAND_EVENT, {detail: command}))
  })
}

function clearTryParam(router: RegisteredRouter): void {
  if (!tryRequested(router.state.location)) return
  void router
    .navigate({to: '.', search: (previous) => ({...previous, try: undefined}), replace: true, resetScroll: false})
    .catch(reportError)
}

function insideCaptureFrame(): boolean {
  try {
    return window.frameElement?.hasAttribute('data-conciv-capture') === true
  } catch {
    return false
  }
}

function dismissWhenClosedUnconnected(options: MountOptions, signal: AbortSignal): void {
  const {router} = options
  const seen = {open: false}
  options.host.addEventListener(
    PANEL_TOGGLED_EVENT,
    (event) => {
      if (!(event instanceof CustomEvent)) return
      const detail: WidgetPanelToggledDetail | null = event.detail
      if (!detail) return
      const action = readPanelToggle({wasOpen: seen.open, open: detail.open, connected: detail.connected})
      seen.open = detail.open
      if (action === 'none') return
      clearTryParam(router)
      if (action === 'dismiss') void dismissTry().catch(() => {})
    },
    {signal},
  )
}

function followConnection(options: MountOptions, signal: AbortSignal): void {
  options.queryClient.setQueryDefaults(CONNECTED_KEY, {gcTime: Infinity})
  options.host.addEventListener(
    CONNECTION_CHANGED_EVENT,
    (event) => {
      if (!(event instanceof CustomEvent)) return
      const detail: WidgetConnectionChangedDetail = event.detail
      options.queryClient.setQueryData(CONNECTED_KEY, detail.connected)
    },
    {signal},
  )
}

async function startWidget(options: MountOptions, signal: AbortSignal): Promise<void> {
  if (insideCaptureFrame()) return
  const tryParam = tryRequested(options.router.state.location)
  const widgetOpen = widgetRequested(options.router)
  const {token, dismissed} = await getTrySession()
  const defaultOpen = shouldAutoOpen({widgetOpen, tryParam, dismissed, widgetPresent: false}) || tryParam
  const [embed, tryIt, host] = await Promise.all([
    import('@conciv/app'),
    import('@conciv/plugin-try-it'),
    import('@conciv/frontend-plugin-api/host'),
  ])
  if (signal.aborted) return
  const setup = tryIt.default.setup
  if (setup === undefined) throw siteErrors.TRY_IT_NO_SETUP()
  const plugins = host
    .compose({
      'try-it': {...tryIt.default, windowEntry: async () => ({default: setup})},
    })
    .map((entry): PluginEntry => [entry, {token}])
  signal.addEventListener('abort', followTryParam(options.router, options.host), {once: true})
  dismissWhenClosedUnconnected(options, signal)
  followConnection(options, signal)
  const conciv = embed.createConciv(options.host, {plugins, settings: {defaultOpen}})
  signal.addEventListener('abort', () => conciv.unmount(), {once: true})
}

export function mountLiveWidget(options: MountOptions): () => void {
  const lifetime = new AbortController()
  startWidget(options, lifetime.signal).catch(reportError)
  return () => lifetime.abort()
}
