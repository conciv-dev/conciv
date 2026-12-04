import {createFileRoute} from '@tanstack/solid-router'
import {writeLastTab} from '../settings/last-tab.js'

export const Route = createFileRoute('/panel/_authed/$sessionId_/settings/shortcuts')({
  onEnter: () => writeLastTab('shortcuts'),
})
