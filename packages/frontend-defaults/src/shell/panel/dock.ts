import {createSignal, untrack, type Accessor, type JSX} from 'solid-js'
import {z} from 'zod'
import {makeEventListener} from '@solid-primitives/event-listener'
import {playMorph, type MorphPart} from '../../lib/morph.js'
import type {Kept} from '../launcher/kept.js'
import {remToPx, viewportWidth, type Box, type Size} from '../launcher/layout.js'
import type {DockSide, LauncherDock} from '../launcher/spot.js'
import {GUTTER} from '../launcher/boxes.js'

export const DockSchema = z.enum(['float', 'left', 'right'])
export const PanelDockSchema = z.object({dock: DockSchema, tab: z.number().min(0).max(100).optional().catch(undefined)})
export const DockWidthSchema = z.object({width: z.number()})
export type Dock = z.infer<typeof DockSchema>
export type PanelDock = z.infer<typeof PanelDockSchema>

export const DOCK_DEFAULT_WIDTH = 500
const DOCK_KEY_STEP = 10
const DOCK_MIN_REM = 12
const DOCK_MAX_FRACTION = 0.9
const DOCK_MAX = `${DOCK_MAX_FRACTION * 100}%`

export type MorphRefs = {place?: HTMLElement; launcher?: HTMLElement; tab?: HTMLElement}

type DockPress = {at: DockSide; startX: number; width: number; min: number; element: HTMLElement}

function dockMinWidth(): number {
  return remToPx(DOCK_MIN_REM)
}

function morphItems(element: HTMLElement): HTMLElement[] {
  return [...element.children].filter((child) => child instanceof HTMLElement)
}

export function createDock(options: {
  refs: MorphRefs
  allowed: Accessor<boolean>
  stored: {dock: Kept<PanelDock>; width: Kept<number>}
}) {
  const {refs, stored} = options
  const [press, setPress] = createSignal<DockPress | null>(null)

  const side = (): DockSide | null => {
    const at = stored.dock.value().dock
    return at === 'float' ? null : at
  }
  const write = (value: PanelDock): void => {
    stored.dock.set(value)
    stored.dock.save()
  }
  const dockedAt = (): DockSide | null => (options.allowed() ? side() : null)

  const box = (input: {at: DockSide; viewport: Size}): Box => {
    const {at, viewport} = input
    const width = Math.min(stored.width.value(), viewport.width * DOCK_MAX_FRACTION)
    return {left: at === 'left' ? 0 : viewport.width - width, top: 0, width, height: viewport.height}
  }

  const tabSpot = (input: {outside: boolean}): DOMRect | undefined => {
    const at = dockedAt()
    const tab = refs.tab
    if (!at || !tab?.isConnected) return undefined
    const rect = tab.getBoundingClientRect()
    const edge = at === 'left' ? 0 : viewportWidth() - rect.width
    const beyond = at === 'left' ? -rect.width : viewportWidth()
    return new DOMRect(input.outside ? beyond : edge, rect.top, rect.width, rect.height)
  }

  const parts = (input?: {launcher?: boolean}): MorphPart[] => {
    const place = refs.place
    const launcher = input?.launcher === false || !refs.launcher?.isConnected ? undefined : refs.launcher
    const tab = dockedAt() && refs.tab?.isConnected ? refs.tab : undefined
    const intoTab = () => tabSpot({outside: false})
    return [
      ...(place?.isConnected
        ? [{box: place, contents: morphItems(place), origin: '0 0', hidden: intoTab} satisfies MorphPart]
        : []),
      ...(launcher
        ? [{box: launcher, contents: morphItems(launcher), origin: 'center', hidden: intoTab} satisfies MorphPart]
        : []),
      ...(tab
        ? [{box: tab, contents: [], origin: '0 0', hidden: () => tabSpot({outside: true})} satisfies MorphPart]
        : []),
    ]
  }

  const arrive = (element: HTMLElement): void =>
    playMorph(
      [],
      parts().filter((part) => part.box === element),
    )

  const startDrag = (event: PointerEvent): void => {
    const at = dockedAt()
    const element = refs.place
    if (event.button !== 0 || !at || !element || !(event.currentTarget instanceof Element)) return
    event.currentTarget.setPointerCapture(event.pointerId)
    event.preventDefault()
    setPress({at, startX: event.clientX, width: element.getBoundingClientRect().width, min: dockMinWidth(), element})
  }

  makeEventListener(window, 'pointermove', (event: PointerEvent) => {
    const current = untrack(press)
    if (!current) return
    event.preventDefault()
    const added = current.at === 'right' ? current.startX - event.clientX : event.clientX - current.startX
    stored.width.set(Math.max(current.min, Math.round(current.width + added)))
    const shown = current.element.getBoundingClientRect().width
    if (stored.width.value() < shown) stored.width.set(shown)
  })
  const stopDrag = (): void => {
    if (!untrack(press)) return
    setPress(null)
    stored.width.save()
  }
  makeEventListener(window, 'pointerup', stopDrag)
  makeEventListener(window, 'pointercancel', stopDrag)

  const keys = (event: KeyboardEvent): void => {
    const at = dockedAt()
    if (!at || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return
    event.preventDefault()
    const grows = at === 'right' ? event.key === 'ArrowLeft' : event.key === 'ArrowRight'
    stored.width.set(Math.max(dockMinWidth(), stored.width.value() + (grows ? DOCK_KEY_STEP : -DOCK_KEY_STEP)))
  }
  const keysUp = (event: KeyboardEvent): void => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') stored.width.save()
  }

  const style = (input: {at: DockSide; foot: number}): JSX.CSSProperties => ({
    top: '0',
    bottom: '0',
    'padding-bottom': `${input.foot}px`,
    [input.at]: '0',
    width: `${stored.width.value()}px`,
    'max-width': DOCK_MAX,
  })

  const launcher: LauncherDock = {
    side,
    allowed: options.allowed,
    tab: () => stored.dock.value().tab,
    set: (at) => write({dock: at, tab: undefined}),
    drop: (input) => write({dock: input.at, tab: input.tab}),
    box,
    gutter: GUTTER,
    parts,
    arrive,
  }

  return {
    side,
    dockedAt,
    width: stored.width.value,
    minWidth: dockMinWidth,
    resizing: () => press() !== null,
    parts,
    startDrag,
    keys,
    keysUp,
    style,
    launcher,
  }
}

export type DockHost = ReturnType<typeof createDock>
