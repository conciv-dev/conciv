import type {ConcivSettingsInit, ConcivSurface, TriggerPosition} from '@conciv/types/config-types'

export type Launcher = 'native' | 'mascot' | false

export type ConcivSettings = {
  modal: {enabled: boolean; position: TriggerPosition}
  quickTerminal: {enabled: boolean; hotkeys: string[] | null}
  defaultOpen: boolean
  launcher: Launcher
  fromHost: {defaultOpen: boolean; launcher: boolean}
  surface: ConcivSurface
}

const DEFAULT_POSITION: TriggerPosition = 'bottom-right'

function readPosition(modal: ConcivSettingsInit['modal']): TriggerPosition {
  return typeof modal === 'object' ? (modal.position ?? DEFAULT_POSITION) : DEFAULT_POSITION
}

function readHotkeys(quickTerminal: ConcivSettingsInit['quickTerminal']): string[] | null {
  if (typeof quickTerminal !== 'object') return null
  const hotkey = quickTerminal.hotkey
  if (hotkey === undefined) return null
  if (Array.isArray(hotkey)) return hotkey
  return hotkey === '' ? null : [hotkey]
}

export function parseConcivSettings(cfg: ConcivSettingsInit): ConcivSettings {
  const modal = cfg.modal
  const quickTerminal = cfg.quickTerminal
  return {
    modal: {enabled: modal !== false, position: readPosition(modal)},
    quickTerminal: {enabled: quickTerminal !== false, hotkeys: readHotkeys(quickTerminal)},
    defaultOpen: cfg.defaultOpen === true,
    launcher: cfg.launcher === false ? false : (cfg.launcher ?? 'mascot'),
    fromHost: {defaultOpen: Object.hasOwn(cfg, 'defaultOpen'), launcher: Object.hasOwn(cfg, 'launcher')},
    surface: cfg.surface ?? 'page',
  }
}
