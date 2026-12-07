import {createMemo, type Accessor} from 'solid-js'
import {useMachine} from '@conciv/ui-kit-system/agent'
import {layoutBoxes, type Boxes} from './boxes.js'
import {remToPx, type Size} from './layout.js'
import type {PlaceState, Settled} from './place.js'
import * as place from './place/place.js'
import type {PlaceApi} from './place/place.types.js'

type PlaceSizes = {
  viewport: Size
  launcher: Size
  panel: Size
  sheet: number
  dockWidth: number
  dockHeight: number
  phone: boolean
}

export function createPlace(options: {
  stored: {value: Accessor<Settled>; save: (place: Settled) => void}
  seed: Settled
  open: Accessor<boolean>
  dockAllowed: Accessor<boolean>
  magnetic: Accessor<boolean>
  sizes: Accessor<PlaceSizes>
  onOpenRequest: () => void
  onCloseRequest: () => void
  onFocusRequest: (target: 'tab' | 'launcher') => void
}): {api: Accessor<PlaceApi>; boxes: Accessor<Boxes>} {
  const rem = remToPx(1)
  const layout = (state: PlaceState): Boxes =>
    layoutBoxes({state, open: options.open(), ...options.sizes(), rem, dockAllowed: options.dockAllowed()})
  const service = useMachine({
    machine: place,
    props: {
      get open() {
        return options.open()
      },
      get dockAllowed() {
        return options.dockAllowed()
      },
      get magnetic() {
        return options.magnetic()
      },
      seed: options.seed,
      get place() {
        return options.stored.value()
      },
      get viewport() {
        return options.sizes().viewport
      },
      get launcher() {
        return options.sizes().launcher
      },
      boxes: layout,
      onPlaceChangeEnd: (details: {place: Settled}) => options.stored.save(details.place),
      onOpenRequest: options.onOpenRequest,
      onCloseRequest: options.onCloseRequest,
      onFocusRequest: (details: {target: 'tab' | 'launcher'}) => options.onFocusRequest(details.target),
    },
    agent: {actions: ['dock', 'float', 'moveTo', 'pin', 'openPanel', 'closePanel', 'reset']},
  })
  const api = createMemo(() => place.connect(service, service.normalize))
  const boxes = createMemo(() => layout(service.context.get('current')))
  return {api, boxes}
}
