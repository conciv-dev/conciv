import {createLazyFileRoute} from '@tanstack/solid-router'
import {PluginSettingsPages} from '../runtime/plugin/settings-page-view.js'

export const Route = createLazyFileRoute('/panel/$sessionId_/settings/plugins/$page')({component: PluginSettingsPages})
