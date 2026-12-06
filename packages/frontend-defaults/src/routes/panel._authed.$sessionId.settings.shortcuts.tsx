import {createFileRoute} from '@tanstack/solid-router'

export const Route = createFileRoute('/panel/_authed/$sessionId/settings/shortcuts')({
  staticData: {settingsTab: {label: 'Shortcuts', icon: 'keyboard', order: 1}},
})
