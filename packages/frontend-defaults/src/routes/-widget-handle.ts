import {widgetErrors} from '@conciv/errors'
import {GrabPicker} from '@conciv/frontend-plugin-api/grab'
import {usePluginHost} from '@internal/frontend-app-api/plugin/host'
import type {GrabDefinition, PanelDefinition} from '@conciv/protocol/widget'

type QuickTerminalDeps = {
  readonly settings: {readonly quickTerminal: {readonly enabled: boolean}}
  readonly quickMatch: () => unknown
  readonly enterQuick: () => Promise<void>
  readonly leaveQuick: () => Promise<void>
  readonly revealDock: () => boolean
  readonly switchQuick: () => Promise<void>
}

function whenQuickTerminalEnabled(
  settings: QuickTerminalDeps['settings'],
  run: () => Promise<void>,
): () => Promise<void> {
  return async () => {
    if (!settings.quickTerminal.enabled) throw widgetErrors.QUICK_TERMINAL_OFF()
    await run()
  }
}

export function createQuickTerminalHandle(deps: QuickTerminalDeps): PanelDefinition['quickTerminal'] {
  const {settings, quickMatch, enterQuick, leaveQuick, revealDock, switchQuick} = deps
  return {
    open: whenQuickTerminalEnabled(settings, async () => {
      revealDock()
      if (!quickMatch()) await enterQuick()
    }),
    close: whenQuickTerminalEnabled(settings, async () => {
      if (quickMatch()) await leaveQuick()
    }),
    toggle: whenQuickTerminalEnabled(settings, switchQuick),
  }
}

export function createGrabHandle(): GrabDefinition {
  const pluginHost = usePluginHost()
  return {
    pickElement: async (element) => {
      const picker = pluginHost.list(GrabPicker).at(0)
      if (picker?.pickElement === undefined) throw widgetErrors.NOTHING_PICKED()
      await picker.pickElement(element)
    },
  }
}
