import type {ParsedLocation, RegisteredRouter} from '@tanstack/react-router'
import {MutationObserver, queryOptions, skipToken, type QueryClient} from '@tanstack/react-query'
import type {ConcivHandle, Panel, PluginEntry} from '@conciv/app'
import {PANEL_TOGGLED_EVENT, type WidgetPanelToggledDetail} from '@conciv/types/event-bus'
import {rootSearchSchema} from './search-schemas'
import {dismissTry, getTrySession} from './try-session.functions'
import {readPanelToggle, shouldAutoOpen} from './try-state'
import {siteErrors} from '@conciv/errors'

declare global {
  interface WindowEventMap {
    [PANEL_TOGGLED_EVENT]: CustomEvent<WidgetPanelToggledDetail>
  }
}

type MountOptions = {readonly host: HTMLElement; readonly router: RegisteredRouter; readonly queryClient: QueryClient}

export const PANEL_COMMAND_KEY = ['conciv-panel-command']

const livePanel = queryOptions<Panel | null>({
  queryKey: ['conciv-live-panel'],
  queryFn: skipToken,
  staleTime: Infinity,
  gcTime: Infinity,
})

export function commandLivePanel(queryClient: QueryClient, command: 'open' | 'close'): void {
  const panel = queryClient.getQueryData(livePanel.queryKey)
  if (!panel) return
  new MutationObserver(queryClient, {mutationKey: PANEL_COMMAND_KEY, mutationFn: () => panel[command]()})
    .mutate()
    .catch((error: unknown) => console.error(`conciv panel did not ${command}`, error))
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

function followTryParam(router: RegisteredRouter, queryClient: QueryClient): () => void {
  return router.subscribe('onResolved', ({fromLocation, toLocation}) => {
    const isRequested = tryRequested(toLocation)
    if (isRequested === tryRequested(fromLocation)) return
    commandLivePanel(queryClient, isRequested ? 'open' : 'close')
  })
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

function dismissWhenClosedUnconnected(router: RegisteredRouter, signal: AbortSignal): void {
  const seen = {open: false}
  window.addEventListener(
    PANEL_TOGGLED_EVENT,
    (event) => {
      const detail = event.detail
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

async function startWidget(options: MountOptions, signal: AbortSignal): Promise<ConcivHandle | undefined> {
  if (insideCaptureFrame()) return undefined
  const tryParam = tryRequested(options.router.state.location)
  const widgetOpen = widgetRequested(options.router)
  const {token, dismissed} = await getTrySession()
  const defaultOpen = shouldAutoOpen({widgetOpen, tryParam, dismissed, widgetPresent: false}) || tryParam
  const [embed, tryIt, host] = await Promise.all([
    import('@conciv/app'),
    import('@conciv/plugin-try-it'),
    import('@conciv/frontend-plugin-api/host'),
  ])
  if (signal.aborted) return undefined
  const setup = tryIt.default.setup
  if (setup === undefined) throw siteErrors.TRY_IT_NO_SETUP()
  const plugins = host
    .compose({
      'try-it': {...tryIt.default, windowEntry: async () => ({default: setup})},
    })
    .map((entry): PluginEntry => [entry, {token}])
  const conciv = embed.createConciv({plugins, settings: {defaultOpen}})
  options.queryClient.setQueryData(livePanel.queryKey, conciv.rpc(embed.Panel))
  dismissWhenClosedUnconnected(options.router, signal)
  await conciv.mount(options.host)
  return conciv
}

export function mountLiveWidget(options: MountOptions): () => void {
  const lifetime = new AbortController()
  const unsubscribe = followTryParam(options.router, options.queryClient)
  const started = startWidget(options, lifetime.signal).catch((error: unknown) => {
    console.error('conciv live widget mount failed', error)
    return undefined
  })
  return () => {
    lifetime.abort()
    unsubscribe()
    options.queryClient.removeQueries({queryKey: livePanel.queryKey})
    void started.then((conciv) => conciv?.unmount())
  }
}
