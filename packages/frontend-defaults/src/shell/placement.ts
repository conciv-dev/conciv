import {
  createEffect,
  createMemo,
  createReaction,
  createRenderEffect,
  createResource,
  createSignal,
  on,
  onCleanup,
  type Accessor,
} from 'solid-js'
import {isEqual} from 'es-toolkit'
import {useMachine} from '@conciv/ui-kit-system/agent'
import {playMorphBetween, type MorphPart} from '../lib/morph.js'
import {layoutBoxes, type Boxes, type PartBox} from './launcher/boxes.js'
import {bentBox} from './panel/bend.js'
import {createBand, type Band} from './panel/band.js'
import {prefersReducedMotion} from '@conciv/ui-kit-system'
import {createPanelSize, panelMinSize, type PanelSize} from './panel/size.js'
import {tabBox, type TriggerEdge} from './launcher/geometry.js'
import {createLauncherLayout, remToPx, type LauncherLayout, type Size} from './launcher/layout.js'
import {seedPlace, type Place} from './launcher/place.js'
import * as place from './launcher/place/place.js'
import * as dom from './launcher/place/place.dom.js'
import {isDrawerPull, type Drag} from './launcher/place/place.drag.js'
import type {PlaceApi} from './launcher/place/place.types.js'
import {createDock, type DockHost} from './panel/dock.js'
import {createPlaceStores} from './place-stores.js'
import {createEventListener} from '@solid-primitives/event-listener'
import {createSimpleContext} from '../app/simple-context.js'
import {usePanel, usePanelOpen, useShellLanding} from '../lib/panel.js'
import {hostFocusTarget} from '../lib/host-focus.js'
import {useRouterState} from '@tanstack/solid-router'
import {useRpc} from '../app/engine-provider.js'
import {useLocalPersistence, usePreferences, useSettings} from '../app/preferences-provider.js'

export type Placement = {
  frame: (element: HTMLElement) => void
  element: Accessor<HTMLElement | undefined>
  fab: Accessor<HTMLButtonElement | undefined>
  holdFab: (element: HTMLButtonElement | undefined) => void
  layout: LauncherLayout
  dock: DockHost
  size: PanelSize
  api: Accessor<PlaceApi>
  boxes: Accessor<Boxes>
  band: Band
  morphing: Accessor<boolean>
  sheet: Accessor<boolean>
  launcherShown: Accessor<boolean>
  positionable: Accessor<boolean>
  movable: Accessor<boolean>
  magnetic: Accessor<boolean>
  toggleMagnetic: () => void
  reset: () => void
}

type Painted = {boxes: Boxes; drag: Drag | null; value: Place; open: boolean; missed: Boxes['panel'] | null}
type Elements = {launcher: HTMLElement | null; panel: HTMLElement | undefined; tab: HTMLElement | null}

function childrenIn(element: HTMLElement): HTMLElement[] {
  return [...element.children].filter((child) => child instanceof HTMLElement)
}

function tabFrom(options: {from: Boxes; to: Boxes; value: Place; viewport: Size}): PartBox | null {
  const {from, to, value, viewport} = options
  if (!to.tab || value.kind !== 'docked') return null
  if (from.tab && from.tab.edge === to.tab.edge) return from.tab
  return {box: tabBox({edge: value.edge, tab: value.tab, viewport, outside: true}), shown: false}
}

function morphParts(options: {elements: Elements; from: Boxes; to: Boxes; value: Place; viewport: Size}): MorphPart[] {
  const {elements, from, to} = options
  const {launcher, panel, tab} = elements
  const tabStart = tabFrom(options)
  const thrown = launcher?.getAnimations().some((animation) => animation.id === dom.THROW_ANIMATION)
  const launcherParts: MorphPart[] =
    launcher && !thrown
      ? [{element: launcher, contents: childrenIn(launcher), origin: 'center', from: from.launcher, to: to.launcher}]
      : []
  const panelParts: MorphPart[] = panel
    ? [{element: panel, contents: childrenIn(panel), origin: '0 0', from: from.panel, to: to.panel}]
    : []
  const tabParts: MorphPart[] =
    tab && to.tab && tabStart ? [{element: tab, contents: [], origin: '0 0', from: tabStart, to: to.tab}] : []
  return [...launcherParts, ...panelParts, ...tabParts]
}

function flipped(painted: Drag | null, now: Drag): boolean {
  const before = painted?.carried
  const after = now.carried
  return !!before && !!after && (!isEqual(before.side, after.side) || before.beside !== after.beside)
}

function panelMissed(options: {from: Boxes; to: Boxes; panel: HTMLElement | undefined}): Boxes['panel'] | null {
  const {from, to, panel} = options
  return !panel && to.panel.shown && !isEqual(from.panel, to.panel) ? from.panel : null
}

