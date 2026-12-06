import {Outlet, createFileRoute} from '@tanstack/solid-router'

export const Route = createFileRoute('/panel/_authed/$sessionId/settings/plugins')({
  staticData: {settingsTab: {label: 'Plugins', icon: 'box', order: 2}},
  component: Outlet,
})
