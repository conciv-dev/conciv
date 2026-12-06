import {z} from 'zod'
import type {SettingsScope} from '@conciv/protocol'
import {DEFAULT_SKIN_NAME, isSkinName, type SkinName} from '@conciv/ui-kit-system'

const SkinSchema = z.custom<SkinName>((value) => typeof value === 'string' && isSkinName(value))

const ShortcutCommandSchema = z.enum(['togglePanel', 'quickTerminal', 'quickNewPane'])

const LauncherChoiceSchema = z.enum(['mascot', 'native', 'hidden'])

const PercentSchema = z.number().min(0).max(100)

const LauncherSpotSchema = z.object({
  triggerCoords: z.object({x: PercentSchema, y: PercentSchema}).optional(),
  triggerCorner: z.enum(['top-left', 'top-right', 'bottom-left', 'bottom-right']).optional(),
  triggerEdge: z.enum(['top', 'bottom', 'left', 'right']).optional(),
})

const PanelSizeSchema = z.object({width: z.number().positive(), height: z.number().positive()})

export const DockSchema = z.enum(['float', 'left', 'right'])

export const PANEL_DEFAULT: z.infer<typeof PanelSizeSchema> = {width: 500, height: 750}
export const SHEET_DEFAULT = 0.7
const DOCK_DEFAULT_WIDTH = 500

export const PreferencesSchema = z.object({
  colorScheme: z.enum(['page', 'light', 'dark']).default('page').catch('page'),
  skin: SkinSchema.default(DEFAULT_SKIN_NAME).catch(DEFAULT_SKIN_NAME),
  chatWidth: z.enum(['full', 'wide', 'centered', 'focused']).default('full').catch('full'),
  launcher: LauncherChoiceSchema.default('mascot').catch('mascot'),
  openOnLoad: z.boolean().default(false).catch(false),
  closeOnOutsideClick: z.boolean().default(false).catch(false),
  inspectable: z.boolean().default(false).catch(false),
  commandShortcuts: z.partialRecord(ShortcutCommandSchema, z.array(z.string())).default({}).catch({}),
  launcherSpot: LauncherSpotSchema.optional().catch(undefined),
  panelSize: PanelSizeSchema.default(PANEL_DEFAULT).catch(PANEL_DEFAULT),
  sheetHeight: z.number().positive().max(1).default(SHEET_DEFAULT).catch(SHEET_DEFAULT),
  dock: DockSchema.default('float').catch('float'),
  dockWidth: z.number().positive().default(DOCK_DEFAULT_WIDTH).catch(DOCK_DEFAULT_WIDTH),
  magnetic: z.boolean().default(false).catch(false),
})

export type Preferences = z.infer<typeof PreferencesSchema>

export type PreferenceKey = keyof Preferences

export type ShortcutCommand = z.infer<typeof ShortcutCommandSchema>

export type LauncherChoice = z.infer<typeof LauncherChoiceSchema>

export type SpotPreference = z.infer<typeof LauncherSpotSchema>

export type Dock = z.infer<typeof DockSchema>

export const SHORTCUT_DEFAULTS: Record<ShortcutCommand, string[]> = {
  togglePanel: ['Mod+.'],
  quickTerminal: ['Mod+`'],
  quickNewPane: ['Mod+D'],
}

export type PreferencesApi = {
  stored: () => Preferences
  shown: (scope: SettingsScope) => Preferences
  note: (scope: SettingsScope, key: string, entry?: string) => string | undefined
  status: () => 'pending' | 'error' | 'success'
  retry: () => void
  launcher: () => LauncherChoice
  openOnLoad: () => boolean
  lock: (key: 'launcher' | 'openOnLoad') => string | undefined
  shortcut: (command: ShortcutCommand, scope?: SettingsScope) => string[]
  shortcutLock: (command: ShortcutCommand) => string | undefined
  write: (scope: SettingsScope, key: PreferenceKey, value: unknown) => Promise<void>
  reset: (scope: SettingsScope, keys: readonly PreferenceKey[]) => Promise<void>
  clear: (scope: SettingsScope) => Promise<void>
}

export const PreferenceKeySchema = PreferencesSchema.keyof()
