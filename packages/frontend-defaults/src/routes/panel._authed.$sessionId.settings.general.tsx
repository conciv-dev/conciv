import {createFileRoute} from '@tanstack/solid-router'

export const Route = createFileRoute('/panel/_authed/$sessionId/settings/general')({
  staticData: {settingsTab: {label: 'General', icon: 'sliders-horizontal', order: 0}},
})
