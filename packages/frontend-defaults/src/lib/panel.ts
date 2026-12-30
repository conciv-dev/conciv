import type {ShellScreen} from '../router.js'
import {SYSTEM_MOVE} from '@internal/storage-history'
import {useRoutedSessions} from './routed-sessions.js'
import {LayerHostContext} from '@conciv/ui-kit-system'
import {useLiveSessions} from '../app/live-sessions.js'
import type {AttentionNotice} from '../app/attention.js'
import {revealDock, usePlatform} from '../app/platform.js'
import {followActingNotice} from '../app/acting-notice.js'
import {createReaction, onCleanup, onMount, useContext} from 'solid-js'
import type {PanelDefinition} from '@conciv/protocol/widget'
import {type Navigate, useWidgetAddress} from './navigate.js'
import {followCoreAttention} from '../app/attention-sources.js'
import {createSimpleContext} from '@conciv/frontend-plugin-api'
import {useMatches, useRouterState} from '@tanstack/solid-router'
import {makeEventListener} from '@solid-primitives/event-listener'
import {usePreferences, useSettings} from '../app/preferences-provider.js'

type PanelCommands = {
  openPanel: (state?: typeof SYSTEM_MOVE, sessionId?: string) => Promise<void>
  closePanel: () => Promise<void>
  dismissPanel: () => Promise<void>
  takeCloseKeepsFocus: () => boolean
  verbs: PanelDefinition
}

export function useShellLanding(shells: readonly ShellScreen[]): () => boolean {
  return useMatches({
    select: (matches) =>
      matches.some((match) => match.staticData?.shell !== undefined && shells.includes(match.staticData.shell)),
  })
}

function useShellRoute(shell: ShellScreen): () => boolean {
  return useShellLanding([shell])
}

export function usePanelShown(): () => boolean {
  return useMatches({select: (matches) => matches.some((match) => match.search.open)})
}

export function usePanelOpen(): () => boolean {
  return useRouterState({select: (state) => state.location.search.open ?? false})
}

async function openPanelOnSession(
  navigate: Navigate,
  input: {sessionId: string; state?: typeof SYSTEM_MOVE},
): Promise<void> {
  await navigate({
    to: '/panel/$sessionId',
    params: {sessionId: input.sessionId},
    search: {open: true},
    state: input.state,
  })
}

async function openPanelHere(navigate: Navigate, state?: typeof SYSTEM_MOVE): Promise<void> {
  await navigate({
    to: '.',
    search: (prev: Record<string, unknown>) => ({...prev, open: true}),
    replace: true,
    state,
  })
}

async function closePanelAddress(navigate: Navigate): Promise<void> {
  await navigate({
    to: '.',
    search: (prev: Record<string, unknown>) => ({...prev, open: false}),
    replace: true,
  })
}

function usePanelCommands(waiting: () => readonly AttentionNotice[]): PanelCommands {
  const platform = usePlatform()
  const {navigate} = useWidgetAddress('panel')
  const settings = useSettings()
  const panelOpen = usePanelOpen()
  const onPanel = useShellRoute('panel')
  const onLogin = useShellRoute('login')
  const openPanel = async (state?: typeof SYSTEM_MOVE, sessionId = waiting().at(-1)?.sessionId): Promise<void> => {
    if (sessionId !== undefined) return openPanelOnSession(navigate, {sessionId, state})
    if (onPanel()) return openPanelHere(navigate, state)
    await navigate({to: '/panel', search: {open: true}, state})
  }
  let keeping = false
  const close = (keepsFocus: boolean): Promise<void> => {
    if (settings.surface === 'dock') return Promise.resolve()
    keeping = keepsFocus
    return closePanelAddress(navigate)
  }
  const closePanel = (): Promise<void> => close(false)
  const dismissPanel = (): Promise<void> => close(true)
  const takeCloseKeepsFocus = (): boolean => {
    const keeps = keeping
    keeping = false
    return keeps
  }
  const verbs: PanelDefinition = {
    open: () => {
      if (settings.surface === 'dock') revealDock(platform)
      return openPanel()
    },
    close: async () => {
      if (onLogin()) await navigate({to: '/', search: {open: false}})
      else if (panelOpen()) await closePanel()
    },
    toggle: () => ((settings.surface === 'dock' && revealDock(platform)) || !panelOpen() ? openPanel() : closePanel()),
  }
  return {openPanel, closePanel, dismissPanel, takeCloseKeepsFocus, verbs}
}

export const {use: usePanel, provider: PanelProvider} = createSimpleContext({
  name: 'Panel',
  gate: false,
  init: () => {
    const platform = usePlatform()
    const layerHost = useContext(LayerHostContext)
    const liveSessions = useLiveSessions()
    const panelOpen = usePanelOpen()
    const routedSessions = useRoutedSessions()
    const routed = () => routedSessions().routed
    const working = () => liveSessions.activityIn(routed()) === 'running'
    const waiting = followCoreAttention({liveSessions, active: routed, panelOpen, working})
    let widget: HTMLElement | undefined
    const commands = usePanelCommands(waiting)
    const settings = useSettings()
    const preferences = usePreferences()
    const addressOpen = usePanelOpen()
    const onPanel = useShellRoute('panel')
    const onClosed = useShellRoute('closed')
    const settled = useRouterState({select: (state) => state.status === 'idle'})
    const openDock = () => {
      if (settings.surface === 'dock' && onPanel() && !addressOpen()) commands.openPanel(SYSTEM_MOVE)
    }
    const openForHost = () => {
      if (settings.fromHost.defaultOpen && onClosed() && settings.defaultOpen) commands.openPanel(SYSTEM_MOVE)
    }
    const openForUser = () => {
      if (!settings.fromHost.defaultOpen && onClosed() && preferences.openOnLoad()) commands.openPanel(SYSTEM_MOVE)
    }
    const armOpenForUser = createReaction(openForUser)
    const openOnPreferences = () => {
      if (preferences.status() === 'success') openForUser()
      else armOpenForUser(() => preferences.status() === 'success')
    }
    const onceSettled = (rule: () => void) => {
      const armed = createReaction(rule)
      onMount(() => (settled() ? rule() : armed(settled)))
    }
    onceSettled(openDock)
    onceSettled(openForHost)
    onceSettled(openOnPreferences)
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
      const layer = layerHost?.()
      if (!host) return
      const ours = (node: EventTarget) => node === host || node === layer
      if (!event.composedPath().some(ours)) commands.dismissPanel()
    })
    return {
      ...commands,
      open: panelOpen,
      routed,
      working,
      waiting,
      widget: () => widget,
      layer: () => layerHost?.(),
      holdWidget: (element: HTMLElement | undefined) => {
        widget = element
      },
    }
  },
})
