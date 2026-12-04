export const CONNECTION_CHANGED_EVENT = 'conciv:connection-changed'
export const PANEL_TOGGLED_EVENT = 'conciv:panel-toggled'
export const DOCK_REVEAL_EVENT = 'conciv:dock-reveal'
export const DEV_SERVER_CHANGED_EVENT = 'conciv:dev-server-changed'

export type WidgetConnectionChangedDetail = {connected: boolean}

export type WidgetPanelToggledDetail = {
  open: boolean
  connected: boolean
  mascotRect: {x: number; y: number; width: number; height: number} | null
}

export type DevServerChangedDetail = {connected: boolean}
