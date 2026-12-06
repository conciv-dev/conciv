import {createFileRoute} from '@tanstack/solid-router'

export const Route = createFileRoute('/panel/_authed/$sessionId/settings/advanced')({
  staticData: {settingsTab: {label: 'Advanced', icon: 'shield', order: 3, pinned: true}},
})
