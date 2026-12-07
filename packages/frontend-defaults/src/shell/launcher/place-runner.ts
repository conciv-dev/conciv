import {createMemo, type Accessor} from 'solid-js'
import {useMachine} from '@conciv/ui-kit-system/agent'
import {layoutBoxes, panelMinSize, type Boxes} from './boxes.js'
import {remToPx, type Size} from './layout.js'
import type {Place} from './place.js'
import * as place from './place/place.js'
import type {PlaceApi} from './place/place.types.js'

export function createPlace(options: {
  stored: {value: Accessor<Place>; save: (place: Place) => void}
  seed: Place
  open: Accessor<boolean>
  sheet: Accessor<boolean>
  launcherShown: Accessor<boolean>
  setOpen: (open: boolean) => void
  dockAllowed: Accessor<boolean>
  magnetic: Accessor<boolean>
  sizes: Accessor<{viewport: Size; panel: Size; sheet: number; dockWidth: number; dockHeight: number; phone: boolean}>
}): {api: Accessor<PlaceApi>; boxes: Accessor<Boxes>} {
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
  const boxes = createMemo(() =>
    layoutBoxes({
      value: api().value,
      drag: api().drag,
      launcher: api().launcherSize,
      open: options.open(),
      ...options.sizes(),
      dockAllowed: options.dockAllowed(),
      rem,
    }),
  )
  return {api, boxes}
}
