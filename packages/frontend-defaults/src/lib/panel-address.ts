import {useMatchRoute, useRouter, useRouterState, type AnyRouter} from '@tanstack/solid-router'
import {SYSTEM_MOVE} from '@internal/storage-history'
import {createReaction, onCleanup, onMount} from 'solid-js'
import {makeEventListener} from '@solid-primitives/event-listener'
import type {PanelDefinition} from '@conciv/protocol/widget'
import type {AttentionNotice} from '../app/attention.js'
import {usePlatform, revealDock} from '../app/platform.js'
import {useLiveSessions} from '../app/live-sessions.js'
import {followCoreAttention} from '../app/attention-sources.js'
import {followActingNotice} from '../app/acting-notice.js'
import {createSimpleContext} from '../app/simple-context.js'
import {useRoutedSessions} from './routed-sessions.js'
import {usePreferences, useSettings} from '../app/preferences-provider.js'
import {hostFocusTarget} from './host-focus.js'

type PanelParts = {
  widget: () => HTMLElement | undefined
  tab: () => HTMLButtonElement | null
  fab: () => HTMLButtonElement | undefined
}

type PanelCommands = {
  openPanel: (state?: typeof SYSTEM_MOVE, sessionId?: string) => Promise<void>
  closePanel: (restoreFocus?: boolean) => Promise<void>
  verbs: PanelDefinition
  focusPart: () => void
}

function usePanelShutterOpen(): () => boolean {
  return useRouterState({select: (state) => state.location.search.open === true})
}

export function usePanelOpen(): () => boolean {
  const matchRoute = useMatchRoute()
  const routerPending = useRouterState({select: (state) => state.status === 'pending'})
  const shutterOpen = usePanelShutterOpen()
  const panelPending = matchRoute({to: '/panel', fuzzy: true, pending: true})
  const panelSettled = matchRoute({to: '/panel', fuzzy: true})
  const closedPending = matchRoute({to: '/', pending: true})
  const closedSettled = matchRoute({to: '/'})
  const onPanel = () => Boolean(routerPending() ? panelPending() : panelSettled())
  const onClosed = () => Boolean(routerPending() ? closedPending() : closedSettled())
  return () => shutterOpen() && (onPanel() || onClosed())
}

function openPanelOnSession(router: AnyRouter, input: {sessionId: string; state?: typeof SYSTEM_MOVE}): Promise<void> {
  return router.navigate({
    to: '/panel/$sessionId',
    params: {sessionId: input.sessionId},
    search: {open: true},
    state: input.state,
  })
}

function openPanelHere(router: AnyRouter, state?: typeof SYSTEM_MOVE): Promise<void> {
  const open: true = true
  return router.navigate({
    to: '.',
    search: (prev: Record<string, unknown>) => ({...prev, open}),
    replace: true,
    state,
  })
}

function closePanelAddress(router: AnyRouter): Promise<void> {
  return router.navigate({
    to: '.',
    search: (prev: Record<string, unknown>) => ({...prev, open: undefined}),
    replace: true,
  })
}

