import {z} from 'zod'
import {linkOptions} from '@tanstack/solid-router'
import {readStorage, writeStorage} from '@conciv/ui-kit-system'

const SettingsTabSchema = z.enum(['general', 'shortcuts', 'plugins', 'advanced'])

export type SettingsTabId = z.infer<typeof SettingsTabSchema>

const LAST_TAB_KEY = 'conciv:settings-tab'

export const SETTINGS_TAB_ROUTES = {
  general: linkOptions({from: '/panel/$sessionId', to: '/panel/$sessionId/settings/general'}),
  shortcuts: linkOptions({from: '/panel/$sessionId', to: '/panel/$sessionId/settings/shortcuts'}),
  plugins: linkOptions({from: '/panel/$sessionId', to: '/panel/$sessionId/settings/plugins'}),
  advanced: linkOptions({from: '/panel/$sessionId', to: '/panel/$sessionId/settings/advanced'}),
}

export function readLastTab(): SettingsTabId {
  return readStorage(LAST_TAB_KEY, (raw) => SettingsTabSchema.safeParse(JSON.parse(raw)).data, 'general')
}

export function writeLastTab(tab: SettingsTabId): void {
  writeStorage(LAST_TAB_KEY, tab, JSON.stringify)
}
