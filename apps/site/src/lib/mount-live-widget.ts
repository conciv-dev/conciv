import type {ParsedLocation, RegisteredRouter} from '@tanstack/react-router'
import type {ConcivHandle, PanelDefinition, PluginEntry} from '@conciv/app'
import {PANEL_TOGGLED_EVENT, type WidgetPanelToggledDetail} from '@conciv/types/event-bus'
import {rootSearchSchema} from './search-schemas'
import {dismissTry, getTrySession} from './try-session.functions'
import {readPanelToggle, shouldAutoOpen} from './try-state'
import {siteErrors} from '@conciv/errors'
import {plainLog, type PlainLog} from '@internal/log'
import {consoleWrite} from '@internal/log/client'

declare global {
  interface WindowEventMap {
    [PANEL_TOGGLED_EVENT]: CustomEvent<WidgetPanelToggledDetail>
  }
}

type MountOptions = {readonly host: HTMLElement; readonly router: RegisteredRouter}

type Page = {readonly router: RegisteredRouter; readonly log: PlainLog}

function tryRequested(location: ParsedLocation | undefined): boolean {
  if (location === undefined) return false
  return rootSearchSchema.parse(location.search).try === 1
}

function widgetRequested(router: RegisteredRouter): boolean {
  const {location} = router.state
  const requested = rootSearchSchema.parse(location.search).widget
  return requested ?? router.matchRoutes(location).some((match) => match.routeId === '/')
}

function followTryParam({router, log}: Page, panel: PanelDefinition): () => void {
  return router.subscribe('onResolved', ({fromLocation, toLocation}) => {
    const isRequested = tryRequested(toLocation)
    if (isRequested === tryRequested(fromLocation)) return
    const command = isRequested ? panel.open() : panel.close()
    command.catch((error: unknown) => log.error('conciv panel did not follow ?try', {cause: error}))
  })
}

function clearTryParam({router, log}: Page): void {
  if (!tryRequested(router.state.location)) return
  void router
    .navigate({to: '.', search: (previous) => ({...previous, try: undefined}), replace: true, resetScroll: false})
    .catch((error: unknown) => log.error('conciv try param could not be cleared', {cause: error}))
}

function insideCaptureFrame(): boolean {
  try {
    return window.frameElement?.hasAttribute('data-conciv-capture') === true
  } catch {
    return false
  }
}

function dismissWhenClosedUnconnected(page: Page, signal: AbortSignal): void {
  const seen = {open: false}
  window.addEventListener(
    PANEL_TOGGLED_EVENT,
    (event) => {
      const detail = event.detail
      if (!detail) return
      const action = readPanelToggle({wasOpen: seen.open, open: detail.open, connected: detail.connected})
      seen.open = detail.open
      if (action === 'none') return
      clearTryParam(page)
      if (action === 'dismiss') void dismissTry().catch(() => {})
    },
    {signal},
  )
}

async function startWidget(
  options: MountOptions,
  {signal, log}: {signal: AbortSignal; log: PlainLog},
): Promise<ConcivHandle | undefined> {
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
  const page = {router: options.router, log}
  signal.addEventListener('abort', followTryParam(page, conciv.rpc(embed.PanelDefinition)), {once: true})
  dismissWhenClosedUnconnected(page, signal)
  await conciv.mount(options.host)
  return conciv
}

export function mountLiveWidget(options: MountOptions): () => void {
  const lifetime = new AbortController()
  const log = plainLog(consoleWrite({level: 'error', service: 'conciv-site'}))
  const started = startWidget(options, {signal: lifetime.signal, log}).catch((error: unknown) => {
    log.error('conciv live widget mount failed', {cause: error})
    return undefined
  })
  return () => {
    lifetime.abort()
    void started.then((conciv) => conciv?.unmount())
  }
}
