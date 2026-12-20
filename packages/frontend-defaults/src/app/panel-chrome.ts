import {createEffect, createMemo, createReaction, createSignal, onCleanup, onMount, type Accessor} from 'solid-js'
import {createEventListener, makeEventListener} from '@solid-primitives/event-listener'
import {useMatches, useRouter, useRouterState, type AnyRouter} from '@tanstack/solid-router'
import {SYSTEM_MOVE} from '@internal/storage-history'
import type {PanelDefinition} from '@conciv/protocol/widget'
import type {EmitterRect} from '@conciv/mascot/solid'
import {
  DOCK_REVEAL_EVENT,
  PANEL_TOGGLED_EVENT,
  type WidgetDockRevealDetail,
  type WidgetPanelToggledDetail,
} from '@conciv/types/event-bus'
import {createLauncherLayout, type Size} from '../shell/launcher/layout.js'
import type {TriggerEdge} from '../shell/launcher/geometry.js'
import {seedPlace, type Place} from '../shell/launcher/place.js'
import {createPlace} from '../shell/launcher/place-runner.js'
import {createPlaceStores} from '../shell/place-stores.js'
import {createDock} from '../shell/panel/dock.js'
import {createPanelSize} from '../shell/panel/size.js'
import type {PanelPlace} from '../shell/panel/place.js'
import {hostFocusTarget} from '../lib/host-focus.js'
import {useRoutedSessions} from '../lib/routed-sessions.js'
import type {ShellScreen} from '../lib/shell-screen.js'
import type {AttentionNotice} from './attention.js'
import {followActingNotice} from './acting-notice.js'
import {followCoreAttention} from './attention-sources.js'
import {useConnected, useRpc} from './engine-provider.js'
import {useLiveSessions} from './live-sessions.js'
import {hostEvents, usePlatform} from './platform.js'
import {useLocalPersistence, usePreferences, useSettings} from './preferences-provider.js'
import {createSimpleContext} from './simple-context.js'

type MoveState = typeof SYSTEM_MOVE | undefined

type PanelChrome = {
  close: () => void
  frame: (element: HTMLElement) => void
  panel: Accessor<HTMLElement | undefined>
  widget: Accessor<HTMLElement | undefined>
  place: PanelPlace
  shell: (element: HTMLElement) => void
  fab: (element: HTMLButtonElement) => void
  tab: (element: HTMLButtonElement) => void
  screen: Accessor<ShellScreen>
  open: Accessor<boolean>
  shown: Accessor<boolean>
  working: Accessor<boolean>
  waiting: Accessor<readonly AttentionNotice[]>
  avoid: Accessor<EmitterRect | undefined>
  toggle: () => void
  revealDock: () => boolean
}

function setShutter(router: AnyRouter, open: boolean, state?: MoveState): Promise<void> {
  const value: true | undefined = open ? true : undefined
  return router.navigate({
    to: '.',
    search: (prev: Record<string, unknown>) => ({...prev, open: value}),
    replace: true,
    state,
  })
}

function openPanelOn(
  router: AnyRouter,
  input: {
    waitingOn: string | undefined
    onPanel: boolean
    state: MoveState
  },
): Promise<void> {
  if (input.waitingOn === undefined && input.onPanel) return setShutter(router, true, input.state)
  if (input.waitingOn)
    return router.navigate({
      to: '/panel/$sessionId',
      params: {sessionId: input.waitingOn},
      search: {open: true},
      state: input.state,
    })
  return router.navigate({to: '/panel', search: {open: true}, state: input.state})
}

function createKeptPlace(seed: Place, box: Accessor<Size>) {
  return createPlaceStores({rpc: useRpc().client, local: useLocalPersistence(), seed, box})
}

