import {createEffect, createMemo, createReaction, createSignal, onCleanup, onMount, type Accessor} from 'solid-js'
import {createEventListener, makeEventListener} from '@solid-primitives/event-listener'
import {useMatches, useRouter, useRouterState, type AnyRouter} from '@tanstack/solid-router'
import {SYSTEM_MOVE} from '@internal/storage-history'
import {useLayers} from '@internal/frontend-app-api/lib/layers'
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
import {usePageHost} from './page-host-provider.js'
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

function atLoad(ready: () => boolean, run: () => void): void {
  const arm = createReaction(() => (ready() ? run() : arm(ready)))
  if (ready()) {
    run()
    return
  }
  arm(ready)
}

function createKeptPlace(seed: Place, box: Accessor<Size>) {
  return createPlaceStores({rpc: useRpc().client, local: useLocalPersistence(), seed, box})
}

function makePanelChrome(): PanelChrome {
  const platform = usePlatform()
  const rootNode = usePageHost().root
  const route = useRoutedSessions()
  const events = hostEvents(platform.host)
  const settings = useSettings()
  const layers = useLayers()
  const connected = useConnected()
  const liveSessions = useLiveSessions()
  const preferences = usePreferences()
  const router = useRouter()
  const screen = useMatches({
    select: (matches) => matches.findLast((match) => match.context.shell)?.context.shell?.screen ?? 'closed',
  })
  const addressOpen = useRouterState({select: (state) => state.location.search.open === true})
  const settled = useRouterState({select: (state) => state.status === 'idle'})
  const layout = createLauncherLayout()
  const phone = layout.narrow
  const sheet = () => settings.surface !== 'dock' && phone()
  const opened = () => screen() === 'panel' && addressOpen()
  const launcherShown = () => preferences.launcher() === 'mascot' && settings.modal.enabled
  const [panelElement, setPanelElement] = createSignal<HTMLElement>()
  let rootEl: HTMLElement | undefined
  let fabEl: HTMLButtonElement | undefined
  let held: HTMLElement | null = null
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
        if (!opened() && dockAllowed() && prior.kind !== value.kind) whenPartShows(partShows)
      },
    },
    seed,
    open: opened,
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
  const partShows = createMemo(() => launcherShown() && !layers.anyHiding() && (tabShown() || launcherVisible()))
  const landed = (element: HTMLElement | null | undefined): boolean => {
    element?.focus()
    return element?.matches(':focus') === true
  }
  const focusPart = (): void => {
    if (opened() || !rootEl?.isConnected || hostFocusTarget(rootNode)) return
    if (partShows() && (landed(launcherPlace.tab()) || landed(fabEl))) return
    whenPartShows(partShows)
  }
  const whenPartShows = createReaction(() => requestAnimationFrame(focusPart))
  const panelSize = createPanelSize({
    layout,
    boxes: launcherPlace.boxes,
    sheet,
    dock,
    stored: {size: kept.size, sheet: kept.sheet, dockWidth: kept.dockWidth, dockHeight: kept.dockHeight},
    isOpen: opened,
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
    movable: () => opened() && !phone() && settings.surface !== 'dock',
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
    if (!opened() || settings.surface === 'dock') return undefined
    const box = launcherPlace.boxes().panel.box
    return {top: box.top, left: box.left, right: box.left + box.width, bottom: box.top + box.height}
  })

  const working = () => liveSessions.activityIn(route().routed) === 'running'
  const waiting = followCoreAttention({
    liveSessions,
    active: () => route().routed,
    opened,
    working,
  })

  const mascotRect = (): {x: number; y: number; width: number; height: number} | null => {
    if (preferences.launcher() !== 'mascot' || (fabEl && getComputedStyle(fabEl).visibility === 'hidden')) return null
    const rect = fabEl?.getBoundingClientRect()
    return rect ? {x: rect.x, y: rect.y, width: rect.width, height: rect.height} : null
  }
  const reportPanelState = () => {
    const open = opened()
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
    if (!opened() && settings.surface !== 'dock') held = hostFocusTarget(rootNode) ?? held
    return openPanelOn(router, {
      waitingOn: sessionId,
      onPanel: screen() === 'panel',
      state,
    })
  }
  followActingNotice({
    active: () => route().routed,
    opened,
    open: (sessionId) => showPanel(undefined, sessionId),
  })
  const closePanel = (restoreFocus = true, go = (): Promise<void> => setShutter(router, false)): Promise<void> => {
    if (settings.surface === 'dock') return Promise.resolve()
    return go().then(() => {
      if (opened() || !rootEl?.isConnected) return
      const host = held
      held = null
      if (restoreFocus && !hostFocusTarget(rootNode) && !landed(host)) focusPart()
    })
  }
  atLoad(
    () => settled() && preferences.status() === 'success',
    () => {
      if (!settings.fromHost.defaultOpen && preferences.openOnLoad() && screen() === 'closed')
        void showPanel(SYSTEM_MOVE)
    },
  )
  makeEventListener(document, 'pointerdown', (event: PointerEvent) => {
    if (!preferences.stored().closeOnOutsideClick || !opened() || settings.surface === 'dock') return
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
      if (screen() === 'login') return closePanel(true, () => router.navigate({to: '/', search: {open: undefined}}))
      return opened() || (screen() === 'closed' && addressOpen()) ? closePanel() : Promise.resolve()
    },
    toggle: () => (revealDock() || !opened() ? showPanel() : closePanel()),
  }

  createEffect(() => {
    opened()
    connected()
    launcherShown()
    launcherPlace.boxes()
    let lastKey = ''
    let stableFrames = 0
    let frame = 0
    const tick = () => {
      const rect = mascotRect()
      const key = opened() ? 'open' : rect ? [rect.x, rect.y, rect.width, rect.height].join(':') : 'none'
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
    atLoad(settled, () => {
      const opensOnLoad =
        (settings.surface === 'dock' && screen() === 'panel' && !addressOpen()) ||
        (settings.defaultOpen && screen() === 'closed')
      if (opensOnLoad) void showPanel(SYSTEM_MOVE)
    })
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
    fab: (element) => (fabEl = element),
    screen,
    open: opened,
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
