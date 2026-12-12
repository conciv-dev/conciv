export const PANEL_COMMAND_EVENT = 'conciv:panel'
export const ENGINE_COMMAND_EVENT = 'conciv:engine'
export const CONNECTION_CHANGED_EVENT = 'conciv:connection-changed'
export const PANEL_TOGGLED_EVENT = 'conciv:panel-toggled'
export const DOCK_REVEAL_EVENT = 'conciv:dock-reveal'

export type PanelCommand = 'open' | 'close' | 'toggle'

export type EngineCommandDetail = {apiBase: string}

export type WidgetConnectionChangedDetail = {connected: boolean}

export type WidgetPanelToggledDetail = {
  open: boolean
  connected: boolean
  mascotRect: {x: number; y: number; width: number; height: number} | null
}

export type ConcivEventMap = {
  [PANEL_COMMAND_EVENT]: CustomEvent<PanelCommand>
  [ENGINE_COMMAND_EVENT]: CustomEvent<EngineCommandDetail>
  [CONNECTION_CHANGED_EVENT]: CustomEvent<WidgetConnectionChangedDetail>
  [PANEL_TOGGLED_EVENT]: CustomEvent<WidgetPanelToggledDetail>
  [DOCK_REVEAL_EVENT]: CustomEvent<undefined>
}
