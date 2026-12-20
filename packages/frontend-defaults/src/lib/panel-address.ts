import {useMatchRoute, useRouter, useRouterState, type AnyRouter} from '@tanstack/solid-router'
import type {SYSTEM_MOVE} from '@internal/storage-history'
import type {PanelDefinition} from '@conciv/protocol/widget'
import type {AttentionNotice} from '../app/attention.js'
import {useSettings} from '../app/preferences-provider.js'
import type {FocusReturn} from './host-focus.js'

export function usePanelShutterOpen(): () => boolean {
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

export function openPanelHere(router: AnyRouter, state?: typeof SYSTEM_MOVE): Promise<void> {
  const open: true = true
  return router.navigate({
    to: '.',
    search: (prev: Record<string, unknown>) => ({...prev, open}),
    replace: true,
    state,
  })
}

export function closePanelAddress(router: AnyRouter): Promise<void> {
  return router.navigate({
    to: '.',
    search: (prev: Record<string, unknown>) => ({...prev, open: undefined}),
    replace: true,
  })
}

export function usePanelCommands(input: {
  focus: FocusReturn
  revealDock: () => boolean
  waiting: () => readonly AttentionNotice[]
}): {
  openPanel: (state?: typeof SYSTEM_MOVE, sessionId?: string) => Promise<void>
  closePanel: (restoreFocus?: boolean) => Promise<void>
  verbs: PanelDefinition
} {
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
    if (!panelOpen()) input.focus.capture()
    if (sessionId !== undefined) return openPanelOnSession(router, {sessionId, state})
    if (onPanel()) return openPanelHere(router, state)
    return router.navigate({to: '/panel', search: {open: true}, state})
  }
  const closePanel = (restoreFocus = true): Promise<void> => {
    if (settings.surface === 'dock') return Promise.resolve()
    return closePanelAddress(router).then(() => {
      if (restoreFocus) input.focus.restore()
    })
  }
  const verbs: PanelDefinition = {
    open: () => {
      if (settings.surface === 'dock') input.revealDock()
      return openPanel()
    },
    close: () => {
      if (onLogin()) return router.navigate({to: '/', search: {open: undefined}})
      if (!panelOpen() || settings.surface === 'dock') return Promise.resolve()
      return closePanelAddress(router).then(() => input.focus.restore())
    },
    toggle: () => ((settings.surface === 'dock' && input.revealDock()) || !panelOpen() ? openPanel() : closePanel()),
  }
  return {openPanel, closePanel, verbs}
}
