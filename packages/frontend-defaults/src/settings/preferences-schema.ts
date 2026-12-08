import {z} from 'zod'
import type {SettingsScope} from '@conciv/protocol'
import {DEFAULT_SKIN_NAME, isSkinName, type SkinName} from '@conciv/ui-kit-system'
import {LogSettingsSchema} from '@conciv/types/config-types'

const SkinSchema = z.custom<SkinName>((value) => typeof value === 'string' && isSkinName(value))

const ShortcutCommandSchema = z.enum(['togglePanel', 'quickTerminal', 'quickNewPane', 'toggleMagnetic'])

const LauncherChoiceSchema = z.enum(['mascot', 'native', 'hidden'])

export const PreferencesSchema = z.object({
  colorScheme: z.enum(['page', 'light', 'dark']).default('page').catch('page'),
  skin: SkinSchema.default(DEFAULT_SKIN_NAME).catch(DEFAULT_SKIN_NAME),
  chatWidth: z.enum(['full', 'wide', 'centered', 'focused']).default('full').catch('full'),
  launcher: LauncherChoiceSchema.default('mascot').catch('mascot'),
  openOnLoad: z.boolean().default(false).catch(false),
  closeOnOutsideClick: z.boolean().default(false).catch(false),
  inspectable: z.boolean().default(false).catch(false),
  commandShortcuts: z.partialRecord(ShortcutCommandSchema, z.array(z.string())).default({}).catch({}),
  logLevel: LogSettingsSchema.shape.logLevel,
  logRedact: LogSettingsSchema.shape.logRedact,
})

export type Preferences = z.infer<typeof PreferencesSchema>

export type PreferenceKey = keyof Preferences

export type ShortcutCommand = z.infer<typeof ShortcutCommandSchema>

export type LauncherChoice = z.infer<typeof LauncherChoiceSchema>

type LockedKey = 'launcher' | 'openOnLoad' | 'logLevel' | 'logRedact'

export const SHORTCUT_DEFAULTS: Record<ShortcutCommand, string[]> = {
  togglePanel: ['Mod+.'],
  quickTerminal: ['Mod+`'],
  quickNewPane: ['Mod+D'],
  toggleMagnetic: ['Alt+M'],
}

export type PreferencesApi = {
  stored: () => Preferences
  shown: (scope: SettingsScope) => Preferences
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

export const PreferenceKeySchema = PreferencesSchema.keyof()
