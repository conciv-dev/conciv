import {createEffect, createMemo, createResource, on, type Accessor} from 'solid-js'
import {isEqual} from 'es-toolkit'
import {useMachine} from '@conciv/ui-kit-system/agent'
import {playMorphBetween, type MorphPart} from '../../lib/morph.js'
import {layoutBoxes, type Boxes, type PartBox} from './boxes.js'
import {bentBox} from '../panel/bend.js'
import {createBand, type Band} from '../panel/band.js'
import {prefersReducedMotion} from '@conciv/ui-kit-system'
import {panelMinSize} from '../panel/size.js'
import {tabBox} from './geometry.js'
import {remToPx, type Size} from './layout.js'
import type {Place} from './place.js'
import * as place from './place/place.js'
import * as dom from './place/place.dom.js'
import {isDrawerPull, type Drag} from './place/place.drag.js'
import type {PlaceApi} from './place/place.types.js'

type Painted = {
  boxes: Boxes
  drag: Drag | null
  value: Place
  open: boolean
  missed: Boxes['panel'] | null
  revealing: Animation[]
}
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

function joinReveal(options: {revealing: Animation[]; joined: Animation[]}): Animation[] {
  const {revealing, joined} = options
  const started = revealing.find((animation) => animation.startTime !== null)?.startTime
  if (started !== undefined && started !== null) joined.forEach((animation) => (animation.startTime = started))
  return [...revealing, ...joined]
}

function panelMissed(options: {from: Boxes; to: Boxes; panel: HTMLElement | undefined}): Boxes['panel'] | null {
  const {from, to, panel} = options
  return !panel && to.panel.shown && !isEqual(from.panel, to.panel) ? from.panel : null
}

export function createPlace(options: {
  stored: {value: Accessor<Place>; save: (place: Place) => void}
  seed: Place
  open: Accessor<boolean>
  sheet: Accessor<boolean>
  launcherShown: Accessor<boolean>
  setOpen: (open: boolean) => void
  dockAllowed: Accessor<boolean>
  magnetic: Accessor<boolean>
  panel: Accessor<HTMLElement | undefined>
  sizes: Accessor<{viewport: Size; panel: Size; sheet: number; dockWidth: number; dockHeight: number; phone: boolean}>
}): {api: Accessor<PlaceApi>; boxes: Accessor<Boxes>; band: Band; morphing: Accessor<boolean>} {
  const rem = remToPx(1)
  const service = useMachine({
    machine: place,
    props: {
      get open() {
        return options.open()
      },
      get sheet() {
        return options.sheet()
      },
      get launcherShown() {
        return options.launcherShown()
      },
      get dockAllowed() {
        return options.dockAllowed()
      },
      get magnetic() {
        return options.magnetic()
      },
      seed: options.seed,
      get value() {
        return options.stored.value()
      },
      get viewport() {
        return options.sizes().viewport
      },
      get panelSize() {
        const {width, height} = options.sizes().panel
        const min = panelMinSize(rem)
        return {width: Math.max(min.width, width), height: Math.max(min.height, height)}
      },
      onValueChangeEnd: ({value}: {value: Place}) => options.stored.save(value),
      onOpenChange: ({open}: {open: boolean}) => options.setOpen(open),
    },
    agent: {actions: ['dock', 'float', 'moveTo', 'pin', 'setOpen', 'setValue', 'reset']},
  })
  const api = createMemo(() => place.connect(service, service.normalize))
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
      open: options.open(),
      ...options.sizes(),
      dockAllowed: options.dockAllowed(),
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
      morphParts({...parts, value: api().value, viewport: options.sizes().viewport}),
      parts.spring ? 'spring' : 'glide',
    )

  const settle = (painted: Painted, now: Painted, panel: HTMLElement | undefined): Painted => {
    if (!painted.missed || !panel) return {...now, missed: painted.missed, revealing: painted.revealing}
    const joined = playBetween({
      elements: {launcher: null, panel, tab: null},
      from: {...now.boxes, panel: painted.missed},
      to: now.boxes,
    })
    const revealing = joinReveal({revealing: painted.revealing, joined})
    followOpenMorph(revealing)
    return {...now, revealing}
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
    const revealed = now.open !== painted.open
    if (revealed) followOpenMorph(played)
    return {...now, missed: panelMissed({from: painted.boxes, to: now.boxes, panel}), revealing: revealed ? played : []}
  }

  createEffect(
    on([boxes, options.panel], ([next, element], _, painted?: Painted): Painted => {
      const {drag, dragging, value} = api()
      const open = next.panel.shown
      band.follow(next.panel.bend)
      const panel = element?.isConnected ? element : undefined
      const now: Painted = {boxes: next, drag, value, open, missed: null, revealing: []}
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
  return {api, boxes, band, morphing: () => morph.loading}
}
