import type {SettingsScope} from '@conciv/protocol'
import type {LauncherChoice, PreferenceKey, PreferenceValue, ShortcutCommand} from '@conciv/types/preferences'

export type {LauncherChoice, PreferenceKey, Preferences, ShortcutCommand} from '@conciv/types/preferences'

type LockedKey = 'launcher' | 'openOnLoad' | 'logLevel' | 'logRedact'

export const SHORTCUT_DEFAULTS: Record<ShortcutCommand, string[]> = {
  togglePanel: ['Mod+.'],
  quickTerminal: ['Mod+`'],
  quickNewPane: ['Mod+D'],
  toggleMagnetic: ['Alt+M'],
  stopTurn: ['Control+C'],
}

export type PreferencesApi = {
  read: <Key extends PreferenceKey>(key: Key) => PreferenceValue<Key>
  shown: <Key extends PreferenceKey>(scope: SettingsScope, key: Key) => PreferenceValue<Key>
  note: (scope: SettingsScope, key: string, entry?: string) => string | undefined
  status: () => 'pending' | 'error' | 'success'
  retry: () => void
  launcher: () => LauncherChoice
  openOnLoad: () => boolean
  lock: (key: LockedKey) => string | undefined
  shortcut: (command: ShortcutCommand, scope?: SettingsScope) => string[]
  shortcutLock: (command: ShortcutCommand) => string | undefined
  write: (scope: SettingsScope, key: PreferenceKey, value: unknown) => Promise<void>
  reset: (scope: SettingsScope, keys: readonly PreferenceKey[]) => Promise<void>
  clear: (scope: SettingsScope) => Promise<void>
}

export {PreferenceKeySchema} from '@conciv/types/preferences'
