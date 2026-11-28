import {createLazyRoute} from '@tanstack/solid-router'
import {PluginSettingsPages} from '../runtime/plugin/settings-page-view.js'

export const SettingsPluginPageRoute = createLazyRoute('/panel/$sessionId_/settings/plugins/$page')({
  component: PluginSettingsPages,
})
