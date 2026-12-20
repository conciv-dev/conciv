import {z} from 'zod'
import {AGENT_PREFERENCES} from './preferences/agent.js'
import {APPEARANCE_PREFERENCES} from './preferences/appearance.js'
import {CHAT_PREFERENCES} from './preferences/chat.js'
import {LAUNCHER_PREFERENCES} from './preferences/launcher.js'
import {LOG_PREFERENCES} from './preferences/logs.js'
import {PANEL_PREFERENCES} from './preferences/panel.js'
import {SHORTCUT_PREFERENCES} from './preferences/shortcuts.js'

export type {LauncherChoice} from './preferences/launcher.js'

export type {CommandShortcuts, ShortcutCommand} from './preferences/shortcuts.js'

export {foldCommandShortcuts} from './preferences/shortcuts.js'

export const PREFERENCES = {
  ...APPEARANCE_PREFERENCES,
  ...CHAT_PREFERENCES,
  ...LAUNCHER_PREFERENCES,
  ...PANEL_PREFERENCES,
  ...AGENT_PREFERENCES,
  ...SHORTCUT_PREFERENCES,
  ...LOG_PREFERENCES,
}

export type PreferenceKey = keyof typeof PREFERENCES

export type PreferenceValue<Key extends PreferenceKey> = (typeof PREFERENCES)[Key]['fallback']

export type Preferences = {[Key in PreferenceKey]?: PreferenceValue<Key>}

export function isPreferenceKey(value: PropertyKey): value is PreferenceKey {
  return Object.hasOwn(PREFERENCES, value)
}

export const PreferenceKeySchema = z.custom<PreferenceKey>(
  (value) => typeof value === 'string' && isPreferenceKey(value),
)

export function decodePreferences(stored: Record<string, unknown>): Preferences {
  const layer: Preferences = {}
  const read = <Key extends PreferenceKey>(key: Key, value: Preferences[Key]) => {
    layer[key] = value
  }
  for (const key of Object.keys(PREFERENCES))
    if (isPreferenceKey(key)) read(key, PREFERENCES[key].layer.parse(stored[key]))
  return layer
}
