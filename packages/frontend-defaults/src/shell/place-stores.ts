import type {Accessor} from 'solid-js'
import type {EngineClient} from '@conciv/client'
import {Persist, persisted, type LocalPersistence} from '@internal/frontend-app-api/persistence/storage'
import {z} from 'zod'
import {field, keep, type Kept} from './launcher/kept.js'
import {PlaceSchema, type Place} from './launcher/place.js'
import type {Size} from './launcher/layout.js'
import {PanelSizeSchema, SHEET_DEFAULT, SheetSchema, panelDefault} from './panel/size.js'
import {DOCK_DEFAULT_HEIGHT, DOCK_DEFAULT_WIDTH, DockHeightSchema, DockWidthSchema} from './panel/dock.js'

const MagneticSchema = z.object({on: z.boolean()})

export function createPlaceStores(options: {
  rpc: EngineClient
  local: LocalPersistence
  seed: Place
  box: Accessor<Size>
}) {
  const {rpc, local, seed, box} = options
  const spot = keep(persisted(Persist.global('launcher-spot'), PlaceSchema, seed, rpc, local))
  const size = keep(persisted(Persist.global('panel-size'), PanelSizeSchema, panelDefault(box()), rpc, local))
  const sheet = keep(persisted(Persist.global('sheet-height'), SheetSchema, {height: SHEET_DEFAULT}, rpc, local))
  const dockWidth = keep(
    persisted(Persist.global('dock-width'), DockWidthSchema, {width: DOCK_DEFAULT_WIDTH}, rpc, local),
  )
  const dockHeight = keep(
    persisted(Persist.global('dock-height'), DockHeightSchema, {height: DOCK_DEFAULT_HEIGHT}, rpc, local),
  )
  const magnetic = keep(persisted(Persist.global('magnetic'), MagneticSchema, {on: false}, rpc, local))
  return {
    place: {value: spot.value, save: (place: Place): void => spot.reset(place)},
    size: size satisfies Kept<Size>,
    sheet: field({kept: sheet, get: (whole) => whole.height, put: (height) => ({height})}),
    dockWidth: field({kept: dockWidth, get: (whole) => whole.width, put: (width) => ({width})}),
    dockHeight: field({kept: dockHeight, get: (whole) => whole.height, put: (height) => ({height})}),
    magnetic: field({kept: magnetic, get: (whole) => whole.on, put: (on) => ({on})}),
    reset: (): void => {
      spot.reset(seed)
      size.reset(panelDefault(box()))
      sheet.reset({height: SHEET_DEFAULT})
      dockWidth.reset({width: DOCK_DEFAULT_WIDTH})
      dockHeight.reset({height: DOCK_DEFAULT_HEIGHT})
    },
  }
}
