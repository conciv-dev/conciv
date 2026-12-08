import type {Service} from '@zag-js/core'
import type {PropTypes} from '@zag-js/solid'
import type {Point, TriggerCorner, TriggerEdge} from '../geometry.js'
import type {Size} from '../layout.js'
import type {Place} from '../place.js'
import type {Drag, PullBend} from './place.drag.js'

interface PlaceProps {
  id?: string
  ids?: {root?: string; launcher?: string; tab?: string; panel?: string}
  getRootNode?: () => ShadowRoot | Document | Node
  value?: Place
  defaultValue?: Place
  onValueChange?: (details: {value: Place}) => void
  onValueChangeEnd?: (details: {value: Place}) => void
  open?: boolean
  sheet: boolean
  launcherShown: boolean
  onOpenChange?: (details: {open: boolean}) => void
  seed: Place
  dockAllowed: boolean
  magnetic: boolean
  viewport: Size
  panelSize: Size
}

interface PlaceSchema {
  props: PlaceProps
  context: {value: Place; drag: Drag | null; bend: PullBend | null; launcherSize: Size; shift: boolean}
  state: 'idle' | 'dragging' | 'dragging.moving' | 'dragging.cornered' | 'springing'
  refs: {
    pointer: number | null
    next: Place | null
    path: Point[]
    throwing: Animation | null
    clearClick: VoidFunction | null
  }
  guard: 'entersCorner' | 'leavesCorner' | 'bent'
  effect: 'trackLauncherSize' | 'trackPointerMove' | 'trackKeys' | 'waitForHold' | 'springBend'
  action:
    | 'clearDrag'
    | 'clearBend'
    | 'setDrag'
    | 'moveDrag'
    | 'setShift'
    | 'snoozeCorner'
    | 'setLauncherSize'
    | 'release'
    | 'invokeOnValueChangeEnd'
    | 'playThrow'
    | 'cancelThrow'
    | 'clearClick'
    | 'suppressClick'
    | 'setValue'
    | 'nudge'
    | 'pin'
    | 'reset'
  event:
    | {type: 'POINTER_DOWN'; from: Drag['from']; point: Point; t: number; pointer: number; shift: boolean}
    | {type: 'POINTER_MOVE'; point: Point; t: number; shift: boolean}
    | {type: 'SHIFT.SET'; shift: boolean}
    | {type: 'POINTER_UP'; t: number; shift: boolean}
    | {type: 'LAUNCHER.RESIZE'; size: Size}
    | {type: 'VALUE.SET'; value: Place}
    | {type: 'NUDGE'; dx: number; dy: number}
    | {type: 'PIN'; corner: TriggerCorner}
    | {type: 'HOLD' | 'ESCAPE' | 'RESET' | 'SPRUNG'}
}

type PlaceService = Service<PlaceSchema>

interface PlaceApi<T extends PropTypes = PropTypes> {
  value: Place
  open: boolean
  dragging: boolean
  drag: Drag | null
  bend: PullBend | null
  hotEdge: TriggerEdge | null
  hotCorner: TriggerCorner | null
  launcherSize: Size
  dock(edge: TriggerEdge): void
  float(): void
  moveTo(at: Point): void
  pin(corner: TriggerCorner): void
  setOpen(open: boolean): void
  setValue(place: unknown): void
  reset(): void
  getRootProps(): T['element']
  getLauncherProps(): T['element']
  getTabProps(): T['button']
  getDragHandleProps(input: {from: 'header' | 'foot'}): T['element']
  getMarkProps(): T['element']
}

export type {PlaceApi, PlaceProps, PlaceSchema, PlaceService}