function usePanelCommands(input: {parts: PanelParts; waiting: () => readonly AttentionNotice[]}): PanelCommands {
  const platform = usePlatform()
  let held: HTMLElement | null = null
  let pending = false
  const capture = () => {
    const widget = input.parts.widget()
    held = widget ? hostFocusTarget(widget) : null
  }
  const release = () => {
    const captured = held
    held = null
    return () => {
      if (captured?.isConnected) {
        captured.focus()
        return
      }
      const tab = input.parts.tab()
      if (tab?.isConnected) {
        tab.focus()
        return
      }
      const fab = input.parts.fab()
      if (fab?.isConnected) {
        fab.focus()
        return
      }
      pending = true
    }
  }
  const focusPart = () => {
    if (!pending) return
    pending = false
    input.parts.fab()?.focus()
  }
  const router = useRouter()
  const settings = useSettings()
  const matchRoute = useMatchRoute()
  const routerPending = useRouterState({select: (state) => state.status === 'pending'})
  const panelOpen = usePanelOpen()
  const panelPending = matchRoute({to: '/panel', fuzzy: true, pending: true})
  const panelSettled = matchRoute({to: '/panel', fuzzy: true})
  const loginPending = matchRoute({to: '/login', pending: true})
  const loginSettled = matchRoute({to: '/login'})
  const onPanel = () => Boolean(routerPending() ? panelPending() : panelSettled())
  const onLogin = () => Boolean(routerPending() ? loginPending() : loginSettled())
  const openPanel = (state?: typeof SYSTEM_MOVE, sessionId = input.waiting().at(-1)?.sessionId): Promise<void> => {
    if (!panelOpen()) capture()
    if (sessionId !== undefined) return openPanelOnSession(router, {sessionId, state})
    if (onPanel()) return openPanelHere(router, state)
    return router.navigate({to: '/panel', search: {open: true}, state})
  }
  const closePanel = (restoreFocus = true): Promise<void> => {
    if (settings.surface === 'dock') return Promise.resolve()
    const restore = release()
    return closePanelAddress(router).then(() => {
      if (restoreFocus) restore()
    })
  }
  const verbs: PanelDefinition = {
    open: () => {
      if (settings.surface === 'dock') revealDock(platform)
      return openPanel()
    },
    close: () => {
      if (onLogin()) return router.navigate({to: '/', search: {open: undefined}})
      return panelOpen() ? closePanel() : Promise.resolve()
    },
    toggle: () => ((settings.surface === 'dock' && revealDock(platform)) || !panelOpen() ? openPanel() : closePanel()),
  }
  return {openPanel, closePanel, verbs, focusPart}
}

export const {use: usePanel, provider: PanelProvider} = createSimpleContext({
  name: 'Panel',
  gate: false,
  init: () => {
    const platform = usePlatform()
    const liveSessions = useLiveSessions()
    const panelOpen = usePanelOpen()
    const routedSessions = useRoutedSessions()
    const routed = () => routedSessions().routed
    const working = () => liveSessions.activityIn(routed()) === 'running'
    const waiting = followCoreAttention({liveSessions, active: routed, panelOpen, working})
    let widget: HTMLElement | undefined
    let fab: HTMLButtonElement | undefined
    let tab: HTMLButtonElement | undefined
    const parts: PanelParts = {widget: () => widget, tab: () => tab ?? null, fab: () => fab}
    const commands = usePanelCommands({parts, waiting})
    const settings = useSettings()
    const preferences = usePreferences()
    const addressOpen = usePanelShutterOpen()
    const matchRoute = useMatchRoute()
    const routerPending = useRouterState({select: (state) => state.status === 'pending'})
    const closedPending = matchRoute({to: '/', pending: true})
    const closedSettled = matchRoute({to: '/'})
    const onClosed = () => Boolean(routerPending() ? closedPending() : closedSettled())
    const openOnLoad = () => {
      if (!settings.fromHost.defaultOpen && onClosed() && preferences.openOnLoad()) void commands.openPanel(SYSTEM_MOVE)
    }
    const armOpenOnLoad = createReaction(openOnLoad)
    onMount(() => {
      if (settings.surface === 'dock' && !addressOpen()) void commands.openPanel(SYSTEM_MOVE)
      if (settings.fromHost.defaultOpen) {
        if (onClosed() && settings.defaultOpen) void commands.openPanel(SYSTEM_MOVE)
      }
      if (preferences.status() === 'success') openOnLoad()
      else armOpenOnLoad(() => preferences.status() === 'success')
    })
    onMount(() => onCleanup(platform.panel.setTarget(commands.verbs)))
    followActingNotice({
      active: routed,
      panelOpen,
      open: (sessionId) => commands.openPanel(undefined, sessionId),
    })
    makeEventListener(document, 'pointerdown', (event: PointerEvent) => {
      if (!preferences.read('closeOnOutsideClick') || !panelOpen() || settings.surface === 'dock') return
      const root = widget?.getRootNode()
      const host = root instanceof ShadowRoot ? root.host : widget
      if (host && !event.composedPath().includes(host)) void commands.closePanel(false)
    })
    return {
      ...commands,
      open: panelOpen,
      routed,
      working,
      waiting,
      fab: () => fab,
      widget: () => widget,
      holdWidget: (element: HTMLElement) => {
        widget = element
      },
      holdFab: (element: HTMLButtonElement) => {
        fab = element
        commands.focusPart()
      },
      holdTab: (element: HTMLButtonElement) => {
        tab = element
      },
    }
  },
})
