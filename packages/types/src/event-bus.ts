export const CONNECTION_CHANGED_EVENT = 'conciv:connection-changed'
export const PANEL_TOGGLED_EVENT = 'conciv:panel-toggled'
export const DOCK_REVEAL_EVENT = 'conciv:dock-reveal'

export type WidgetConnectionChangedDetail = {instance: string; connected: boolean}

export type WidgetPanelToggledDetail = {
  instance: string
  open: boolean
  connected: boolean
  mascotRect: {x: number; y: number; width: number; height: number} | null
}
