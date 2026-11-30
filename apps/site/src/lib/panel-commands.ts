import {
  createEventBusClient,
  PANEL_PLUGIN_ID,
  type EventBusClient,
  type PanelCommandEventMap,
} from '@conciv/types/event-bus'

export type PanelCommands = EventBusClient<PanelCommandEventMap>

export function createPanelCommands(): PanelCommands {
  return createEventBusClient<PanelCommandEventMap>({
    pluginId: PANEL_PLUGIN_ID,
    target: () => window,
    reconnectEveryMs: 500,
    maxRetries: 60,
  })
}
