import {z} from 'zod'

export const CONNECTION_CHANGED_EVENT = 'conciv:connection-changed'
export const PANEL_TOGGLED_EVENT = 'conciv:panel-toggled'
export const DOCK_REVEAL_EVENT = 'conciv:dock-reveal'
export const PANEL_EVENT = 'conciv:panel'
export const ENGINE_EVENT = 'conciv:engine'

export type WidgetConnectionChangedDetail = {connected: boolean}

export type WidgetPanelToggledDetail = {
  open: boolean
  connected: boolean
  mascotRect: {x: number; y: number; width: number; height: number} | null
}

export const WidgetPanelDetail = z.enum(['open', 'close', 'toggle'])
export type WidgetPanelDetail = z.infer<typeof WidgetPanelDetail>

export const WidgetEngineDetail = z.object({apiBase: z.string()})
export type WidgetEngineDetail = z.infer<typeof WidgetEngineDetail>