function makePanelChrome(): PanelChrome {
  const platform = usePlatform()
  const route = useRoutedSessions()
  const events = hostEvents(platform.host)
  const settings = useSettings()
  const connected = useConnected()
  const liveSessions = useLiveSessions()
  const preferences = usePreferences()
  const router = useRouter()
  const screen = useMatches({
    select: (matches) => matches.findLast((match) => match.context.shell)?.context.shell?.screen ?? 'closed',
  })
  const shutterOpen = useRouterState({select: (state) => state.location.search.open === true})
  const layout = createLauncherLayout()
  const phone = layout.narrow
  const sheet = () => settings.surface !== 'dock' && phone()
  const panelOpen = () => screen() === 'panel' && shutterOpen()
  const launcherShown = () => preferences.launcher() === 'mascot' && settings.modal.enabled
  const [panelElement, setPanelElement] = createSignal<HTMLElement>()
  const seed = seedPlace({position: settings.modal.position, viewport: layout.viewport()})
  const kept = createKeptPlace(seed, layout.viewport)
  const dockAllowed = () => launcherShown() && settings.surface !== 'dock'
  const drawer = (): TriggerEdge | null => {
    const {drag, value} = launcherPlace.api()
    return !drag?.broke && value.kind === 'docked' && dockAllowed() && !phone() ? value.edge : null
  }
  const dock = createDock({
    drawer,
    viewport: layout.viewport,
    stored: {width: kept.dockWidth, height: kept.dockHeight},
  })
  const launcherPlace = createPlace({
    stored: {
      value: kept.place.value,
      save: (value) => {
        const prior = kept.place.value()
        kept.place.save(value)
        if (!panelOpen() && dockAllowed() && prior.kind !== value.kind) {
          focusWhenShown(() => (value.kind === 'docked' ? tabShown() : launcherVisible()))
        }
      },
    },
    seed,
    open: panelOpen,
    sheet,
    launcherShown,
    dockAllowed,
    magnetic: kept.magnetic.value,
    panel: panelElement,
    sizes: () => ({
      viewport: layout.viewport(),
      panel: kept.size.value(),
      sheet: kept.sheet.value(),
      drawerWidth: dock.size('left'),
      drawerHeight: dock.size('top'),
      phone: phone(),
    }),
    setOpen: (open) => void (open ? verbs.open() : verbs.close()),
  })
  const tabShown = createMemo(() => launcherPlace.boxes().tab?.shown === true)
  const launcherVisible = createMemo(() => launcherPlace.boxes().launcher.shown)
  const focusWhenShown = createReaction(() => (tabShown() ? tabEl : fabEl)?.focus())
  const panelSize = createPanelSize({
    layout,
    boxes: launcherPlace.boxes,
    sheet,
    dock,
    stored: {size: kept.size, sheet: kept.sheet, dockWidth: kept.dockWidth, dockHeight: kept.dockHeight},
    isOpen: panelOpen,
    open: () => void verbs.open(),
    close: () => void verbs.close(),
  })
  const place: PanelPlace = {
    layout,
    dock,
    size: panelSize,
    api: launcherPlace.api,
    boxes: launcherPlace.boxes,
    band: launcherPlace.band,
    morphing: launcherPlace.morphing,
    sheet,
    positionable: () => dockAllowed() && !phone(),
    movable: () => panelOpen() && !phone() && settings.surface !== 'dock',
    magnetic: kept.magnetic.value,
    toggleMagnetic: () => {
      kept.magnetic.set(!kept.magnetic.value())
      kept.magnetic.save()
    },
    reset: () => {
      kept.reset()
      launcherPlace.api().reset()
    },
  }
  const digitObstacle = createMemo((): EmitterRect | undefined => {
    if (!panelOpen() || settings.surface === 'dock') return undefined
    const box = launcherPlace.boxes().panel.box
    return {top: box.top, left: box.left, right: box.left + box.width, bottom: box.top + box.height}
  })

  const working = () => liveSessions.activityIn(route().routed) === 'running'
  const waiting = followCoreAttention({
    liveSessions,
    active: () => route().routed,
    panelOpen,
    working,
  })

  let rootEl: HTMLElement | undefined
  let fabEl: HTMLButtonElement | undefined
  let tabEl: HTMLButtonElement | undefined
  let pendingFabFocus = false
  let hostRestoreTarget: HTMLElement | null = null

  const mascotRect = (): {x: number; y: number; width: number; height: number} | null => {
    if (preferences.launcher() !== 'mascot' || (fabEl && getComputedStyle(fabEl).visibility === 'hidden')) return null
    const rect = fabEl?.getBoundingClientRect()
    return rect ? {x: rect.x, y: rect.y, width: rect.width, height: rect.height} : null
  }
  const reportPanelState = () => {
    const open = panelOpen()
    events.dispatchEvent(
      new CustomEvent(PANEL_TOGGLED_EVENT, {
        detail: {
          widget: platform.id,
          open,
          connected: connected(),
          mascotRect: open ? null : mascotRect(),
        } satisfies WidgetPanelToggledDetail,
        bubbles: true,
        composed: true,
      }),
    )
  }
  const showPanel = (state?: MoveState, sessionId = waiting().at(-1)?.sessionId): Promise<void> => {
    if (!panelOpen()) hostRestoreTarget = rootEl ? hostFocusTarget(rootEl) : null
    return openPanelOn(router, {
      waitingOn: sessionId,
      onPanel: screen() === 'panel',
      state,
    })
  }
  followActingNotice({
    active: () => route().routed,
    panelOpen,
    open: (sessionId) => showPanel(undefined, sessionId),
  })
  const closePanel = (restoreFocus = true): Promise<void> => {
    if (settings.surface === 'dock') return Promise.resolve()
    const captured = hostRestoreTarget
    hostRestoreTarget = null
    return setShutter(router, false).then(() => {
      if (!restoreFocus) return
      if (captured?.isConnected) {
        captured.focus()
        return
      }
      if (tabEl?.isConnected) {
        tabEl.focus()
        return
      }
      if (fabEl?.isConnected) {
        fabEl.focus()
        return
      }
      pendingFabFocus = true
    })
  }
  const openStoredOnLoad = createReaction(() => {
    if (!settings.fromHost.defaultOpen && preferences.openOnLoad() && screen() === 'closed') void showPanel(SYSTEM_MOVE)
  })
  openStoredOnLoad(() => preferences.status() === 'success')
  makeEventListener(document, 'pointerdown', (event: PointerEvent) => {
    if (!preferences.stored().closeOnOutsideClick || !panelOpen() || settings.surface === 'dock') return
    const root = rootEl?.getRootNode()
    const widget = root instanceof ShadowRoot ? root.host : rootEl
    if (widget && !event.composedPath().includes(widget)) void closePanel(false)
  })
  const revealDock = (): boolean =>
    settings.surface === 'dock' &&
    !events.dispatchEvent(
      new CustomEvent(DOCK_REVEAL_EVENT, {
        detail: {widget: platform.id} satisfies WidgetDockRevealDetail,
        bubbles: true,
        composed: true,
        cancelable: true,
      }),
    )
  const verbs: PanelDefinition = {
    open: () => {
      revealDock()
      return showPanel()
    },
    close: () => {
      if (screen() === 'login') return router.navigate({to: '/', search: {open: undefined}})
      return panelOpen() || (screen() === 'closed' && shutterOpen()) ? closePanel() : Promise.resolve()
    },
    toggle: () => (revealDock() || !panelOpen() ? showPanel() : closePanel()),
  }

  createEffect(() => {
    panelOpen()
    connected()
    launcherShown()
    launcherPlace.boxes()
    let lastKey = ''
    let stableFrames = 0
    let frame = 0
    const tick = () => {
      const rect = mascotRect()
      const key = panelOpen() ? 'open' : rect ? [rect.x, rect.y, rect.width, rect.height].join(':') : 'none'
      if (key === lastKey) {
        stableFrames += 1
      }
      if (key !== lastKey) {
        lastKey = key
        stableFrames = 0
        reportPanelState()
      }
      if (stableFrames < 6) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    onCleanup(() => cancelAnimationFrame(frame))
  })

  onMount(() => {
    const opensOnLoad = () =>
      (settings.surface === 'dock' && screen() === 'panel' && !shutterOpen()) ||
      (settings.defaultOpen && screen() === 'closed')
    if (opensOnLoad()) void showPanel(SYSTEM_MOVE)
    makeEventListener(window, 'resize', reportPanelState)
    onCleanup(platform.panel.setTarget(verbs))
  })

  createEventListener(
    () => rootEl,
    'keydown',
    (event) => {
      if (event.key !== 'Escape' || !panelSize.resizing()) return
      event.stopPropagation()
      panelSize.cancelResize(event)
    },
    {capture: true},
  )

  return {
    close: () => void verbs.close(),
    frame: setPanelElement,
    panel: panelElement,
    widget: () => rootEl,
    place,
    shell: (element) => (rootEl = element),
    fab: (element) => {
      fabEl = element
      if (!pendingFabFocus) return
      pendingFabFocus = false
      element.focus()
    },
    tab: (element) => (tabEl = element),
    screen,
    open: panelOpen,
    shown: launcherShown,
    working,
    waiting,
    avoid: digitObstacle,
    toggle: () => void verbs.toggle(),
    revealDock,
  }
}

export const {use: usePanelChrome, provider: PanelChromeProvider} = createSimpleContext({
  name: 'PanelChrome',
  gate: false,
  init: makePanelChrome,
})
