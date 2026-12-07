import type {EngineClient} from '@conciv/client'
import {Persist, persisted, type LocalPersistence} from '@internal/frontend-app-api/persistence/storage'
import {field, keep, type Kept} from './launcher/kept.js'
import {MagneticSchema, SpotSchema, type Spot} from './launcher/spot.js'
import type {Size} from './launcher/layout.js'
import {PanelSizeSchema, SHEET_DEFAULT, SheetSchema, panelDefault} from './panel/size.js'
import {DOCK_DEFAULT_WIDTH, DockWidthSchema, PanelDockSchema, type Dock} from './panel/dock.js'

export function createPlaceStores(options: {rpc: EngineClient; local: LocalPersistence}) {
  const {rpc, local} = options
  const spot = keep(persisted(Persist.global('launcher-spot'), SpotSchema, {}, rpc, local))
  const size = keep(persisted(Persist.global('panel-size'), PanelSizeSchema, panelDefault(), rpc, local))
  const sheet = keep(persisted(Persist.global('sheet-height'), SheetSchema, {height: SHEET_DEFAULT}, rpc, local))
  const dock = keep(persisted(Persist.global('panel-dock'), PanelDockSchema, {dock: 'float'}, rpc, local))
  const dockWidth = keep(
    persisted(Persist.global('dock-width'), DockWidthSchema, {width: DOCK_DEFAULT_WIDTH}, rpc, local),
  )
  const magnetic = keep(persisted(Persist.global('magnetic'), MagneticSchema, {on: false}, rpc, local))
  return {
    spot: spot satisfies Kept<Spot>,
    size: size satisfies Kept<Size>,
    sheet: field({kept: sheet, get: (whole) => whole.height, put: (height) => ({height})}),
    dock: field({kept: dock, get: (whole): Dock => whole.dock, put: (at) => ({dock: at})}),
    dockWidth: field({kept: dockWidth, get: (whole) => whole.width, put: (width) => ({width})}),
    magnetic: field({kept: magnetic, get: (whole) => whole.on, put: (on) => ({on})}),
    reset: (): void => {
      spot.reset({})
      size.reset(panelDefault())
      sheet.reset({height: SHEET_DEFAULT})
      dock.reset({dock: 'float'})
      dockWidth.reset({width: DOCK_DEFAULT_WIDTH})
    },
  }
}
