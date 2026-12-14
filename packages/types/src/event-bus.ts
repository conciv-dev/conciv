export const CONNECTION_CHANGED_EVENT = 'conciv:connection-changed'
export const PANEL_TOGGLED_EVENT = 'conciv:panel-toggled'
export const DOCK_REVEAL_EVENT = 'conciv:dock-reveal'
export const PANEL_EVENT = 'conciv:panel'

export type WidgetPanelCommand = 'open' | 'close' | 'toggle'

export type WidgetConnectionChangedDetail = {widget: string; connected: boolean}

export type WidgetDockRevealDetail = {widget: string}

export type WidgetPanelToggledDetail = {
  widget: string
  open: boolean
  connected: boolean
  mascotRect: {x: number; y: number; width: number; height: number} | null
}
