import type {Service} from '@zag-js/core'
import type {PropTypes} from '@zag-js/solid'
import type {Boxes} from '../boxes.js'
import type {TriggerCoords, TriggerCorner, TriggerEdge} from '../geometry.js'
import type {Size} from '../layout.js'
import type {Gesture, PlaceState, Settled} from '../place.js'
import type {PlaceEvent} from './place.rules.js'

type PlacePhase = PlaceState['phase']

type PlaceDetails = {place: Settled}

type ElementIds = {
  root?: string | undefined
  launcher?: string | undefined
  tab?: string | undefined
  panel?: string | undefined
}

interface PlaceProps {
  id?: string | undefined
  ids?: ElementIds | undefined
  getRootNode?: (() => ShadowRoot | Document | Node) | undefined
  open: boolean
  dockAllowed: boolean
  magnetic: boolean
  seed: Settled
  place?: Settled | undefined
  defaultPlace?: Settled | undefined
  viewport: Size
  launcher: Size
  boxes: (state: PlaceState) => Boxes
  onPlaceChange?: ((details: PlaceDetails) => void) | undefined
  onPlaceChangeEnd?: ((details: PlaceDetails) => void) | undefined
  onOpenRequest?: (() => void) | undefined
  onCloseRequest?: (() => void) | undefined
  onFocusRequest?: ((details: {target: 'tab' | 'launcher'}) => void) | undefined
}

interface PlaceSchema {
  props: PlaceProps
  context: {current: PlaceState}
  refs: {hold: number | undefined; frame: number | undefined}
  state: PlacePhase
  event: PlaceEvent
  action: 'apply'
  effect: 'clearHold' | 'clearFrame'
  guard: string
}

type PlaceService = Service<PlaceSchema>

interface PlaceApi<T extends PropTypes = PropTypes> {
  place: Settled
  phase: PlacePhase
  gesture: Gesture | null
  dock: (edge: TriggerEdge) => void
  float: () => void
  moveTo: (at: TriggerCoords) => void
  pin: (corner: TriggerCorner) => void
  openPanel: () => void
  closePanel: () => void
  reset: () => void
  send: (event: PlaceEvent) => void
  getRootProps: () => T['element']
  getLauncherProps: () => T['element']
  getTabProps: () => T['button']
  getPanelProps: () => T['element']
}

export type {PlaceApi, PlaceProps, PlaceSchema, PlaceService}
