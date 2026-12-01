import type {ParsedLocation, RegisteredRouter} from '@tanstack/react-router'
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

type MountOptions = {readonly host: HTMLElement; readonly router: RegisteredRouter}

function tryRequested(location: ParsedLocation | undefined): boolean {
  if (location === undefined) return false
  return rootSearchSchema.parse(location.search).try === 1
}

function widgetRequested(router: RegisteredRouter): boolean {
  const {location} = router.state
  const requested = rootSearchSchema.parse(location.search).widget
  return requested ?? router.matchRoutes(location).some((match) => match.routeId === '/')
}

function followTryParam(router: RegisteredRouter, panel: NonNullable<(typeof Panel)['T']>, signal: AbortSignal): void {
  const unsubscribe = router.subscribe('onResolved', ({fromLocation, toLocation}) => {
    const isRequested = tryRequested(toLocation)
    if (isRequested === tryRequested(fromLocation)) return
    const moved = isRequested ? panel.open() : panel.close()
    moved.catch((error: unknown) => console.error('conciv panel did not follow the try param', error))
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
  dismissWhenClosedUnconnected(options.router, signal)
  followTryParam(options.router, conciv.rpc(embed.Panel), signal)
  await conciv.mount(options.host)
  return conciv
}

export function mountLiveWidget(options: MountOptions): () => void {
  const lifetime = new AbortController()
  const started = startWidget(options, lifetime.signal).catch((error: unknown) => {
    console.error('conciv live widget mount failed', error)
    return undefined
  })
  return () => {
    lifetime.abort()
    void started.then((conciv) => conciv?.unmount())
  }
}