function createPlacement(): Placement {
  const panel = usePanel()
  const [panelElement, setPanelElement] = createSignal<HTMLElement>()
  const settings = useSettings()
  const preferences = usePreferences()
  const panelOpen = usePanelOpen()
  const layout = createLauncherLayout()
  const phone = layout.narrow
  const sheet = () => settings.surface !== 'dock' && phone()
  const launcherShown = () => preferences.launcher() === 'mascot' && settings.modal.enabled
  const seed = seedPlace({position: settings.modal.position, viewport: layout.viewport()})
  const kept = createPlaceStores({rpc: useRpc().client, local: useLocalPersistence(), seed, box: layout.viewport})
  const dockAllowed = () => launcherShown() && settings.surface !== 'dock'
  const drawer = (): TriggerEdge | null => {
    const {drag, value} = api()
    return !drag?.broke && value.kind === 'docked' && dockAllowed() && !phone() ? value.edge : null
  }
  const dock = createDock({
    drawer,
    viewport: layout.viewport,
    stored: {width: kept.dockWidth, height: kept.dockHeight},
  })
  const stored = {
    value: kept.place.value,
    save: (value: Place) => {
      const prior = kept.place.value()
      kept.place.save(value)
      if (!panelOpen() && dockAllowed() && prior.kind !== value.kind) whenPartShows(value.kind === 'docked')
    },
  }
  const sizes = () => ({
    viewport: layout.viewport(),
    panel: kept.size.value(),
    sheet: kept.sheet.value(),
    drawerWidth: dock.size('left'),
    drawerHeight: dock.size('top'),
    phone: phone(),
  })
  const toggleMagnetic = () => {
    kept.magnetic.set(!kept.magnetic.value())
    kept.magnetic.save()
  }
  const rem = remToPx(1)
  const service = useMachine({
    machine: place,
    props: {
      get open() {
        return panelOpen()
      },
      get sheet() {
        return sheet()
      },
      get launcherShown() {
        return launcherShown()
      },
      get dockAllowed() {
        return dockAllowed()
      },
      get magnetic() {
        return kept.magnetic.value()
      },
      seed,
      get value() {
        return stored.value()
      },
      get viewport() {
        return sizes().viewport
      },
      get panelSize() {
        const {width, height} = sizes().panel
        const min = panelMinSize(rem)
        return {width: Math.max(min.width, width), height: Math.max(min.height, height)}
      },
      onValueChangeEnd: ({value}: {value: Place}) => stored.save(value),
      onOpenChange: ({open}: {open: boolean}) => void (open ? panel.verbs.open() : panel.verbs.close()),
    },
    agent: {actions: ['dock', 'float', 'moveTo', 'pin', 'setOpen', 'setValue', 'reset']},
  })
  const api = createMemo(() => place.connect(service, service.normalize))
  let fab: HTMLButtonElement | undefined
  let held: HTMLElement | null = null
  let pending = false
  onCleanup(() => {
    held = null
  })
  const release = () => {
    const captured = held
    held = null
    return () => {
      if (captured?.isConnected) {
        captured.focus()
        return
      }
      const tab = dom.getTabEl(service.scope)
      if (tab?.isConnected) {
        tab.focus()
        return
      }
      if (fab?.isConnected) {
        fab.focus()
        return
      }
      pending = true
    }
  }
  const closeKeepsFocus = useRouterState({select: (state) => state.location.state.panelCloseKeepsFocus === true})
  const landingKeepsFocus = useShellLanding(['quick', 'login', 'pip'])
  createRenderEffect(
    on(
      panelOpen,
      (open) => {
        const widget = panel.widget()
        if (open) {
          held = widget ? hostFocusTarget(widget) : null
          return
        }
        const restore = release()
        if (closeKeepsFocus() || landingKeepsFocus()) return
        const timer = setTimeout(restore)
        onCleanup(() => clearTimeout(timer))
      },
      {defer: true},
    ),
  )
  const band = createBand()
  const [morph, {refetch: followMorph}] = createResource<boolean, Animation[]>((_, {refetching}) =>
    Array.isArray(refetching)
      ? Promise.allSettled(refetching.map((animation) => animation.finished)).then(() => true)
      : true,
  )
  const followOpenMorph = (played: Animation[]) => {
    if (played.length > 0) void followMorph(played)
  }
  const boxes = createMemo(() =>
    layoutBoxes({
      value: api().value,
      drag: api().drag,
      reduced: prefersReducedMotion(),
      launcher: api().launcherSize,
      open: panelOpen(),
      ...sizes(),
      dockAllowed: dockAllowed(),
      rem,
    }),
  )
  const elements = (panel: HTMLElement | undefined): Elements => ({
    launcher: dom.getLauncherEl(service.scope),
    panel,
    tab: dom.getTabEl(service.scope),
  })
  const playBetween = (parts: {elements: Elements; from: Boxes; to: Boxes; spring?: boolean}) =>
    playMorphBetween(
      morphParts({...parts, value: api().value, viewport: sizes().viewport}),
      parts.spring ? 'spring' : 'glide',
    )

  const settle = (painted: Painted, now: Painted, panel: HTMLElement | undefined): Painted => {
    if (painted.missed && panel)
      followOpenMorph(
        playBetween({
          elements: {launcher: null, panel, tab: null},
          from: {...now.boxes, panel: painted.missed},
          to: now.boxes,
        }),
      )
    return {...now, missed: panel ? null : painted.missed}
  }
  const glideWhileDragging = (parts: {painted: Painted; drag: Drag; next: Boxes; panel: HTMLElement | undefined}) => {
    const {painted, drag, next, panel} = parts
    if (drag.broke && !painted.drag?.broke) {
      const from = {...painted.boxes, panel: {...painted.boxes.panel, box: bentBox(painted.boxes.panel)}}
      playBetween({elements: elements(panel), from, to: next})
      return
    }
    if (!flipped(painted.drag, drag)) return
    const all = elements(panel)
    const carried = drag.from === 'header' ? {...all, panel: undefined} : {...all, launcher: null}
    playBetween({elements: {...carried, tab: null}, from: painted.boxes, to: next})
  }

  const morphFromPainted = (painted: Painted, now: Painted, panel: HTMLElement | undefined): Painted => {
    const spring = painted.drag?.moved === true && isDrawerPull(painted.drag, now.value)
    const played = playBetween({elements: elements(panel), from: painted.boxes, to: now.boxes, spring})
    if (now.open !== painted.open) followOpenMorph(played)
    return {...now, missed: panelMissed({from: painted.boxes, to: now.boxes, panel})}
  }

  createEffect(
    on([boxes, panelElement], ([next, element], _, painted?: Painted): Painted => {
      const {drag, dragging, value} = api()
      const open = next.panel.shown
      band.follow(next.panel.bend)
      const panel = element?.isConnected ? element : undefined
      const now = {boxes: next, drag, value, open, missed: null}
      if (!painted) {
        playBetween({elements: elements(panel), from: {...next, tab: null}, to: next})
        return now
      }
      if (drag && !dragging) return painted
      if (dragging && open === painted.open) {
        if (drag) glideWhileDragging({painted, drag, next, panel})
        return now
      }
      const settled = !painted.drag && isEqual(value, painted.value) && open === painted.open
      return settled ? settle(painted, now, panel) : morphFromPainted(painted, now, panel)
    }),
  )
  const tabShown = createMemo(() => boxes().tab?.shown === true)
  const launcherVisible = createMemo(() => boxes().launcher.shown)
  const focusWhenShown = createReaction(() => (tabShown() ? dom.getTabEl(service.scope) : fab)?.focus())
  const whenPartShows = (docked: boolean) => focusWhenShown(docked ? tabShown : launcherVisible)
  const panelSize = createPanelSize({
    layout,
    boxes,
    sheet,
    dock,
    stored: {size: kept.size, sheet: kept.sheet, dockWidth: kept.dockWidth, dockHeight: kept.dockHeight},
    isOpen: panelOpen,
    open: () => void panel.verbs.open(),
    close: () => void panel.verbs.close(),
  })
  createEventListener(
    panel.widget,
    'keydown',
    (event) => {
      if (event.key !== 'Escape' || !panelSize.resizing()) return
      event.stopPropagation()
      panelSize.cancelResize(event)
    },
    {capture: true},
  )
  return {
    frame: setPanelElement,
    element: panelElement,
    fab: () => fab,
    holdFab: (element: HTMLButtonElement | undefined) => {
      fab = element
      if (!element || !pending) return
      pending = false
      element.focus()
    },
    layout,
    dock,
    size: panelSize,
    api,
    boxes,
    band,
    morphing: () => morph.loading,
    sheet,
    launcherShown,
    positionable: () => dockAllowed() && !phone(),
    movable: () => panelOpen() && !phone() && settings.surface !== 'dock',
    magnetic: kept.magnetic.value,
    toggleMagnetic,
    reset: () => {
      kept.reset()
      api().reset()
    },
  }
}

export const {use: usePlacement, provider: PlacementProvider} = createSimpleContext({
  name: 'Placement',
  gate: false,
  init: createPlacement,
})
